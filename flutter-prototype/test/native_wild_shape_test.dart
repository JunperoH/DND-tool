import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_wild_shape.dart';
import '../lib/native_shape_special_results.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;
import 'native_sorcerer_learning_test.dart' show pick;

void main() {
  const base = {
    'shape': {
      'id': 'shape',
      'currentHp': 4,
      'remainingSeconds': 1201,
      'form': {'id': 'wolf', 'name': '狼', 'maxHp': 11},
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
      {'itemKey': 'merged', 'name': '斗篷', 'quantity': 1, 'mode': 'merged'},
      {'itemKey': 'dropped', 'name': '木棍', 'quantity': 1, 'mode': 'dropped'},
    ],
  };
  const catalogue = {
    'limits': {'enabled': true, 'maxCr': 1, 'category': 'bonus'},
    'forms': [
      {
        'form': {'id': 'bear', 'name': '熊', 'cr': 1},
        'seenConfirmationRequired': true,
        'uses': 1,
      },
      {
        'form': {'id': 'lion', 'name': '狮子', 'cr': 1},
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
    bool ownTurn = true,
    List<Json> slots = const [],
  }) => showPanel(
    tester,
    NativeWildShape(
      loadForms: () async => catalogue,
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
        },
        'resources': slots,
      },
      command: commands.run,
      busy: false,
    ),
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
    await press(tester, '释放墨云');
    await enter(tester, '墨云位置', '石桥水下');
    final submit = find.widgetWithText(FilledButton, '形成墨云');
    expect(tester.widget<FilledButton>(submit).onPressed, isNull);
    await press(tester, '当前在水下');
    await press(tester, '形成墨云');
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
    expect(find.text('墨云后附赠疾走'), findsNothing);
    await press(tester, '推进墨云时间');
    await enter(tester, '经过的游戏秒数', '11');
    await press(tester, '游戏中已经过这段时间');
    await press(tester, '推进游戏时间');
    commands.check('wild-shape-ink-time', {'seconds': 11});
    await press(tester, '记录水流驱散');
    await press(tester, '确认驱散');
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
              find.widgetWithText(OutlinedButton, '掷形态攻击'),
            )
            .onPressed,
        isNull,
      );
      await press(tester, '记录脱离');
      await press(tester, '确认脱离，应用会扣除 5 尺移动');
      await press(tester, '确认脱离');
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
    expect(find.text('部分冻结 · 各移动速度降低 20 尺，持续至自身下回合结束。'), findsOneWidget);
    expect(find.text('游泳 70 尺'), findsOneWidget);
    await show(
      tester,
      commands,
      plan: {
        ...controls,
        'traits': {'waterSusceptibility': true},
      },
    );
    await press(tester, '结算遇水伤害');
    await pick<String>(tester, '遇水原因', '被泼水');
    await enter(tester, '被泼水的加仑数', '5');
    await press(tester, '寒冷易伤');
    await press(tester, '这次遇水已发生，生命值尚未扣除');
    await press(tester, '扣除生命');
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
    await press(tester, '发动狂暴冲杀');
    await press(tester, '已落实此次伤害，目标生命降至 0');
    await enter(tester, '实际移动距离（尺）', '26');
    expect(
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, '支付附赠动作'))
          .onPressed,
      isNull,
    );
    await enter(tester, '实际移动距离（尺）', '20');
    await press(tester, '支付附赠动作');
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
    await press(tester, '掷形态攻击');
    await enter(tester, '攻击目标', '下一名守卫');
    await press(tester, '掷命中');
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
    await press(tester, '掷形态攻击');
    await enter(tester, '攻击目标', '狼人');
    expect(
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, '掷命中'))
          .onPressed,
      isNull,
    );
    await press(tester, '已确认目标触发借机攻击，且这次近战攻击可及');
    await press(tester, '集群战术 · 有未失能盟友在目标 5 尺内');
    await press(tester, '恐惧来源在视线内');
    await press(tester, '本次命中前已完成规则要求的直线扑击或践踏冲锋');
    await press(tester, '掷命中');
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
    await press(tester, '结算蛛网束缚');
    commands.check('wild-shape-web-hit', {
      'id': 'web-target',
      'hit': true,
      'immune': false,
    });
    await showWeb({...web, 'status': 'active'});
    await press(tester, '目标尝试挣脱');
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
    await press(tester, '对蛛网造成伤害');
    await pick<String>(tester, '蛛网所受伤害类型', '火焰');
    await enter(tester, '蛛网原始伤害', '3');
    expect(find.text('调整后伤害 6'), findsOneWidget);
    await press(tester, '记录蛛网伤害');
    commands.check('wild-shape-web-damage', {
      'id': 'web-target',
      'amount': 3,
      'damageType': 'fire',
    });
  });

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
    await press(tester, '结算击倒豁免');
    await press(tester, '目标原先已倒地');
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
    await press(tester, '掷附赠攻击');
    await press(tester, '确认同一目标当前仍倒地');
    await press(tester, '掷命中');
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
    await press(tester, '结算毒素豁免与伤害');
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
    await press(tester, '确认已落实毒伤');
    await press(tester, '此次毒伤使目标降至 0 生命');
    await press(tester, '确认毒伤结果');
    commands.check('wild-shape-venom-applied', {
      'id': 'poison-target',
      'reducedToZero': true,
    });
  });

  testWidgets(
    'swallow selects a held creature and resolves its bound bite on a later step',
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
              {'id': 'bite', 'nameEn': 'Bite', 'attackBonus': 4},
            ],
          },
        },
      };
      final plan = {
        ...controls,
        'formActionSources': ['normal'],
        'swallow': {
          'size': 'Medium',
          'targets': [
            {'id': 'grip', 'target': '守卫', 'restrained': true},
          ],
        },
      };
      await show(tester, commands, druid: animal, plan: plan);
      await press(tester, '选择吞咽目标');
      await pick<String>(tester, '吞咽目标体型', '小型');
      await press(tester, '目标免疫目盲');
      await press(tester, '掷吞咽攻击');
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
              'swallow': {'size': 'Small'},
            },
          ],
        },
      );
      expect(find.textContaining('吞咽 · 守卫'), findsOneWidget);
      expect(find.text('形态命中伤害'), findsNothing);
      await press(tester, '形态重击伤害');
      commands.check('wild-shape-roll', {
        'shapeId': 'toad',
        'actionId': 'bite',
        'kind': 'damage',
        'target': '守卫',
        'hit': true,
        'critical': true,
        'singleId': 'bite-draft',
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
      await press(tester, '记录火焰触发');
      await enter(tester, '火焰触发目标', 'guard');
      await press(tester, '上述触发已经发生');
      final submit = find.widgetWithText(FilledButton, '掷火焰伤害');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await pick<String>(tester, '火焰触发原因', '生物触碰了此形态');
      await press(tester, '火焰抗性');
      await press(tester, '上述触发已经发生');
      await press(tester, '掷火焰伤害');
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
      await press(tester, '掷第 9 回合持续伤害');
      final roll = find.widgetWithText(FilledButton, '掷持续伤害');
      expect(tester.widget<FilledButton>(roll).onPressed, isNull);
      await press(tester, '目标已开始本回合');
      await press(tester, '掷持续伤害');
      commands.check('wild-shape-special-tick', {
        'id': 'burn',
        'triggerTurn': 9,
        'targetTurnConfirmed': true,
      });
    },
  );

  testWidgets(
    'merged equipment remains eligible on re-transform, and fit resets when the form changes',
    (tester) async {
      await size(tester);
      final commands = Commands();
      await show(tester, commands);
      expect(find.textContaining('形态生命 4/11 · 本体生命 21/30'), findsOneWidget);
      await press(tester, '更换荒野形态');
      await pick<String>(tester, '形态', '熊 · CR 1 · 1 次');
      await press(tester, '逐件处理装备');
      await pick<String>(tester, '斗篷 × 1', '留在身上');
      expect(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.text('木棍 × 1'),
        ),
        findsNothing,
      );
      await press(tester, '该形态能穿戴或使用 斗篷');
      await pick<String>(tester, '形态', '狮子 · CR 1 · 1 次');
      await press(tester, '我曾见过这种野兽');
      final submit = find.widgetWithText(FilledButton, '变形');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '该形态能穿戴或使用 斗篷');
      await press(tester, '变形');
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
      await press(tester, '选择法术位并治疗');
      expect(find.text('附赠动作 · 掷 2d8 治疗。'), findsOneWidget);
      await press(tester, '消耗法术位并掷治疗');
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
      await press(tester, '施展旋风');
      await enter(tester, '范围目标 1', '守卫');
      await press(tester, '目标 1 在元素的空间内');
      await press(tester, '添加范围目标');
      await enter(tester, '范围目标 2', '斥候');
      final go = find.widgetWithText(FilledButton, '使用动作并掷共用伤害');
      expect(tester.widget<FilledButton>(go).onPressed, isNull);
      await press(tester, '目标 2 在元素的空间内');
      await press(tester, '使用动作并掷共用伤害');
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
      await press(tester, '结算旋风力量豁免');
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
      await press(tester, '确认伤害及状态已落实');
      commands.check('wild-shape-special-apply', {'id': 'wind-target'});
      await result(const {'status': 'awaiting-impact', 'applied': true});
      await press(tester, '记录旋风抛飞与碰撞');
      await enter(tester, '实际抛飞方向', '东北');
      await pick<String>(tester, '碰撞类型', '撞向另一个生物');
      await enter(tester, '被撞生物', '斥候');
      await pick<String>(tester, '目标结算方式', '桌上已判定失败');
      await press(tester, '结算抛飞');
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
