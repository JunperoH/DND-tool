import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_checks.dart';
import '../lib/native_class_actions.dart';
import '../lib/native_sorcerer_utility.dart';
import '../lib/native_tinkering.dart';
import '../lib/native_winding_path.dart';
import '../lib/native_spell_cast.dart';

void main() {
  testWidgets(
    'Winding Path uses a saved position and confirms the actual landing',
    (tester) async {
      final calls = <(String, Json)>[];
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: NativeWindingPath(
              view: {
                'classActions': {
                  'ownTurn': true,
                  'windingPath': {
                    'worn': [
                      {'id': 'boots'},
                    ],
                    'current': '东北楼梯',
                    'visited': [
                      {'id': 'door', 'label': '大厅门'},
                    ],
                  },
                },
              },
              busy: false,
              command: (ability, payload) async {
                calls.add((ability, payload));
                return true;
              },
            ),
          ),
        ),
      );
      for (final label in ['选择本回合到过的位置', '本回合到过的目的地', '大厅门']) {
        await tester.tap(find.text(label).last);
        await tester.pumpAndSettle();
      }
      final submit = find.widgetWithText(FilledButton, '消耗附赠动作并传送');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await tester.tap(find.text('目的地当前可见且未被占据'));
      await tester.pumpAndSettle();
      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(calls.single.$1, 'winding-path');
      expect(calls.single.$2, {
        'infusionId': 'boots',
        'positionId': 'door',
        'distance': 15,
        'visible': true,
        'unoccupied': true,
      });
    },
  );

  testWidgets(
    'Magical Tinkering sends the reviewed oldest object and chosen tools',
    (tester) async {
      final calls = <(String, Json)>[];
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: NativeTinkering(
              options: {
                'canUse': true,
                'capacity': 1,
                'endedIds': ['old'],
                'objects': [
                  {'id': 'old', 'name': '旧木片', 'detail': '发光'},
                ],
                'targets': [
                  {'itemKey': 'coin', 'name': '硬币', 'quantity': 3},
                ],
                'tools': [
                  {'itemKey': 'tools', 'name': '雕工工具'},
                ],
              },
              busy: false,
              command: (ability, payload) async {
                calls.add((ability, payload));
                return true;
              },
            ),
          ),
        ),
      );
      for (final label in ['为物件赋予魔法效果', '目标物件', '硬币 ×3', '已持握的工具', '雕工工具']) {
        final target = find.text(label).last;
        await tester.ensureVisible(target);
        await tester.tap(target);
        await tester.pumpAndSettle();
      }
      expect(find.text('此操作会结束最早的效果 · 旧木片'), findsOneWidget);
      final confirm = find.text('已持握所选工具，正触碰微型非魔法物件');
      await tester.ensureVisible(confirm);
      await tester.tap(confirm);
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, '触碰目标并施加效果'));
      await tester.pumpAndSettle();
      expect(calls.single.$1, 'magical-tinkering');
      expect(calls.single.$2['target'], {
        'kind': 'inventory',
        'itemKey': 'coin',
      });
      expect(calls.single.$2['tools'], {
        'kind': 'inventory',
        'itemKey': 'tools',
      });
      expect(calls.single.$2['property'], {'kind': 'light'});
      expect(calls.single.$2['endedIds'], ['old']);
    },
  );

  testWidgets('an action spell can spend the immediate Wild Magic action', (
    tester,
  ) async {
    const spell = {
      'spellId': 'fire-bolt',
      'name': '火焰箭',
      'casting_time': '1 action',
    };
    const source = {
      'actionSources': {
        'normal': false,
        'fighter': true,
        'wild': [
          {'sourceId': 'wild-receipt'},
        ],
      },
    };
    expect(needsCastOptions(spell, {}, source), isTrue);
    expect(
      needsCastOptions({...spell, 'casting_time': '1 reaction'}, {}, source),
      isFalse,
    );
    Json? selection;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () async {
                selection = await castSpellOptions(
                  context,
                  spell,
                  source,
                  {'spellId': 'fire-bolt'},
                  null,
                  '测试术士',
                );
              },
              child: const Text('打开施法'),
            ),
          ),
        ),
      ),
    );
    for (final target in [
      find.text('打开施法'),
      find.byType(DropdownButton<String>),
      find.text('狂野浪涌的立即额外动作').last,
      find.text('确认施放'),
    ]) {
      await tester.tap(target);
      await tester.pumpAndSettle();
    }
    expect(selection, {'spellId': 'fire-bolt', 'wildActionId': 'wild-receipt'});
  });

  testWidgets(
    'Restore Balance rolls a single d20 before applying its receipt',
    (tester) async {
      final calls = <(String, Json)>[];
      Future<void> view(int? face) async {
        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: NativeSorcererUtility(
                ability: 'restore-balance',
                view: {
                  'classActions': {
                    'sorcerer': {
                      'features': {
                        'balance': {
                          'records': [
                            {
                              'id': 'reaction',
                              'target': '守卫',
                              'context': '长剑攻击',
                              'roll': face,
                              'applied': false,
                            },
                          ],
                        },
                      },
                    },
                  },
                },
                busy: false,
                command: (ability, payload) async {
                  calls.add((ability, payload));
                  return true;
                },
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
      }

      await view(null);
      expect(find.text('确认原检定已使用这颗骰'), findsNothing);
      await tester.tap(find.text('为该检定掷一颗 d20'));
      await tester.pumpAndSettle();
      expect(calls.single.$1, 'balance-roll');
      expect(calls.single.$2, {'id': 'reaction'});
      await view(13);
      expect(find.text('为该检定掷一颗 d20'), findsNothing);
      await tester.tap(find.text('确认原检定已使用这颗骰'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('确认'));
      await tester.pumpAndSettle();
      expect(calls.last.$1, 'balance-applied');
      expect(calls.last.$2, {'id': 'reaction', 'appliedToRoll': true});
    },
  );

  testWidgets(
    'Lay on Hands consumes the chosen amount after eligibility is confirmed',
    (tester) async {
      final commands = <(String, Json)>[];
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: NativeClassAction(
              action: {
                'classAbility': 'lay-on-hands',
                'classId': 'paladin',
                'name': '圣疗',
              },
              character: {
                'current_hp': 11,
                'feature_resources_json': {
                  'rule:paladin:lay-on-hands': {'used': 1, 'max': 10},
                },
              },
              view: {
                'classActions': {'ownTurn': true},
              },
              busy: false,
              command: (id, payload) async {
                commands.add((id, payload));
                return true;
              },
            ),
          ),
        ),
      );
      await tester.tap(find.text('分配圣疗池'));
      await tester.pumpAndSettle();
      await tester.enterText(find.widgetWithText(TextField, '恢复的生命值'), '6');
      await tester.pumpAndSettle();
      final submit = find.widgetWithText(FilledButton, '消耗圣疗池');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await tester.tap(find.text('受益生物是不死生物与构装体以外的有效目标'));
      await tester.pumpAndSettle();
      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(commands.single.$1, 'lay-on-hands');
      expect(commands.single.$2, {
        'mode': 'heal-self',
        'amount': 6,
        'target': '自身',
        'eligibleTarget': true,
      });
    },
  );

  testWidgets('The player save sends a manual adjustment without a DC', (
    tester,
  ) async {
    final commands = <(String, Json)>[];
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: NativeChecks(
            view: const {
              'savingThrows': {
                'options': {
                  'dex': {'total': 2},
                },
              },
            },
            busy: false,
            command: (id, payload) async {
              commands.add((id, payload));
              return true;
            },
          ),
        ),
      ),
    );
    await tester.tap(find.text('角色豁免'));
    await tester.pumpAndSettle();
    expect(find.text('DC'), findsNothing);
    await tester.enterText(find.widgetWithText(TextField, '其他调整'), '-3');
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, '掷骰'));
    await tester.pumpAndSettle();
    expect(commands.single.$1, 'roll-saving-throw');
    expect(commands.single.$2['otherModifier'], -3);
    expect(commands.single.$2.containsKey('dc'), isFalse);
  });

  testWidgets(
    'Twinned Spell requires different named targets and charges their actual cast level',
    (tester) async {
      Json? command;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                child: const Text('开始'),
                onPressed: () async {
                  command = await castSpellOptions(
                    context,
                    {'spellId': 'hold-person', 'name': '人类定身术'},
                    {'sorceryPoints': 3},
                    {
                      'spellId': 'hold-person',
                      'slotLevel': 2,
                      'metamagic': 'twinned',
                    },
                    {'level': 2, 'label': '普通', 'availability': '1/1'},
                    '施法者',
                  );
                },
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('开始'));
      await tester.pumpAndSettle();
      expect(find.text('超魔消耗 2 术法点，当前剩余 3。'), findsOneWidget);
      await tester.enterText(find.widgetWithText(TextField, '第一个生物'), '目标甲');
      await tester.enterText(find.widgetWithText(TextField, '第二个生物'), '目标甲');
      await tester.pumpAndSettle();
      final eligible = find.text('两个不同的生物均在范围内并符合目标条件');
      final submit = find.widgetWithText(FilledButton, '确认施放');
      await tester.ensureVisible(eligible);
      await tester.tap(eligible);
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await tester.enterText(find.widgetWithText(TextField, '第二个生物'), '目标乙');
      await tester.pumpAndSettle();
      await tester.tap(eligible);
      await tester.pumpAndSettle();
      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(command?['slotLevel'], 2);
      expect(jsonMap(command?['twin'])['targets'], ['目标甲', '目标乙']);
    },
  );

  testWidgets('Faithful Hound confirms position and watchword before casting', (
    tester,
  ) async {
    Json? command;
    final entry = {
      'spellId': 'faithful-hound',
      'name': '摩登肯忠犬',
      'casting_time': '1 Action',
    };
    final base = {'spellId': 'faithful-hound', 'slotLevel': 4};
    expect(needsCastOptions(entry, base, {}), isTrue);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () async {
                command = await castSpellOptions(context, entry, {}, base, {
                  'level': 4,
                }, '施法者');
              },
              child: const Text('开始'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('开始'));
    await tester.pumpAndSettle();
    final submit = find.widgetWithText(FilledButton, '确认施放');
    final place = find.widgetWithText(TextField, '忠犬出现位置');
    final password = find.widgetWithText(TextField, '警戒口令');
    final eligible = find.text('位置在射程内、可见且未被占据');
    expect(tester.widget<FilledButton>(submit).onPressed, isNull);
    await tester.enterText(place, 'East arch');
    await tester.ensureVisible(eligible);
    await tester.tap(eligible);
    await tester.pumpAndSettle();
    expect(tester.widget<FilledButton>(submit).onPressed, isNull);
    await tester.enterText(password, 'Moon gate');
    await tester.pumpAndSettle();
    await tester.tap(submit);
    await tester.pumpAndSettle();
    expect(command?['faithfulHound'], {
      'location': 'East arch',
      'password': 'Moon gate',
      'eligible': true,
    });
  });
}
