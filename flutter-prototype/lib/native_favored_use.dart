import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

Json favoredPlan(Json view) => jsonMap(
  jsonMap(jsonMap(view['classActions'])['sorcerer'])['favoredByGods'],
);

Json? favoredReceipt(Json view, Object? originalId) => originalId == null
    ? null
    : records(view['history'])
          .where(
            (row) =>
                row['adjustmentOf'] == originalId &&
                row['favoredByGods'] != null,
          )
          .firstOrNull;

class NativeFavoredUse extends StatelessWidget {
  const NativeFavoredUse({
    super.key,
    required this.id,
    required this.view,
    required this.command,
    required this.busy,
    this.saving = false,
    this.evidence,
  });

  final Object? id;
  final Json view;
  final Json? evidence;
  final SettleSpell command;
  final bool busy, saving;

  @override
  Widget build(BuildContext context) {
    if (id == null) return const SizedBox.shrink();
    final plan = favoredPlan(view);
    final receipt =
        favoredReceipt(view, id) ??
        (evidence == null
            ? null
            : {'favoredByGods': evidence, 'total': evidence!['total']});
    if (receipt != null) {
      final evidence = jsonMap(receipt['favoredByGods']);
      final outcome = switch (evidence['outcome']) {
        'passed' => ' · 豁免成功',
        'failed' => saving ? ' · 豁免失败' : ' · 自然 1 仍未命中',
        _ => '',
      };
      return note(
        '众神眷恩 · 2d4［${jsonList(evidence['dice']).join('、')}］ · 新合计 ${receipt['total']}$outcome',
        color: brass,
      );
    }
    if (saving
        ? !jsonList(plan['saveIds']).contains(id)
        : plan['attackId'] != id) {
      return const SizedBox.shrink();
    }
    return actionButton(
      '众神眷恩 · 追加 2d4',
      busy || plan['ready'] != true ? null : () => _apply(context),
    );
  }

  Future<void> _apply(BuildContext context) async {
    if (await confirm(
          context,
          '众神眷恩',
          saving
              ? '确认本次豁免已判定失败，仍在结算。追加 2d4 后可重新判定，消耗 1 次众神眷恩。'
              : '确认本次武器攻击已判定未命中，仍在结算。追加 2d4 后可重新判定，消耗 1 次众神眷恩。',
          action: '追加 2d4',
        ) &&
        context.mounted) {
      await command(saving ? 'favored-by-gods-save' : 'favored-weapon-attack', {
        if (saving) ...{
          'rollId': id,
          'failedSave': true,
        } else ...{
          'attackId': id,
          'missed': true,
        },
        'stillResolving': true,
      });
    }
  }
}
