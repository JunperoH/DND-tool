import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/native_movement.dart';
import '../lib/native_self_effects.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;
import 'native_sorcerer_learning_test.dart' show pick;

const _movement = {
  'spent': 10,
  'dashes': 0,
  'prone': true,
  'canMove': true,
  'stand': {'speed': 50, 'cost': 25, 'ready': true},
  'modes': {
    'walk': {'speed': 50, 'extraCost': 0, 'remaining': 40},
    'climb': {'speed': 30, 'extraCost': 0, 'remaining': 20},
    'fly': {'speed': 30, 'extraCost': 0, 'remaining': 20},
  },
  'walking': {
    'climb': {'speed': 50, 'extraCost': 1, 'remaining': 40},
  },
  'dashSources': [
    {'id': 'normal', 'source': 'normal', 'name': '本回合动作'},
    {
      'id': 'surge-roll',
      'source': 'normal',
      'name': '狂野浪涌 · 立即额外动作',
      'wildActionId': 'surge-roll',
    },
  ],
};

Future<void> surface(WidgetTester tester) async {
  await tester.binding.setSurfaceSize(const Size(1270, 1000));
  addTearDown(() => tester.binding.setSurfaceSize(null));
}

void main() {
  testWidgets(
    'movement stacks crawling, climbing and terrain on the shared budget',
    (tester) async {
      await surface(tester);
      final commands = Commands();
      await showPanel(
        tester,
        NativeMovement(
          tracked: true,
          plan: _movement,
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '移动');
      await press(tester, '记录移动');
      await pick<String>(tester, '使用速度', '飞行');
      expect(find.text('请先起身再飞行。'), findsOneWidget);
      await pick<String>(tester, '使用速度', '攀爬');
      await press(tester, '使用步行速度');
      await press(tester, '这段路线是困难地形');
      await enter(tester, '移动距离（尺）', '12');
      await enter(tester, '路线与终点', '沿石墙到平台');
      await press(tester, '已核对路线通行、空间与地图位置');
      final submit = find.widgetWithText(FilledButton, '消耗移动额度');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await enter(tester, '移动距离（尺）', '5');
      expect(find.text('本段消耗 20 尺。已计入倒地爬行。'), findsOneWidget);
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '已核对路线通行、空间与地图位置');
      await press(tester, '消耗移动额度');
      commands.check('ordinary-move', {
        'locomotion': 'climb',
        'walkingSpeed': true,
        'feet': 5,
        'difficult': true,
        'route': '沿石墙到平台',
        'pathConfirmed': true,
      });
      await press(tester, '使用动作疾走');
      await pick<String>(tester, '疾走动作来源', '狂野浪涌 · 立即额外动作');
      await press(tester, '消耗所选动作');
      commands.check('ordinary-dash', {
        'source': 'normal',
        'wildActionId': 'surge-roll',
      });
      await press(tester, '起身');
      expect(find.textContaining('将消耗 25 尺移动额度'), findsOneWidget);
      await press(tester, '确认起身');
      commands.check('stand-up', {'canStand': true});
    },
  );

  testWidgets(
    'external Haste in manual mode can be recorded and use its limited action',
    (tester) async {
      await surface(tester);
      final commands = Commands();
      await showPanel(
        tester,
        NativeMovement(
          tracked: false,
          plan: const {},
          speedEffects: const {
            'canReceive': true,
            'haste': {
              'actionReady': true,
              'receipts': [
                {'id': 'existing', 'caster': '法师', 'seconds': 35},
              ],
            },
            'longstrider': {},
          },
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '移动');
      expect(find.text('记录移动'), findsNothing);
      await press(tester, '记录自身受到的加速术');
      await enter(tester, '施法者', '队友');
      await press(tester, '此施法已使用延长法术');
      expect(find.text('此来源最多可登记 120 秒。'), findsOneWidget);
      await enter(tester, '效果剩余秒数', '78');
      await press(tester, '我是自愿目标，法术已结算且仍维持专注');
      await press(tester, '应用效果');
      commands.check('haste-receive', {
        'caster': '队友',
        'remainingSeconds': 78,
        'extended': true,
        'willingSelfAndSpellResolved': true,
        'concentrationMaintained': true,
      });
      await press(tester, '使用加速额外动作');
      await press(tester, '此次动作已按规则完成');
      await press(tester, '记录使用');
      commands.check('haste-utility', {
        'action': 'dash',
        'note': '使用加速术额外动作疾走',
        'legalActionResolved': true,
        'notMagicItemActivation': true,
      });
      await press(tester, '施法者专注已结束');
      await press(tester, '登记结束');
      commands.check('haste-end', {
        'id': 'existing',
        'reason': 'concentration-ended',
        'resolvedAtTable': true,
      });
    },
  );

  testWidgets('self effects keep independent sources and expiry choices', (
    tester,
  ) async {
    await surface(tester);
    final commands = Commands();
    const plan = {
      'labels': {
        'prone': ['倒地', 'Prone'],
        'poisoned': ['中毒', 'Poisoned'],
      },
      'active': ['prone'],
      'canAdd': true,
      'records': [
        {
          'id': 'venom',
          'name': '毒液飞溅',
          'kind': 'poison',
          'conditions': ['poisoned'],
          'effective': [],
          'suppressed': true,
        },
      ],
    };
    await showPanel(
      tester,
      NativeSelfEffects(plan: plan, command: commands.run, busy: false),
    );
    await press(tester, '自身状态与效果');
    expect(find.textContaining('暂未生效'), findsOneWidget);
    await press(tester, '结束 毒液飞溅');
    commands.check('end-self-effect', {'effectId': 'venom'});
    await press(tester, '快速添加状态');
    await pick<String>(tester, '添加状态', '中毒');
    await press(tester, '记录状态');
    commands.check('apply-self-effect', {
      'name': '中毒',
      'nameEn': 'Poisoned',
      'kind': 'other',
      'conditions': ['poisoned'],
    });
    await press(tester, '记录详细效果');
    await enter(tester, '效果／来源名称', '腐沼诅咒');
    await pick<String>(tester, '效果类型', '毒素');
    await press(tester, '此效果属于仍在生效的法术');
    final dialog = find.byType(AlertDialog);
    for (final condition in ['倒地', '中毒']) {
      final chip = find.descendant(
        of: dialog,
        matching: find.widgetWithText(FilterChip, condition),
      );
      await tester.ensureVisible(chip);
      await tester.tap(chip);
      await tester.pumpAndSettle();
    }
    await pick<String>(tester, '效果持续方式', '自己回合结束时计数');
    await enter(tester, '剩余自身回合次数（1–600）', '2');
    await press(tester, '记录到自身');
    commands.check('apply-self-effect', {
      'name': '腐沼诅咒',
      'nameEn': '',
      'kind': 'poison',
      'fromSpell': true,
      'conditions': ['prone', 'poisoned'],
      'expiry': {'boundary': 'end-own-turn', 'remaining': 2},
    });
  });
}
