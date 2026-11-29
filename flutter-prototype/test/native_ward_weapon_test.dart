import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_cast_settlement.dart';
import '../lib/native_ui.dart';
import '../lib/theme.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press;
import 'native_sorcerer_learning_test.dart' show pick;

void main() {
  final path = Platform.environment['DND_FLUTTER_SPELL_FIXTURE'];
  if (path == null) {
    test(
      'native ward and weapon fixture',
      () {},
      skip: 'generate the spell catalog fixture first',
    );
    return;
  }
  final fixture = records(jsonDecode(File(path).readAsStringSync()));
  Json cast(String spell, String phase) => jsonMap(
    fixture.firstWhere(
      (entry) => entry['spellId'] == spell && entry['phase'] == phase,
    )['cast'],
  );

  Future<void> show(
    WidgetTester tester,
    Json current,
    Commands commands,
  ) async {
    tester.view.physicalSize = const Size(1280, 1800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('en'),
        localizationsDelegates: const [DesktopLanguage.delegate],
        theme: v4Theme(),
        home: Scaffold(
          body: SingleChildScrollView(
            child: NativeCastSettlement(
              key: ObjectKey(current),
              cast: current,
              command: commands.run,
              busy: false,
              language: DesktopLanguage.english,
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  bool canSubmit(WidgetTester tester, String label) {
    final button = find.descendant(
      of: find.byType(AlertDialog),
      matching: find.widgetWithText(FilledButton, label),
    );
    return tester.widget<FilledButton>(button).onPressed != null;
  }

  Future<void> submit(WidgetTester tester, String label) async {
    final button = find.descendant(
      of: find.byType(AlertDialog),
      matching: find.widgetWithText(FilledButton, label),
    );
    await tester.ensureVisible(button);
    await tester.tap(button);
    await tester.pumpAndSettle();
  }

  testWidgets('Cordon preserves the difference between entry and end of turn', (
    tester,
  ) async {
    final commands = Commands();
    final current = cast('cordon-of-arrows', 'ward-cordon-trigger');
    final ward = jsonMap(current['ward']);
    await show(tester, {
      ...current,
      'casterName': 'Ward keeper',
      'ward': {
        ...ward,
        'placement': {
          ...jsonMap(ward['placement']),
          'exempt': ['Scout'],
        },
        'visits': [
          {'target': 'Bandit', 'turn': 3, 'entered': true, 'ended': false},
        ],
      },
    }, commands);
    const eligible = 'First entry within 30 feet this turn';
    const roll = 'Roll Dexterity save';
    await press(tester, 'First entry within 30 feet');
    await enter(tester, 'Triggering target', 'SCOUT');
    await press(tester, eligible);
    expect(canSubmit(tester, roll), isFalse);
    expect(
      find.text('Cordon of Arrows ignores its caster and exempt creatures.'),
      findsOneWidget,
    );
    await enter(tester, 'Triggering target', 'Ward keeper');
    await press(tester, eligible);
    expect(canSubmit(tester, roll), isFalse);
    await enter(tester, 'Triggering target', 'bandit');
    await enter(tester, 'Trigger turn number', '3');
    await press(tester, eligible);
    expect(canSubmit(tester, roll), isFalse);
    expect(
      find.textContaining('duplicate or belongs to an earlier turn'),
      findsOneWidget,
    );
    expect(commands.calls, isEmpty);

    await press(tester, 'Cancel');
    await press(tester, 'End turn within 30 feet');
    await enter(tester, 'Triggering target', 'Bandit');
    await enter(tester, 'Trigger turn number', '3');
    await press(tester, 'Target ends its turn within 30 feet');
    expect(canSubmit(tester, roll), isTrue);
    await submit(tester, roll);
    commands.check('spell-ward-trigger', {
      'castId': current['id'],
      'bonus': 0,
      'mode': 'normal',
      'event': {
        'kind': 'cordon-turn-end',
        'target': 'Bandit',
        'turn': 3,
        'endedWithinRange': true,
      },
    });
  });

  testWidgets('Snare asks for the next escape turn from the saved receipt', (
    tester,
  ) async {
    final commands = Commands();
    final current = cast('snare', 'ward-snare-arcana');
    final ward = jsonMap(current['ward']);
    await show(tester, {
      ...current,
      'ward': {...ward, 'lastEscapeTurn': 3},
    }, commands);
    await press(tester, 'End of turn · Roll escape save');
    final input = find.widgetWithText(TextFormField, 'Trigger turn number');
    expect(tester.widget<TextFormField>(input).initialValue, '4');
    await enter(tester, 'Trigger turn number', '3');
    await press(tester, 'The restrained creature ended its turn');
    expect(canSubmit(tester, 'Roll Dexterity save'), isFalse);
    expect(find.textContaining('Use a later turn number.'), findsOneWidget);
    await enter(tester, 'Trigger turn number', '4');
    await press(tester, 'The restrained creature ended its turn');
    await submit(tester, 'Roll Dexterity save');
    commands.check('spell-ward-trigger', {
      'castId': current['id'],
      'bonus': 0,
      'mode': 'normal',
      'event': {'kind': 'snare-escape', 'turn': 4, 'targetTurnEnded': true},
    });
  });

  testWidgets(
    'Guardian requires a new damage confirmation after reductions change',
    (tester) async {
      final commands = Commands();
      final current = cast('guardian-of-faith', 'ward-apply-guardian');
      final pending = jsonMap(jsonMap(current['ward'])['pending']);
      final dealt = integer(pending['dealt']);
      await show(tester, current, commands);
      const record = 'Record damage dealt';
      await press(tester, record);
      await press(tester, 'Applied on the target sheet · $dealt');
      expect(canSubmit(tester, record), isTrue);
      await press(tester, 'Resistance');
      expect(canSubmit(tester, record), isFalse);
      await enter(tester, 'Other reduction', '2');
      await press(tester, 'Applied on the target sheet · ${dealt ~/ 2 - 2}');
      await submit(tester, record);
      commands.check('spell-ward-apply', {
        'castId': current['id'],
        'saveId': pending['saveId'],
        'resistant': true,
        'vulnerable': false,
        'immune': false,
        'otherReduction': 2,
        'appliedOnTarget': true,
      });
    },
  );

  testWidgets(
    'Blade of Disaster discards old target distance confirmations after moving',
    (tester) async {
      final commands = Commands();
      final current = cast('blade-of-disaster', 'weapon-bonus');
      await show(tester, current, commands);
      const use = 'Use bonus action';
      const destination = 'The destination is visible and unoccupied';
      const first = 'Attack 1 target is within 5 feet of the weapon';
      const second = 'Attack 2 target is within 5 feet of the weapon';
      await press(tester, 'Bonus action · move and attack');
      await enter(tester, 'Move distance (0–30 feet)', '20');
      await enter(tester, 'Destination', 'East bridge');
      await press(tester, destination);
      await pick<String>(tester, 'Number of attacks', '2');
      await enter(tester, 'Attack 1 target', 'Bandit');
      await press(tester, first);
      await enter(tester, 'Attack 2 target', 'Loose chest');
      await pick<String>(tester, 'Attack 2 target type', 'Loose object');
      await press(tester, second);
      expect(canSubmit(tester, use), isTrue);

      await enter(tester, 'Destination', 'West bridge');
      expect(canSubmit(tester, use), isFalse);
      await press(tester, destination);
      expect(canSubmit(tester, use), isFalse);
      await press(tester, first);
      expect(canSubmit(tester, use), isFalse);
      await press(tester, second);
      await submit(tester, use);
      commands.check('spell-weapon-bonus', {
        'castId': current['id'],
        'move': {'feet': 20, 'location': 'West bridge', 'eligible': true},
        'targets': [
          {'name': 'Bandit', 'kind': 'creature', 'withinFiveFeet': true},
          {'name': 'Loose chest', 'kind': 'object', 'withinFiveFeet': true},
        ],
      });
    },
  );

  testWidgets(
    'Blade of Disaster can skip initial attacks and advance duration separately',
    (tester) async {
      final commands = Commands();
      final current = cast('blade-of-disaster', 'weapon-two-targets');
      await show(tester, current, commands);
      await press(tester, 'Attacks on casting');
      await pick<String>(tester, 'Number of attacks', 'No attacks');
      await submit(tester, 'Skip initial attacks');
      commands.check('spell-weapon-initial', {
        'castId': current['id'],
        'targets': [],
      });
      await press(tester, 'Advance in-game time');
      await enter(tester, 'Elapsed seconds', '12');
      await submit(tester, 'Advance time');
      commands.check('spell-weapon-time', {
        'castId': current['id'],
        'seconds': 12,
      });
      await press(tester, 'Record that the weapon disappeared');
      await submit(tester, 'Confirm disappearance');
      commands.check('spell-weapon-end', {
        'castId': current['id'],
        'confirmed': true,
      });
    },
  );
}
