import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_mind_sharpener.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeConcentration extends StatelessWidget {
  const NativeConcentration({
    super.key,
    required this.check,
    required this.busy,
    required this.command,
    this.mindSharpener = const {},
  });
  final Json check, mindSharpener;
  final bool busy;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    if (check.isEmpty) return const SizedBox.shrink();
    final result = jsonMap(check['result']);
    final reference = {'checkId': check['id'], 'resultId': result['id']};
    final status = switch (check['status']) {
      'unrolled' => '等待掷骰',
      'decision' => '失败，等待修正或结束专注',
      'passed' => '已保持专注',
      'failed' => '专注结束',
      _ => '原专注已结束',
    };
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const PanelTitle(
              Icons.center_focus_strong,
              '受伤后的专注豁免',
              color: arcane,
            ),
            note(
              '${check['focusName'] ?? check['focus']} · 实际伤害 ${check['damage']} · DC ${check['dc']} · $status',
            ),
            if (result.isNotEmpty)
              note(
                '骰面 ${jsonList(result['dice']).join(' / ')} · 加值 ${signed(integer(result['bonus']))} · 合计 ${result['total']}',
              ),
            if (mindSharpener['receipt'] != null ||
                check['status'] == 'decision' &&
                    records(mindSharpener['items']).isNotEmpty)
              NativeMindSharpener(
                plan: mindSharpener,
                busy: busy,
                command: command,
              ),
            if (check['pending'] == true)
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  if (check['status'] == 'unrolled')
                    actionButton(
                      '掷专注豁免',
                      busy ? null : () => _roll(context),
                      primary: true,
                    ),
                  if (check['status'] == 'decision') ...[
                    if (check['favored'] == true)
                      actionButton(
                        '众神眷恩 · 追加 2d4',
                        busy
                            ? null
                            : () => _confirm(
                                context,
                                '使用众神眷恩',
                                '消耗一次使用机会，为这次豁免加上 2d4。',
                                'favored-concentration-save',
                                {...reference, 'stillResolving': true},
                              ),
                      ),
                    if (check['genius'] == true)
                      actionButton(
                        '追加灵光一闪',
                        busy
                            ? null
                            : () => _confirm(
                                context,
                                '追加灵光一闪',
                                '确认消耗反应及一次使用机会，追加本卡智力调整值。',
                                'genius-concentration-save',
                                {...reference, 'stillResolving': true},
                              ),
                      ),
                    for (final method in jsonList(check['rerollsAvailable']))
                      actionButton(
                        method == 'indomitable' ? '不屈 · 重掷' : '金刚魂 · 重掷',
                        busy
                            ? null
                            : () => _reroll(
                                context,
                                result,
                                reference,
                                '$method',
                              ),
                      ),
                  ],
                  actionButton(
                    '结束专注及关联效果',
                    busy
                        ? null
                        : () => _confirm(
                            context,
                            '结束专注',
                            '确认放弃这次专注及关联效果。',
                            'end-concentration-check',
                            {'checkId': check['id'], 'endConcentration': true},
                          ),
                  ),
                ],
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _roll(BuildContext context) async {
    String mode = 'normal', reaction = 'none';
    final modes = jsonMap(check['modes']);
    final physicalDice = PhysicalD20Draft();
    int dieCount() =>
        reaction == 'balance' || (modes[mode] ?? mode) == 'normal' ? 1 : 2;
    final choices = {
      'none': '保留反应',
      if (check['genius'] == true) 'genius': '灵光一闪',
      if (check['balance'] == true) 'balance': '恢复平衡',
    };
    final choice = await settlementDialog(
      context,
      title: '体质专注豁免',
      submit: '投掷专注豁免',
      fields: (refresh) => [
        note('实际伤害 ${check['damage']} · DC ${check['dc']}'),
        selector('其他优势或劣势', mode, settlementModes, (value) {
          mode = value ?? 'normal';
          refresh();
        }),
        if (choices.length > 1)
          selector('本次使用的反应', reaction, choices, (value) {
            reaction = value ?? 'none';
            refresh();
          }),
        if (reaction == 'balance')
          note(
            modes[mode] == 'normal'
                ? '本次没有可消除的优势或劣势。'
                : '确认可以看见自身，消耗反应和一次恢复平衡。',
          ),
        note('使用 ${dieCount()}d20。已计入角色本身的专注豁免能力。'),
        ...physicalDice.fields(
          context,
          context.l('录入实体专注豁免骰', 'Enter physical concentration dice'),
          refresh,
          count: dieCount(),
        ),
      ],
      selection: () {
        final dice = physicalDice.rolls(count: dieCount());
        if (dice == null || reaction == 'balance' && modes[mode] == 'normal') {
          return null;
        }
        return {
          'checkId': check['id'],
          'mode': mode,
          if (dice.isNotEmpty) 'rolls': dice,
          if (reaction == 'genius') 'genius': true,
          if (reaction == 'balance') 'restoreBalance': {'visible': true},
        };
      },
    );
    if (choice != null && context.mounted)
      await command('roll-concentration-save', choice);
  }

  Future<void> _reroll(
    BuildContext context,
    Json result,
    Json reference,
    String method,
  ) async {
    int index = 0;
    bool confirmed = false;
    final dice = jsonList(result['dice']);
    final choice = await settlementDialog(
      context,
      title: method == 'indomitable' ? '不屈重掷' : '金刚魂重掷',
      submit: '消耗资源并重掷',
      fields: (refresh) => [
        if (dice.length > 1)
          selector(
            '要重掷的骰子',
            index,
            {for (final (i, value) in dice.indexed) i: '第 ${i + 1} 颗 · $value'},
            (value) {
              index = value ?? 0;
              confirmed = false;
              refresh();
            },
          ),
        settlementCheck('仍在结算这次豁免，并采用重掷后的结果', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () => confirmed
          ? {
              ...reference,
              'method': method,
              'dieIndex': index,
              'acceptNewResult': true,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('reroll-concentration-save', choice);
  }

  Future<void> _confirm(
    BuildContext context,
    String title,
    String note,
    String action,
    Json payload,
  ) async {
    if (await confirm(context, title, note, action: '确认') && context.mounted) {
      await command(action, payload);
    }
  }
}
