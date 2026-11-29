import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'native_weapon_strike.dart';
import 'theme.dart';

class NativeReturnMissile extends StatefulWidget {
  const NativeReturnMissile({
    super.key,
    required this.view,
    required this.missile,
    required this.ki,
    required this.busy,
    required this.command,
  });

  final Json view, missile;
  final int ki;
  final bool busy;
  final SettleSpell command;

  @override
  State<NativeReturnMissile> createState() => _NativeReturnMissileState();
}

class _NativeReturnMissileState extends State<NativeReturnMissile> {
  String? source;

  @override
  Widget build(BuildContext context) {
    final receipt = widget.missile;
    final paid = receipt['weaponId'];
    final combat = jsonMap(widget.view['classActions']);
    final weapons = {
      for (final row in records(combat['returnedWeapons'])) '${row['id']}': row,
    };
    final selected = weapons[paid ?? source];
    final done = receipt['damageId'] != null;
    final damage = records(
      widget.view['history'],
    ).where((row) => row['id'] == receipt['damageId']).firstOrNull;
    final active = !widget.busy && combat['cannotAct'] != true;
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const PanelTitle(Icons.reply, '已接住飞弹'),
          note(
            '回掷射程 20／60 尺 · ${paid != null ? '已消耗 1 气' : '开始回掷消耗 1 气'} · 剩余 ${widget.ki} 气',
            color: arcane,
          ),
          if (paid == null)
            selector('接住的投掷武器／弹药来源', source, {
              for (final row in weapons.entries) row.key: ruleName(row.value),
            }, (value) => setState(() => source = value))
          else if (selected != null)
            note('本次回掷 · ${ruleName(selected)}'),
          if (done)
            note(
              receipt['outcome'] == 'miss'
                  ? '回掷未命中'
                  : '回掷已结算${damage == null ? '' : ' · ${damage['total']} 点伤害'}',
              color: success,
            )
          else if (selected != null)
            NativeWeaponStrike(
              key: ValueKey((receipt['id'], selected['id'])),
              row: {...selected, 'sourceId': selected['id']},
              view: widget.view,
              command: widget.command,
              busy: !active || (paid == null && widget.ki < 1),
              missile: receipt,
            )
          else
            note(
              weapons.isEmpty ? '弹药来源无法加载，可结束本次反应。' : '选择来袭武器，以确定弹药或投掷武器的伤害。',
            ),
          actionButton(
            paid == null ? '保留飞弹并结束反应' : '结束本次反应',
            !active
                ? null
                : () => widget.command('return-missile', {
                    'missileId': receipt['id'],
                    'kind': 'keep',
                    'options': const {},
                  }),
          ),
        ],
      ),
    );
  }
}
