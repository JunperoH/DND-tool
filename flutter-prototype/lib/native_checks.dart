import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ability_check.dart';
import 'native_genius.dart';
import 'native_saving_throws.dart';
import 'native_spell_settlement.dart';
import 'native_tool_checks.dart';
import 'native_ui.dart';
import 'theme.dart';

const _quickSkills = {
  'perception': ('察觉', 'Perception'),
  'stealth': ('隐匿', 'Stealth'),
  'investigation': ('调查', 'Investigation'),
  'insight': ('洞悉', 'Insight'),
  'persuasion': ('游说', 'Persuasion'),
  'athletics': ('运动', 'Athletics'),
};

class NativeChecks extends StatefulWidget {
  const NativeChecks({
    super.key,
    required this.view,
    required this.command,
    required this.busy,
    this.preview,
    this.quickSkills = false,
    this.inline = false,
    this.initialSkill,
    this.openSaves,
  });
  final Json view;
  final SettleSpell command;
  final bool busy;
  final AbilityCheckPreview? preview;
  final bool quickSkills, inline;
  final String? initialSkill;
  final VoidCallback? openSaves;

  @override
  State<NativeChecks> createState() => _NativeChecksState();
}

class _NativeChecksState extends State<NativeChecks> {
  late String? selectedSkill = widget.initialSkill;
  int selectionVersion = 0;

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final l = language.text;
    final NativeChecks(:view, :command, :busy, :preview, :inline, :openSaves) =
        widget;
    final checks = jsonMap(view['checks']);
    final skills = jsonMap(checks['skills']);
    final results = records(checks['records']).reversed.toList();
    final toolPlan = jsonMap(checks['toolCheck']);
    final abilityPlan = jsonMap(checks['abilityCheck']);
    final savePlan = jsonMap(view['savingThrows']);
    final geniusPlan = jsonMap(jsonMap(view['classActions'])['genius']);
    final history = jsonList(view['history']).map(jsonMap);
    final saved = history
        .where((row) => row['purpose'] == 'save' && row['target'] == null)
        .take(4);
    final canCheck = !busy && preview != null && abilityPlan['blocked'] != true;
    void open([String? initial]) {
      if (inline) {
        setState(() {
          selectedSkill = initial;
          selectionVersion++;
        });
        return;
      }
      openAbilityCheck(
        context,
        checks: checks,
        preview: preview!,
        command: command,
        initial: initial,
      );
    }

    final checkResults = [
      for (final check in inline ? results : results.take(4))
        NativeCheckResult(
          key: ValueKey(check['id']),
          check: check,
          inDock: inline,
          guidance:
              checks['magicalGuidance'] == true &&
              abilityPlan['blocked'] != true,
          guidancePoints: integer(checks['guidancePoints']),
          geniusPlan: geniusPlan,
          busy: busy,
          command: command,
        ),
    ];
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (!inline)
            PanelTitle(
              Icons.casino_outlined,
              l('检定与角色豁免', 'Checks & saving throws'),
            ),
          if (widget.quickSkills && skills.isNotEmpty) ...[
            if (inline) note(l('常用检定快选', 'Quick skill presets')),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                for (final skill in _quickSkills.entries)
                  if (skills.containsKey(skill.key))
                    actionButton(
                      l(skill.value.$1, skill.value.$2),
                      canCheck ? () => open(skill.key) : null,
                    ),
              ],
            ),
            const Divider(),
          ],
          if (inline && preview != null && skills.isNotEmpty)
            NativeAbilityCheckForm(
              key: ValueKey(selectionVersion),
              checks: checks,
              initial: selectedSkill,
              preview: preview,
              command: command,
              busy: busy,
            ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              if (!inline)
                actionButton(
                  l('属性与技能检定', 'Ability & skill checks'),
                  canCheck ? open : null,
                ),
              if (savingThrowOptions(savePlan).isNotEmpty)
                actionButton(
                  language.text('角色豁免', 'Saving throws'),
                  busy
                      ? null
                      : openSaves ??
                            () => openAdvancedSavingThrow(
                              context,
                              plan: savePlan,
                              command: command,
                            ),
                ),
              if (!inline && records(toolPlan['options']).isNotEmpty)
                NativeToolCheck(plan: toolPlan, command: command, busy: busy),
            ],
          ),
          if (abilityPlan['blocked'] == true)
            note(
              language.text(
                '当前角色状态无法进行属性或技能检定。',
                'The character currently cannot make ability or skill checks.',
              ),
            ),
          for (final save in saved)
            NativeSavingThrowResult(
              save: save,
              view: view,
              command: command,
              busy: busy,
            ),
          if (!inline)
            ...checkResults
          else if (results.firstOrNull case final latest?)
            ExpansionTile(
              key: const ValueKey('ability-check-records'),
              maintainState: true,
              tilePadding: EdgeInsets.zero,
              expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
              title: Text(l('检定记录', 'Check records')),
              subtitle: Semantics(
                liveRegion: true,
                child: Text(
                  '${ruleName(latest, language: language)} ${_currentResult(latest)['total'] ?? '—'}',
                ),
              ),
              children: [
                ...checkResults.take(3),
                if (checkResults.length > 3)
                  ExpansionTile(
                    key: const ValueKey('older-ability-check-records'),
                    maintainState: true,
                    tilePadding: EdgeInsets.zero,
                    expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
                    title: Text(
                      '${l('更多检定记录', 'More check records')} · ${checkResults.length - 3}',
                    ),
                    children: checkResults.skip(3).toList(),
                  ),
              ],
            ),
        ],
      ),
    );
  }
}

