import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeStunningSave extends StatelessWidget {
  const NativeStunningSave({
    super.key,
    required this.stun,
    required this.command,
    required this.busy,
  });

  final Json stun;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final roll = jsonMap(stun['roll']);
    Future<void> send(Json fields) async {
      await command('monk-stun-save', {'effectId': stun['id'], ...fields});
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.pan_tool_alt_outlined, '震慑拳', color: arcane),
        Tag('${stun['target']} · 体质 DC ${stun['dc']}'),
        if (roll.isNotEmpty)
          note(
            'd20 ${jsonList(roll['dice']).join('／')} ${signed(integer(roll['bonus']))} · 合计 ${roll['total']}',
          ),
        if (stun['save'] == 'pending')
          Wrap(
            spacing: 7,
            runSpacing: 7,
            children: [
              actionButton(
                '掷目标体质豁免',
                busy
                    ? null
                    : () async {
                        var bonus = '0', mode = 'normal';
                        final result = await settlementDialog(
                          context,
                          title: '${stun['target']} · 体质豁免 DC ${stun['dc']}',
                          submit: '掷豁免骰',
                          fields: (refresh) => [
                            selector('目标投掷方式', mode, settlementModes, (value) {
                              if (value != null) mode = value;
                              refresh();
                            }),
                            settlementInput(
                              '目标体质豁免加值',
                              (value) {
                                bonus = value;
                                refresh();
                              },
                              initial: bonus,
                              numeric: true,
                              signed: true,
                              limit: 4,
                            ),
                          ],
                          selection: () {
                            final modifier = int.tryParse(bonus.trim());
                            return modifier == null || modifier.abs() > 100
                                ? null
                                : {
                                    'save': 'roll',
                                    'mode': mode,
                                    'bonus': modifier,
                                  };
                          },
                        );
                        if (context.mounted && result != null)
                          await send(result);
                      },
                primary: true,
              ),
              actionButton(
                '目标豁免成功',
                busy ? null : () => send({'save': 'passed'}),
              ),
              actionButton(
                '目标豁免失败',
                busy ? null : () => send({'save': 'failed'}),
              ),
            ],
          )
        else
          note('目标震慑至你的下一回合结束。'),
      ],
    );
  }
}
