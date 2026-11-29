import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_initiative.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;

Json view({
  String mode = 'manual',
  Json encounter = const {},
  Json latest = const {},
}) => {
  'turnMode': mode,
  'initiative': {
    'canRoll': true,
    'bonus': 3,
    'modes': [
      {'id': 'normal', 'normally': 'advantage', 'visibleFear': 'normal'},
    ],
    'encounter': encounter,
    'latest': latest,
  },
};

void main() {
  testWidgets('Quick and tracked initiative send distinct requests', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(1050, 950));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final commands = Commands();
    await showPanel(
      tester,
      NativeInitiative(
        view: view(),
        command: commands.run,
        turnMode: (_) async => true,
        busy: false,
        quick: true,
      ),
    );
    expect(find.text('2d20kh1 +3'), findsOneWidget);
    await press(tester, '掷先攻');
    commands.check('roll-initiative', {
      'newCombat': true,
      'tabletopOnly': true,
      'surprised': false,
      'otherMode': 'normal',
    });
    await press(tester, '突袭与场景选项');
    await press(tester, '开始战斗并记录突袭');
    await press(tester, '正在开始一场新战斗');
    await press(tester, '由 DM 判定我将受到突袭');
    await press(tester, '恐惧来源在视线内');
    await enter(tester, '额外加值', '-1');
    expect(find.text('1d20 +2'), findsOneWidget);
    final roll = find.widgetWithText(FilledButton, '掷先攻并记录突袭');
    expect(tester.widget<FilledButton>(roll).onPressed, isNull);
    await enter(tester, '额外加值依据', '地形');
    await press(tester, '掷先攻并记录突袭');
    commands.check('roll-initiative', {
      'newCombat': true,
      'surprised': true,
      'otherMode': 'normal',
      'fearSourceVisible': true,
      'otherProtection': '',
      'extraBonus': -1,
      'extraReason': '地形',
    });
  });

  testWidgets('Surprise releases only through the recorded first turn', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(1050, 800));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final commands = Commands();
    final modes = <String>[];
    const encounter = {
      'id': 'encounter',
      'surprise': 'active',
      'result': {
        'total': 15,
        'dice': [4],
        'bonus': 5,
        'd20Minimum': 10,
      },
    };
    Future<void> display(String mode, Json encounter) => showPanel(
      tester,
      NativeInitiative(
        view: view(mode: mode, encounter: encounter),
        command: commands.run,
        turnMode: (mode) async {
          modes.add(mode);
          return true;
        },
        busy: false,
      ),
    );
    await display('manual', encounter);
    expect(find.text('正受突袭'), findsOneWidget);
    expect(find.text('先攻 15 · 4 +5'), findsOneWidget);
    await press(tester, '启用回合追踪');
    expect(modes, ['tracked']);
    await display('tracked', encounter);
    await press(tester, '我的第一回合开始');
    commands.check('start-own-turn', {});
    await display('tracked', {...encounter, 'firstTurnStarted': true});
    await press(tester, '结束我的第一回合');
    commands.check('next-turn', {});
    await display('tracked', {...encounter, 'surprise': 'ended'});
    expect(find.text('突袭限制已结束'), findsOneWidget);
    await press(tester, '结束战斗记录');
    await press(tester, '结束');
    commands.check('close-initiative-encounter', {
      'encounterId': 'encounter',
      'combatEnded': true,
    });
  });
}