Json _currentResult(Json check) =>
    jsonMap(check['geniusResult'] ?? check['guidance'] ?? check['original']);

class NativeMagicalGuidance extends StatelessWidget {
  const NativeMagicalGuidance({
    super.key,
    required this.checks,
    required this.preview,
    required this.command,
    required this.busy,
    this.openChecks,
    this.geniusPlan = const {},
  });

  final Json checks, geniusPlan;
  final AbilityCheckPreview preview;
  final SettleSpell command;
  final bool busy;
  final VoidCallback? openChecks;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final plan = jsonMap(checks['abilityCheck']);
    final points = integer(checks['guidancePoints']);
    final checksByTime = records(checks['records']);
    final current = openChecks != null
        ? checksByTime.lastOrNull
        : checksByTime.reversed
              .where(
                (row) =>
                    row['subject'] != 'target' &&
                    (row['opportunity'] == true || row['guidance'] != null),
              )
              .firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Tag(l('术法点 $points', 'Sorcery points $points'), color: arcane),
        note(
          l(
            '属性或技能检定失败后，可花费 1 术法点重掷其中一颗 d20，无需额外动作或反应。',
            'Spend 1 sorcery point to reroll one d20 of a failed check. This costs no extra action or reaction.',
          ),
        ),
        actionButton(
          l('进行属性或技能检定', 'Make an ability or skill check'),
          busy
              ? null
              : openChecks ??
                    (plan['blocked'] == true
                        ? null
                        : () => openAbilityCheck(
                            context,
                            checks: checks,
                            preview: preview,
                            command: command,
                          )),
        ),
        if (current != null)
          NativeCheckResult(
            check: current,
            guidance:
                checks['magicalGuidance'] == true && plan['blocked'] != true,
            guidancePoints: points,
            command: command,
            canClose: openChecks != null,
            inDock: openChecks != null,
            geniusPlan: geniusPlan,
            busy: busy,
          ),
      ],
    );
  }
}

class NativeCheckResult extends StatelessWidget {
  const NativeCheckResult({
    super.key,
    required this.check,
    required this.command,
    required this.busy,
    this.guidance = false,
    this.guidancePoints = 0,
    this.canClose = true,
    this.inDock = false,
    this.geniusPlan = const {},
  });

