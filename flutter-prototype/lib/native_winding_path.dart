import 'package:flutter/material.dart';

import 'character.dart';
import 'native_infusion_attunement.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeWindingPath extends StatelessWidget {
  const NativeWindingPath({
    super.key,
    required this.view,
    required this.command,
    required this.busy,
    this.openRest,
  });
  final Json view;
  final SettleSpell command;
  final bool busy;
  final VoidCallback? openRest;

  @override
  Widget build(BuildContext context) {
    final combat = jsonMap(view['classActions']);
    final boots = jsonMap(combat['windingPath']);
    final worn = records(boots['worn']);
    final positions = records(boots['visited']);
    final ready =
        !busy &&
        combat['ownTurn'] == true &&
        combat['cannotAct'] != true &&
        worn.isNotEmpty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.explore_outlined, '折返之靴', color: arcane),
        note('以附赠动作传送回本回合到过的位置，至多 15 尺。落点要可见且空着。'),
        if (worn.isEmpty) note('请调谐并穿戴折返之靴。'),
        if (boots['plane'] != null) note('当前位面 · ${boots['plane']}'),
        note('当前占据的位置 · ${boots['current'] ?? '待登记'}'),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            actionButton('登记当前占据的位置', ready ? () => _record(context) : null),
            actionButton(
              '选择本回合到过的位置',
              ready &&
                      boots['current'] != null &&
                      boots['bonusUsed'] != true &&
                      positions.isNotEmpty
                  ? () => _move(context, worn, positions)
                  : null,
              primary: true,
            ),
          ],
        ),
        for (final row in records(boots['recent']))
          note('${row['from']} → ${row['to']} · ${row['distance']} 尺'),
        NativeInfusionAttunementFor(
          view: view,
          kind: 'boots-of-the-winding-path',
          command: command,
          busy: busy,
          openRest: openRest,
        ),
      ],
    );
  }

  Future<void> _record(BuildContext context) async {
    String label = '';
    bool occupied = false;
    final choice = await settlementDialog(
      context,
      title: '折返之靴 · 记录实际占位',
      submit: '登记位置',
      fields: (refresh) => [
        settlementInput('位置名称或地图坐标', (value) {
          label = value.trim();
          occupied = false;
          refresh();
        }),
        settlementCheck('我现在正占据这个位置', occupied, (value) {
          occupied = value;
          refresh();
        }),
      ],
      selection: () => occupied && label.isNotEmpty
          ? {'label': label, 'occupiedNow': true}
          : null,
    );
    if (choice != null && context.mounted)
      await command('record-boots-position', choice);
  }

  Future<void> _move(
    BuildContext context,
    List<Json> worn,
    List<Json> positions,
  ) async {
    String? destination;
    double? feet = 15;
    bool confirmed = false;
    final choice = await settlementDialog(
      context,
      title: '折返传送',
      submit: '消耗附赠动作并传送',
      fields: (refresh) => [
        selector(
          '本回合到过的目的地',
          destination,
          {for (final row in positions) '${row['id']}': '${row['label']}'},
          (value) {
            destination = value;
            confirmed = false;
            refresh();
          },
        ),
        settlementInput(
          '与目的地的距离（至多 15 尺）',
          (value) {
            feet = double.tryParse(value.trim());
            confirmed = false;
            refresh();
          },
          initial: '15',
          limit: 8,
        ),
        settlementCheck('目的地当前可见且未被占据', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () =>
          destination != null &&
              confirmed &&
              feet != null &&
              feet!.isFinite &&
              feet! > 0 &&
              feet! <= 15
          ? {
              'infusionId': worn.first['id'],
              'positionId': destination,
              'distance': feet,
              'visible': true,
              'unoccupied': true,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('winding-path', choice);
  }
}
