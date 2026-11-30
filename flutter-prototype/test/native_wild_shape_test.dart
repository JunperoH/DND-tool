import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_wild_shape.dart';
import '../lib/native_shape_damage.dart';
import '../lib/native_shape_special_results.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;
import 'native_sorcerer_learning_test.dart' show pick;

void main() {
  const base = {
    'shape': {
      'id': 'shape',
      'currentHp': 4,
      'remainingSeconds': 1201,
      'form': {'id': 'wolf', 'name': '狼', 'nameEn': 'Wolf', 'maxHp': 11},
    },
  };
  const controls = {
    'active': true,
    'bonusReady': true,
    'equipmentReady': true,
    'canHeal': true,
    'canExtend': true,
    'limits': {'enabled': true},
    'body': {'hp': 21, 'max': 30},
    'movement': {'walk': 40},
    'transform': ['action'],
    'inventory': [
      {
        'itemKey': 'merged',
        'name': '斗篷',
        'quantity': 1,
        'mode': 'merged',
        'equipped': true,
      },
      {'itemKey': 'dropped', 'name': '木棍', 'quantity': 1, 'mode': 'dropped'},
    ],
  };
  const catalogue = {
    'limits': {
      'enabled': true,
      'maxCr': 1,
      'category': 'bonus',
      'durationMinutes': 120,
    },
    'forms': [
      {
        'form': {
          'id': 'bear',
          'name': '熊',
          'nameEn': 'Bear',
          'cr': 1,
          'armorClass': 11,
          'maxHp': 34,
          'hitDice': {'count': 4, 'sides': 10},
        },
        'seenConfirmationRequired': true,
        'uses': 1,
      },
      {
        'form': {
          'id': 'lion',
          'name': '狮子',
          'nameEn': 'Lion',
          'cr': 1,
          'armorClass': 12,
          'maxHp': 26,
          'hitDice': {'count': 4, 'sides': 10},
        },
        'seenConfirmationRequired': true,
        'uses': 1,
      },
    ],
  };

  Future<void> size(WidgetTester tester) async {
    await tester.binding.setSurfaceSize(const Size(1220, 1020));
    addTearDown(() => tester.binding.setSurfaceSize(null));
  }

  Future<void> show(
    WidgetTester tester,
    Commands commands, {
    Json druid = base,
    Json plan = controls,
    Json attackActions = const {},
    Json extraCombat = const {},
    LoadNaturalDamage? loadDamagePreview,
    bool ownTurn = true,
    List<Json> slots = const [],
    bool english = false,
  }) {
    final panel = NativeWildShape(
      loadForms: () async => catalogue,
      loadDamagePreview: loadDamagePreview,
      character: const {
        'feature_resources_json': {
          'rule:druid:wild-shape': {'max': 2, 'used': 1},
        },
      },
      view: {
        'classActions': {
          'ownTurn': ownTurn,
          'turn': 8,
          'druid': druid,
          'druidControls': plan,
          'attackActions': attackActions,
          ...extraCombat,
        },
        'resources': slots,
      },
      command: commands.run,
      busy: false,
    );
    return showPanel(
      tester,
      english
          ? Builder(
              builder: (context) => Localizations.override(
                context: context,
                locale: const Locale('en'),
                delegates: const [DesktopLanguage.delegate],
                child: panel,
              ),
            )
          : panel,
    );
  }

  testWidgets(
    'active form uses V4 time controls and heals from the selected pool in place',
    (tester) async {
      await size(tester);
      final commands = Commands();
      await show(
        tester,
        commands,
        english: true,
        slots: const [
          {
            'id': 'regular:1',
            'level': 1,
            'labelEn': 'Regular',
            'remaining': 0,
            'availabilityEn': '0/4',
          },
          {
            'id': 'pact',
            'pact': true,
            'level': 2,
            'labelEn': 'Pact',
            'remaining': 1,
            'availabilityEn': '1/2',
          },
        ],
      );
      expect(find.text('Wolf'), findsOneWidget);
      expect(find.text('Form HP 4/11 · Original HP 21/30'), findsOneWidget);
      expect(find.text('Remaining 20:01 · Equipment merged'), findsOneWidget);
      expect(find.text('Revert · bonus'), findsOneWidget);
      final elapsed = find.byKey(const ValueKey('wild-shape-elapsed'));
      final advance = find.widgetWithText(OutlinedButton, 'Advance time');
      for (final invalid in ['0', '3.5', '1441']) {
        await tester.enterText(elapsed, invalid);
        await tester.pumpAndSettle();
        expect(tester.widget<OutlinedButton>(advance).onPressed, isNull);
      }
      await tester.enterText(elapsed, '3');
      await tester.pumpAndSettle();
      await press(tester, 'Advance time');
      commands.check('wild-shape-time', {'seconds': 180});
      expect(find.byType(AlertDialog), findsNothing);

      await pick<String>(
        tester,
        'Form healing spell slot',
        'Pact · Level 2 · 1/2',
      );
      await press(tester, 'Heal 2d8 · bonus');
      commands.check('combat-wild-shape-healing', {
        'pool': 'pact',
        'slotLevel': 2,
      });
      expect(find.byType(AlertDialog), findsNothing);
    },
  );

  testWidgets('Ink Cloud tracks its action, Dash, duration and separate area', (
    tester,
  ) async {
    await size(tester);
    final commands = Commands();
    await show(
      tester,
      commands,
      plan: {
        ...controls,
        'formActionSources': ['surge'],
        'traits': {
          'ink': {'radius': 20, 'spent': false},
        },
      },
    );
    await enter(tester, '墨云位置', '石桥水下');
    final submit = find.widgetWithText(FilledButton, '释放墨云');
    expect(tester.widget<FilledButton>(submit).onPressed, isNull);
    await press(tester, '当前在水下');
    expect(tester.widget<FilledButton>(submit).onPressed, isNull);
    await pick<String>(tester, '墨云动作来源', '动作如潮');
    await press(tester, '释放墨云');
    expect(find.byType(AlertDialog), findsNothing);
    commands.check('wild-shape-ink', {
      'shapeId': 'shape',
      'source': 'surge',
      'location': '石桥水下',
      'underwater': true,
    });
    const cloud = {
      'id': 'ink',
      'location': '石桥水下',
      'radius': 20,
      'remainingSeconds': 54,
      'active': true,
    };
    await show(
      tester,
      commands,
      plan: {
        ...controls,
        'traits': {
          'inkClouds': [
            {...cloud, 'dashReady': true},
          ],
        },
      },
    );
    await press(tester, '墨云后附赠疾走');
    commands.check('wild-shape-ink-dash', {'id': 'ink'});
    await show(
      tester,
      commands,
      druid: const {},
      plan: {
        'traits': {
          'inkClouds': [cloud],
        },
      },
    );
    expect(find.text('半径 20 尺 · 重度遮蔽 · 剩余 54 秒'), findsOneWidget);
    final dash = find.widgetWithText(OutlinedButton, '墨云后附赠疾走');
    expect(tester.widget<OutlinedButton>(dash).onPressed, isNull);
    await enter(tester, '墨云经过秒数', '0');
    final advance = find.widgetWithText(OutlinedButton, '推进墨云时间');
    expect(tester.widget<OutlinedButton>(advance).onPressed, isNull);
    await enter(tester, '墨云经过秒数', '11');
    await press(tester, '推进墨云时间');
    commands.check('wild-shape-ink-time', {'seconds': 11});
    final disperse = find.widgetWithText(OutlinedButton, '记录水流驱散');
    expect(tester.widget<OutlinedButton>(disperse).onPressed, isNull);
    await press(tester, '强水流实际驱散了此墨云');
    await press(tester, '记录水流驱散');
    expect(find.byType(AlertDialog), findsNothing);
    commands.check('wild-shape-ink-dispersed', {
      'id': 'ink',
      'currentConfirmed': true,
    });
  });

  testWidgets(
    'Blood Drain gates attacks and preserves owed HP loss on reversion',
    (tester) async {
      await size(tester);
      final commands = Commands();
      const drain = {
        'id': 'drain',
        'target': '看守',
        'attached': true,
        'selfReady': true,
        'pendingTurns': [7, 8],
        'applied': false,
        'drained': 0,
      };
      await show(
        tester,
        commands,
        druid: {
          'shape': {
            'id': 'shape',
            'form': {
              'name': '吸血蚊',
              'actions': [
                {
                  'id': 'blood-drain',
                  'nameEn': 'Blood Drain',
                  'attackBonus': 5,
                },
              ],
            },
          },
        },
        plan: {
          ...controls,
          'traits': {
            'attached': true,
            'bloodDrains': [drain],
          },
        },
        attackActions: {
          'canStart': true,
          'actionSources': [
            {'source': 'normal'},
          ],
        },
      );
      expect(
        tester
            .widget<OutlinedButton>(
              find.widgetWithText(OutlinedButton, '命中 +5'),
            )
            .onPressed,
        isNull,
      );
      final detach = find.widgetWithText(OutlinedButton, '记录脱离');
      expect(tester.widget<OutlinedButton>(detach).onPressed, isNull);
      await press(tester, '确认脱离，应用会扣除 5 尺移动');
      await press(tester, '记录脱离');
      expect(find.byType(AlertDialog), findsNothing);
      commands.check('wild-shape-drain-detach', {
        'id': 'drain',
        'method': 'self',
        'confirmed': true,
      });
      await show(
        tester,
        commands,
        druid: const {},
        plan: {
          'traits': {
            'bloodDrains': [
              {
                ...drain,
                'attached': false,
                'selfReady': false,
                'reason': 'form-ended',
                'applied': true,
              },
            ],
          },
        },
      );
      await press(tester, '掷回合开始失血');
      commands.check('wild-shape-drain-tick', {
        'id': 'drain',
        'triggerTurn': 7,
      });
      expect(
        tester
            .widget<OutlinedButton>(
              find.widgetWithText(OutlinedButton, '关闭吸血记录'),
            )
            .onPressed,
        isNull,
      );
      await show(
        tester,
        commands,
        druid: const {},
        plan: {
          'traits': {
            'bloodDrains': [
              {
                ...drain,
                'attached': false,
                'selfReady': false,
                'pendingTurns': [8],
                'drained': 7,
                'result': {'die': 4, 'total': 7, 'applied': false},
              },
            ],
          },
        },
      );
      expect(find.text('最近一次失血 · 4 + 3 = 7 点 · 待落实'), findsOneWidget);
      await press(tester, '同步目标记录');
      commands.check('wild-shape-trait-apply', {
        'id': 'drain',
        'kind': 'drain',
      });
    },
  );

  testWidgets('elemental Freeze and Water Susceptibility expose actual state', (
    tester,
  ) async {
    await size(tester);
    final commands = Commands();
    await show(
      tester,
      commands,
      plan: {
        ...controls,
        'movement': {'walk': 10, 'swim': 70},
        'traits': {'waterFreeze': true, 'frozen': true},
      },
    );
    expect(find.text('部分冻结，各移动速度降低 20 尺，持续至自身下回合结束。'), findsOneWidget);
    expect(find.text('游泳 70 ft'), findsOneWidget);
    await show(
      tester,
      commands,
      plan: {
        ...controls,
        'traits': {'waterSusceptibility': true},
      },
    );
    await pick<String>(tester, '遇水原因', '被泼水（加仑）');
    final water = find.widgetWithText(FilledButton, '结算遇水伤害');
    await enter(tester, '遇水份数', '10001');
    await press(tester, '上述遇水实际发生，尚未扣除生命');
    expect(tester.widget<FilledButton>(water).onPressed, isNull);
    await enter(tester, '遇水份数', '5');
    expect(tester.widget<FilledButton>(water).onPressed, isNull);
    await press(tester, '寒冷易伤');
    await press(tester, '上述遇水实际发生，尚未扣除生命');
    await press(tester, '结算遇水伤害');
    expect(find.byType(AlertDialog), findsNothing);
    commands.check('wild-shape-water', {
      'shapeId': 'shape',
      'cause': 'splashed',
      'units': 5,
      'confirmed': true,
      'vulnerable': true,
    });
    await show(
      tester,
      commands,
      druid: const {},
      plan: {
        'traits': {
          'waterDamage': {'total': 10},
        },
      },
    );
    expect(find.text('最近一次遇水伤害 · 10 点寒冷伤害'), findsOneWidget);
  });

  testWidgets('Rampage pays the bonus once and binds a separate Bite to it', (
    tester,
  ) async {
    await size(tester);
    final commands = Commands();
    final animal = {
      'shape': {
        'id': 'shape',
        'form': {
          'name': '巨鬣狗',
          'actions': [
            {'id': 'bite', 'nameEn': 'Bite', 'attackBonus': 5},
          ],
        },
      },
    };
    final rampage = {
      'limit': 25,
      'canStart': true,
      'hits': [
        {'id': 'hit', 'target': '守卫'},
      ],
    };
    await show(
      tester,
      commands,
      druid: animal,
      plan: {
        ...controls,
        'traits': {'rampage': rampage},
      },
    );
    final useRampage = find.widgetWithText(FilledButton, '发动狂暴冲杀');
    expect(tester.widget<FilledButton>(useRampage).onPressed, isNull);
    await press(tester, '已落实此伤害，并由此次近战攻击将该生物降至 0');
    await enter(tester, '狂暴冲杀移动距离', '26');
    expect(tester.widget<FilledButton>(useRampage).onPressed, isNull);
    await enter(tester, '狂暴冲杀移动距离', '20');
    await press(tester, '发动狂暴冲杀');
    expect(find.byType(AlertDialog), findsNothing);
    commands.check('wild-shape-rampage', {
      'hitId': 'hit',
      'reducedToZero': true,
      'movement': 20,
    });
    await show(
      tester,
      commands,
      druid: animal,
      plan: {
        ...controls,
        'bonusReady': false,
        'traits': {
          'rampage': {
            'canBite': true,
            'paid': {'id': 'paid-rampage', 'movement': 20, 'limit': 25},
          },
        },
        'formActions': [
          {'id': 'bite', 'name': '啮咬', 'melee': true},
        ],
      },
    );
    expect(find.text('狂暴冲杀已支付附赠动作，可选择新目标啮咬一次。'), findsOneWidget);
    await enter(tester, '形态攻击目标', '下一名守卫');
    await press(tester, '命中 +5');
    expect(find.byType(AlertDialog), findsNothing);
    commands.check('wild-shape-roll', {
      'shapeId': 'shape',
      'actionId': 'bite',
      'target': '下一名守卫',
      'mode': 'normal',
      'creature': true,
      'targetProne': false,
      'within5': true,
      'charge': false,
      'source': 'rampage',
      'rampageId': 'paid-rampage',
      'kind': 'attack',
    });
  });

  testWidgets(
    'haste and prone requirements are confirmed before a natural roll',
    (tester) async {
      await size(tester);
      final commands = Commands();
      await show(
        tester,
        commands,
        druid: {
          'shape': {
            'id': 'shape',
            'form': {
              'nameEn': 'Warhorse',
              'actions': [
                {'id': 'hooves', 'nameEn': 'Hooves', 'attackBonus': 6},
              ],
            },
          },
        },
        english: true,
        plan: {
          ...controls,
          'formActions': [
            {
              'id': 'hooves',
              'name': '蹄击',
              'melee': true,
              'hit': {'requiresProne': true},
            },
          ],
        },
        attackActions: {
          'canStart': true,
          'actionSources': [
            {'source': 'normal'},
            {'source': 'haste'},
          ],
        },
      );
      expect(find.text('Hooves'), findsOneWidget);
      await pick<String>(
        tester,
        'Form attack source',
        'Haste action · one attack',
      );
      await enter(tester, 'Form attack target', 'Guard 1');
      final attack = find.widgetWithText(OutlinedButton, 'Attack +6');
      expect(tester.widget<OutlinedButton>(attack).onPressed, isNull);
      await press(tester, 'Target is currently prone');
      expect(tester.widget<OutlinedButton>(attack).onPressed, isNull);
      await press(
        tester,
        'Confirmed this additional action is available this turn',
      );
      await press(tester, 'Attack +6');
      commands.check('wild-shape-roll', {
        'shapeId': 'shape',
        'actionId': 'hooves',
        'target': 'Guard 1',
        'mode': 'normal',
        'creature': true,
        'targetProne': true,
        'within5': true,
        'charge': false,
        'source': 'haste',
        'actionAvailable': true,
        'kind': 'attack',
      });
      await enter(tester, 'Form attack target', 'Guard 2');
      expect(tester.widget<OutlinedButton>(attack).onPressed, isNull);
      expect(find.byType(AlertDialog), findsNothing);
    },
  );

  testWidgets(
    'multiattack keeps completed rows and each pending strike binding',
    (tester) async {
      await size(tester);
      final commands = Commands();
      await show(
        tester,
        commands,
        druid: {
          'shape': {
            'id': 'shape',
            'form': {
              'name': '熊',
              'actions': [
                {'id': 'claw', 'nameEn': 'Claw', 'attackBonus': 5},
                {
                  'id': 'bite',
                  'nameEn': 'Bite',
                  'attackBonus': 6,
                  'damage': [
                    {'formula': '2d6+4', 'type': 'piercing'},
                  ],
                },
              ],
            },
          },
          'sequence': {
            'shapeId': 'shape',
            'turn': 8,
            'id': 'multi',
            'strikes': [
              {
                'actionId': 'claw',
                'target': '守卫 1',
                'outcome': 'miss',
                'damageId': 'skipped',
              },
              {
                'actionId': 'bite',
                'target': '守卫 2',
                'natural': 20,
                'attackId': 'recorded',
              },
            ],
          },
        },
        plan: {
          ...controls,
          'formActions': [
            {'id': 'claw', 'name': '爪击'},
            {'id': 'bite', 'name': '啮咬'},
          ],
        },
      );
      expect(find.text('当前多重攻击'), findsOneWidget);
      expect(find.text('1. 爪击 · 守卫 1'), findsOneWidget);
      expect(find.text('已跳过／未命中'), findsOneWidget);
      expect(find.text('2. 啮咬 · 守卫 2'), findsOneWidget);
      expect(find.text('形态命中伤害'), findsNothing);
      await enter(tester, '形态攻击目标', '第三个目标');
      await press(tester, '形态重击伤害');
      commands.check('wild-shape-roll', {
        'shapeId': 'shape',
        'actionId': 'bite',
        'kind': 'damage',
        'target': '守卫 2',
        'hit': true,
        'critical': true,
        'sequenceId': 'multi',
        'index': 1,
      });
      expect(find.byType(AlertDialog), findsNothing);
    },
  );

  testWidgets(
    'a natural Smite stays on the recorded hit and previews the exact critical dice',
    (tester) async {
      await size(tester);
      final commands = Commands();
      final requests = <Json>[];
      const form = {
        'id': 'wolf',
        'name': '狼',
        'actions': [
          {
            'id': 'bite',
            'nameEn': 'Bite',
            'attackBonus': 5,
            'damage': [
              {'type': 'piercing', 'formula': '2d4+2'},
            ],
          },
        ],
      };
      const plan = {
        ...controls,
        'formActions': [
          {'id': 'bite', 'name': '啮咬', 'melee': true},
        ],
      };
      const slots = <Json>[
        {
          'id': 'regular:1',
          'label': '普通',
          'level': 1,
          'availability': '2/2',
          'remaining': 2,
          'total': 2,
        },
        {
          'id': 'pact',
          'label': '契约',
          'level': 2,
          'availability': '1/1',
          'remaining': 1,
          'total': 1,
        },
      ];
      Future<Json> preview(Json payload) async {
        requests.add(payload);
        final smite = jsonMap(jsonMap(payload['classOptions'])['smite']);
        final isCritical = payload['singleId'] != null;
        final parts = [
          {
            'id': 'natural:0',
            'name': '啮咬',
            'nameEn': 'Bite',
            'damageType': 'piercing',
            'count': isCritical ? 4 : 2,
            'die': 4,
            'bonus': 2,
          },
          if (smite.isNotEmpty)
            {
              'id': 'class:smite',
              'name': '至圣斩',
              'nameEn': 'Divine Smite',
              'damageType': 'radiant',
              'count':
                  ((smite['level'] as int) +
                      1 +
                      (smite['undeadOrFiend'] == true ? 1 : 0)) *
                  (isCritical ? 2 : 1),
              'die': 8,
              'bonus': 0,
            },
        ];
        return {
          isCritical ? 'critical' : 'normal': {'ready': true, 'parts': parts},
        };
      }

      Future<void> open({bool recorded = false}) => show(
        tester,
        commands,
        plan: plan,
        slots: slots,
        extraCombat: const {
          'weaponHitFeatures': {'smite': true},
        },
        loadDamagePreview: preview,
        attackActions: const {
          'canStart': true,
          'actionSources': [
            {'source': 'normal'},
          ],
        },
        druid: {
          'shape': {'id': 'shape', 'form': form},
          if (recorded)
            'singleAttacks': [
              {
                'id': 'pending',
                'shapeId': 'shape',
                'turn': 8,
                'actionId': 'bite',
                'target': '墓穴卫兵',
                'attackId': 'natural20',
                'natural': 20,
                'payment': {'kind': 'action'},
                'hitOptions': {'creature': true, 'charge': false},
              },
            ],
        },
      );
      Future<void> settlePreview() async {
        await tester.pump(const Duration(milliseconds: 160));
        await tester.pumpAndSettle();
      }

      await open();
      await enter(tester, '形态攻击目标', '墓穴卫兵');
      await pick<String>(tester, '至圣斩法术位', '契约 · 2环 · 1/1');
      await press(tester, '目标是不死生物或邪魔（额外 1d8）');
      await settlePreview();
      expect(find.textContaining('至圣斩 4d8 光耀'), findsOneWidget);
      expect(commands.calls, isEmpty);

      await press(tester, '命中 +5');
      expect(commands.calls.single.$2['kind'], 'attack');
      expect(commands.calls.single.$2, isNot(contains('classOptions')));
      await open(recorded: true);
      await settlePreview();
      expect(find.textContaining('啮咬 4d4+2 穿刺'), findsOneWidget);
      expect(find.textContaining('至圣斩 8d8 光耀'), findsOneWidget);
      expect(requests.last['singleId'], 'pending');
      expect(find.text('形态命中伤害'), findsNothing);
      await press(tester, '形态重击伤害');
      commands.check('wild-shape-roll', {
        'shapeId': 'shape',
        'actionId': 'bite',
        'singleId': 'pending',
        'target': '墓穴卫兵',
        'kind': 'damage',
        'hit': true,
        'critical': true,
        'classOptions': {
          'smite': {'pool': 'pact', 'level': 2, 'undeadOrFiend': true},
        },
      });
      expect(find.byType(AlertDialog), findsNothing);
    },
  );

  testWidgets(
    'domain options and Flourish prepare one pending natural hit in place',
    (tester) async {
      await size(tester);
      final commands = Commands();
      final requests = <Json>[];
      Future<Json> preview(Json draft) async {
        requests.add(draft);
        final classes = jsonMap(draft['classOptions']);
        final cleric = jsonMap(draft['cleric']);
        final thunder =
            jsonMap(classes['divineStrike'])['damageType'] == 'thunder';
        final parts = [
          {
            'name': '啮咬',
            'nameEn': 'Bite',
            'damageType': 'piercing',
            'count': 2,
            'die': 4,
            'bonus': 2,
          },
          if (thunder)
            {
              'name': '神圣打击',
              'nameEn': 'Divine Strike',
              'damageType': 'thunder',
              'count': 1,
              'die': 8,
              'maximized': cleric['maximize'] == true,
            },
          if (classes['flourish'] != null)
            {
              'name': '剑舞',
              'nameEn': 'Flourish',
              'damageType': 'piercing',
              'count': 1,
              'die': 6,
            },
        ];
        return {
          'normal': {
            'ready': cleric['graveId'] == null || cleric['firstHit'] == true,
            'canMaximize': thunder,
            'parts': parts,
          },
          'graves': [
            {'id': 'curse', 'target': '队长', 'status': 'active'},
          ],
        };
      }

      await show(
        tester,
        commands,
        druid: {
          'shape': {
            'id': 'shape',
            'form': {
              'name': '狼',
              'actions': [
                {
                  'id': 'bite',
                  'nameEn': 'Bite',
                  'attackBonus': 4,
                  'damage': [
                    {'formula': '2d4+2', 'type': 'piercing'},
                  ],
                },
              ],
            },
          },
          'singleAttacks': [
            {
              'id': 'saved',
              'shapeId': 'shape',
              'turn': 8,
              'actionId': 'bite',
              'attackId': 'hit',
              'target': '队长',
              'natural': 15,
              'hitOptions': {'creature': true},
              'payment': {'kind': 'action'},
            },
          ],
        },
        plan: {
          ...controls,
          'formActions': [
            {'id': 'bite', 'name': '啮咬', 'melee': true},
          ],
        },
        extraCombat: const {
          'weaponHitFeatures': {
            'stunning': {'remaining': 2},
          },
          'clericFeatures': {
            'channel': 1,
            'destructiveWrath': true,
            'divineStrikeReady': true,
            'divineStrikes': [
              {
                'featureId': 'tempest-8',
                'name': '风暴打击',
                'types': ['thunder', 'radiant'],
              },
            ],
          },
          'bardColleges': {
            'flourish': true,
            'masterFlourish': true,
            'inspiration': 0,
          },
        },
        loadDamagePreview: preview,
      );
      Future<void> settlePreview() async {
        await tester.pump(const Duration(milliseconds: 160));
        await tester.pumpAndSettle();
      }

      await settlePreview();
      await pick<String>(tester, '神圣打击', '风暴打击');
      await press(tester, '震慑拳：消耗 1 气，记录目标体质豁免');
      await settlePreview();
      await press(tester, '毁灭狂怒：雷鸣／闪电取最大值 · 1 次');
      await pick<String>(tester, '往墓之途目标', '队长 · 等待首次命中');
      await pick<String>(tester, '剑舞', '挥砍 · 附近目标');
      await press(tester, '大师剑舞：d6，不消耗激励');
      await settlePreview();

      final roll = find.widgetWithText(FilledButton, '形态命中伤害');
      expect(tester.widget<FilledButton>(roll).onPressed, isNull);
      await press(tester, '本击是诅咒后你或盟友对该目标的首次命中');
      await enter(tester, '其他可见且在自身 5 尺内的目标（逗号分隔）', '队长');
      await settlePreview();
      expect(tester.widget<FilledButton>(roll).onPressed, isNull);
      await enter(tester, '其他可见且在自身 5 尺内的目标（逗号分隔）', '守卫甲，守卫乙');
      await pick<String>(tester, '目标 · 雷鸣', '抗性');
      await settlePreview();
      expect(find.textContaining('神圣打击 1d8 雷鸣（最大）'), findsOneWidget);
      expect(requests.last['singleId'], 'saved');
      await press(tester, '形态命中伤害');
      commands.check('wild-shape-roll', {
        'shapeId': 'shape',
        'singleId': 'saved',
        'actionId': 'bite',
        'target': '队长',
        'kind': 'damage',
        'hit': true,
        'critical': false,
        'classOptions': {
          'divineStrike': {'featureId': 'tempest-8', 'damageType': 'thunder'},
          'stunning': true,
          'flourish': {'kind': 'slashing', 'master': true},
        },
        'cleric': {
          'maximize': true,
          'graveId': 'curse',
          'firstHit': true,
          'modifiers': [
            {'type': 'thunder', 'resistant': true, 'immune': false},
          ],
        },
        'bard': {
          'slashingTargets': ['守卫甲', '守卫乙'],
          'move': false,
        },
      });
      expect(find.byType(AlertDialog), findsNothing);
    },
  );

  testWidgets('natural opportunity attack binds charge and fear choices', (
    tester,
  ) async {
    await size(tester);
    final commands = Commands();
    const animal = {
      'shape': {
        'id': 'shape',
        'form': {
          'name': '狮子',
          'actions': [
            {'id': 'claw', 'nameEn': 'Claw', 'attackBonus': 5},
          ],
        },
      },
    };
    final plan = {
      ...controls,
      'canUseOpportunity': true,
      'frightened': true,
      'packTactics': true,
      'formActions': [
        {
          'id': 'claw',
          'name': '爪击',
          'melee': true,
          'hit': {
            'charge': {'bonusAction': 'Bite'},
          },
        },
      ],
    };
    await show(tester, commands, druid: animal, plan: plan, ownTurn: false);
    await pick<String>(tester, '形态攻击来源', '机会攻击 · 反应');
    await enter(tester, '形态攻击目标', '狼人');
    final roll = find.widgetWithText(OutlinedButton, '命中 +5');
    expect(tester.widget<OutlinedButton>(roll).onPressed, isNull);
    await press(tester, '已确认可见敌人离开触及，且满足机会攻击触发条件');
    await press(tester, '集群战术：该生物旁 5 尺内有未失能盟友');
    await press(tester, '恐惧来源在视线内');
    await press(tester, '本回合已先向该目标直线移动至少 20 尺');
    await press(tester, '命中 +5');
    expect(find.byType(AlertDialog), findsNothing);
    commands.check('wild-shape-roll', {
      'shapeId': 'shape',
      'actionId': 'claw',
      'kind': 'attack',
      'target': '狼人',
      'mode': 'normal',
      'creature': true,
      'targetProne': false,
      'within5': true,
      'source': 'reaction',
      'opportunityConfirmed': true,
      'charge': true,
      'packTactics': true,
      'fearSourceVisible': true,
    });
  });

  testWidgets('persisted webs roll escape and adjust damage after reversion', (
    tester,
  ) async {
    await size(tester);
    final commands = Commands();
    const web = {
      'id': 'web-target',
      'kind': 'web',
      'target': '斥候',
      'shapeId': 'old-form',
      'status': 'pending-hit',
      'natural': 20,
      'dc': 12,
      'webHp': 5,
      'restrained': true,
    };
    Future<void> showWeb(Json effect) => show(
      tester,
      commands,
      druid: {
        'targets': [effect],
      },
      plan: const {},
    );
    await showWeb(web);
    expect(
      tester
          .widget<OutlinedButton>(find.widgetWithText(OutlinedButton, '蛛网未命中'))
          .onPressed,
      isNull,
    );
    await press(tester, '确认蛛网命中');
    expect(find.byType(AlertDialog), findsNothing);
    commands.check('wild-shape-web-hit', {
      'id': 'web-target',
      'hit': true,
      'immune': false,
    });
    await showWeb({...web, 'status': 'active'});
    final escape = find.widgetWithText(FilledButton, '结算挣脱');
    expect(tester.widget<FilledButton>(escape).onPressed, isNull);
    await pick<String>(tester, '目标结算方式', '应用内掷骰');
    expect(tester.widget<FilledButton>(escape).onPressed, isNull);
    await press(tester, '目标已使用动作尝试挣脱');
    await enter(tester, '目标加值', '-2');
    await press(tester, '结算挣脱');
    commands.check('wild-shape-target-escape', {
      'id': 'web-target',
      'method': 'strength',
      'actionConfirmed': true,
      'bonus': -2,
      'mode': 'normal',
    });
    expect(tester.widget<FilledButton>(escape).onPressed, isNull);
    await pick<String>(tester, '蛛网所受伤害类型', '火焰');
    await enter(tester, '蛛网原始伤害', '3');
    expect(find.text('调整后伤害 6'), findsOneWidget);
    await press(tester, '记录蛛网伤害');
    expect(find.byType(AlertDialog), findsNothing);
    commands.check('wild-shape-web-damage', {
      'id': 'web-target',
      'amount': 3,
      'damageType': 'fire',
    });
  });

  testWidgets(
    'grapple confirms the escape action and keeps separate end reasons',
    (tester) async {
      await size(tester);
      final commands = Commands();
      await show(
        tester,
        commands,
        druid: const {
          'targets': [
            {
              'id': 'grapple-target',
              'kind': 'grapple',
              'status': 'active',
              'target': '斥候',
              'capacity': 1,
              'dc': 16,
              'restrained': true,
              'applied': true,
            },
          ],
        },
        plan: const {},
      );
      final escape = find.widgetWithText(FilledButton, '结算挣脱');
      await pick<String>(tester, '目标结算方式', '桌上已判定失败');
      await press(tester, '目标已使用动作尝试挣脱');
      expect(tester.widget<FilledButton>(escape).onPressed, isNotNull);
      await pick<String>(tester, '抓抱挣脱检定', '敏捷（体操）');
      expect(tester.widget<FilledButton>(escape).onPressed, isNull);
      await press(tester, '目标已使用动作尝试挣脱');
      await press(tester, '结算挣脱');
      commands.check('wild-shape-target-escape', {
        'id': 'grapple-target',
        'method': 'acrobatics',
        'actionConfirmed': true,
        'outcome': 'failed',
      });
      await press(tester, '释放抓抱');
      commands.check('wild-shape-target-end', {
        'id': 'grapple-target',
        'reason': 'released',
      });
      await press(tester, '目标已离开触及范围');
      commands.check('wild-shape-target-end', {
        'id': 'grapple-target',
        'reason': 'out-of-reach',
      });
      expect(find.byType(AlertDialog), findsNothing);
    },
  );

  testWidgets('knockdown and Pounce use distinct bound actions', (
    tester,
  ) async {
    await size(tester);
    final commands = Commands();
    const bonus = {'actionId': 'bite', 'turn': 8, 'target': '斥候'};
    const effect = {
      'id': 'prone-target',
      'shapeId': 'shape',
      'kind': 'prone',
      'target': '斥候',
      'status': 'pending',
      'dc': 13,
      'bonus': bonus,
    };
    Future<void> showEffect(Json entry) => show(
      tester,
      commands,
      druid: {
        ...base,
        'targets': [entry],
      },
      plan: {
        ...controls,
        'formActions': [
          {'id': 'bite', 'name': '啮咬'},
        ],
      },
    );
    await showEffect(effect);
    final save = find.widgetWithText(FilledButton, '结算力量豁免');
    expect(tester.widget<FilledButton>(save).onPressed, isNull);
    await press(tester, '目标原先已倒地');
    await pick<String>(tester, '目标结算方式', '应用内掷骰');
    await enter(tester, '目标加值', '3');
    await press(tester, '结算力量豁免');
    commands.check('wild-shape-target-save', {
      'id': 'prone-target',
      'bonus': 3,
      'mode': 'normal',
      'alreadyProne': true,
    });
    await showEffect({
      ...effect,
      'status': 'saved',
      'applied': true,
      'bonus': {...bonus, 'eligible': true},
    });
    final attack = find.widgetWithText(FilledButton, '掷附赠攻击');
    final direct = find.widgetWithText(FilledButton, '附赠攻击命中伤害');
    expect(tester.widget<FilledButton>(attack).onPressed, isNull);
    expect(tester.widget<FilledButton>(direct).onPressed, isNull);
    await press(tester, '确认同一目标当前仍倒地');
    await press(tester, '附赠攻击命中伤害');
    commands.check('wild-shape-roll', {
      'shapeId': 'shape',
      'actionId': 'bite',
      'bonusId': 'prone-target',
      'target': '斥候',
      'creature': true,
      'targetProne': true,
      'mode': 'normal',
      'within5': true,
      'charge': false,
      'kind': 'damage',
      'critical': false,
      'hit': true,
    });
    await press(tester, '掷附赠攻击');
    expect(find.byType(AlertDialog), findsNothing);
    commands.check('wild-shape-roll', {
      'shapeId': 'shape',
      'actionId': 'bite',
      'bonusId': 'prone-target',
      'target': '斥候',
      'creature': true,
      'targetProne': true,
      'kind': 'attack',
      'mode': 'normal',
      'within5': true,
      'charge': false,
    });
    await showEffect({
      ...effect,
      'status': 'saved',
      'applied': true,
      'bonus': {...bonus, 'eligible': true, 'attackId': 'roll', 'natural': 20},
    });
    expect(find.text('附赠攻击命中伤害'), findsNothing);
    await press(tester, '附赠攻击重击伤害');
    commands.check('wild-shape-roll', {
      'shapeId': 'shape',
      'actionId': 'bite',
      'bonusId': 'prone-target',
      'target': '斥候',
      'creature': true,
      'targetProne': true,
      'kind': 'damage',
      'critical': true,
      'hit': true,
    });
  });

  testWidgets('venom tracks tabletop verdict, app damage and zero HP result', (
    tester,
  ) async {
    await size(tester);
    final commands = Commands();
    const rider = {
      'id': 'poison-target',
      'target': '斥候',
      'dc': 11,
      'formula': '2d8',
      'half': true,
      'zero': true,
    };
    Future<void> showRider(Json entry) => show(
      tester,
      commands,
      druid: {
        'venom': [entry],
      },
      plan: const {},
    );
    await showRider(rider);
    final roll = find.widgetWithText(FilledButton, '结算毒伤');
    expect(tester.widget<FilledButton>(roll).onPressed, isNull);
    await pick<String>(tester, '毒素豁免结果', '桌上已判定成功');
    await press(tester, '毒素抗性');
    await press(tester, '结算毒伤');
    commands.check('wild-shape-venom', {
      'id': 'poison-target',
      'outcome': 'passed',
      'resistant': true,
    });
    await showRider({
      ...rider,
      'result': {'outcome': 'passed', 'rolled': 9, 'damage': 2},
    });
    await press(tester, '此次毒伤使目标降至 0 生命');
    await press(tester, '确认已落实毒伤');
    expect(find.byType(AlertDialog), findsNothing);
    commands.check('wild-shape-venom-applied', {
      'id': 'poison-target',
      'reducedToZero': true,
    });
  });

  testWidgets(
    'swallow binds its grapple and preselected damage in the same card',
    (tester) async {
      await size(tester);
      final commands = Commands();
      const animal = {
        'shape': {
          'id': 'toad',
          'form': {
            'id': 'giant-toad',
            'name': '巨蟾蜍',
            'actions': [
              {
                'id': 'bite',
                'nameEn': 'Bite',
                'attackBonus': 4,
                'damage': [
                  {'formula': '1d10+2', 'type': 'piercing'},
                ],
              },
            ],
          },
        },
      };
      const plan = {
        ...controls,
        'formActionSources': ['normal'],
        'formActions': [
          {'id': 'bite', 'name': '啮咬', 'melee': true},
        ],
        'swallow': {
          'size': 'Medium',
          'targets': [
            {'id': 'grip', 'target': '守卫', 'restrained': true},
            {'id': 'grip-2', 'target': '斥候', 'restrained': false},
          ],
        },
      };
      const slots = <Json>[
        {
          'id': 'regular:1',
          'label': '普通',
          'level': 1,
          'availability': '2/2',
          'remaining': 2,
          'total': 2,
        },
      ];
      const classData = {
        'weaponHitFeatures': {'smite': true},
      };
      await show(
        tester,
        commands,
        druid: animal,
        plan: plan,
        slots: slots,
        extraCombat: classData,
      );
      final attack = find.widgetWithText(FilledButton, '吞咽命中 +4');
      final blind = find.widgetWithText(CheckboxListTile, '吞咽目标免疫目盲');
      await press(tester, '吞咽目标免疫目盲');
      await pick<String>(tester, '吞咽目标', '斥候');
      expect(tester.widget<CheckboxListTile>(blind).value, isFalse);
      await pick<String>(tester, '吞咽目标', '守卫');
      await pick<String>(tester, '吞咽目标体型', '大型');
      expect(tester.widget<FilledButton>(attack).onPressed, isNull);
      await pick<String>(tester, '吞咽目标体型', '小型');
      await press(tester, '吞咽目标免疫目盲');
      final swallowSlot = find.descendant(
        of: find.byKey(const ValueKey('druid-swallow')),
        matching: find.widgetWithText(
          DropdownButtonFormField<String>,
          '至圣斩法术位',
        ),
      );
      await tester.ensureVisible(swallowSlot);
      await tester.tap(swallowSlot);
      await tester.pumpAndSettle();
      await tester.tap(find.text('普通 · 1环 · 2/2').last);
      await tester.pumpAndSettle();
      expect(find.text('吞咽暴击伤害'), findsNothing);
      await press(tester, '吞咽命中 +4');
      expect(find.byType(AlertDialog), findsNothing);
      commands.check('wild-shape-roll', {
        'shapeId': 'toad',
        'actionId': 'bite',
        'target': '守卫',
        'mode': 'normal',
        'source': 'normal',
        'kind': 'attack',
        'swallow': true,
        'swallowSize': 'Small',
        'swallowBlindImmune': true,
        'swallowRestrainedImmune': false,
      });
      await show(
        tester,
        commands,
        plan: {...plan, 'formActionSources': []},
        slots: slots,
        extraCombat: classData,
        druid: {
          ...animal,
          'singleAttacks': [
            {
              'shapeId': 'toad',
              'turn': 8,
              'id': 'bite-draft',
              'actionId': 'bite',
              'target': '守卫',
              'attackId': 'b1',
              'natural': 20,
              'swallow': {
                'size': 'Small',
                'grappleId': 'grip',
                'blindImmune': true,
              },
            },
          ],
        },
      );
      expect(find.textContaining('守卫 · d20 = 20'), findsOneWidget);
      expect(find.text('形态重击伤害'), findsNothing);
      expect(find.text('吞咽命中伤害'), findsNothing);
      final target = find.widgetWithText(
        DropdownButtonFormField<String>,
        '吞咽目标',
      );
      final dropdown = find.descendant(
        of: target,
        matching: find.byType(DropdownButton<String>),
      );
      expect(tester.widget<DropdownButton<String>>(dropdown).onChanged, isNull);
      await press(tester, '吞咽暴击伤害');
      commands.check('wild-shape-roll', {
        'shapeId': 'toad',
        'actionId': 'bite',
        'kind': 'damage',
        'target': '守卫',
        'hit': true,
        'critical': true,
        'singleId': 'bite-draft',
        'classOptions': {
          'smite': {'pool': 'regular', 'level': 1, 'undeadOrFiend': false},
        },
      });
    },
  );

  testWidgets(
    'fire entry is once per creature and burning requires a confirmed target turn',
    (tester) async {
      await size(tester);
      final commands = Commands();
      await show(
        tester,
        commands,
        ownTurn: false,
        extraCombat: const {'cannotAct': true},
        druid: const {
          'shape': {
            'id': 'fire',
            'form': {'id': 'fire-elemental', 'name': '火元素'},
          },
          'fireEntries': [
            {'target': 'Guard', 'turn': 8},
          ],
        },
      );
      await enter(tester, '火焰形态目标', 'guard');
      await press(tester, '上述触发实际发生');
      final submit = find.widgetWithText(FilledButton, '记录火焰触发');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await pick<String>(tester, '火焰触发原因', '该生物触碰了形态');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '火焰抗性');
      await press(tester, '上述触发实际发生');
      await press(tester, '记录火焰触发');
      expect(find.byType(AlertDialog), findsNothing);
      commands.check('wild-shape-fire-contact', {
        'shapeId': 'fire',
        'target': 'guard',
        'cause': 'touched',
        'confirmed': true,
        'resistant': true,
      });
      await showPanel(
        tester,
        NativeShapeSpecialResults(
          command: commands.run,
          busy: false,
          effects: const [
            {
              'id': 'burn',
              'kind': 'burn',
              'target': 'Guard',
              'status': 'active',
              'formula': '1d10',
              'damageType': 'fire',
              'applied': true,
              'tickTurn': 9,
            },
          ],
        ),
      );
      expect(find.byType(AlertDialog), findsNothing);
      final roll = find.widgetWithText(FilledButton, '掷持续伤害');
      expect(tester.widget<FilledButton>(roll).onPressed, isNull);
      await press(tester, '目标已开始本回合');
      await press(tester, '掷持续伤害');
      expect(tester.widget<FilledButton>(roll).onPressed, isNull);
      final end = find.widgetWithText(OutlinedButton, '记录火焰已扑灭');
      expect(tester.widget<OutlinedButton>(end).onPressed, isNull);
      await press(tester, '一名生物已使用动作扑灭火焰');
      expect(tester.widget<OutlinedButton>(end).onPressed, isNotNull);
      commands.check('wild-shape-special-tick', {
        'id': 'burn',
        'triggerTurn': 9,
        'targetTurnConfirmed': true,
      });
    },
  );

  testWidgets(
    'Whelm keeps target immunities, containment and the helper action on the result card',
    (tester) async {
      await size(tester);
      final commands = Commands();
      const effect = {
        'id': 'whelm-target',
        'target': '守卫',
        'kind': 'whelm',
        'formula': '2d8+4',
        'damageType': 'bludgeoning',
        'dc': 15,
        'initial': {'raw': 13},
      };
      Future<void> result(Json fields) => showPanel(
        tester,
        NativeShapeSpecialResults(
          effects: [
            {...effect, ...fields},
          ],
          busy: false,
          command: commands.run,
        ),
      );

      await result(const {'status': 'pending-save'});
      await press(tester, '目标免疫束缚');
      await press(tester, '目标能水下呼吸');
      await pick<String>(tester, '目标结算方式', '桌上已判定失败');
      await press(tester, '结算豁免与伤害');
      commands.check('wild-shape-special-save', {
        'id': 'whelm-target',
        'outcome': 'failed',
        'grappleImmune': false,
        'restrainedImmune': true,
        'waterBreathing': true,
      });

      final contain = find.widgetWithText(FilledButton, '卷入此目标');
      final leaveOut = find.widgetWithText(OutlinedButton, '容量已满，留在外面');
      await result(const {
        'status': 'choose-capture',
        'capacity': true,
        'canContain': true,
      });
      expect(tester.widget<FilledButton>(contain).onPressed, isNull);
      expect(tester.widget<OutlinedButton>(leaveOut).onPressed, isNull);
      await result(const {
        'status': 'choose-capture',
        'capacity': true,
        'canContain': true,
        'applied': true,
      });
      await press(tester, '卷入此目标');
      commands.check('wild-shape-whelm-capture', {
        'id': 'whelm-target',
        'capture': true,
      });

      await result(const {'status': 'active', 'applied': true});
      await pick<String>(tester, '挣脱方式', '援助者力量检定拉出');
      await press(tester, '目标或援助者已使用动作');
      final escape = find.widgetWithText(FilledButton, '结算挣脱');
      expect(tester.widget<FilledButton>(escape).onPressed, isNull);
      await press(tester, '援助者在水元素 5 尺内');
      await pick<String>(tester, '目标结算方式', '桌上已判定成功');
      await press(tester, '结算挣脱');
      commands.check('wild-shape-whelm-escape', {
        'id': 'whelm-target',
        'outcome': 'passed',
        'method': 'pull-strength',
        'actionConfirmed': true,
        'helperWithin5': true,
      });
      expect(tester.widget<FilledButton>(escape).onPressed, isNull);
      expect(find.byType(AlertDialog), findsNothing);
    },
  );

  testWidgets(
    'merged equipment remains eligible on re-transform, and fit resets when the form changes',
    (tester) async {
      await size(tester);
      final commands = Commands();
      await show(tester, commands);
      expect(find.textContaining('形态生命 4/11 · 本体生命 21/30'), findsOneWidget);
      await press(tester, '选择另一形态');
      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('1/2 · 2 小时 · CR ≤ 1'), findsOneWidget);
      final search = find.widgetWithText(TextField, '搜索形态');
      await tester.ensureVisible(search);
      await tester.enterText(search, 'Bear');
      await tester.pumpAndSettle();
      await pick<String>(tester, '形态', '熊 · CR 1 · HP 34');
      expect(find.text('AC 11 · HP 34 · 4d10 · 消耗 1 次'), findsOneWidget);
      expect(find.text('变形时的装备'), findsOneWidget);
      await pick<String>(tester, '斗篷 × 1 · 已穿戴／持用', '保留穿戴／携带');
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('wild-shape-picker')),
          matching: find.text('木棍 × 1'),
        ),
        findsNothing,
      );
      await press(tester, 'DM 已确认此形态能够穿戴或使用这件装备');
      await tester.ensureVisible(search);
      await tester.enterText(search, 'Lion');
      await tester.pumpAndSettle();
      await pick<String>(tester, '形态', '狮子 · CR 1 · HP 26');
      await press(tester, '角色曾经见过这种野兽');
      final bonus = find.widgetWithText(FilledButton, '变形 · 附赠');
      expect(tester.widget<FilledButton>(bonus).onPressed, isNull);
      await press(tester, '改用动作变形');
      final submit = find.widgetWithText(FilledButton, '变形 · 动作');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, 'DM 已确认此形态能够穿戴或使用这件装备');
      await press(tester, '变形 · 动作');
      commands.check('wild-shape', {
        'formId': 'lion',
        'seen': true,
        'timing': 'action',
        'equipmentChoices': [
          {'itemKey': 'merged', 'mode': 'retained', 'fitConfirmed': true},
        ],
      });
    },
  );

  testWidgets(
    'recovery requires equipment fit only in form and healing spends an available slot',
    (tester) async {
      await size(tester);
      final commands = Commands();
      await show(
        tester,
        commands,
        slots: const [
          {
            'id': 'regular:1',
            'label': '普通',
            'availability': '0/4',
            'level': 1,
            'remaining': 0,
          },
          {
            'id': 'pact',
            'label': '契约',
            'availability': '1/2',
            'level': 2,
            'remaining': 1,
            'pact': true,
          },
        ],
      );
      await pick<String>(tester, '形态治疗法术位', '契约 · 2环 · 1/2');
      await press(tester, '治疗 2d8 · 附赠');
      expect(find.byType(AlertDialog), findsNothing);
      commands.check('combat-wild-shape-healing', {
        'pool': 'pact',
        'slotLevel': 2,
      });
      await press(tester, '取回物品');
      await press(tester, '已完成物品交互或所需动作');
      final submit = find.widgetWithText(FilledButton, '取回物品');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '已确认此形态可以携带或使用该装备');
      await tester.tap(submit);
      await tester.pumpAndSettle();
      commands.check('recover-form-equipment', {
        'itemKey': 'dropped',
        'shapeId': 'shape',
        'interactionConfirmed': true,
        'fitConfirmed': true,
      });
      await show(
        tester,
        commands,
        druid: const {},
        plan: {...controls, 'active': false},
      );
      await press(tester, '取回物品');
      expect(find.text('已确认此形态可以携带或使用该装备'), findsNothing);
      await press(tester, '已完成物品交互或所需动作');
      await tester.tap(submit);
      await tester.pumpAndSettle();
      commands.check('recover-form-equipment', {
        'itemKey': 'dropped',
        'shapeId': null,
        'interactionConfirmed': true,
        'fitConfirmed': false,
      });
    },
  );

  testWidgets(
    'Whelm uses the inline English area card and observes the recharge window',
    (tester) async {
      await size(tester);
      final commands = Commands();
      Future<void> whelm({Json? spent}) => show(
        tester,
        commands,
        english: true,
        plan: {
          ...controls,
          'formActionSources': ['normal'],
        },
        druid: {
          'shape': {
            'id': 'water',
            'form': {
              'id': 'water-elemental',
              'nameEn': 'Water Elemental',
              'actions': [
                {'id': 'whelm-4', 'nameEn': 'Whelm'},
              ],
            },
            if (spent != null) 'spentActions': {'whelm-4': spent},
          },
        },
      );
      await whelm();
      expect(find.text('Whelm · Action · 2d8+4'), findsOneWidget);
      await enter(tester, 'Area target 1', 'Guard');
      await pick<String>(tester, 'Target size 1', 'Large');
      await press(
        tester,
        'All creatures currently in this form’s space are listed',
      );
      await press(tester, 'Use Whelm');
      commands.check('wild-shape-area', {
        'shapeId': 'water',
        'kind': 'whelm',
        'source': 'normal',
        'targets': [
          {'target': 'Guard', 'size': 'Large', 'inSpace': true},
        ],
      });
      expect(find.byType(AlertDialog), findsNothing);

      final scene = find.widgetWithText(FilledButton, 'Use Whelm');
      final recharge = find.widgetWithText(
        OutlinedButton,
        'Check area action recharge',
      );
      await whelm(spent: {'spentTurn': 8, 'rechargeTurn': 8});
      expect(tester.widget<FilledButton>(scene).onPressed, isNull);
      expect(tester.widget<OutlinedButton>(recharge).onPressed, isNull);
      await whelm(spent: {'spentTurn': 7, 'rechargeTurn': 8});
      expect(tester.widget<OutlinedButton>(recharge).onPressed, isNull);
      await whelm(spent: {'spentTurn': 7, 'rechargeTurn': 7});
      await press(tester, 'Check area action recharge');
      commands.check('wild-shape-recharge', {
        'shapeId': 'water',
        'actionId': 'whelm-4',
      });
    },
  );

  testWidgets(
    'Whirlwind rolls shared damage once, then an individual save and collision',
    (tester) async {
      await size(tester);
      final commands = Commands();
      await show(
        tester,
        commands,
        plan: {
          ...controls,
          'formActionSources': ['surge'],
        },
        druid: const {
          'shape': {
            'id': 'wind',
            'form': {
              'id': 'air-elemental',
              'name': '气元素',
              'actions': [
                {'id': 'whirlwind', 'nameEn': 'Whirlwind'},
              ],
            },
          },
        },
      );
      await enter(tester, '范围目标 1', '守卫');
      await press(tester, '已列出当前处于形态空间内的所有生物');
      final go = find.widgetWithText(FilledButton, '施展旋风');
      expect(tester.widget<FilledButton>(go).onPressed, isNull);
      await pick<String>(tester, '范围动作来源', '动作如潮');
      expect(tester.widget<FilledButton>(go).onPressed, isNotNull);
      await press(tester, '添加范围目标');
      await enter(tester, '范围目标 2', ' 守卫 ');
      await press(tester, '已列出当前处于形态空间内的所有生物');
      expect(tester.widget<FilledButton>(go).onPressed, isNull);
      await enter(tester, '范围目标 2', '斥候');
      expect(tester.widget<FilledButton>(go).onPressed, isNull);
      await press(tester, '已列出当前处于形态空间内的所有生物');
      await press(tester, '施展旋风');
      expect(find.byType(AlertDialog), findsNothing);
      commands.check('wild-shape-area', {
        'shapeId': 'wind',
        'kind': 'whirlwind',
        'source': 'surge',
        'targets': [
          {'target': '守卫', 'size': 'Medium', 'inSpace': true},
          {'target': '斥候', 'size': 'Medium', 'inSpace': true},
        ],
      });
      const effect = {
        'id': 'wind-target',
        'target': '守卫',
        'kind': 'whirlwind',
        'dc': 13,
        'formula': '3d8+2',
        'damageType': 'bludgeoning',
        'initial': {'raw': 14},
      };
      Future<void> result(Json fields) => showPanel(
        tester,
        NativeShapeSpecialResults(
          effects: [
            {...effect, ...fields},
          ],
          busy: false,
          command: commands.run,
        ),
      );
      await result(const {'status': 'pending-save'});
      expect(find.byType(AlertDialog), findsNothing);
      await enter(tester, '目标加值', '-1');
      await press(tester, '钝击抗性');
      await press(tester, '结算豁免与伤害');
      commands.check('wild-shape-special-save', {
        'id': 'wind-target',
        'bonus': -1,
        'mode': 'normal',
        'resistant': true,
        'proneImmune': false,
      });
      await result(const {'status': 'awaiting-impact', 'applied': false});
      final fling = find.widgetWithText(FilledButton, '结算抛飞');
      expect(tester.widget<FilledButton>(fling).onPressed, isNull);
      final direction = find.widgetWithText(TextFormField, '实际抛飞方向');
      expect(tester.widget<TextFormField>(direction).enabled, isFalse);
      await press(tester, '确认伤害及状态已落实');
      commands.check('wild-shape-special-apply', {'id': 'wind-target'});
      await result(const {'status': 'awaiting-impact', 'applied': true});
      expect(tester.widget<FilledButton>(fling).onPressed, isNull);
      await enter(tester, '实际抛飞方向', '东北');
      await pick<String>(tester, '碰撞类型', '撞向另一个生物');
      await enter(tester, '被撞生物', '守卫');
      expect(tester.widget<FilledButton>(fling).onPressed, isNull);
      await enter(tester, '被撞生物', '斥候');
      await pick<String>(tester, '目标结算方式', '桌上已判定失败');
      await press(tester, '结算抛飞');
      expect(find.byType(AlertDialog), findsNothing);
      commands.check('wild-shape-whirlwind-impact', {
        'id': 'wind-target',
        'distance': 20,
        'direction': '东北',
        'kind': 'creature',
        'target': '斥候',
        'proneImmune': false,
        'outcome': 'failed',
      });
    },
  );
}
