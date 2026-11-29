import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_combat.dart';
import '../lib/native_combat_workspace.dart';
import '../lib/native_rest.dart';
import '../lib/native_saving_throws.dart';
import '../lib/native_ui.dart';
import '../lib/rules_client.dart';
import '../lib/theme.dart';
import 'native_cleric_bard_test.dart' show enter, press;
import 'native_sorcerer_learning_test.dart' show pick;

final _pane = find.byType(NativeCombatWorkspace);
Finder _inside(Finder finder) => find.descendant(of: _pane, matching: finder);
Finder _label(String value) => _inside(find.text(value));

Future<void> _press(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  final fixture = Platform.environment['DND_FLUTTER_TOOLS_FIXTURE'];
  if (fixture == null) {
    test(
      'desktop combat tools fixture',
      () {},
      skip: 'generate desktop-combat-tools.test.ts fixture first',
    );
    return;
  }
  final data = jsonMap(File(fixture).readAsStringSync());
  final ids = jsonMap(data['ids']);

  testWidgets(
    'the dock opens rest in the center and shows the completed short rest',
    (tester) async {
      final scenario = await _show(tester, data, 'focused', 1440);
      await press(tester, '休息');
      expect(_inside(find.byType(NativeRest)), findsOneWidget);
      expect(_label('休息与生命骰'), findsOneWidget);
      expect(
        tester.getTopRight(_pane).dx,
        lessThan(tester.getTopLeft(find.text('资源')).dx),
      );
      await _press(tester, _label('短休'));
      expect(_label('短休恢复预览'), findsOneWidget);
      await _press(tester, _label('休息已完成，应用恢复'));
      expect(scenario.actions.single, containsPair('type', 'shortRest'));
      expect(
        scenario.actions.single,
        containsPair(
          'expectedRevision',
          jsonMap(jsonMap(data['focused'])['character'])['revision'],
        ),
      );
      expect(_label('短休已完成'), findsOneWidget);
      expect(_pane, findsOneWidget);
    },
  );

  testWidgets(
    'ending a status, applying typed damage and changing concentration refresh the same workbench',
    (tester) async {
      final scenario = await _show(tester, data, 'initial', 1440);
      await press(tester, '战术烟雾');
      expect(_label('状态与进阶工具'), findsOneWidget);
      await _press(tester, _label('结束 战术烟雾'));
      expect(scenario.commands.single.$1, 'end-self-effect');
      expect(scenario.commands.single.$2, {'effectId': ids['effect']});
      expect(find.text('战术烟雾'), findsNothing);

      final healthDamage = find.widgetWithText(OutlinedButton, '伤害类型与修正');
      await _press(tester, healthDamage);
      expect(
        _inside(find.byKey(const ValueKey('incoming-damage-amount'))),
        findsOneWidget,
      );
      await pick<String>(tester, '伤害类型', '火焰');
      await enter(tester, '减免前伤害', '8');
      await _press(tester, _label('场景抗性'));
      await _press(tester, _label('应用伤害'));
      expect(scenario.commands.last.$1, 'receive-damage');
      expect(scenario.commands.last.$2, {
        'amount': 8,
        'critical': false,
        'relentless': false,
        'damageType': 'fire',
        'resistant': true,
      });
      expect(_inside(find.textContaining('实际 4 点')), findsOneWidget);
      expect(find.text('受伤后的专注豁免'), findsOneWidget);
      final tracker = jsonMap(scenario.view['concentrationTracker']);
      final fog = records(
        tracker['options'],
      ).singleWhere((row) => row['id'] == 'fog-cloud');
      await pick<String>(tester, '专注追踪', ruleName(fog));
      final saved = jsonMap(scenario.patches.single['combat_state_json']);
      expect(saved['concentration'], 'fog-cloud');
      expect(find.textContaining('等待掷骰'), findsNothing);
      expect(find.text('专注 · ${ruleName(fog)}'), findsOneWidget);
      expect(_pane, findsOneWidget);
    },
  );

  testWidgets(
    'advanced saving throws use the same narrow panel from the ribbon and the checks dock',
    (tester) async {
      final scenario = await _show(tester, data, 'ended', 1060);
      await press(tester, '高级豁免');
      expect(_inside(find.byType(NativeAdvancedSavingThrow)), findsOneWidget);
      expect(find.byType(AlertDialog), findsNothing);
      expect(_inside(find.textContaining('DC')), findsNothing);
      await tester.sendKeyEvent(LogicalKeyboardKey.digit4);
      expect(scenario.commands, isEmpty);
      await enter(tester, '其他调整', '-3');
      await enter(tester, '豁免缘由（选填）', '滑石地面');
      await _press(tester, _label('掷骰'));
      expect(scenario.commands.single.$1, 'roll-saving-throw');
      expect(scenario.commands.single.$2, {
        'save': 'dex',
        'saveMode': 'normal',
        'visibleEffect': false,
        'otherModifier': -3,
        'context': '滑石地面',
      });
      expect(_label('骰面 11'), findsOneWidget);
      expect(_inside(find.textContaining('= 9')), findsOneWidget);
      await _press(tester, _inside(find.byTooltip('关闭工作区')));
      await _press(tester, find.widgetWithText(ChoiceChip, '检定'));
      await press(tester, '角色豁免');
      expect(_inside(find.byType(NativeAdvancedSavingThrow)), findsOneWidget);
      expect(_label('骰面 11'), findsOneWidget);
    },
  );
}

Future<_ToolsWorker> _show(
  WidgetTester tester,
  Json fixture,
  String stage,
  double width,
) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = Size(width, 1180);
  addTearDown(tester.view.resetDevicePixelRatio);
  addTearDown(tester.view.resetPhysicalSize);
  final scenario = _ToolsWorker(fixture, stage);
  await tester.pumpWidget(
    MaterialApp(
      theme: v4Theme(),
      home: Scaffold(
        body: SingleChildScrollView(
          child: StatefulBuilder(
            builder: (context, refresh) => NativeCombat(
              engine: scenario,
              character: scenario.character,
              action: (payload) async {
                scenario.actions.add(payload);
                refresh(() => scenario.stage = 'rested');
                return true;
              },
              patch: (payload) async {
                scenario.patches.add(payload);
                refresh(() => scenario.stage = 'focused');
                return true;
              },
              command: (name, payload) async {
                scenario.commands.add((name, payload));
                refresh(
                  () => scenario.stage = switch (name) {
                    'end-self-effect' => 'ended',
                    'roll-saving-throw' => 'saved',
                    'receive-damage' => 'damaged',
                    _ => throw StateError(name),
                  },
                );
                return true;
              },
              reincarnate: (_) async => false,
              repairSorcererLearning: (_) async => false,
              editCharacter: () {},
              busy: false,
            ),
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return scenario;
}

class _ToolsWorker implements RulesClient {
  _ToolsWorker(this.fixture, this.stage);

  final Json fixture;
  String stage;
  final actions = <Json>[], patches = <Json>[];
  final commands = <(String, Json)>[];
  Json get character => jsonMap(jsonMap(fixture[stage])['character']);
  Json get view => jsonMap(jsonMap(fixture[stage])['view']);

  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Object? body,
    int? revision,
    int? buildRevision,
  }) async {
    if (path != '/desktop/combat/${character['id']}') throw StateError(path);
    return view;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
