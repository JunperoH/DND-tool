import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_bard_colleges.dart';
import '../lib/native_bard_combat.dart';
import '../lib/native_bard_creation.dart';
import '../lib/native_bard_glamour.dart';
import '../lib/native_cast_settlement.dart';
import '../lib/native_cleric_battle.dart';
import '../lib/native_cleric_domains.dart';

class Commands {
  final calls = <(String, Json)>[];

  Future<bool> run(String ability, Json data) async {
    calls.add((ability, data));
    return true;
  }

  void check(String name, Json params) {
    expect(calls.last.$1, name);
    expect(calls.last.$2, params);
  }
}

Future<void> showPanel(WidgetTester tester, Widget child) async {
  await tester.pumpWidget(
    MaterialApp(
      home: Scaffold(body: SingleChildScrollView(child: child)),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> press(WidgetTester tester, String label) async {
  final finder = find.text(label);
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> enter(WidgetTester tester, String label, String value) async {
  final finder = find.widgetWithText(TextFormField, label);
  await tester.ensureVisible(finder);
  await tester.enterText(finder, value);
  await tester.pumpAndSettle();
}

Json combatView({
  Json battle = const {},
  Json domains = const {},
  Json bard = const {},
  Json bardFeatures = const {},
  Json feature = const {},
  List<Json> resources = const [],
}) => {
  'classActions': {
    'ownTurn': true,
    'cleric': {'battle': battle, 'domains': domains},
    'clericFeatures': {'name': '牧师', 'dc': 15, 'channel': 2, ...feature},
    'bard': bard,
    'bardColleges': {
      'name': '诗人',
      'die': 8,
      'speechLimit': 3,
      'checks': {'persuasion': 7, 'deception': 5},
      ...bardFeatures,
    },
  },
  'resources': resources,
};

void main() {
  testWidgets('Inspiration mantle records self and reaction separately', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(1200, 950));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final commands = Commands();
    const character = {
      'name': '诗人',
      'feature_resources_json': {
        'rule:bard:bardic-inspiration': {'max': 3, 'used': 1},
      },
    };
    await showPanel(
      tester,
      NativeBardGlamour(
        ability: 'mantle-of-inspiration',
        character: character,
        view: combatView(bardFeatures: {'glamourTempHp': 11}),
        command: commands.run,
        busy: false,
      ),
    );
    await press(tester, '选择激励光环目标');
    await press(tester, '这一名目标是我自己');
    await press(tester, '能看见所有目标，且都在 60 尺内');
    await press(tester, '授予临时生命并消耗激励');
    commands.check('mantle-of-inspiration', {
      'targets': [
        {'name': '诗人', 'self': true, 'accept': true},
      ],
      'visibleWithin60': true,
    });
    await showPanel(
      tester,
      NativeBardGlamour(
        character: character,
        view: combatView(
          bard: {
            'glamour': {
              'inspiration': {
                'id': 'gift',
                'hp': 11,
                'open': true,
                'targets': [
                  {
                    'name': '斥候',
                    'accepted': true,
                    'movement': 'pending',
                    'self': false,
                  },
                ],
              },
            },
          },
        ),
        command: commands.run,
        busy: false,
      ),
    );
    await press(tester, '立即用 斥候 的反应移动');
    await press(tester, '确认');
    commands.check('glamour-move', {
      'grantId': 'gift',
      'target': '斥候',
      'move': true,
      'reactionAndMovementAvailable': true,
    });
  });

  testWidgets(
    'Enthralling Performance keeps each humanoid save tied to the original receipt',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1200, 950));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      await showPanel(
        tester,
        NativeBardGlamour(
          ability: 'enthralling-performance',
          character: const {
            'feature_resources_json': {
              'rule:bard:enthralling-performance': {'max': 1, 'used': 0},
            },
          },
          view: combatView(bardFeatures: {'saveDc': 16}),
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '登记表演和听众');
      await enter(tester, '第 1 名目标', '卫兵');
      await press(tester, '所有目标都是看完并听完 1 分钟表演的类人生物');
      await press(tester, '登记表演并消耗次数');
      commands.check('enthralling-performance', {
        'targets': [
          {'name': '卫兵', 'save': 'pending'},
        ],
        'watchedAndHeardMinute': true,
      });
      await showPanel(
        tester,
        NativeBardGlamour(
          character: const {},
          view: combatView(
            bard: {
              'glamour': {
                'enthralled': [
                  {
                    'id': 'performance',
                    'target': '卫兵',
                    'pending': true,
                    'dc': 16,
                    'secondsLeft': 3600,
                  },
                ],
              },
            },
          ),
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '豁免失败');
      commands.check('enthralling-save', {
        'effectId': 'performance',
        'target': '卫兵',
        'result': 'failed',
      });
    },
  );

  testWidgets(
    'Mantle of Majesty resumes with an empty resource pool and recognizes an enthralled target',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1200, 950));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      await showPanel(
        tester,
        NativeBardGlamour(
          ability: 'mantle-of-majesty',
          character: const {
            'feature_resources_json': {
              'rule:bard:mantle-of-majesty': {'max': 1, 'used': 1},
            },
          },
          view: combatView(
            bardFeatures: {'majestyActive': true, 'saveDc': 16},
            bard: {
              'glamour': {
                'majestySeconds': 42,
                'enthralled': [
                  {'target': '卫兵', 'pending': false},
                ],
              },
            },
          ),
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '施放本回合命令术');
      await enter(tester, '命令目标', '卫兵');
      expect(find.text('目标已被你魅惑，自动豁免失败。'), findsOneWidget);
      expect(find.text('感知豁免 DC 16'), findsNothing);
      await press(tester, '目标可见且在 60 尺内，可以提供言语成分并符合附赠动作施法时机');
      await press(tester, '施放命令术');
      commands.check('mantle-of-majesty', {
        'target': '卫兵',
        'word': 'halt',
        'visibleWithin60': true,
        'canCastVerbal': true,
        'spellTimingConfirmed': true,
        'understands': true,
        'undead': false,
        'directlyHarmful': false,
        'charmedByMe': false,
        'save': 'pending',
      });
    },
  );

  testWidgets(
    'Creative Crescendo only creates within its simultaneous object limit',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1200, 950));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      await showPanel(
        tester,
        NativeBardCreation(
          ability: 'performance-of-creation',
          character: const {},
          view: combatView(
            bardFeatures: {
              'creationLimits': {
                'count': 2,
                'size': 'huge',
                'value': null,
                'seconds': 18000,
              },
            },
            bard: {
              'creation': {
                'items': [
                  {'id': 'crate', 'name': '箱子', 'size': 'small'},
                  {'id': 'rope', 'name': '绳子', 'size': 'tiny'},
                ],
              },
            },
            resources: [
              {
                'id': 'pact:3',
                'level': 3,
                'pact': true,
                'remaining': 1,
                'label': '契约',
                'availability': '1/2',
              },
            ],
          ),
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '选择要创造的物品');
      await enter(tester, '物品 1 名称', '金币袋');
      await enter(tester, '价值（金币）', '2.5');
      await press(tester, '非魔法物品出现在 10 尺内的空位，由表面或液体承托');
      expect(
        tester
            .widget<FilledButton>(find.widgetWithText(FilledButton, '创造物品'))
            .onPressed,
        isNull,
      );
      await press(tester, '替换 箱子 · 小型');
      await press(tester, '创造物品');
      commands.check('performance-of-creation', {
        'items': [
          {'name': '金币袋', 'size': 'small', 'value': 2.5},
        ],
        'removeIds': ['crate'],
        'supportedSpaceWithin10': true,
        'payment': {'pool': 'pact'},
      });
    },
  );

  testWidgets(
    'Animating Performance binds a current eligible creation and a paid slot',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1200, 950));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      await showPanel(
        tester,
        NativeBardCreation(
          ability: 'animating-performance',
          character: const {},
          view: combatView(
            bard: {
              'creation': {
                'items': [
                  {'id': 'chair', 'name': '椅子', 'size': 'small'},
                  {'id': 'statue', 'name': '巨像', 'size': 'huge'},
                ],
              },
            },
            resources: [
              {
                'id': 'regular:2',
                'level': 2,
                'remaining': 2,
                'label': '普通',
                'availability': '2/2',
              },
              {
                'id': 'created:3',
                'level': 3,
                'created': true,
                'remaining': 1,
                'label': '临时创造',
                'availability': '1/1',
              },
            ],
          ),
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '选择要活化的物品');
      await tester.tap(find.byType(DropdownButton<String>).first);
      await tester.pumpAndSettle();
      expect(find.textContaining('巨像'), findsNothing);
      await press(tester, '椅子 · 小型');
      expect(find.text('物品名称'), findsNothing);
      await press(tester, '大型或更小的非魔法物品在 30 尺内可见，且无人穿戴或携带');
      await press(tester, '活化物品');
      commands.check('animating-performance', {
        'name': '椅子',
        'size': 'small',
        'sourceItemId': 'chair',
        'eligibleItemWithin30': true,
        'payment': {'pool': 'created', 'level': 3},
      });
    },
  );

  testWidgets(
    'Mote thunder damage keeps separate saving throws for its targets',
    (tester) async {
      final commands = Commands();
      await showPanel(
        tester,
        NativeBardCreation(
          character: const {},
          view: combatView(
            bard: {
              'creation': {
                'bursts': [
                  {
                    'id': 'burst',
                    'source': '斥候',
                    'damage': 7,
                    'dc': 16,
                    'targets': [
                      {'name': '豁免过的卫兵', 'save': 'passed'},
                      {'name': '另一名卫兵', 'save': 'pending'},
                    ],
                  },
                ],
              },
            },
          ),
          command: commands.run,
          busy: false,
        ),
      );
      expect(find.text('豁免过的卫兵 · 0 雷鸣伤害'), findsOneWidget);
      await press(tester, '豁免失败');
      commands.check('mote-thunder-save', {
        'burstId': 'burst',
        'target': '另一名卫兵',
        'result': 'failed',
      });
    },
  );

  testWidgets(
    'Dancing item resolves its own natural critical before a second attack',
    (tester) async {
      final commands = Commands();
      const dancing = {
        'id': 'dance',
        'name': '椅子',
        'hp': 40,
        'maxHp': 40,
        'secondsLeft': 3600,
        'phase': 'active',
        'order': {'action': 'slam'},
        'actionUsed': true,
        'attack': {
          'id': 'slam',
          'target': '食人魔',
          'total': 27,
          'outcome': 'critical',
          'damageDone': false,
        },
      };
      await showPanel(
        tester,
        NativeBardCreation(
          character: const {},
          view: combatView(
            bard: {
              'creation': {'dancing': dancing},
            },
            bardFeatures: {'dancingBonus': 7, 'proficiency': 3},
          ),
          command: commands.run,
          busy: false,
        ),
      );
      expect(find.text('命中 · 掷伤害'), findsNothing);
      expect(find.text('掷借机攻击'), findsNothing);
      await press(tester, '重击 · 掷伤害');
      commands.check('dancing-damage', {
        'attackId': 'slam',
        'outcome': 'critical',
      });
    },
  );

  testWidgets(
    'Creation bard can command the dancing item in the same Bardic Inspiration grant',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1200, 950));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      await showPanel(
        tester,
        NativeBardCombat(
          ability: 'bardic-inspiration',
          character: const {
            'name': '诗人',
            'feature_resources_json': {
              'rule:bard:bardic-inspiration': {'max': 3, 'used': 1},
            },
          },
          view: combatView(
            bard: {
              'creation': {
                'dancing': {'name': '椅子'},
              },
            },
            bardFeatures: {'mote': true},
          ),
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '给予诗人激励');
      await enter(tester, '受激励的生物', '斥候');
      await press(tester, '目标在范围内，能听见我且是另一名生物');
      await press(tester, '同时命令 椅子（同一附赠动作）');
      await press(tester, '消耗激励并授予骰子');
      commands.check('bardic-inspiration', {
        'target': '斥候',
        'eligibleTarget': true,
        'mote': true,
        'dancingCommand': {'action': 'slam', 'detail': ''},
      });
    },
  );

  testWidgets(
    'Unbreakable Majesty appears in the original target saving throw',
    (tester) async {
      final commands = Commands();
      await showPanel(
        tester,
        NativeCastSettlement(
          cast: const {
            'id': 'wave',
            'name': '雷鸣波',
            'saves': {
              'profile': {
                'ability': 'con',
                'abilities': ['con'],
                'dc': 16,
              },
              'targets': [
                {'name': '守卫', 'majestyDisadvantage': true, 'nextNumber': 1},
              ],
            },
          },
          command: commands.run,
          busy: false,
        ),
      );
      expect(find.text('绝对统御的劣势生效，掷 2d20 取低值。'), findsOneWidget);
      await press(tester, '结算目标豁免');
      commands.check('spell-target-save', {
        'castId': 'wave',
        'index': 0,
        'number': 1,
        'saveAbility': 'con',
        'result': 'roll',
        'bonus': 0,
        'advantage': false,
        'disadvantage': false,
      });
    },
  );

  testWidgets(
    'War Priest spends at attack and keeps the recorded weapon for critical damage',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1150, 950));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      const weapon = {
        'id': 'preset:mace',
        'name': '护卫硬头锤',
        'weaponId': 'mace',
        'presetId': 'mace',
        'enabled': ['effect'],
      };
      Future<void> open(Json priest) => showPanel(
        tester,
        NativeClericBattle(
          ability: 'war-priest',
          command: commands.run,
          busy: false,
          character: const {
            'feature_resources_json': {
              'rule:cleric:war-priest': {'max': 4, 'used': 0},
            },
          },
          view: {
            ...combatView(
              feature: {
                'priestWeapons': [weapon],
                'trackedAttack': true,
                'priest': priest,
              },
              domains: {
                'war': [
                  {'sourceId': 'attack'},
                ],
              },
            ),
            'history': [
              {'id': 'attack', 'target': '守卫', 'total': 26},
            ],
          },
        ),
      );
      await open({});
      await press(tester, '战争祭司 · 掷攻击');
      await enter(tester, '攻击目标', '守卫');
      await press(tester, '本次可以使用附赠动作');
      await press(tester, '消耗附赠动作并掷攻击');
      commands.check('war-priest', {
        'weaponId': 'mace',
        'kind': 'attack',
        'afterAttack': true,
        'bonusAvailable': true,
        'options': {'mode': 'normal'},
        'presetId': 'mace',
        'enabledParts': ['effect'],
        'context': {
          'targetNotCharmer': false,
          'attackTarget': {'target': '守卫', 'creature': true},
        },
      });
      await open({
        'id': 'sequence',
        'strike': {
          'attackId': 'attack',
          'weaponId': 'mace',
          'presetId': 'mace',
          'natural': 20,
          'attackAbility': 'str',
          'grip': 'one',
          'delivery': 'melee',
        },
      });
      expect(find.textContaining('攻击 36（领域加值 +10）'), findsOneWidget);
      expect(find.text('命中并掷伤害'), findsNothing);
      expect(find.text('登记未命中'), findsNothing);
      await press(tester, '重击并掷伤害');
      commands.check('sequence-strike', {
        'sequenceId': 'sequence',
        'source': 'priest',
        'index': 0,
        'kind': 'damage',
        'hit': true,
        'weaponId': 'mace',
        'presetId': 'mace',
        'enabledParts': ['effect'],
        'options': {
          'ability': 'str',
          'grip': 'one',
          'delivery': 'melee',
          'critical': true,
        },
        'context': {
          'targetNotCharmer': false,
          'attackTarget': {'target': '守卫', 'creature': true},
        },
      });
    },
  );

  testWidgets(
    'War Domain uses the original pending attack and honors natural 20',
    (tester) async {
      final commands = Commands();
      await showPanel(
        tester,
        NativeClericDomains(
          ability: 'guided-strike',
          view: combatView(
            feature: {
              'currentAttack': {'id': 'attack', 'total': 24, 'natural': 20},
            },
          ),
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '自己的攻击 +10');
      expect(find.text('本次攻击 24 → 34 · 自然 20 仍是重击'), findsOneWidget);
      expect(
        tester
            .widget<FilledButton>(find.widgetWithText(FilledButton, '加 10 并扣次'))
            .onPressed,
        isNull,
      );
      await press(tester, '已看到攻击骰，桌上尚未判定命中');
      await press(tester, '加 10 并扣次');
      commands.check('guided-strike', {
        'sourceId': 'attack',
        'self': true,
        'beforeOutcome': true,
      });
    },
  );

  testWidgets(
    'Wrath of the Storm tracks the save before confirming applied damage',
    (tester) async {
      final commands = Commands();
      Future<void> open(String outcome) => showPanel(
        tester,
        NativeClericBattle(
          ability: 'wrath-of-the-storm',
          character: const {},
          command: commands.run,
          busy: false,
          receiptsOnly: true,
          view: combatView(
            battle: {
              'storms': [
                {
                  'id': 'storm',
                  'target': '哨兵',
                  'type': 'thunder',
                  'rolled': 11,
                  'dc': 15,
                  'save': outcome,
                  'damage': 5,
                },
              ],
            },
          ),
        ),
      );
      await open('pending');
      expect(find.text('已经在目标卡落实'), findsNothing);
      await press(tester, '豁免成功 · 半伤');
      commands.check('storm-save', {'id': 'storm', 'save': 'passed'});
      await open('passed');
      expect(find.text('目标承受 5 点伤害'), findsOneWidget);
      await press(tester, '已经在目标卡落实');
      await tester.tap(find.widgetWithText(FilledButton, '确认已落实'));
      await tester.pumpAndSettle();
      commands.check('cleric-battle-receipt', {
        'id': 'storm',
        'kind': 'storm',
        'mode': 'applied',
      });
    },
  );

  testWidgets(
    'Keeper of Souls heals by the enemy hit-dice count and gates the next use',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1150, 950));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      Future<void> open(bool used) => showPanel(
        tester,
        NativeClericBattle(
          ability: 'keeper-of-souls',
          character: const {},
          command: commands.run,
          busy: false,
          view: combatView(battle: {'keeperUsed': used}),
        ),
      );
      await open(false);
      await press(tester, '登记敌人死亡并结算治疗');
      await enter(tester, '死亡敌人', '食人魔');
      await enter(tester, '敌人的生命骰颗数', '7');
      expect(find.text('可恢复 7 点生命。'), findsOneWidget);
      await press(tester, '可见敌人刚在 60 尺内死亡');
      await press(tester, '结算回复');
      commands.check('keeper-of-souls', {
        'enemy': '食人魔',
        'self': true,
        'enemyDiedVisibleWithin60': true,
        'hitDice': 7,
      });
      await open(true);
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, '登记敌人死亡并结算治疗'),
            )
            .onPressed,
        isNull,
      );
    },
  );

  testWidgets(
    'Unsettling Words consumes the exact banked penalty on the next target save',
    (tester) async {
      final commands = Commands();
      await showPanel(
        tester,
        NativeBardColleges(
          ability: 'unsettling-words',
          character: const {},
          command: commands.run,
          busy: false,
          receiptsOnly: true,
          view: combatView(
            bard: {
              'unsettled': [
                {'id': 'unsettled', 'target': '守卫', 'penalty': 6},
              ],
            },
          ),
        ),
      );
      await press(tester, '登记目标豁免并扣减');
      await enter(tester, '扣减前的豁免合计', '14');
      expect(find.text('扣减后为 8。'), findsOneWidget);
      await press(tester, '扣减并消耗效果');
      commands.check('unsettling-save', {'effectId': 'unsettled', 'base': 14});
    },
  );

  testWidgets(
    'Universal Speech rejects duplicate targets and spends a pact slot when chosen',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1150, 950));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      await showPanel(
        tester,
        NativeBardColleges(
          ability: 'universal-speech',
          character: const {},
          command: commands.run,
          busy: false,
          view: combatView(
            resources: [
              {
                'id': 'pact:2',
                'pact': true,
                'level': 2,
                'remaining': 1,
                'label': '契约',
                'availability': '1/2',
              },
            ],
          ),
        ),
      );
      await press(tester, '邀请生物理解你的话');
      await enter(tester, '听众 1', 'Scout');
      await press(tester, '添加听众');
      await enter(tester, '听众 2', 'scout');
      await press(tester, '所选生物都在 60 尺内');
      final submit = find.widgetWithText(FilledButton, '施加一小时的理解效果');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await enter(tester, '听众 2', 'Guard');
      await press(tester, '所选生物都在 60 尺内');
      await press(tester, '施加一小时的理解效果');
      commands.check('universal-speech', {
        'targets': ['Scout', 'Guard'],
        'within60': true,
        'payment': {'pool': 'pact'},
      });
    },
  );

  testWidgets(
    'Destructive Wrath follows the damage phase and uses the staged command field',
    (tester) async {
      final commands = Commands();
      await showPanel(
        tester,
        NativeCastSettlement(
          cast: const {
            'id': 'call-lightning',
            'name': '召雷术',
            'destructiveWrathUses': 1,
            'rolls': {
              'profile': {'kind': 'staged'},
              'instances': [
                {'outcome': 'pending'},
              ],
            },
            'stages': [
              {
                'id': 'bolt',
                'label': ['闪电落点'],
                'parts': [
                  {'type': 'lightning', 'count': 3, 'sides': 10},
                ],
                'instances': [
                  [''],
                ],
              },
            ],
          },
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '闪电落点');
      await press(tester, '毁灭狂怒 · 雷鸣／闪电骰取最大值 · 消耗 1 次引导神力（剩余 1）');
      await press(tester, '本阶段已实际触发');
      await press(tester, '结算本阶段');
      commands.check('spell-stage-damage', {
        'castId': 'call-lightning',
        'index': 0,
        'stageId': 'bolt',
        'target': '',
        'damageTriggered': true,
        'critical': false,
        'destruction': true,
      });
    },
  );

  testWidgets(
    'Path to the Grave follows the same spell attack and damage revision',
    (tester) async {
      final commands = Commands();
      final cast = {
        'id': 'wounds',
        'name': '致伤术',
        'graveTargets': [
          [
            {'id': 'grave', 'status': 'active', 'target': '守卫'},
          ],
        ],
      };
      Future<void> open(Json instance) => showPanel(
        tester,
        NativeCastSettlement(
          cast: {
            ...cast,
            'rolls': {
              'profile': {'kind': 'attack'},
              'instances': [
                {
                  'target': '守卫',
                  'attack': {
                    'id': 'attack',
                    'dice': [12],
                    'total': 18,
                  },
                  ...instance,
                },
              ],
            },
          },
          command: commands.run,
          busy: false,
        ),
      );
      await open({'outcome': 'pending'});
      final bind = find.widgetWithText(FilledButton, '绑定命中');
      expect(tester.widget<FilledButton>(bind).onPressed, isNull);
      final targets = find.widgetWithText(
        DropdownButtonFormField<String>,
        '往墓之途目标',
      );
      await tester.ensureVisible(targets);
      await tester.tap(targets);
      await tester.pumpAndSettle();
      await tester.tap(find.text('守卫').last);
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(bind).onPressed, isNull);
      await press(tester, '这是诅咒后对目标的首次攻击命中');
      await press(tester, '绑定命中');
      expect(find.byType(AlertDialog), findsNothing);
      commands.check('spell-grave-hit', {
        'castId': 'wounds',
        'index': 0,
        'attackId': 'attack',
        'graveId': 'grave',
        'firstHit': true,
      });
      cast['graveTargets'] = [
        [
          {'id': 'grave', 'status': 'hit', 'target': '守卫'},
          {'id': 'other', 'status': 'active', 'target': '守卫'},
        ],
      ];
      const damage = {
        'id': 'damage',
        'revision': 1,
        'total': 19,
        'parts': [
          {'type': 'necrotic', 'total': 19},
        ],
      };
      await open({'outcome': 'hit', 'damage': damage});
      expect(find.text('已应用伤害'), findsNothing);
      expect(
        tester.widget<DropdownButtonFormField<String>>(targets).initialValue,
        'grave',
      );
      await tester.ensureVisible(targets);
      await tester.tap(targets);
      await tester.pumpAndSettle();
      await tester.tap(find.text('守卫 · 等待首次命中').last);
      await tester.pumpAndSettle();
      final apply = find.widgetWithText(FilledButton, '结算易伤');
      expect(tester.widget<FilledButton>(apply).onPressed, isNull);
      await tester.ensureVisible(targets);
      await tester.tap(targets);
      await tester.pumpAndSettle();
      await tester.tap(find.text('守卫 · 已绑定命中').last);
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(apply).onPressed, isNotNull);
      final defense = find.widgetWithText(
        DropdownButtonFormField<String>,
        '黯蚀防御',
      );
      await tester.ensureVisible(defense);
      await tester.tap(defense);
      await tester.pumpAndSettle();
      await tester.tap(find.text('抗性').last);
      await tester.pumpAndSettle();
      await open({
        'outcome': 'hit',
        'damage': {...damage, 'revision': 2, 'total': 22},
      });
      expect(
        tester.widget<DropdownButtonFormField<String>>(defense).initialValue,
        'resistant',
      );
      await press(tester, '结算易伤');
      expect(find.byType(AlertDialog), findsNothing);
      commands.check('spell-grave-damage', {
        'castId': 'wounds',
        'index': 0,
        'damageId': 'damage',
        'expectedDamageRevision': 2,
        'choice': {
          'graveId': 'grave',
          'attackId': 'attack',
          'firstHit': false,
          'modifiers': [
            {'type': 'necrotic', 'resistant': true, 'immune': false},
          ],
        },
      });
    },
  );

  testWidgets('Divine Strike applies only to a confirmed creature hit', (
    tester,
  ) async {
    var result = <String, dynamic>{};
    await showPanel(
      tester,
      Builder(
        builder: (context) => FilledButton(
          child: const Text('打开伤害'),
          onPressed: () async {
            result = (await clericAttackDamage(
              context,
              combatView(
                feature: {
                  'divineStrikeReady': true,
                  'divineStrikeDice': 2,
                  'divineStrikes': [
                    {
                      'featureId': 'divine-strike',
                      'name': '生命',
                      'types': ['radiant'],
                    },
                  ],
                },
              ),
              {
                'id': 'weapon:mace',
                'name': '硬头锤',
                'preset': {
                  'weaponOptions': {
                    'divineStrike': {
                      'featureId': 'divine-strike',
                      'damageType': 'radiant',
                    },
                  },
                },
              },
              {'id': 'attack'},
            ))!;
          },
        ),
      ),
    );
    await press(tester, '打开伤害');
    expect(
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, '掷本次伤害'))
          .onPressed,
      isNull,
    );
    await press(tester, '本次武器或徒手攻击命中了生物');
    await press(tester, '掷本次伤害');
    expect(result, {
      'divineStrikeCreature': true,
      'divineStrike': {'featureId': 'divine-strike', 'damageType': 'radiant'},
    });
  });
}
