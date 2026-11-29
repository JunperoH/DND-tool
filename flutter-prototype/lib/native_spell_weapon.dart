import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeSpellWeapon extends StatelessWidget {
  const NativeSpellWeapon({
    super.key,
    required this.weapon,
    required this.castId,
    required this.command,
    required this.busy,
  });

  final Json weapon;
  final String castId;
  final SettleSpell command;
  final bool busy;

  Future<void> _settle(
    BuildContext context,
    String ability,
    Future<Json?> dialog,
  ) async {
    final choice = await dialog;
    if (choice != null && context.mounted) {
      await command(ability, {'castId': castId, ...choice});
    }
  }

  Future<Json?> _place(BuildContext context) {
    final l = context.l;
    var location = '', confirmed = false;
    return settlementDialog(
      context,
      title: l('浮空武器 · 出现位置', 'Floating weapon · appearance position'),
      submit: l('确认出现位置', 'Confirm appearance position'),
      fields: (refresh) => [
        settlementInput(l('出现位置', 'Appearance position'), (value) {
          location = value.trim();
          confirmed = false;
          refresh();
        }, limit: 120),
        settlementCheck(
          weapon['unoccupied'] == true
              ? l(
                  '位置在射程内、可见且未被占据',
                  'The position is visible, unoccupied and within range',
                )
              : l('位置在法术射程内', 'The position is within the spell’s range'),
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      selection: () => location.isEmpty || !confirmed
          ? null
          : {
              'position': {'location': location, 'eligible': true},
            },
    );
  }

  Future<Json?> _attacks(BuildContext context, bool initial) {
    final l = context.l;
    final maxDistance = integer(weapon['move']),
        maxAttacks = integer(weapon['attacks']);
    final boundTarget = weapon['boundTarget'] as String?;
    final names = List.filled(maxAttacks, boundTarget ?? '');
    final kinds = List.filled(maxAttacks, 'creature');
    final inRange = List.filled(maxAttacks, false);
    var count = 1, feet = '0', location = '', confirmed = false;
    void moved() {
      confirmed = false;
      inRange.fillRange(0, inRange.length, false);
    }

    return settlementDialog(
      context,
      title: initial
          ? l('施法时攻击', 'Attacks on casting')
          : l('附赠动作 · 移动与攻击', 'Bonus action · move and attack'),
      submit: initial
          ? l('登记首次攻击', 'Confirm initial attacks')
          : l('使用附赠动作', 'Use bonus action'),
      submitLabel: initial
          ? () => count == 0
                ? l('跳过首次攻击', 'Skip initial attacks')
                : l('登记首次攻击', 'Confirm initial attacks')
          : null,
      fields: (refresh) => [
        if (!initial) ...[
          settlementInput(
            l('移动距离（0–$maxDistance 尺）', 'Move distance (0–$maxDistance feet)'),
            (value) {
              feet = value.trim();
              moved();
              refresh();
            },
            initial: '0',
            numeric: true,
          ),
          if ((int.tryParse(feet) ?? 0) > 0) ...[
            settlementInput(
              l('移动目的地', 'Destination'),
              (value) {
                location = value.trim();
                moved();
                refresh();
              },
              initial: location,
              limit: 120,
            ),
            settlementCheck(
              weapon['unoccupied'] == true
                  ? l('目的地可见且未被占据', 'The destination is visible and unoccupied')
                  : weapon['visible'] == true
                  ? l('能够看见移动目的地', 'The destination is visible')
                  : l('确认移动目的地', 'Confirm the destination'),
              confirmed,
              (value) {
                confirmed = value;
                refresh();
              },
            ),
          ],
        ],
        selector(
          l('本次攻击次数', 'Number of attacks'),
          '$count',
          {
            '0': l('本次不攻击', 'No attacks'),
            for (var i = 1; i <= maxAttacks; i++) '$i': l('$i 次', '$i'),
          },
          (value) {
            count = int.parse(value!);
            refresh();
          },
        ),
        for (var i = 0; i < count; i++) ...[
          const Divider(),
          if (boundTarget != null)
            note(
              l(
                '第 ${i + 1} 击目标 · $boundTarget',
                'Attack ${i + 1} target · $boundTarget',
              ),
            )
          else
            settlementInput(
              l('第 ${i + 1} 击目标', 'Attack ${i + 1} target'),
              (value) {
                names[i] = value.trim();
                inRange[i] = false;
                refresh();
              },
              initial: names[i],
              limit: 100,
            ),
          if (weapon['creaturesOnly'] != true && boundTarget == null)
            selector(
              l('第 ${i + 1} 击目标类型', 'Attack ${i + 1} target type'),
              kinds[i],
              {
                'creature': l('生物', 'Creature'),
                'object': weapon['critical'] == 18
                    ? l('未被携带的物件', 'Loose object')
                    : l('物件', 'Object'),
                'structure': l('建筑', 'Structure'),
              },
              (value) {
                kinds[i] = value!;
                inRange[i] = false;
                refresh();
              },
            ),
          settlementCheck(
            l(
              '第 ${i + 1} 击目标在武器 5 尺内',
              'Attack ${i + 1} target is within 5 feet of the weapon',
            ),
            inRange[i],
            (value) {
              inRange[i] = value;
              refresh();
            },
          ),
        ],
      ],
      selection: () {
        final distance = int.tryParse(feet);
        if (!initial &&
            (distance == null ||
                distance < 0 ||
                distance > maxDistance ||
                (distance == 0 ? count == 0 : !confirmed || location.isEmpty)))
          return null;
        for (var i = 0; i < count; i++) {
          if (names[i].isEmpty || !inRange[i]) return null;
        }
        return {
          'targets': [
            for (var i = 0; i < count; i++)
              {'name': names[i], 'kind': kinds[i], 'withinFiveFeet': true},
          ],
          if (!initial && distance! > 0)
            'move': {'feet': distance, 'location': location, 'eligible': true},
        };
      },
    );
  }

  Future<Json?> _time(BuildContext context) {
    final l = context.l;
    var seconds = '6';
    return settlementDialog(
      context,
      title: l('推进游戏时间', 'Advance in-game time'),
      submit: l('推进时间', 'Advance time'),
      fields: (refresh) => [
        settlementInput(
          l('推进秒数', 'Elapsed seconds'),
          (value) {
            seconds = value.trim();
            refresh();
          },
          initial: '6',
          numeric: true,
        ),
      ],
      selection: () {
        final value = int.tryParse(seconds);
        return value == null || value < 1 || value > 120
            ? null
            : {'seconds': value};
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final position = jsonMap(weapon['position']);
    final seconds = integer(weapon['seconds']);
    final initial = weapon['canInitial'] == true;
    final repeat = weapon['canRepeat'] == true;
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          PanelTitle(
            Icons.bolt_outlined,
            l('浮空武器 · 攻击与移动', 'Floating weapon · attacks and movement'),
            color: arcane,
          ),
          if (position.isNotEmpty)
            note(
              l(
                '当前位置 · ${position['location']}',
                'Current position · ${position['location']}',
              ),
            ),
          note(
            seconds > 0
                ? l('剩余 $seconds 秒', '$seconds seconds remaining')
                : switch (weapon['reason']) {
                    'elapsed' => l('持续时间结束', 'Duration expired'),
                    'recast' => l('已重新施放', 'Recast'),
                    'concentration' => l('专注结束', 'Concentration ended'),
                    'ended' => l('法术效果已解除', 'Effect ended'),
                    _ => l('效果结束', 'Effect ended'),
                  },
          ),
          if (weapon['critical'] == 18)
            note(
              l('18–20 重击 · 12d12 力场', '18–20 critical · 12d12 force'),
              color: brass,
            ),
          if (seconds > 0 &&
              position.isNotEmpty &&
              !initial &&
              !repeat &&
              weapon['pending'] != true)
            note(
              l(
                '在自己的回合且有可用附赠动作时继续。',
                'Continue on your turn with a bonus action available.',
              ),
            ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              if (weapon['canPlace'] == true)
                actionButton(
                  l('登记出现位置', 'Record appearance position'),
                  busy
                      ? null
                      : () => _settle(
                          context,
                          'spell-weapon-place',
                          _place(context),
                        ),
                  primary: true,
                ),
              if (initial)
                actionButton(
                  l('施法时攻击', 'Attacks on casting'),
                  busy
                      ? null
                      : () => _settle(
                          context,
                          'spell-weapon-initial',
                          _attacks(context, true),
                        ),
                  primary: true,
                ),
              if (repeat)
                actionButton(
                  l('附赠动作 · 移动与攻击', 'Bonus action · move and attack'),
                  busy
                      ? null
                      : () => _settle(
                          context,
                          'spell-weapon-bonus',
                          _attacks(context, false),
                        ),
                  primary: true,
                ),
              if (seconds > 0) ...[
                actionButton(
                  l('推进游戏时间', 'Advance in-game time'),
                  busy
                      ? null
                      : () => _settle(
                          context,
                          'spell-weapon-time',
                          _time(context),
                        ),
                ),
                actionButton(
                  l('登记武器消失', 'Record that the weapon disappeared'),
                  busy
                      ? null
                      : () async {
                          if (await confirm(
                                context,
                                l(
                                  '登记武器消失',
                                  'Record that the weapon disappeared',
                                ),
                                l(
                                  '确认浮空武器的法术效果已经结束。',
                                  'Confirm that the floating weapon’s effect has ended.',
                                ),
                                action: l('确认消失', 'Confirm disappearance'),
                              ) &&
                              context.mounted) {
                            await command('spell-weapon-end', {
                              'castId': castId,
                              'confirmed': true,
                            });
                          }
                        },
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}
