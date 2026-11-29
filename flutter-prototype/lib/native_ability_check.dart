import 'dart:async';

import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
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
    builder: (_) => _AbilityCheckDialog(
      skills: jsonMap(checks['skills']),
      contextData: jsonMap(checks['abilityCheck']),
      preview: preview,
      hunter: hunter,
      initial: initial,
    ),
  );
  if (result != null && context.mounted)
    await command('roll-ability-check', result);
}

class _AbilityCheckDialog extends StatefulWidget {
  const _AbilityCheckDialog({
    required this.skills,
    required this.contextData,
    required this.preview,
    this.hunter,
    this.initial,
  });

  final Json skills, contextData;
  final Json? hunter;
  final String? initial;
  final AbilityCheckPreview preview;

  @override
  State<_AbilityCheckDialog> createState() => _AbilityCheckDialogState();
}

class _AbilityCheckDialogState extends State<_AbilityCheckDialog> {
  late String entry;
  String mode = 'normal', bonus = '', reason = '', task = '';
  String dragonName = '', enemyTarget = '';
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

  Json get options => widget.contextData;
  Json get hunt => widget.hunter ?? jsonMap(options['hunter']);
  List<Json> get enemies => records(options['enemies']);
  String? get skill => widget.skills.containsKey(entry) ? entry : null;
  String get attribute =>
      jsonList(widget.skills[entry]).firstOrNull as String? ?? entry;
  bool get canHunt =>
      attribute == 'wis' && const ['survival', 'perception'].contains(skill);
  bool get canUseSight =>
      attribute == 'wis' &&
      skill == 'perception' &&
      options['visualSurge'] == true;
  bool get canChooseEnemy =>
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
              (abilities.containsKey(initial) ||
                  widget.skills.containsKey(initial))
        ? initial
        : widget.skills.containsKey('perception')
        ? 'perception'
        : 'str';
    _schedulePreview();
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  Json? _selection() {
    final extra = bonus.isEmpty ? 0 : int.tryParse(bonus);
    if (extra == null ||
        extra.abs() > 1000 ||
        (extra != 0 && reason.isEmpty) ||
        (dragon && dragonName.isEmpty) ||
        (enemyId != null && (enemy == null || enemyTarget.isEmpty)) ||
        (widget.hunter != null && !hunting))
      return null;
    return {
      'attribute': attribute,
      if (skill != null) 'skill': skill,
      'mode': mode,
      'fearSourceVisible': afraid,
      'sightBased': sight,
      if (balance) 'restoreBalance': {'visible': true},
      if (hunting) 'markSearch': {...hunt, 'findingTarget': true},
      if (dragon) 'dragonInteraction': {'target': dragonName, 'dragon': true},
      if (enemy case final selected?)
        'favoredEnemy': {
          'target': enemyTarget,
          'type': selected['type'],
          if (selected['race'] != null) 'race': selected['race'],
          'purpose': attribute == 'int' ? 'recall' : 'track',
          'confirmed': true,
        },
      'extraBonus': extra,
      'extraReason': extra == 0 ? '' : reason,
      'context': task.isNotEmpty
          ? task
          : hunting
          ? '寻找${hunt['target']}'
          : '',
    };
  }

