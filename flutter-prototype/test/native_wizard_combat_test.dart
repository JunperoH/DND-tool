import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_wizard_combat.dart';
import '../lib/theme.dart';
import 'native_cleric_bard_test.dart' show Commands, press;
import 'native_sorcerer_learning_test.dart' show pick;

void main() {
  Future<void> show(
    WidgetTester tester,
    String ability,
    Json view,
    Commands commands,
    List<Json> actions,
  ) async {
    tester.view.physicalSize = const Size(1280, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('en'),
        localizationsDelegates: const [DesktopLanguage.delegate],
        theme: v4Theme(),
        home: Scaffold(
          body: NativeWizardCombat(
            ability: ability,
            view: view,
            command: commands.run,
            busy: false,
            revision: 7,
            action: (payload) async {
              actions.add(payload);
              return true;
            },
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  bool enabled(WidgetTester tester, String label) =>
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, label))
          .onPressed !=
      null;

  testWidgets(
    'mastery shows preparation and changes only after book and study confirmation',
    (tester) async {
      final commands = Commands();
      await show(
        tester,
        'spell-mastery',
        {
          'classActions': {
            'wizard': {
              'mastery': {
                'spells': ['shield', 'misty-step'],
              },
            },
            'wizardBook': [
              {
                'spell_id': 'shield',
                'level': 1,
                'name_zh': '护盾术',
                'name_en': 'Shield',
                'prepared': true,
              },
              {
                'spell_id': 'magic-missile',
                'level': 1,
                'name_zh': '魔法飞弹',
                'name_en': 'Magic Missile',
              },
              {
                'spell_id': 'misty-step',
                'level': 2,
                'name_zh': '迷踪步',
                'name_en': 'Misty Step',
                'prepared': false,
              },
            ],
          },
        },
        commands,
        [],
      );
      expect(
        find.text('Shield · Prepared · slot-free casting'),
        findsOneWidget,
      );
      expect(
        find.text('Misty Step · Prepare to cast without a slot'),
        findsOneWidget,
      );
      await press(tester, 'Change mastered spells');
      const save = 'Save selected spells';
      await press(tester, 'These spells are in my spellbook');
      await press(tester, 'I completed 8 hours of study to change spells');
      expect(enabled(tester, save), isFalse);
      await pick<String>(tester, 'Choose level 1 spell 1', 'Magic Missile');
      expect(enabled(tester, save), isFalse);
      await press(tester, 'These spells are in my spellbook');
      expect(enabled(tester, save), isTrue);
      await press(tester, save);
      commands.check('configure-wizard-spells', {
        'mode': 'mastery',
        'spells': ['magic-missile', 'misty-step'],
        'inSpellbook': true,
        'studiedEightHours': true,
      });
    },
  );

  testWidgets(
    'signature displays both slot-free uses and locks the chosen pair',
    (tester) async {
      final commands = Commands();
      await show(
        tester,
        'signature-spell',
        {
          'classActions': {
            'wizard': {
              'signature': {
                'spells': ['fireball', 'haste'],
              },
              'signatureUsed': ['fireball'],
            },
            'wizardBook': [
              {'spell_id': 'fireball', 'level': 3, 'name_en': 'Fireball'},
              {'spell_id': 'haste', 'level': 3, 'name_en': 'Haste'},
            ],
          },
        },
        commands,
        [],
      );
      expect(find.text('Fireball · 0/1'), findsOneWidget);
      expect(find.text('Haste · 1/1'), findsOneWidget);
      expect(find.text('Choose spells'), findsNothing);
      expect(commands.calls, isEmpty);
    },
  );

  testWidgets(
    'Arcane Recovery follows the rest plan and records a new day separately',
    (tester) async {
      final commands = Commands();
      final actions = <Json>[];
      const day = {
        'day': 4,
        'arcaneUsedDay': 3,
        'recoveries': [
          {
            'day': 3,
            'spent': 2,
            'budget': 2,
            'slots': [
              {'level': 2, 'count': 1, 'pool': 'regular'},
            ],
          },
        ],
      };
      const slots = [
        {
          'id': 'regular:1',
          'level': 1,
          'pact': false,
          'label': '普通',
          'labelEn': 'Regular',
          'remaining': 1,
          'total': 2,
        },
        {
          'id': 'pact',
          'level': 1,
          'pact': true,
          'labelEn': 'Pact',
          'remaining': 0,
          'total': 1,
        },
        {
          'id': 'regular:6',
          'level': 6,
          'pact': false,
          'labelEn': 'Regular',
          'remaining': 0,
          'total': 1,
        },
      ];
      Json view(bool available) => {
        'classActions': {'wizardDay': day},
        'rest': {
          'slots': slots,
          'arcane': {'budget': 2, 'available': available},
        },
      };
      const recover = 'Short rest and Arcane Recovery';
      await show(tester, 'arcane-recovery', view(false), commands, actions);
      expect(enabled(tester, recover), isFalse);
      expect(find.text('Game day 4 · Unavailable'), findsOneWidget);
      expect(
        find.text('Recovered on game day 3 · Level 2 × 1 · 2/2'),
        findsOneWidget,
      );

      await show(tester, 'arcane-recovery', view(true), commands, actions);
      await press(tester, recover);
      expect(find.text('Regular · Level 1'), findsOneWidget);
      expect(find.text('Regular · Level 6'), findsNothing);
      expect(find.text('Pact · Level 1'), findsNothing);
      await tester.tap(find.byTooltip('Recover one more'));
      await tester.pumpAndSettle();
      expect(enabled(tester, 'Short rest and recover slots'), isFalse);
      await press(tester, 'I studied my spellbook during the short rest');
      await press(tester, 'Short rest and recover slots');
      expect(actions, hasLength(1));
      expect(actions.single, containsPair('type', 'shortRest'));
      expect(actions.single, containsPair('expectedRevision', 7));
      expect(
        actions.single,
        containsPair('arcaneRecovery', {
          'studiedSpellbook': true,
          'slots': [
            {'pool': 'regular', 'level': 1, 'count': 1},
          ],
        }),
      );
      await press(tester, 'Start a new game day');
      await press(tester, 'Confirm');
      commands.check('wizard-new-day', {
        'expectedDay': 4,
        'newDayStarted': true,
      });
      expect(actions, hasLength(1));
    },
  );
}
