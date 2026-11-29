import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_cleric_combat.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;
import 'native_sorcerer_learning_test.dart' show pick;

void main() {
  const character = {
    'name': '牧师',
    'feature_resources_json': {
      'rule:channel-divinity': {'max': 2, 'used': 1},
    },
  };

  testWidgets('turning results accept later CR and end one target at a time', (
    tester,
  ) async {
    final commands = Commands();
    final target = {'name': '骷髅', 'outcome': 'turned', 'save': 'failed'};
    Future<void> show() => showPanel(
      tester,
      NativeClericCombat(
        ability: 'turn-undead',
        character: character,
        command: commands.run,
        busy: false,
        receiptsOnly: true,
        view: {
          'classActions': {
            'cleric': {
              'areas': [
                {
                  'ability': 'turn-undead',
                  'id': 'area',
                  'dc': 16,
                  'secondsLeft': 16,
                  'destroyCR': 0.5,
                  'targets': [target],
                },
              ],
            },
          },
        },
      ),
    );
    await show();
    expect(find.text('选择范围内的目标'), findsNothing);
    expect(find.text('骷髅 · 被驱散'), findsOneWidget);
    await press(tester, '登记挑战等级');
    await enter(tester, '主持人确认的挑战等级（如 0.5）', '-0.5');
    final submit = find.widgetWithText(FilledButton, '确认挑战等级');
    expect(tester.widget<FilledButton>(submit).onPressed, isNull);
    await enter(tester, '主持人确认的挑战等级（如 0.5）', '0.5');
    await press(tester, '确认挑战等级');
    commands.check('channel-target-cr', {
      'effectId': 'area',
      'index': 0,
      'cr': 0.5,
    });
    await press(tester, '目标受伤，效果结束');
    commands.check('channel-target-end', {
      'effectId': 'area',
      'index': 0,
      'reason': 'damaged',
    });
    target['outcome'] = 'none';
    await show();
    expect(find.text('确认效果已应用'), findsNothing);
    expect(find.text('目标受伤，效果结束'), findsNothing);
    await press(tester, '关闭目标记录');
    await press(tester, '关闭记录');
    commands.check('end-channel-area', {'effectId': 'area'});
  });

  testWidgets(
    'Nature channel designates friendly creatures and stores saves per target',
    (tester) async {
      final commands = Commands();
      const Json effect = {
        'ability': 'charm-animals',
        'id': 'plants',
        'secondsLeft': 60,
        'dc': 14,
        'friendlyTo': ['游侠', '战士'],
        'targets': [
          {'name': '树人', 'outcome': 'pending', 'save': 'pending'},
        ],
      };
      await showPanel(
        tester,
        NativeClericCombat(
          ability: 'charm-animals',
          character: character,
          command: commands.run,
          busy: false,
          view: const {
            'classActions': {
              'ownTurn': true,
              'cleric': {
                'areas': [effect],
              },
            },
          },
        ),
      );
      expect(find.text('被魅惑的目标对你、游侠、战士保持友善。'), findsOneWidget);
      await press(tester, '选择范围内的目标');
      await enter(tester, '目标 1', '园丁藤蔓');
      await pick<String>(tester, '目标 1 的类型', '植物');
      await enter(tester, '额外友善对象（逗号分隔，选填）', '游侠，战士');
      await press(tester, '这些目标均在范围内，且符合本特性的目标条件');
      await press(tester, '使用引导神力');
      commands.check('charm-animals', {
        'targets': [
          {'name': '园丁藤蔓', 'creature': 'plant'},
        ],
        'friendlyTo': ['游侠', '战士'],
        'eligibleTargets': true,
        'targetNotCharmer': false,
      });
      await press(tester, '结算目标豁免');
      await pick<String>(tester, '豁免结果', '桌上失败');
      await press(tester, '结算豁免');
      commands.check('channel-save', {
        'effectId': 'plants',
        'index': 0,
        'result': 'failed',
        'mode': 'normal',
        'bonus': 0,
        'damageModifier': 'normal',
        'dropHeld': false,
      });
    },
  );

  testWidgets('healing can be closed and cooldown advances in game minutes', (
    tester,
  ) async {
    final commands = Commands();
    await showPanel(
      tester,
      NativeClericCombat(
        ability: 'preserve-life',
        character: character,
        command: commands.run,
        busy: false,
        view: const {
          'classActions': {
            'cleric': {
              'healing': [
                {
                  'id': 'healing',
                  'ability': 'preserve-life',
                  'targets': [
                    {'name': '游侠', 'amount': 5, 'applied': false},
                  ],
                },
              ],
            },
          },
        },
      ),
    );
    await press(tester, '关闭治疗记录');
    await press(tester, '关闭记录');
    commands.check('end-channel-healing', {'effectId': 'healing'});

    await showPanel(
      tester,
      NativeClericTime(
        intervention: const {'secondsLeft': 86460},
        busy: false,
        command: commands.run,
      ),
    );
    expect(find.text('神圣干预冷却 · 剩余 1 天 1 分钟。'), findsOneWidget);
    await press(tester, '推进引导神力时间');
    await enter(tester, '场外经过的分钟数（1–10080）', '1441');
    await press(tester, '游戏中已经过这段时间');
    await press(tester, '推进游戏时间');
    commands.check('cleric-time', {'minutes': 1441});
  });
}