  final Json check;
  final SettleSpell command;
  final bool busy, guidance;
  final int guidancePoints;
  final bool canClose, inDock;
  final Json geniusPlan;

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final l = language.text;
    final result = _currentResult(check);
    final outcome = check['outcome'];
    final purpose = check['context'];
    final label =
        check['subject'] != 'target' && purpose is String && purpose.isNotEmpty
        ? purpose
        : ruleName({
            'name':
                check['name'] ??
                '${abilityName('${check['attribute']}', language)}${l('检定', ' check')}',
            'nameEn': check['nameEn'],
          }, language: language);
    final mode =
        settlementModeLabels(language)[check['mode']] ?? l('正常', 'Normal');
    final dc = check['dc'];
    final mark = jsonMap(check['markEvidence']);
    final enemy = jsonMap(check['favoredEnemy']);
    final dragon = jsonMap(check['dragonInteraction']);
    final genius = jsonMap(check['genius']);
    final canGuide =
        outcome == 'failed' &&
        guidance &&
        check['opportunity'] == true &&
        check['guidance'] == null &&
        check['subject'] != 'target';
    final geniusWindow = records(geniusPlan['checks'])
        .where(
          (row) =>
              row['id'] == check['id'] &&
              jsonMap(row['current'])['id'] == result['id'],
        )
        .firstOrNull;
    final record = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note(
          '$label · $mode · d20 ${jsonList(result['dice']).join(' / ')} · ${l('总计', 'Total')} ${result['total']}${dc == null ? '' : ' / DC $dc'}',
          color: arcane,
        ),
        if (inDock) ...[
          note(
            '${l('本次已记录加值', 'Recorded check modifier')} · ${signed(integer(check['bonus']))}'
            '${integer(check['floor'], 1) > 1 ? l(' · d20 最低视为 ${check['floor']}', ' · d20 minimum ${check['floor']}') : ''}',
          ),
          if (jsonMap(check['original']) case final original
              when original.isNotEmpty)
            note(
              '${l('原结果', 'Original')} · ${jsonList(original['dice']).join(' / ')} · ${original['total']}',
            ),
        ],
        if (check['tool'] != null) NativeToolCheckReceipt(check: check),
        if (mark.isNotEmpty)
          note(
            '${ruleName(mark, language: language)} · ${mark['target']} · ${switch (mark['effect']) {
              'advantage' => l('优势来源', 'Advantage source'),
              'disadvantage' => l('劣势来源', 'Disadvantage source'),
              _ => l('此属性不受影响', 'This ability is unaffected'),
            }}',
          ),
        if (enemy.isNotEmpty)
          note(
            '${l('宿敌', 'Favored Enemy')} · ${jsonMap(enemy['target'])['target']} · ${enemy['purpose'] == 'track' ? l('追踪', 'Track') : l('回忆信息', 'Recall information')}',
          ),
        if (dragon.isNotEmpty)
          note(
            '${l('龙族先祖', 'Dragon Ancestor')} · ${dragon['target']} · ${signed(integer(dragon['bonus']))}',
          ),
        if (check['restoreBalanceId'] != null)
          note(
            l(
              '恢复平衡已应用，反应与次数已消耗。',
              'Restore Balance applied and spent a reaction and one use.',
            ),
          ),
        if (check['surgeEyeId'] != null)
          note(
            l(
              '狂野浪涌 · 视觉察觉优势已计入最终掷骰。',
              'Wild Surge · Sight-based Perception advantage is included.',
            ),
          ),
        if (check['extraReason'] case final String reason
            when reason.isNotEmpty)
          note('${l('其他调整来源', 'Extra modifier source')} · $reason'),
        if (genius.isNotEmpty)
          note(
            '${l('灵光一闪', 'Flash of Genius')} · ${signed(integer(genius['bonus']))}',
          ),
        if (check['guidance'] != null)
          note(
            l(
              '魔法指引已消耗 1 术法点，使用重掷后的结果。',
              'Magical Guidance spent one sorcery point. Use the new result.',
            ),
          ),
        if (inDock && outcome == 'pending') note(l('待裁定', 'Awaiting ruling')),
        if (inDock && canGuide)
          _InlineMagicalGuidance(
            key: ValueKey((check['id'], result['id'])),
            check: check,
            result: result,
            points: guidancePoints,
            busy: busy,
            command: command,
          ),
        if (outcome == 'passed' || outcome == 'failed')
          note(
            outcome == 'passed'
                ? l('检定成功', 'Check passed')
                : l('检定失败', 'Check failed'),
          ),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (outcome == 'pending' && dc == null)
              for (final status in {
                'passed': l('检定成功', 'Check passed'),
                'failed': l('检定失败', 'Check failed'),
              }.entries)
                actionButton(
                  status.value,
                  busy
                      ? null
                      : () => command('ability-check-outcome', {
                          'checkId': check['id'],
                          'resultId': result['id'],
                          'outcome': status.key,
                          'adjudicated': true,
                        }),
                ),
            if (!inDock && canGuide)
              actionButton(
                l('魔法指引 · 重掷', 'Magical Guidance · Reroll'),
                busy || guidancePoints < 1
                    ? null
                    : () => _guide(context, result),
              ),
            if (geniusWindow != null)
              actionButton(
                l('灵光一闪 · 追加检定加值', 'Flash of Genius · Add to check'),
                busy || geniusPlan['canUse'] != true
                    ? null
                    : () => applyGeniusAfter(
                        context,
                        command,
                        {
                          'kind': 'check',
                          'checkId': check['id'],
                          'resultId': result['id'],
                        },
                        integer(result['total']),
                        integer(geniusPlan['bonus']),
                        target: geniusWindow['target'] as String?,
                      ),
              ),
            if (canClose)
              actionButton(
                l('关闭检定', 'Close check'),
                busy
                    ? null
                    : () => command('close-ability-check', {
                        'checkId': check['id'],
                        'resolvedOrCancelled': true,
                      }),
              ),
          ],
        ),
      ],
    );
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: inDock
          ? V4Panel(
              borderColor: success,
              padding: const EdgeInsets.all(10),
              child: record,
            )
          : record,
    );
  }

  Future<void> _guide(BuildContext context, Json result) async {
    final l = context.l;
    var die = 0, confirmed = false;
    final choice = await settlementDialog(
      context,
      title: l('魔法指引', 'Magical Guidance'),
      submit: l('消耗 1 术法点并重掷', 'Spend 1 sorcery point and reroll'),
      fields: (refresh) => [
        note(
          l(
            '当前剩余 $guidancePoints 术法点。选择一颗 d20，并使用重掷后的结果。',
            '$guidancePoints sorcery points remain. Choose one d20 and use the new result.',
          ),
        ),
        selector(
          l('要重掷的骰子', 'Die to reroll'),
          die,
          {
            for (final (index, value) in jsonList(result['dice']).indexed)
              index: l(
                '第 ${index + 1} 颗 · $value',
                'Die ${index + 1} · $value',
              ),
          },
          (value) {
            die = value ?? 0;
            refresh();
          },
        ),
        settlementCheck(
          l(
            '本次检定失败，仍在处理原结果',
            'This check failed and I am still resolving the original result',
          ),
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      selection: () => confirmed
          ? {
              'checkId': check['id'],
              'resultId': result['id'],
              'dieIndex': die,
              'stillResolving': true,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('magical-guidance', choice);
  }
}

class _InlineMagicalGuidance extends StatefulWidget {
  const _InlineMagicalGuidance({
    super.key,
    required this.check,
    required this.result,
    required this.points,
    required this.busy,
    required this.command,
  });

  final Json check, result;
  final int points;
  final bool busy;
  final SettleSpell command;

  @override
  State<_InlineMagicalGuidance> createState() => _InlineMagicalGuidanceState();
}

class _InlineMagicalGuidanceState extends State<_InlineMagicalGuidance> {
  int selected = 0;
  bool confirmed = false, submitting = false, failed = false;

  Future<void> _reroll() async {
    if (widget.busy || submitting || !confirmed || widget.points < 1) return;
    setState(() {
      submitting = true;
      failed = false;
    });
    final saved = await widget.command('magical-guidance', {
      'checkId': widget.check['id'],
      'resultId': widget.result['id'],
      'dieIndex': selected,
      'stillResolving': true,
    });
    if (!mounted) return;
    setState(() {
      submitting = false;
      failed = !saved;
      if (saved) confirmed = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final dice = jsonList(widget.result['dice']);
    final disabled = widget.busy || submitting || widget.points < 1;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Divider(),
        note(
          l(
            '魔法指引 · 1 术法点（剩余 ${widget.points}）',
            'Magical Guidance · 1 sorcery point (${widget.points} left)',
          ),
          color: arcane,
        ),
        if (dice.length > 1)
          selector<int>(
            l('选择重掷的 d20', 'Choose d20 to reroll'),
            selected,
            {
              for (final (index, value) in dice.indexed)
                index: '${index + 1} · $value',
            },
            disabled ? null : (value) => setState(() => selected = value ?? 0),
          ),
        settlementCheck(
          l(
            '仍在结算这次失败检定，并采用新结果',
            'Still resolving this failed check; use the new result',
          ),
          confirmed,
          disabled ? null : (value) => setState(() => confirmed = value),
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: actionButton(
            l('消耗 1 点 · 重掷', 'Spend 1 point · reroll'),
            disabled || !confirmed || dice.isEmpty ? null : _reroll,
            primary: true,
          ),
        ),
        if (failed)
          note(
            l(
              '重掷未保存，请检查检定状态和术法点。',
              'Reroll not saved. Check the result and sorcery points.',
            ),
            color: danger,
          ),
      ],
    );
  }
}
