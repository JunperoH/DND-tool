import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_rest.dart';
import '../lib/native_ui.dart' show circle, records;
import '../lib/theme.dart';
import 'native_cleric_bard_test.dart' show press, showPanel;

void main() {
  final file = Platform.environment['DND_FLUTTER_REST_FIXTURE'];
  final fixture = file == null
      ? <String, dynamic>{}
      : jsonMap(jsonDecode(File(file).readAsStringSync()));
  Json scenario(String name) => jsonMap(fixture[name]);
  Json pool(Json plan, String part, String id) => records(
    jsonMap(plan[part])['pools'],
  ).singleWhere((row) => row['id'] == id);
  Future<void> desktop(WidgetTester tester) async {
    await tester.binding.setSurfaceSize(const Size(1250, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));
  }

  bool enabled(WidgetTester tester, String label) =>
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, label))
          .onPressed !=
      null;
  Future<void> icon(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  testWidgets(
    'Legacy Hit Dice are assigned without losing known spending',
    (tester) async {
      await desktop(tester);
      final inputs = <Json>[];
      final legacy = scenario('legacy');
      final wizard = pool(legacy, 'current', 'wizard');
      await showPanel(
        tester,
        NativeRest(
          plan: legacy,
          tracked: true,
          busy: false,
          action: (input) async {
            inputs.add(input);
            return true;
          },
        ),
      );
      expect(enabled(tester, '长休'), isFalse);
      expect(find.text('分配旧档生命骰'), findsOneWidget);
      final plus = find.byTooltip('增加 ${wizard['name']} d${wizard['die']}');
      await icon(tester, plus);
      expect(
        tester
            .widget<OutlinedButton>(find.widgetWithText(OutlinedButton, '保存分配'))
            .onPressed,
        isNull,
      );
      await icon(tester, plus);
      await press(tester, '保存分配');
      expect(inputs.single, {
        'type': 'allocateHitDice',
        'used': {'bard': 1, 'wizard': 2},
      });
    },
    skip: file == null,
  );

  testWidgets(
    'The hit die and combined short rest reuse exact requests on retry',
    (tester) async {
      await desktop(tester);
      final inputs = <Json>[];
      Future<bool> apply(Json input) async {
        inputs.add(input);
        return inputs.length.isEven;
      }

      Widget panel(String name) => NativeRest(
        plan: scenario(name),
        tracked: true,
        busy: false,
        action: apply,
      );
      await showPanel(tester, panel('starting'));
      await press(tester, '生命骰与休息选项');
      final bard = pool(scenario('starting'), 'current', 'bard');
      final row = find.ancestor(
        of: find.textContaining("${bard['name']} · d8 ·"),
        matching: find.byType(ListTile),
      );
      final spend = find.descendant(of: row, matching: find.text('掷生命骰'));
      await icon(tester, spend);
      await icon(tester, spend);
      expect(inputs[0], inputs[1]);
      expect(inputs[0]['classId'], 'bard');
      expect(inputs[0]['roll'], inInclusiveRange(1, 8));
      expect(inputs[0]['expectedRevision'], scenario('starting')['revision']);
      expect(find.textContaining('生命骰 d8 掷出'), findsOneWidget);

      await showPanel(tester, panel('shortReady'));
      await press(tester, '短休');
      await press(tester, '本次短休使用奥术回想');
      await press(tester, '我完成并听见休憩曲，额外恢复 1d6');
      const submit = '休息已完成，应用恢复';
      expect(enabled(tester, submit), isFalse);
      final slot = records(
        scenario('shortReady')['slots'],
      ).singleWhere((row) => row['pact'] != true && row['level'] == 2);
      final slotRow = find
          .ancestor(
            of: find.text("${slot['label']} · ${circle(slot['level'])}"),
            matching: find.byType(Row),
          )
          .first;
      await icon(
        tester,
        find.descendant(of: slotRow, matching: find.byTooltip('多恢复一个')),
      );
      await press(tester, '短休期间已研读法术书');
      await press(tester, submit);
      await press(tester, submit);
      expect(inputs[2], inputs[3]);
      expect(inputs[2]['expectedRevision'], scenario('shortReady')['revision']);
      expect(inputs[2]['songOfRest'], <String, dynamic>{});
      expect(inputs[2]['arcaneRecovery'], {
        'studiedSpellbook': true,
        'slots': [
          {'pool': 'regular', 'level': 2, 'count': 1},
        ],
      });
      await showPanel(tester, panel('shortDone'));
      expect(find.text('短休已完成'), findsOneWidget);
      expect(find.textContaining('休憩曲额外治疗'), findsOneWidget);
      expect(find.textContaining('生命 ·'), findsOneWidget);
    },
    skip: file == null,
  );

  testWidgets(
    'Arcane Recovery submits and displays its receipt on a narrow English screen',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(430, 860));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final inputs = <Json>[];
      Future<void> show(Json plan) async {
        await tester.pumpWidget(
          MaterialApp(
            theme: v4Theme(),
            locale: const Locale('en'),
            localizationsDelegates: const [DesktopLanguage.delegate],
            home: Scaffold(
              body: SingleChildScrollView(
                child: NativeRest(
                  plan: plan,
                  tracked: true,
                  busy: false,
                  action: (input) async {
                    inputs.add(input);
                    return true;
                  },
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
      }

      final ready = scenario('shortReady');
      await show(ready);
      await press(tester, 'Short rest');
      const useRecovery = 'Use Arcane Recovery during this short rest';
      const study = 'I studied my spellbook during the short rest';
      await press(tester, useRecovery);
      const submit = 'Complete rest and apply recovery';
      expect(enabled(tester, submit), isFalse);
      final slot = records(
        ready['slots'],
      ).singleWhere((row) => row['pact'] != true && row['level'] == 2);
      final label =
          '${slot['labelEn'] ?? slot['label']} · ${circle(slot['level'], language: DesktopLanguage.english)}';
      final row = find
          .ancestor(of: find.text(label), matching: find.byType(Row))
          .first;
      final recoverSlot = find.descendant(
        of: row,
        matching: find.byTooltip('Recover one more'),
      );
      await icon(tester, recoverSlot);
      await press(tester, study);
      expect(enabled(tester, submit), isTrue);

      final arcane = jsonMap(ready['arcane']);
      await show({
        ...ready,
        'revision': (ready['revision'] as int) + 1,
        'arcane': {...arcane, 'day': (arcane['day'] as int) + 1},
      });
      expect(find.text(study), findsNothing);
      await press(tester, useRecovery);
      expect(enabled(tester, submit), isFalse);
      await icon(tester, recoverSlot);
      expect(enabled(tester, submit), isFalse);
      await press(tester, study);
      await press(tester, submit);
      expect(inputs.single['expectedRevision'], (ready['revision'] as int) + 1);
      expect(inputs.single['arcaneRecovery'], {
        'studiedSpellbook': true,
        'slots': [
          {'pool': 'regular', 'level': 2, 'count': 1},
        ],
      });
      await show(scenario('shortDone'));
      expect(find.text('Short rest completed'), findsOneWidget);
    },
    skip: file == null,
  );

  testWidgets(
    'Long rest recovers only selected pools and uses the resulting receipt',
    (tester) async {
      await desktop(tester);
      final inputs = <Json>[];
      var prepared = false;
      Widget panel(String name) => NativeRest(
        plan: scenario(name),
        tracked: true,
        busy: false,
        action: (input) async {
          inputs.add(input);
          return true;
        },
        prepare: () => prepared = true,
      );
      final bard = pool(scenario('shortDone'), 'recovery', 'bard');
      await showPanel(tester, panel('shortDone'));
      await press(tester, '长休');
      final decrease = find.byTooltip('减少 ${bard['name']} d${bard['die']}');
      await icon(tester, decrease);
      await icon(tester, decrease);
      expect(find.text('恢复生命骰 · 已选 1 / 3 枚。'), findsOneWidget);
      await press(tester, '休息已完成，应用恢复');
      expect(inputs.single['type'], 'longRest');
      expect(inputs.single['endConcentration'], isTrue);
      expect(inputs.single['recoverHitDice'], {'bard': 0, 'wizard': 1});
      await showPanel(tester, panel('longDone'));
      expect(find.text('长休已完成'), findsOneWidget);
      expect(find.text('剩余生命骰 · 3 → 4'), findsOneWidget);
      await press(tester, '准备法术');
      expect(prepared, isTrue);
    },
    skip: file == null,
  );
}
