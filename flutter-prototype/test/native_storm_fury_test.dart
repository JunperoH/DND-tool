import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_storm_fury.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;

void main() {
  testWidgets(
    'Storm Fury records its reaction, separate save and application',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1020, 930));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      Future<void> show([Json? record]) => showPanel(
        tester,
        NativeStormFury(
          view: {
            'spellCasting': {'charmed': true},
            'classActions': {
              'reactionUsed': record != null,
              'sorcerer': {
                'stormFury': [if (record != null) record],
              },
            },
          },
          command: commands.run,
          busy: false,
        ),
      );
      await show();
      await press(tester, '反应 · 近战受击');
      await enter(tester, '攻击者', '食人魔');
      await press(tester, '该攻击者刚以近战攻击命中我');
      final react = find.widgetWithText(FilledButton, '消耗反应并登记伤害');
      expect(tester.widget<FilledButton>(react).onPressed, isNull);
      await press(tester, '攻击者没有魅惑我');
      await press(tester, '攻击者具备闪电抗性');
      await press(tester, '消耗反应并登记伤害');
      commands.check('storm-fury', {
        'attacker': '食人魔',
        'meleeHitNow': true,
        'targetNotCharmer': true,
        'resistant': true,
        'immune': false,
        'vulnerable': false,
      });
      const record = {'id': 'fury', 'attacker': '食人魔', 'damage': 7, 'dc': 17};
      await show(record);
      await press(tester, '掷攻击者的力量豁免');
      await enter(tester, '失败时推离距离（尺）', '15');
      await press(tester, '沿直线远离我，已考虑场景中的障碍');
      await press(tester, '结算力量豁免');
      commands.check('storm-fury-save', {
        'id': 'fury',
        'bonus': 0,
        'feet': 15.0,
        'straightAway': true,
        'advantage': false,
        'disadvantage': false,
      });
      await show({
        ...record,
        'save': {
          'dice': [8],
          'bonus': 0,
          'total': 8,
          'passed': false,
          'feet': 15,
        },
      });
      expect(find.textContaining('失败，推离 15 尺'), findsOneWidget);
      await press(tester, '应用伤害与推离');
      await press(tester, '登记');
      commands.check('storm-fury-applied', {
        'id': 'fury',
        'appliedToTarget': true,
      });
    },
  );
}
