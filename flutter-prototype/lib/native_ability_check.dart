import 'dart:async';

import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_tool_checks.dart';
import 'native_ui.dart';
import 'theme.dart';

typedef AbilityCheckPreview = Future<Json> Function(Json);

Future<void> openAbilityCheck(
  BuildContext context, {
  required Json checks,
  required AbilityCheckPreview preview,
  required SettleSpell command,
  Json? hunter,
  String? initial,
}) async {
  final result = await showDialog<Json>(
    context: context,
    builder: (_) => NativeAbilityCheckForm(
      checks: checks,
      preview: preview,
      hunter: hunter,
      initial: initial,
    ),
  );
  if (result != null && context.mounted)
    await command('roll-ability-check', result);
}

class NativeAbilityCheckForm extends StatefulWidget {
  const NativeAbilityCheckForm({
    super.key,
    required this.checks,
    required this.preview,
    this.command,
    this.busy = false,
    this.hunter,
    this.initial,
  });

  final Json checks;
  final AbilityCheckPreview preview;
  final SettleSpell? command;
  final bool busy;
  final Json? hunter;
  final String? initial;

  @override
  State<NativeAbilityCheckForm> createState() => _NativeAbilityCheckFormState();
}

class _NativeAbilityCheckFormState extends State<NativeAbilityCheckForm> {
  late String entry;
  String mode = 'normal', bonus = '', reason = '', task = '';
  String dragonName = '', enemyTarget = '', toolAttribute = 'dex';
  bool toolUsable = false;
  int modifierFieldVersion = 0;
  String? enemyId;
  bool hunting = false,
      sight = false,
      afraid = false,
      balance = false,
      dragon = false;
  int generation = 0;
  Timer? timer;
  Json? forecast;
  String? error;
  bool loading = false;
  bool submitting = false;
  bool submitFailed = false;

  bool get inline => widget.command != null;
  bool get locked => widget.busy || submitting || options['blocked'] == true;
  Json get options => jsonMap(widget.checks['abilityCheck']);
  Json get skills => jsonMap(widget.checks['skills']);
  Json get hunt => widget.hunter ?? jsonMap(options['hunter']);
  List<Json> get enemies => records(options['enemies']);
  List<Json> get tools =>
      records(jsonMap(widget.checks['toolCheck'])['options']);
  String? get toolKey => entry.startsWith('tool:') ? entry.substring(5) : null;
  Json? get tool => tools.where((row) => row['itemKey'] == toolKey).firstOrNull;
  String? get skill => skills.containsKey(entry) ? entry : null;
  String get attribute => toolKey != null
      ? toolAttribute
      : jsonList(skills[entry]).firstOrNull as String? ?? entry;
  String l(String zh, String en) => context.l(zh, en);
  bool get canHunt =>
      attribute == 'wis' && const ['survival', 'perception'].contains(skill);
  bool get canUseSight =>
      attribute == 'wis' &&
      skill == 'perception' &&
      options['visualSurge'] == true;
  bool get canChooseEnemy =>
      toolKey == null &&
      enemies.isNotEmpty &&
      (attribute == 'int' || (attribute == 'wis' && skill == 'survival'));
  int get balanceUses => integer(options['restoreBalance']);
  Json? get enemy => enemies.where((row) => row['id'] == enemyId).firstOrNull;

  @override
  void initState() {
    super.initState();
    final initial = widget.initial;
    entry = widget.hunter != null
        ? 'perception'
        : initial != null &&
              (abilities.containsKey(initial) || skills.containsKey(initial))
        ? initial
        : skills.containsKey('perception')
        ? 'perception'
        : 'str';
    _schedulePreview();
  }

