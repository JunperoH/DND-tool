import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_checks.dart';
import '../lib/native_ui.dart';
import '../lib/theme.dart';

void main() {
  final fixturePath = Platform.environment['DND_FLUTTER_PROFICIENCY_FIXTURE'];
  testWidgets(
    'tool checks confirm the chosen tool and attribute and keep the rule receipt',
    (tester) async {
      final fixture = jsonMap(File(fixturePath!).readAsStringSync());
      final toolCheck = jsonMap(fixture['toolCheck']);
      final before = jsonMap(toolCheck['before']);
      final plan = jsonMap(before['toolCheck']);
      final tool = records(
        plan['options'],
      ).singleWhere((row) => row['itemKey'] == toolCheck['itemKey']);
      final itemName = '${tool['name']}';
      String? ability;
      Json? selection;
      tester.view.physicalSize = const Size(1100, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        MaterialApp(
          theme: v4Theme(),
          home: Scaffold(
            body: StatefulBuilder(
              builder: (context, redraw) => NativeChecks(
                view: {
                  'checks': selection == null ? before : toolCheck['after'],
                },
                busy: false,
                command: (name, fields) async {
                  redraw(() {
                    ability = name;
                    selection = fields;
                  });
                  return true;
                },
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.widgetWithText(OutlinedButton, '工具检定'));
      await tester.pumpAndSettle();
      final submit = find.widgetWithText(FilledButton, '掷工具检定');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      Future<void> select(String field, String option) async {
        await tester.tap(
          find.widgetWithText(DropdownButtonFormField<String>, field),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text(option).last);
        await tester.pumpAndSettle();
      }

      await select('背包中的工具', itemName);
      expect(find.text('工具专精（翻倍一次） · 熟练贡献 +6'), findsOneWidget);
      expect(find.text('基础检定加值 +8'), findsOneWidget);
      final confirm = find.byType(CheckboxListTile);
      await tester.tap(confirm);
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(submit).onPressed, isNotNull);

      await select('工具检定属性', '智力');
      expect(find.text('基础检定加值 +10'), findsOneWidget);
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await tester.tap(confirm);
      await tester.pumpAndSettle();
      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(ability, 'roll-ability-check');
      expect(selection?['attribute'], 'int');
      expect(selection?['tool'], {
        'itemKey': toolCheck['itemKey'],
        'usable': true,
      });
      expect(selection?.containsKey('skill'), isFalse);
      expect(selection?.containsKey('dc'), isFalse);
      expect(find.textContaining('总计 22'), findsOneWidget);
      expect(find.textContaining('$itemName · 工具专精（翻倍一次）'), findsOneWidget);
    },
    skip: fixturePath == null,
  );
}
