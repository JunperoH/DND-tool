import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeShapeEquipment extends StatelessWidget {
  const NativeShapeEquipment({
    super.key,
    required this.controls,
    required this.shapeId,
    required this.busy,
    required this.command,
  });

  final Json controls;
  final Object? shapeId;
  final bool busy;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    final items = records(controls['inventory']).where(
      (item) =>
          item['mode'] == 'dropped' ||
          shapeId != null && item['mode'] != 'merged',
    );
    if (items.isEmpty) return const SizedBox.shrink();
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const PanelTitle(Icons.backpack_outlined, '形态装备与地面物品'),
          for (final item in items)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('${ruleName(item)} × ${item['quantity']}'),
              subtitle: Text(switch (item['mode']) {
                'dropped' => '在地上 · 恢复原形或休息后仍需取回',
                'unconfirmed' => '新获得 · 待确认形态可用',
                _ => item['equipped'] == true ? '形态已穿戴或持用' : '形态可携带或使用',
              }),
              trailing: actionButton(
                _action(item),
                busy || controls['equipmentReady'] != true
                    ? null
                    : () => _settle(context, item),
              ),
            ),
        ],
      ),
    );
  }

  String _action(Json item) => switch (item['mode']) {
    'dropped' => '取回物品',
    'unconfirmed' => '确认形态可用',
    _ => '放在地上',
  };

  Future<void> _settle(BuildContext context, Json item) async {
    final recover = item['mode'] != 'retained';
    final needsFit = recover && shapeId != null;
    var interacted = false, fit = false;
    final choice = await settlementDialog(
      context,
      title: '${_action(item)} · ${ruleName(item)}',
      submit: _action(item),
      fields: (refresh) => [
        if (item['mode'] == 'dropped') note('取回后处于未穿戴状态，护甲和盾牌可在装备页按规则穿戴。'),
        settlementCheck('已完成物品交互或所需动作', interacted, (value) {
          interacted = value;
          refresh();
        }),
        if (needsFit)
          settlementCheck('已确认此形态可以携带或使用该装备', fit, (value) {
            fit = value;
            refresh();
          }),
      ],
      selection: () => interacted && (!needsFit || fit)
          ? {
              'itemKey': item['itemKey'],
              'shapeId': shapeId,
              'interactionConfirmed': true,
              if (recover) 'fitConfirmed': fit,
            }
          : null,
    );
    if (context.mounted && choice != null)
      await command(
        recover ? 'recover-form-equipment' : 'drop-form-equipment',
        choice,
      );
  }
}
