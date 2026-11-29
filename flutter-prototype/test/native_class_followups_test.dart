import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_artificer_cantrips.dart';
import '../lib/native_bard_combat.dart';
import '../lib/native_infusions.dart';
import '../lib/native_weapon_strike.dart';
import '../lib/native_wild_magic.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;
import 'native_sorcerer_learning_test.dart' show pick;

const catalog = [
  {'id': 'mage-hand', 'name_zh': '法师之手'},
  {'id': 'fire-bolt', 'name_zh': '火焰箭'},
  {'id': 'ray-of-frost', 'name_zh': '冷冻射线'},
  {'id': 'guidance', 'name_zh': '神导术'},
  {'id': 'light', 'name_zh': '光亮术'},
];

void main() {
  testWidgets(
    'form weapons freeze target traits and finish missed attacks at their receipt',
    (tester) async {
      final commands = Commands();
      final hits = <Json>[];
      const row = {
        'id': 'weapon:quarterstaff',
        'name': '长棍',
        'sourceId': 'quarterstaff',
      };
      Future<void> show() => showPanel(
        tester,
        NativeWeaponStrike(
          row: row,
          busy: false,
          command: commands.run,
          view: {
            'classActions': {
              'turn': 2,
              'druidControls': {
                'active': true,
                'packTactics': true,
                'bloodFrenzy': true,
              },
              'druid': {
                'shape': {'id': 'shape'},
                'weaponHits': hits,
              },
            },
          },
        ),
      );
      await show();
      await press(tester, '掷武器攻击');
      await enter(tester, '攻击目标', '骷髅');
      await press(tester, '集群战术 · 能行动的盟友在目标 5 尺内');
      await press(tester, '血腥狂热 · 近战目标已损失生命值');
      await press(tester, '掷攻击骰');
      expect(commands.calls.last.$2['context']['formTarget'], {
        'target': '骷髅',
        'creature': true,
        'packTactics': true,
        'bloodFrenzy': true,
      });

      hits.add({
        'id': 'live-hit',
        'weaponId': 'quarterstaff',
        'shapeId': 'shape',
        'turn': 2,
        'natural': 1,
        'target': {'target': '骷髅'},
      });
      await show();
      expect(find.text('掷武器攻击'), findsNothing);
      expect(find.text('命中伤害'), findsNothing);
      await press(tester, '登记未命中');
      await press(tester, '登记结果');
      commands.check('wild-shape-weapon-miss', {'hitId': 'live-hit'});
      hits[0]['completed'] = true;
      await show();
      expect(find.text('掷武器攻击'), findsOneWidget);
      expect(find.text('登记未命中'), findsNothing);

      hits.add({
        'id': 'next-hit',
        'weaponId': 'quarterstaff',
        'shapeId': 'shape',
        'turn': 2,
        'natural': 20,
        'ability': 'str',
        'grip': 'two',
        'delivery': 'melee',
        'mode': 'advantage',
        'target': {'target': '另一名骷髅'},
      });
      await show();
      expect(find.text('登记未命中'), findsNothing);
      await press(tester, '重击伤害');
      commands.check('weapon-roll', {
        'kind': 'damage',
        'weaponId': 'quarterstaff',
        'attackId': 'next-hit',
        'hit': true,
        'context': {'formAttackId': 'next-hit', 'targetNotCharmer': false},
        'options': {
          'mode': 'advantage',
          'ability': 'str',
          'grip': 'two',
          'delivery': 'melee',
          'critical': true,
        },
      });
    },
  );

  testWidgets(
    'artificer learns the level 10 cantrip and consumes one replacement',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1100, 950));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      final plan = <String, dynamic>{
        'level': 10,
        'slots': ['mage-hand', 'fire-bolt', null],
        'empty': 1,
        'pending': [10],
        'replacements': 1,
        'unlocks': [1, 1, 10, 14],
        'catalog': catalog,
        'names': {for (final row in catalog) row['id']!: row['name_zh']},
      };
      await showPanel(
        tester,
        NativeArtificerCantrips(plan: plan, busy: false, command: commands.run),
      );
      await press(tester, '奇械师戏法学习与替换');
      await press(tester, '学习或替换戏法');
      await pick<String>(tester, '戏法名额 1（1 级）', '冷冻射线');
      await pick<String>(tester, '戏法名额 2（1 级）', '光亮术');
      await pick<String>(tester, '戏法名额 3（10 级）', '神导术');
      await press(tester, '确认本次的戏法学习与升级替换');
      final submit = find.widgetWithText(FilledButton, '保存戏法学习');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      expect(find.textContaining('本次升级替换机会不足'), findsOneWidget);
      await pick<String>(tester, '戏法名额 2（1 级）', '火焰箭');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '确认本次的戏法学习与升级替换');
      await press(tester, '保存戏法学习');
      commands.check('learn-artificer-cantrips', {
        'expectedLevel': 10,
        'spells': ['ray-of-frost', 'fire-bolt', 'guidance'],
        'confirmed': true,
      });
    },
  );

  testWidgets('artificer review requires retaining valid legacy choices', (
    tester,
  ) async {
    final commands = Commands();
    const plan = <String, dynamic>{
      'level': 1,
      'slots': [null, null],
      'empty': 2,
      'review': ['mage-hand', 'eldritch-blast'],
      'pending': [],
      'replacements': 0,
      'unlocks': [1, 1, 10, 14],
      'catalog': catalog,
      'names': {'mage-hand': '法师之手', 'eldritch-blast': '魔能爆'},
    };
    await showPanel(
      tester,
      NativeArtificerCantrips(plan: plan, busy: false, command: commands.run),
    );
    await press(tester, '奇械师戏法学习与替换');
    expect(find.text('旧记录 · 法师之手、魔能爆'), findsOneWidget);
    await press(tester, '复核旧戏法');
    await pick<String>(tester, '戏法名额 2（1 级）', '光亮术');
    await pick<String>(tester, '戏法名额 1（1 级）', '神导术');
    expect(find.text('请保留 1 个有效的旧戏法。'), findsOneWidget);
    await pick<String>(tester, '戏法名额 1（1 级）', '法师之手');
    await press(tester, '确认本次的戏法学习与升级替换');
    await press(tester, '保存戏法学习');
    commands.check('learn-artificer-cantrips', {
      'expectedLevel': 1,
      'spells': ['mage-hand', 'light'],
      'confirmed': true,
    });
  });

  testWidgets('bard and infusion records advance their rule-specific times', (
    tester,
  ) async {
    final commands = Commands();
    await showPanel(
      tester,
      NativeBardCombat(
        ability: 'bardic-inspiration',
        character: const {},
        busy: false,
        command: commands.run,
        view: const {
          'classActions': {
            'bard': {
              'grants': [
                {
                  'id': 'inspiration',
                  'target': '游侠',
                  'roundsLeft': 90,
                  'sides': 8,
                },
              ],
            },
          },
        },
      ),
    );
    await press(tester, '登记场外经过 1 分钟');
    await press(tester, '确认');
    commands.check('inspiration-time', {'minutes': 1});
    await showPanel(
      tester,
      NativeInfusions(
        view: const {
          'classActions': {
            'infusions': {
              'state': {'deathSeconds': 90000},
            },
          },
        },
        busy: false,
        command: commands.run,
      ),
    );
    expect(find.textContaining('90000 秒后消退'), findsOneWidget);
    await press(tester, '登记游戏内经过 1 天');
    await press(tester, '推进 1 天');
    commands.check('advance-infusion-time', {
      'seconds': 86400,
      'elapsedInGame': true,
    });
  });

  testWidgets(
    'a chosen surge keeps the automated action and lets the table record its result',
    (tester) async {
      final commands = Commands();
      const Json selected = {
        'id': 'surge',
        'name': '火球术',
        'rolls': [39],
        'choice': 0,
        'applied': false,
      };
      await showPanel(
        tester,
        NativeWildMagic(
          ability: 'wild-magic-surge',
          busy: false,
          command: commands.run,
          view: const {
            'classActions': {
              'sorcerer': {
                'surge': {
                  'records': [selected],
                },
              },
            },
          },
        ),
      );
      expect(find.text('掷 2d10 并恢复生命'), findsOneWidget);
      await press(tester, '记录桌上已处理的浪涌');
      final submit = find.widgetWithText(FilledButton, '保存浪涌结果');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await enter(tester, '已落实的效果', '主持人已与队伍结算这一轮恢复');
      await press(tester, '保存浪涌结果');
      commands.check('wild-surge-applied', {
        'id': 'surge',
        'note': '主持人已与队伍结算这一轮恢复',
        'resolvedAtTable': true,
      });
    },
  );
}
