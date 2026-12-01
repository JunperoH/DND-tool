import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_combat.dart';
import '../lib/native_ritual.dart';
import '../lib/native_ui.dart';
import '../lib/rules_client.dart';
import '../lib/theme.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press;
import 'native_sorcerer_learning_test.dart' show pick;

void main() {
  final path = Platform.environment['DND_FLUTTER_RITUAL_FIXTURE'];
  if (path == null) {
    test(
      'native ritual fixture',
      () {},
      skip: 'run desktop-rituals.test.ts to generate the fixture',
    );
    return;
  }
  final fixture = jsonMap(File(path).readAsStringSync());
  final ids = jsonMap(fixture['ids']);
  final initial = jsonMap(fixture['initial']);
  const begin = 'Begin ritual';
  const finish = 'Complete and record remaining time';
  const maintain =
      'I maintained concentration and spent each turn’s action casting';
  const materialConfirmed =
      'The selected materials satisfy the component and value requirements';

  Future<void> show(WidgetTester tester, Widget child) async {
    await tester.binding.setSurfaceSize(const Size(1300, 1650));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('en'),
        localizationsDelegates: const [DesktopLanguage.delegate],
        theme: v4Theme(),
        home: Scaffold(body: SingleChildScrollView(child: child)),
      ),
    );
    await tester.pumpAndSettle();
  }

  Widget panel(String source, String stage, Commands commands) => NativeRitual(
    key: ValueKey(stage),
    source: source,
    view: jsonMap(fixture[stage]),
    command: commands.run,
    busy: false,
  );

  bool enabled(WidgetTester tester, String label) =>
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, label))
          .onPressed !=
      null;

  testWidgets(
    'V4 spell workspaces expose the wizard and artificer rituals in context',
    (tester) async {
      final actor = jsonMap(fixture['initialCharacter']);
      final commands = Commands();
      Future<bool> noop(Json _) async => true;
      await show(
        tester,
        NativeCombat(
          engine: _RitualRulesView(actor['id'] as int, initial),
          character: actor,
          action: noop,
          patch: noop,
          command: commands.run,
          reincarnate: noop,
          repairSorcererLearning: noop,
          editCharacter: () {},
          busy: false,
        ),
      );
      final wizard = find.text('Wizard ritual casting');
      final artificer = find.text('Artificer ritual casting');
      final search = find.widgetWithText(
        TextField,
        'Search weapons, spells, features or damage',
      );
      Future<void> open(String spell, String spellId) async {
        await tester.ensureVisible(search);
        await tester.enterText(search, spell);
        await tester.pumpAndSettle();
        final use = find.byKey(ValueKey('use-spell:$spellId'));
        await tester.ensureVisible(use);
        await tester.tap(use);
        await tester.pumpAndSettle();
      }

      await open('Comprehend Languages', 'comprehend-languages');
      expect(wizard, findsOneWidget);
      expect(
        find.text('Prepare an eligible artificer ritual first.'),
        findsOneWidget,
      );
      expect(find.text(begin), findsOneWidget);
      expect(find.text('Ritual in your spellbook'), findsNothing);
      final close = find.byTooltip('Close workspace');
      await tester.tap(close);
      await tester.pumpAndSettle();

      await open('Magic Mouth', 'magic-mouth');
      expect(wizard, findsNothing);
      expect(artificer, findsOneWidget);
      expect(find.text(begin), findsOneWidget);
      expect(find.text('Prepared ritual'), findsNothing);
      expect(commands.calls, isEmpty);
    },
  );

  testWidgets(
    'artificer binds an available held focus and one consumed material stack',
    (tester) async {
      final commands = Commands();
      await show(tester, panel('artificer', 'initial', commands));
      await pick<String>(tester, 'Prepared ritual', 'Magic Mouth');
      expect(enabled(tester, begin), isFalse);
      await pick<String>(
        tester,
        'Ritual focus',
        ruleName(
          records(jsonMap(initial['spellCasting'])['focus']).first,
          language: DesktopLanguage.english,
        ),
      );
      await press(tester, 'I am holding the selected focus');
      await press(
        tester,
        'I can provide the required verbal, somatic and material components',
      );
      await pick<String>(tester, 'Material 1', 'Jade dust and honeycomb × 2');
      await press(tester, materialConfirmed);
      expect(enabled(tester, begin), isTrue);

      await enter(tester, 'Quantity', '3');
      expect(enabled(tester, begin), isFalse);
      await press(tester, materialConfirmed);
      expect(enabled(tester, begin), isFalse);
      await enter(tester, 'Quantity', '1');
      await press(tester, materialConfirmed);
      await press(tester, begin);
      commands.check('start-artificer-ritual', {
        'spellId': 'magic-mouth',
        'componentsReady': true,
        'focus': {
          'itemKey': ids['tools'],
          'held': true,
          'materials': {
            'requirementsConfirmed': true,
            'items': [
              {'itemKey': ids['jade'], 'quantity': 1},
            ],
          },
        },
      });
    },
  );

  testWidgets(
    'artificer can track one minute or directly finish and register an interrupted receipt',
    (tester) async {
      final commands = Commands();
      await show(tester, panel('artificer', 'artActive', commands));
      expect(enabled(tester, finish), isFalse);
      await press(tester, maintain);
      expect(enabled(tester, finish), isTrue);
      await press(tester, 'Record 1 minute of casting');
      commands.check('advance-artificer-ritual', {
        'ritualId': ids['artId'],
        'seconds': 60,
        'maintainedCasting': true,
      });

      await show(tester, panel('artificer', 'artAdvanced', commands));
      expect(enabled(tester, finish), isFalse);
      await press(tester, maintain);
      await press(tester, finish);
      commands.check('finish-artificer-ritual', {
        'ritualId': ids['artId'],
        'maintainedCasting': true,
      });

      await show(tester, panel('artificer', 'artInterrupted', commands));
      expect(find.text('Record consumed materials'), findsOneWidget);
      await press(tester, 'These materials were consumed during casting');
      await press(tester, 'Record consumed materials');
      commands.check('consume-artificer-ritual-materials', {
        'ritualId': ids['interruptedId'],
        'actuallyConsumed': true,
      });
      await pick<String>(
        tester,
        'Choose ritual record',
        '1 · Magic Mouth · Completed',
      );
      expect(find.text('Record consumed materials'), findsNothing);
      await press(tester, 'Record target outcome');
      expect(find.text('Target or affected area (optional)'), findsOneWidget);
      await enter(tester, 'Effect outcome', 'Warns visitors');
      await press(
        tester,
        'The effect has been resolved on the target or scene',
      );
      await press(tester, 'Save outcome');
      commands.check('record-artificer-ritual-effect', {
        'ritualId': ids['artId'],
        'target': 'Table target',
        'effect': 'Warns visitors',
        'appliedOnTarget': true,
      });

      await show(tester, panel('artificer', 'artRetained', commands));
      expect(
        find.text('Priced materials verified; quantities retained.'),
        findsOneWidget,
      );
      expect(find.text('Record consumed materials'), findsNothing);
    },
  );

  testWidgets(
    'wizard can bind two material stacks to finish an imported ritual',
    (tester) async {
      final commands = Commands();
      await show(tester, panel('wizard', 'legacyView', commands));
      expect(find.textContaining('brass brazier'), findsOneWidget);
      await press(tester, maintain);
      expect(enabled(tester, finish), isFalse);
      await pick<String>(tester, 'Material 1', 'Incense × 1');
      await press(tester, 'Add material stack');
      await pick<String>(tester, 'Material 2', 'Charcoal and herbs × 1');
      await press(tester, materialConfirmed);
      await press(tester, finish);
      commands.check('finish-wizard-ritual', {
        'ritualId': ids['wizardId'],
        'maintainedCasting': true,
        'materials': {
          'requirementConfirmed': true,
          'items': [
            {'itemKey': ids['incense'], 'quantity': 1},
            {'itemKey': ids['charcoal'], 'quantity': 1},
          ],
        },
      });
    },
  );
}

class _RitualRulesView implements RulesClient {
  _RitualRulesView(this.id, this.view);
  final int id;
  final Json view;

  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Object? body,
    int? revision,
    int? buildRevision,
  }) async {
    expect(path, '/desktop/combat/$id');
    return view;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