  void _schedulePreview() {
    timer?.cancel();
    final current = ++generation;
    forecast = null;
    error = null;
    final selection = _selection();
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
      _schedulePreview();
    });
  }

  @override
  Widget build(BuildContext context) {
    final chosen = _selection();
    final plan = forecast;
    final canBalance =
        balance || (plan != null && plan['originalMode'] != 'normal');
    return AlertDialog(
      title: Text(
        widget.hunter == null ? '属性与技能检定' : '${hunt['target']} · 寻找标记目标',
      ),
      content: SizedBox(
        width: 510,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              selector(
                '检定项目',
                entry,
                {
                  if (widget.hunter == null) ...abilities,
                  for (final row in widget.skills.entries)
                    if (widget.hunter == null ||
                        const ['perception', 'survival'].contains(row.key))
                      row.key:
                          '${jsonList(row.value)[1]}（${abilities[jsonList(row.value).first]}）',
                },
                (value) {
                  if (value == null) return;
                  _update(() {
                    entry = value;
                    if (!canHunt) hunting = false;
                    if (!canUseSight) sight = false;
                    if (!canChooseEnemy) enemyId = null;
                    if (attribute != 'cha') dragon = false;
                  }, resetBalance: true);
                },
              ),
              const SizedBox(height: 8),
              selector('掷骰方式', mode, settlementModes, (value) {
                _update(() => mode = value ?? 'normal', resetBalance: true);
              }),
              if (options['frightened'] == true)
                settlementCheck(
                  '恐慌来源在视线内',
                  afraid,
                  (value) => _update(() => afraid = value, resetBalance: true),
                ),
              if (canHunt && hunt.isNotEmpty)
                settlementCheck(
                  '本次正在寻找猎人印记的目标 · ${hunt['target']}',
                  hunting,
                  (value) => _update(() => hunting = value, resetBalance: true),
                ),
              if (canChooseEnemy) ...[
                const SizedBox(height: 8),
                selector(
                  '宿敌检定',
                  enemyId ?? '',
                  {
                    '': '不使用宿敌优势',
                    for (final row in enemies)
                      '${row['id']}':
                          '${attribute == 'int' ? '回忆' : '追踪'} · ${row['label']}',
                  },
                  (value) => _update(
                    () => enemyId = value == '' ? null : value,
                    resetBalance: true,
                  ),
                ),
                if (enemyId != null) ...[
                  const SizedBox(height: 8),
                  settlementInput(
                    '本次宿敌目标',
                    (value) => _update(
                      () => enemyTarget = value.trim(),
                      resetBalance: true,
                    ),
                    initial: enemyTarget,
                  ),
                ],
              ],
              if (canUseSight)
                settlementCheck(
                  '本次察觉依赖视觉 · 狂野浪涌提供优势',
                  sight,
                  (value) => _update(() => sight = value, resetBalance: true),
                ),
              if (attribute == 'cha' && options['dragonAncestor'] == true) ...[
                settlementCheck(
                  '本次魅力检定正在与龙互动',
                  dragon,
                  (value) => _update(() => dragon = value),
                ),
                if (dragon)
                  settlementInput(
                    '互动的龙',
                    (value) => _update(() => dragonName = value.trim()),
                    initial: dragonName,
                  ),
              ],
              if (balanceUses > 0 && canBalance)
                settlementCheck(
                  '恢复平衡 · 能看见自己 · 消耗反应与 1 次（剩余 $balanceUses 次）',
                  balance,
                  (value) => _update(() => balance = value),
                ),
              const SizedBox(height: 8),
              settlementInput(
                '其他调整',
                (value) => _update(() => bonus = value.trim()),
                numeric: true,
                signed: true,
                limit: 5,
              ),
              if ((int.tryParse(bonus) ?? 0) != 0)
                settlementInput(
                  '调整来源',
                  (value) => _update(() => reason = value.trim()),
                  initial: reason,
                  limit: 200,
                ),
              settlementInput(
                '检定事项（选填）',
                (value) => task = value.trim(),
                limit: 200,
              ),
              if (options['tidesArmed'] == true) note('混沌之潮已准备，将参与本次检定。'),
              if (loading) const LinearProgressIndicator(),
              if (error case final String message) note(message, color: danger),
              if (plan != null) _forecast(plan),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('取消'),
        ),
        actionButton(
          '掷检定',
          chosen == null || plan == null
              ? null
              : () => Navigator.pop(context, _selection()),
          primary: true,
        ),
      ],
    );
  }

  Widget _forecast(Json plan) {
    final dice = switch (plan['mode']) {
      'advantage' => '2d20 取高',
      'disadvantage' => '2d20 取低',
      _ => '1d20',
    };
    final floor = integer(plan['floor'], 1);
    final dragonEvidence = jsonMap(plan['dragonInteraction']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note(
          '本次投掷 · $dice ${signed(integer(plan['bonus']))}'
          '${floor > 1 ? ' · d20 最低视为 $floor' : ''}',
          color: arcane,
        ),
        if (dragonEvidence.isNotEmpty)
          note(
            '龙族先祖 · 熟练贡献 ${signed(integer(dragonEvidence['bonus']))}'
            '${dragonEvidence['alreadyDoubled'] == true ? ' · 已有专精' : ''}',
          ),
        if (plan['favoredEnemy'] != null ||
            plan['markEvidence'] != null ||
            plan['surgeEyeId'] != null)
          note(
            plan['originalMode'] == 'normal' || balance
                ? '已有的优势与劣势已计入最终掷骰方式。'
                : '已计入本次确认的优势来源。',
          ),
      ],
    );
  }
}
