import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_trance.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;

void main() {
  testWidgets(
    'Trance separates the activation choice from the attacker’s dice',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1050, 950));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      final previews = <Json>[];
      Future<void> display([Json state = const {}, Json last = const {}]) =>
          showPanel(
            tester,
            NativeTrance(
              view: {
                'classActions': {
                  'sorcerer': {
                    'features': {
                      'points': {'max': 14, 'used': 7},
                    },
                    'trance': {
                      'state': state,
                      'canEnter': true,
                      'lastIncoming': last,
                    },
                  },
                },
              },
              preview: (fields) async {
                previews.add(fields);
                return {
                  'mode': 'disadvantage',
                  'advantageSources': ['reckless'],
                  'disadvantageSources': ['dodge'],
                  'tranceId': 'trance',
                };
              },
              command: commands.run,
              busy: false,
            ),
          );
      await display();
      await press(tester, '附赠动作 · 进入恍惚');
      await press(tester, '自身 d20 低于 10 时按 10 处理');
      await press(tester, '开始恍惚');
      commands.check('trance-of-order', {'applyMinimum': false});
      const state = {'used': true, 'remaining': 60, 'applyMinimum': false};
      await display(state);
      expect(find.text('附赠动作 · 支付 5 术法点'), findsOneWidget);
      await press(tester, '修改低骰处理');
      await press(tester, '自身 d20 低于 10 时按 10 处理');
      await press(tester, '保存处理方式');
      commands.check('trance-minimum', {'applyMinimum': true});
      await press(tester, '掷对本人的攻击');
      await enter(tester, '攻击者', '野蛮人');
      await press(tester, '我可以看见攻击者（用于闪避）');
      expect(find.text('2d20 · 取低'), findsOneWidget);
      expect(find.text('秩序恍惚使攻击者的优势失效，劣势仍然生效。'), findsOneWidget);
      await press(tester, '掷攻击骰');
      commands.check('trance-incoming', previews.last);
      expect(previews.last, {
        'attacker': '野蛮人',
        'modifier': 0,
        'distance': 5.0,
        'otherMode': 'normal',
        'visibleAttacker': true,
        'ignoreInvisibility': false,
      });
      await display(state, {
        'mode': 'disadvantage',
        'formula': '2d20kl1 + 0',
        'total': 1,
        'rows': [
          {
            'dice': [19, 1],
          },
        ],
        'incomingAttack': {'attacker': '野蛮人'},
      });
      expect(find.text('自然 1，未命中。'), findsOneWidget);
    },
  );
}
