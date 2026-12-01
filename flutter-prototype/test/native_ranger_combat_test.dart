import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_attack_actions.dart';
import '../lib/native_ranger_combat.dart';
import '../lib/native_ui.dart';
import '../lib/native_weapon_strike.dart';
import '../lib/native_wild_shape.dart';
import '../lib/theme.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press;
import 'native_sorcerer_learning_test.dart' show pick;

void main() {
  final path = Platform.environment['DND_FLUTTER_RANGER_FIXTURE'];
  if (path == null) {
    test(
      'desktop ranger fixture',
      () {},
      skip: 'generate desktop-ranger.test.ts fixture first',
    );
    return;
  }
  final fixture = jsonMap(File(path).readAsStringSync());
  final ids = jsonMap(fixture['ids']);
  Json view(String name) => jsonMap(fixture[name]);
  Json combat(String name) => jsonMap(view(name)['classActions']);
  Json rapier(String name) => records(
    view(name)['actions'],
  ).singleWhere((row) => row['sourceId'] == 'rapier');

  Future<void> show(WidgetTester tester, Widget child) async {
    tester.view.physicalSize = const Size(1280, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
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

  bool enabled(WidgetTester tester, String label) =>
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, label))
          .onPressed !=
      null;

  Future<void> chooseDragon(WidgetTester tester) async {
    await pick<String>(
      tester,
      'Foe Slayer eligibility',
      'Chosen Favored Enemy',
    );
    await pick<String>(tester, 'Matching Favored Enemy', 'Dragon');
  }

  testWidgets(
    'weapon attack resolves Foe Slayer against the selected creature',
    (tester) async {
      final commands = Commands();
      const stage = 'slayerReady';
      await show(
        tester,
        NativeWeaponStrike(
          row: rapier(stage),
          view: {
            ...view(stage),
            'attackTargets': ['Dragon', 'Another dragon'],
          },
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, 'Roll weapon attack');
      expect(find.widgetWithText(TextFormField, 'Attack target'), findsNothing);
      await pick<String>(tester, 'Choose a tracked target', 'Dragon');
      await chooseDragon(tester);
      await pick<String>(tester, 'Choose a tracked target', 'Another dragon');
      expect(find.text('Keep this turn’s use'), findsOneWidget);
      await pick<String>(tester, 'Choose a tracked target', 'Dragon');
      await chooseDragon(tester);
      await press(tester, 'Roll attack');
      final (name, payload) = commands.calls.single;
      expect(name, 'weapon-roll');
      expect(payload, containsPair('kind', 'attack'));
      expect(
        payload,
        containsPair('foeSlayer', {
          'source': 'enemy',
          'beforeEffects': true,
          'enemy': {'target': 'Dragon', 'type': 'dragon', 'confirmed': true},
        }),
      );
    },
  );

  testWidgets(
    'post-roll weapon adjustment preserves its original attack and shows the new total',
    (tester) async {
      final commands = Commands();
      const ready = 'slayerPending', adjusted = 'slayerAdjusted';
      Widget panel(String stage) => NativeWeaponStrike(
        row: rapier(stage),
        view: view(stage),
        command: commands.run,
        busy: false,
      );
      await show(tester, panel(ready));
      await press(tester, 'Add Wisdom modifier');
      await chooseDragon(tester);
      await press(tester, 'Apply Wisdom modifier');
      commands.check('foe-slayer-after', {
        'rollId': ids['attackId'],
        'choice': {
          'source': 'enemy',
          'beforeEffects': true,
          'enemy': {'target': 'Dragon', 'type': 'dragon', 'confirmed': true},
        },
      });
      await show(tester, panel(adjusted));
      final window = records(
        jsonMap(combat(adjusted)['ranger'])['slayer'],
      ).single;
      final total = jsonMap(window['adjustment'])['total'];
      expect(find.text('Adjusted total $total'), findsOneWidget);
      expect(find.text('Dragon · Attack $total'), findsOneWidget);
      expect(find.text('Add Wisdom modifier'), findsNothing);
      await press(tester, 'Hit damage');
      expect(commands.calls.last.$1, 'weapon-roll');
      expect(commands.calls.last.$2, containsPair('attackId', ids['attackId']));
    },
  );

  testWidgets(
    'the previous strike allows damage adjustment while the next strike is selected',
    (tester) async {
      final commands = Commands();
      await show(
        tester,
        NativeAttackActions(
          view: view('slayerSequenceDone'),
          character: const {},
          command: commands.run,
          busy: false,
        ),
      );
      final nextStrike = find.widgetWithText(ChoiceChip, '第 2 击');
      expect(tester.widget<ChoiceChip>(nextStrike).selected, isTrue);
      await press(tester, 'Add Wisdom modifier');
      await chooseDragon(tester);
      await press(tester, 'Apply Wisdom modifier');
      commands.check('foe-slayer-after', {
        'rollId': ids['firstDamage'],
        'choice': {
          'source': 'enemy',
          'beforeEffects': true,
          'enemy': {'target': 'Dragon', 'type': 'dragon', 'confirmed': true},
        },
      });
    },
  );

  testWidgets(
    'linked weapon damage starts Favored Foe using the captured hit and spends no choice on miss',
    (tester) async {
      final commands = Commands();
      const stage = 'favoredPending';
      final attackActions = jsonMap(combat(stage)['attackActions']);
      final seq = jsonMap(jsonMap(attackActions['state'])['action']);
      final strike = records(seq['strikes']).first;
      final weapon = records(
        attackActions['weapons'],
      ).firstWhere((row) => row['sourceId'] == 'rapier');
      await show(
        tester,
        NativeWeaponStrike(
          row: weapon,
          view: view(stage),
          command: commands.run,
          sequence: WeaponSequenceStrike(
            '${ids['seqId']}',
            'action',
            0,
            strike,
          ),
          busy: false,
        ),
      );
      await press(tester, 'Hit damage');
      await pick<String>(
        tester,
        'Favored Foe · this hit',
        'Mark this hit target',
      );
      await press(tester, 'Add 1d6 damage to this hit');
      expect(enabled(tester, 'Continue'), isFalse);
      await press(
        tester,
        'This is my first damaging hit against this target on my turn',
      );
      await press(tester, 'Continue');
      final (name, payload) = commands.calls.last;
      expect(name, 'sequence-strike');
      expect(payload, containsPair('sequenceId', ids['seqId']));
      expect(
        payload,
        containsPair('favoredFoe', {
          'mode': 'mark',
          'addDamage': true,
          'firstHitThisTurn': true,
        }),
      );

      await press(tester, 'Record miss');
      await press(tester, 'Record outcome');
      expect(commands.calls.last.$2, containsPair('kind', 'miss'));
      expect(commands.calls.last.$2.containsKey('favoredFoe'), isFalse);
    },
  );

  testWidgets(
    'Wild Shape damage can use the mark recorded before the natural hit',
    (tester) async {
      final commands = Commands();
      final state = view('naturalPending');
      await show(
        tester,
        NativeWildShape(
          loadForms: () async => {},
          character: const {},
          view: state,
          command: commands.run,
          busy: false,
        ),
      );
      expect(find.text('Resolve with this hit'), findsOneWidget);
      await pick<String>(
        tester,
        'Favored Foe · this hit',
        'Add 1d6 to the marked target',
      );
      await press(
        tester,
        'This is my first damaging hit against this target on my turn',
      );
      await press(tester, 'Hit damage');
      expect(find.byType(AlertDialog), findsNothing);
      final (name, payload) = commands.calls.single;
      expect(name, 'wild-shape-roll');
      expect(
        payload,
        containsPair('singleId', jsonMap(fixture['strike'])['id']),
      );
      expect(
        payload,
        containsPair('classOptions', {
          'favoredFoe': {
            'mode': 'damage',
            'markId': ids['markId'],
            'addDamage': true,
            'firstHitThisTurn': true,
          },
        }),
      );
    },
  );

  testWidgets(
    'Favored Enemy blocks repeat humanoid races before saving a language',
    (tester) async {
      final commands = Commands();
      await show(
        tester,
        NativeRangerCombat(
          ability: 'favored-enemy',
          view: view('slayerReady'),
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, 'Choose enemy');
      await pick<String>(tester, 'Favored enemy type', 'Two humanoid races');
      await enter(tester, 'Humanoid race 1', ' elf ');
      await enter(tester, 'Humanoid race 2', 'Orc');
      expect(enabled(tester, 'Save favored enemy'), isFalse);
      expect(find.textContaining('not already selected'), findsOneWidget);

      await enter(tester, 'Humanoid race 1', 'Dwarf');
      await press(tester, 'These enemies speak a language');
      await enter(tester, 'Learned enemy language', 'Orc');
      expect(enabled(tester, 'Save favored enemy'), isFalse);
      await press(tester, 'The chosen enemies speak this language');
      await press(tester, 'Save favored enemy');
      commands.check('configure-favored-enemy', {
        'level': 14,
        'choice': {
          'kind': 'humanoids',
          'races': ['Dwarf', 'Orc'],
        },
        'speaks': true,
        'language': 'Orc',
        'languageSpokenByEnemy': true,
      });
    },
  );
}
