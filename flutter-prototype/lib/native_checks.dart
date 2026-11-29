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

class NativeChecks extends StatelessWidget {
  const NativeChecks({
    super.key,
    required this.view,
    required this.command,
    required this.busy,
    this.preview,
    this.quickSkills = false,
    this.openSaves,
  });
  final Json view;
  final SettleSpell command;
  final bool busy;
  final AbilityCheckPreview? preview;
  final bool quickSkills;
  final VoidCallback? openSaves;

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final checks = jsonMap(view['checks']);
    final results = records(checks['records']).reversed.take(4);
    final toolPlan = jsonMap(checks['toolCheck']);
    final abilityPlan = jsonMap(checks['abilityCheck']);
    final savePlan = jsonMap(view['savingThrows']);
    final geniusPlan = jsonMap(jsonMap(view['classActions'])['genius']);
    final history = jsonList(view['history']).map(jsonMap);
    final saved = history
        .where((row) => row['purpose'] == 'save' && row['target'] == null)
        .take(4);
    final canCheck = !busy && preview != null && abilityPlan['blocked'] != true;
    void open([String? initial]) => openAbilityCheck(
      context,
      checks: checks,
      preview: preview!,
      command: command,
      initial: initial,
    );
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          PanelTitle(
            Icons.casino_outlined,
            language.text('检定与角色豁免', 'Checks & saving throws'),
          ),
          if (quickSkills && jsonMap(checks['skills']).isNotEmpty) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                for (final skill in _quickSkills.entries)
                  if (jsonMap(checks['skills']).containsKey(skill.key))
                    actionButton(
                      language.text(skill.value.$1, skill.value.$2),
                      canCheck ? () => open(skill.key) : null,
                    ),
              ],
            ),
            const Divider(),
          ],
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              actionButton(
                language.text('属性与技能检定', 'Ability & skill checks'),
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
              if (records(toolPlan['options']).isNotEmpty)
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
          for (final check in results)
            NativeCheckResult(
              check: check,
              guidance:
                  checks['magicalGuidance'] == true &&
                  abilityPlan['blocked'] != true,
              guidancePoints: integer(checks['guidancePoints']),
              geniusPlan: geniusPlan,
              busy: busy,
              command: command,
            ),
        ],
      ),
    );
  }
}

class NativeMagicalGuidance extends StatelessWidget {
  const NativeMagicalGuidance({
    super.key,
    required this.checks,
    required this.preview,
    required this.command,
    required this.busy,
  });

  final Json checks;
  final AbilityCheckPreview preview;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final plan = jsonMap(checks['abilityCheck']);
    final points = integer(checks['guidancePoints']);
    final current = records(checks['records']).reversed
        .where(
          (row) =>
              row['subject'] != 'target' &&
              (row['opportunity'] == true || row['guidance'] != null),
        )
        .firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Tag('术法点 $points', color: arcane),
        note('自己的属性或技能检定失败后，可花费 1 术法点重掷其中一颗 d20。'),
        if (current != null)
          NativeCheckResult(
            check: current,
            guidance: checks['magicalGuidance'] == true,
            guidancePoints: points,
            command: command,
            canClose: false,
            busy: busy,
          ),
        actionButton(
          '开始属性与技能检定',
          busy || plan['blocked'] == true
              ? null
              : () => openAbilityCheck(
                  context,
                  checks: checks,
                  preview: preview,
                  command: command,
                ),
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
    this.geniusPlan = const {},
  });

  final Json check;
  final SettleSpell command;
  final bool busy, guidance;
  final int guidancePoints;
  final bool canClose;
  final Json geniusPlan;

  @override
  Widget build(BuildContext context) {
    final result = jsonMap(
      check['geniusResult'] ?? check['guidance'] ?? check['original'],
    );
    final outcome = check['outcome'];
    final subject = check['subject'] == 'target' ? check['name'] : null;
    final purpose = check['context'];
    final label =
        subject ??
        (purpose is String && purpose.isNotEmpty
            ? purpose
            : check['name'] ?? '${abilities[check['attribute']]}检定');
    final dc = check['dc'];
    final mark = jsonMap(check['markEvidence']);
    final enemy = jsonMap(check['favoredEnemy']);
    final dragon = jsonMap(check['dragonInteraction']);
    final genius = jsonMap(check['genius']);
    final geniusWindow = records(geniusPlan['checks'])
        .where(
          (row) =>
              row['id'] == check['id'] &&
              jsonMap(row['current'])['id'] == result['id'],
        )
        .firstOrNull;
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(
            '$label · ${settlementModes[check['mode']] ?? '正常'} · d20 ${jsonList(result['dice']).join(' / ')} · 总计 ${result['total']}${dc == null ? '' : ' / DC $dc'}',
            color: arcane,
          ),
          if (check['tool'] != null) NativeToolCheckReceipt(check: check),
          if (mark.isNotEmpty)
            note(
              '${mark['name']} · ${mark['target']} · ${switch (mark['effect']) {
                'advantage' => '优势来源',
                'disadvantage' => '劣势来源',
                _ => '此属性不受影响',
              }}',
            ),
          if (enemy.isNotEmpty)
            note(
              '宿敌 · ${jsonMap(enemy['target'])['target']} · ${enemy['purpose'] == 'track' ? '追踪' : '回忆信息'}',
            ),
          if (dragon.isNotEmpty)
            note(
              '龙族先祖 · ${dragon['target']} · ${signed(integer(dragon['bonus']))}',
            ),
          if (check['restoreBalanceId'] != null) note('恢复平衡已应用，反应与次数已消耗。'),
          if (check['surgeEyeId'] != null) note('狂野浪涌 · 视觉察觉优势已计入最终掷骰。'),
          if (check['extraReason'] case final String reason
              when reason.isNotEmpty)
            note('其他调整来源 · $reason'),
          if (genius.isNotEmpty)
            note('灵光一闪 · ${signed(integer(genius['bonus']))}'),
          if (check['guidance'] != null) note('魔法指引已消耗 1 术法点，使用重掷后的结果。'),
          if (outcome == 'passed' || outcome == 'failed')
            note(outcome == 'passed' ? '检定成功' : '检定失败'),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              if (outcome == 'pending' && dc == null)
                for (final status in const {
                  'passed': '检定成功',
                  'failed': '检定失败',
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
              if (outcome == 'failed' &&
                  guidance &&
                  check['opportunity'] == true &&
                  check['guidance'] == null &&
                  check['subject'] != 'target')
                actionButton(
                  '魔法指引 · 重掷',
                  busy || guidancePoints < 1
                      ? null
                      : () => _guide(context, result),
                ),
              if (geniusWindow != null)
                actionButton(
                  '灵光一闪 · 追加检定加值',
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
                  '关闭检定',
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
      ),
    );
  }

  Future<void> _guide(BuildContext context, Json result) async {
    var die = 0, confirmed = false;
    final choice = await settlementDialog(
      context,
      title: '魔法指引',
      submit: '消耗 1 术法点并重掷',
      fields: (refresh) => [
        note('当前剩余 $guidancePoints 术法点。选择一颗 d20，并使用重掷后的结果。'),
        selector(
          '要重掷的骰子',
          die,
          {
            for (final (index, value) in jsonList(result['dice']).indexed)
              index: '第 ${index + 1} 颗 · $value',
          },
          (value) {
            die = value ?? 0;
            refresh();
          },
        ),
        settlementCheck('本次检定失败，仍在处理原结果', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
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
