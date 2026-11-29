import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _issues = {
  'spell': '仅用于维持法术专注。',
  'failed-save': '等待本次法术专注豁免失败。',
  'incapacitated': '目前无法使用反应。',
  'reaction': '本回合的反应已用。',
  'timing': '投掷这次豁免时未记录穿戴此物品。',
  'equipment': '该物品目前未有效穿戴。',
  'charges': '充能耗尽，下一次黎明可恢复。',
};

class NativeMindSharpener extends StatelessWidget {
  const NativeMindSharpener({
    super.key,
    required this.plan,
    required this.busy,
    required this.command,
    this.classPanel = false,
  });

  final Json plan;
  final bool busy, classPanel;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    final items = records(plan['items']);
    final check = jsonMap(plan['check']);
    final receipt = jsonMap(plan['receipt']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (classPanel) ...[
          const PanelTitle(Icons.shield_moon_outlined, '思维砥石', color: arcane),
          note('法术专注豁免失败时，可消耗反应与 1 充能，把结果改为成功。'),
          if (items.isEmpty) note('请先为相应的非魔法盔甲或长袍施加思维砥石。'),
        ],
        for (final row in items) ...[
          Tag('${ruleName(row)} · ${row['charges']} / 4 充能', color: arcane),
          if (receipt['infusionId'] != row['id'])
            if (row['worn'] != true)
              note('需要穿戴该物品。')
            else if (_issues[row['issue']] case final String reason)
              note(reason),
          if (check.isNotEmpty && row['worn'] == true)
            actionButton(
              '消耗反应与 1 充能，保持专注',
              busy || row['issue'] != ''
                  ? null
                  : () => _use(context, check, row),
              primary: true,
            ),
        ],
        if (receipt.isNotEmpty)
          note(
            '思维砥石 · ${ruleName(receipt)}将原失败改为成功。消耗反应与 1 充能，结算后剩余 ${receipt['chargesRemaining']} / 4。',
            color: success,
          ),
        if (classPanel)
          NativeInfusionDawn(plan: plan, command: command, busy: busy),
      ],
    );
  }

  Future<void> _use(BuildContext context, Json check, Json item) async {
    if (await confirm(
          context,
          '使用思维砥石',
          '${ruleName(item)}剩余 ${item['charges']} / 4。原结果 ${check['total']} / DC ${check['dc']}。确认消耗反应与 1 充能，保留原法术专注。',
          action: '保持专注',
        ) &&
        context.mounted) {
      await command('mind-sharpener', {
        'checkId': check['id'],
        'resultId': check['resultId'],
        'infusionId': item['id'],
        'stillResolving': true,
      });
    }
  }
}

class NativeInfusionDawn extends StatelessWidget {
  const NativeInfusionDawn({
    super.key,
    required this.plan,
    required this.command,
    required this.busy,
  });

  final Json plan;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final items = records(plan['items']);
    if (items.isEmpty) return const SizedBox.shrink();
    final last = jsonMap(plan['lastDawn']);
    final dice = records(last['rows']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note('每次黎明为有消耗的思维砥石各掷 1d4 恢复充能，最多 4 点。'),
        actionButton('记录黎明并恢复充能', busy ? null : () => _record(context)),
        if (last.isNotEmpty)
          if (dice.isEmpty)
            note('${last['summary']}', color: arcane)
          else
            for (final row in dice)
              note(
                '${ruleName(row)} · d4 ${jsonList(row['dice']).join(' / ')}',
                color: arcane,
              ),
      ],
    );
  }

  Future<void> _record(BuildContext context) async {
    if (await confirm(
          context,
          '思维砥石 · 黎明充能',
          '确认游戏内已到下一次尚未登记的黎明。',
          action: '记录黎明',
        ) &&
        context.mounted) {
      await command('infusion-dawn', {
        'expectedDawn': plan['dawn'],
        'nextDawn': true,
      });
    }
  }
}