  @override
  void didUpdateWidget(NativeAbilityCheckForm oldWidget) {
    super.didUpdateWidget(oldWidget);
    final previous = jsonMap(oldWidget.checks['abilityCheck']);
    if (previous['revision'] == options['revision'] &&
        previous['blocked'] == options['blocked'] &&
        oldWidget.busy == widget.busy)
      return;

    if (toolKey != null && tool == null) {
      entry = toolAttribute;
      toolUsable = false;
    }
    if (enemy == null) enemyId = null;
    if (!canUseSight) sight = false;
    final oldMark = jsonMap(previous['hunter']);
    if (hunt['castId'] != oldMark['castId']) hunting = false;
    if (options['frightened'] != true) afraid = false;
    if (options['dragonAncestor'] != true) dragon = false;
    if (balanceUses == 0) balance = false;
    _schedulePreview();
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  Json? _selection() {
    final extra = bonus.isEmpty ? 0 : int.tryParse(bonus);
    if (options['blocked'] == true ||
        extra == null ||
        extra.abs() > 1000 ||
        (!inline && extra != 0 && reason.isEmpty) ||
        (toolKey != null && (tool == null || !toolUsable)) ||
        (enemyId != null && enemy == null) ||
        (widget.hunter != null && !hunting))
      return null;
    return {
      'attribute': attribute,
      if (skill != null) 'skill': skill,
      if (toolKey case final key?) 'tool': {'itemKey': key, 'usable': true},
      'mode': mode,
      'fearSourceVisible': afraid,
      'sightBased': sight,
      if (balance) 'restoreBalance': {'visible': true},
      if (hunting) 'markSearch': {...hunt, 'findingTarget': true},
      if (dragon)
        'dragonInteraction': {
          'target': tableTargetName(dragonName, context.language),
          'dragon': true,
        },
      if (enemy case final selected?)
        'favoredEnemy': {
          'target': tableTargetName(enemyTarget, context.language),
          'type': selected['type'],
          if (selected['race'] != null) 'race': selected['race'],
          'purpose': attribute == 'int' ? 'recall' : 'track',
          'confirmed': true,
        },
      'extraBonus': extra,
      'extraReason': extra == 0
          ? ''
          : reason.isNotEmpty
          ? reason
          : l('手动加值', 'Manual modifier'),
      'context': task.isNotEmpty
          ? task
          : hunting
          ? l('寻找${hunt['target']}', 'Search for ${hunt['target']}')
          : '',
    };
  }

  void _schedulePreview() {
    timer?.cancel();
    final current = ++generation;
    forecast = null;
    error = null;
    final selection = widget.busy ? null : _selection();
    loading = selection != null;
    if (selection == null) return;
    timer = Timer(const Duration(milliseconds: 140), () async {
      try {
        final result = await widget.preview({
          ...selection,
          if (options['revision'] != null)
            'expectedRevision': options['revision'],
        });
        if (!mounted || current != generation) return;
        setState(() {
          forecast = result;
          loading = false;
        });
      } catch (failure) {
        if (!mounted || current != generation) return;
        setState(() {
          error = '$failure';
          loading = false;
        });
      }
    });
  }

  void _update(VoidCallback change, {bool resetBalance = false}) {
    setState(() {
      change();
      if (resetBalance) balance = false;
      submitFailed = false;
      _schedulePreview();
    });
  }

  void _chooseCheck(String? value) {
    if (value == null || value == entry) return;
    _update(() {
      if (value.startsWith('tool:') && toolKey == null)
        toolAttribute = attribute;
      entry = value;
      toolUsable = false;
      if (!canHunt) hunting = false;
      if (!canUseSight) sight = false;
      if (!canChooseEnemy) enemyId = null;
      if (attribute != 'cha') dragon = false;
    }, resetBalance: true);
  }

  Future<void> _submit() async {
    if (locked || forecast == null) return;
    final selection = _selection();
    if (selection == null) return;
    final run = widget.command;
    if (run == null) {
      Navigator.pop(context, selection);
      return;
    }
    setState(() {
      submitting = true;
      submitFailed = false;
    });
    final saved = await run('roll-ability-check', selection);
    if (!mounted) return;
    setState(() {
      submitting = false;
      submitFailed = !saved;
      if (saved) {
        balance = false;
        bonus = '';
        reason = '';
        modifierFieldVersion++;
      }
      _schedulePreview();
    });
  }

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final names = {
      for (final key in abilities.keys) key: abilityName(key, language),
    };
    final plan = forecast;
    final canBalance =
        balance || (plan != null && plan['originalMode'] != 'normal');
    final submit = actionButton(
      inline ? l('掷检定骰', 'Roll check') : l('掷检定', 'Roll check'),
      locked || plan == null || _selection() == null ? null : _submit,
      primary: true,
    );
    final fields = [
      selector(l('检定项目', 'Check to make'), entry, {
        if (widget.hunter == null) ...names,
        for (final row in skills.entries)
          if (widget.hunter == null ||
              const ['perception', 'survival'].contains(row.key))
            row.key: _skillOption(row.key, row.value, language),
        if (inline)
          for (final row in tools)
            'tool:${row['itemKey']}': l(
              '工具 · ${ruleName(row, language: language)}',
              'Tool · ${ruleName(row, language: language)}',
            ),
      }, _chooseCheck),
      const SizedBox(height: 8),
      selector(
        inline ? l('检定方式', 'Check mode') : l('掷骰方式', 'Roll mode'),
        mode,
        settlementModeLabels(language),
        (value) => _update(() => mode = value ?? 'normal', resetBalance: true),
      ),
      if (toolKey != null) ...[
        const SizedBox(height: 8),
        selector(l('工具检定属性', 'Tool check ability'), toolAttribute, names, (
          value,
        ) {
          if (value == null || value == toolAttribute) return;
          _update(() {
            toolAttribute = value;
            toolUsable = false;
            if (attribute != 'cha') dragon = false;
          }, resetBalance: true);
        }),
        if (tool case final chosen?) ...[
          NativeToolCheckReceipt(
            check: jsonMap(jsonMap(chosen['attributes'])[toolAttribute]),
          ),
          settlementCheck(
            l(
              '已确认这套工具可以使用，属性和用途符合当前场景',
              'I can use this tool, and this ability and task fit the scene',
            ),
            toolUsable,
            (value) => _update(() => toolUsable = value, resetBalance: true),
          ),
        ],
      ],
      if (options['frightened'] == true)
        settlementCheck(
          l('恐慌来源在视线内', 'Fear source is visible'),
          afraid,
          (value) => _update(() => afraid = value, resetBalance: true),
        ),
      if (canHunt && hunt.isNotEmpty)
        settlementCheck(
          l(
            '本次正在寻找猎人印记的目标 · ${hunt['target']}',
            'This check is to find the Hunter’s Mark target · ${hunt['target']}',
          ),
          hunting,
          (value) => _update(() => hunting = value, resetBalance: true),
        ),
      if (canChooseEnemy) ...[
        const SizedBox(height: 8),
        selector(
          l('宿敌检定', 'Favored Enemy check'),
          enemyId ?? '',
          {
            '': l('不使用宿敌优势', 'No Favored Enemy advantage'),
            for (final row in enemies)
              '${row['id']}':
                  '${attribute == 'int' ? l('回忆', 'Recall') : l('追踪', 'Track')} · ${(language.isEnglish ? row['labelEn'] : null) ?? row['label']}',
          },
          (value) => _update(
            () => enemyId = value == '' ? null : value,
            resetBalance: true,
          ),
        ),
        if (enemyId != null) ...[
          const SizedBox(height: 8),
          settlementInput(
            l('本次宿敌目标名称（选填）', 'Favored Enemy target name (optional)'),
            (value) =>
                _update(() => enemyTarget = value.trim(), resetBalance: true),
            initial: enemyTarget,
          ),
        ],
      ],
      if (canUseSight)
        settlementCheck(
          l(
            '本次察觉依赖视觉 · 狂野浪涌提供优势',
            'This Perception check uses sight · Wild Surge grants advantage',
          ),
          sight,
          (value) => _update(() => sight = value, resetBalance: true),
        ),
      if (attribute == 'cha' && options['dragonAncestor'] == true) ...[
        settlementCheck(
          l('本次魅力检定正在与龙互动', 'This Charisma check interacts with a dragon'),
          dragon,
          (value) => _update(() => dragon = value),
        ),
        if (dragon)
          settlementInput(
            l('互动的龙名称（选填）', 'Dragon name (optional)'),
            (value) => _update(() => dragonName = value.trim()),
            initial: dragonName,
          ),
      ],
      if (balanceUses > 0 && canBalance)
        settlementCheck(
          l(
            '恢复平衡 · 能看见自己 · 消耗反应与 1 次（剩余 $balanceUses 次）',
            'Restore Balance · I can see myself · Uses a reaction and 1 use ($balanceUses left)',
          ),
          balance,
          (value) => _update(() => balance = value),
        ),
      const SizedBox(height: 8),
      if (inline)
        ExpansionTile(
          tilePadding: EdgeInsets.zero,
          expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
          maintainState: true,
          title: Text(
            '${l('更多检定选项', 'More check options')}${_modifierSummary()}',
          ),
          children: _extraFields(),
        )
      else
        ..._extraFields(),
      if (options['tidesArmed'] == true)
        note(l('混沌之潮已准备，将参与本次检定。', 'Tides of Chaos is ready for this check.')),
      if (loading) const LinearProgressIndicator(),
      if (error case final String message) note(message, color: danger),
      if (plan != null) _forecast(plan),
    ];
    final content = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: fields,
    );
    final title = widget.hunter == null
        ? l('属性与技能检定', 'Ability & skill checks')
        : l(
            '${hunt['target']} · 寻找标记目标',
            '${hunt['target']} · Find marked target',
          );
    if (!inline) {
      return AlertDialog(
        title: Text(title),
        content: SizedBox(
          width: 510,
          child: SingleChildScrollView(child: content),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(l('取消', 'Cancel')),
          ),
          submit,
        ],
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        PanelTitle(Icons.casino_outlined, title),
        const SizedBox(height: 8),
        AbsorbPointer(
          absorbing: locked,
          child: ExcludeFocus(excluding: locked, child: content),
        ),
        const SizedBox(height: 8),
        Align(alignment: Alignment.centerRight, child: submit),
        if (submitFailed)
          note(
            l(
              '检定未保存，请检查当前状态后重试。',
              'Check not saved; verify the current state and retry.',
            ),
            color: danger,
          ),
      ],
    );
  }

  String _skillOption(String id, Object? value, DesktopLanguage language) {
    final row = jsonList(value);
    final label = language.isEnglish
        ? row.elementAtOrNull(2)
        : row.elementAtOrNull(1);
    final ability = abilityName('${row.firstOrNull}', language);
    return l('${label ?? id}（$ability）', '${label ?? id} ($ability)');
  }

  String _modifierSummary() {
    final amount = int.tryParse(bonus);
    return amount != null && amount != 0 ? ' · ${signed(amount)}' : '';
  }

  List<Widget> _extraFields() => [
    settlementInput(
      inline
          ? l('额外检定加值', 'Extra check modifier')
          : l('其他调整', 'Other modifier'),
      (value) => _update(() => bonus = value.trim()),
      key: ValueKey(('check-modifier', modifierFieldVersion)),
      initial: bonus,
      numeric: true,
      signed: true,
      limit: 5,
    ),
    if ((int.tryParse(bonus) ?? 0) != 0)
      settlementInput(
        l('调整来源', 'Modifier source'),
        (value) => _update(() => reason = value.trim()),
        key: ValueKey(('check-modifier-source', modifierFieldVersion)),
        initial: reason,
        limit: 200,
      ),
    settlementInput(
      l('检定事项（选填）', 'Check context (optional)'),
      (value) => task = value.trim(),
      limit: 200,
    ),
  ];

  Widget _forecast(Json plan) {
    final dice = switch (plan['mode']) {
      'advantage' => l('2d20 取高', '2d20 keep highest'),
      'disadvantage' => l('2d20 取低', '2d20 keep lowest'),
      _ => '1d20',
    };
    final floor = integer(plan['floor'], 1);
    final dragonEvidence = jsonMap(plan['dragonInteraction']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note(
          '${l('本次投掷', 'Roll preview')} · $dice ${signed(integer(plan['bonus']))}'
          '${floor > 1 ? l(' · d20 最低视为 $floor', ' · d20 minimum $floor') : ''}',
          color: arcane,
        ),
        if (dragonEvidence.isNotEmpty)
          note(
            '${l('龙族先祖 · 熟练贡献', 'Dragon Ancestor · Proficiency contribution')} ${signed(integer(dragonEvidence['bonus']))}'
            '${dragonEvidence['alreadyDoubled'] == true ? l(' · 已有专精', ' · Already has Expertise') : ''}',
          ),
        if (plan['favoredEnemy'] != null ||
            plan['markEvidence'] != null ||
            plan['surgeEyeId'] != null)
          note(
            plan['originalMode'] == 'normal' || balance
                ? l(
                    '已有的优势与劣势已计入最终掷骰方式。',
                    'The effective roll includes existing advantage and disadvantage.',
                  )
                : l('已计入本次确认的优势来源。', 'The confirmed advantage is included.'),
          ),
      ],
    );
  }
}
