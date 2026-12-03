import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_combat_activity.dart';
import '../lib/native_combat_workspace.dart';
import '../lib/native_ui.dart' show records;
import 'support/live_combat.dart';

void main() {
  testWidgets(
    'An unprepared wizard ritual resumes after restart without spending a slot',
    (tester) => LiveCombat.run(tester, (journey) async {
      await journey.open({
        'name': 'Ritual regression',
        'race_id': 'human',
        'class_id': 'wizard',
        'level': 1,
        'max_hp': 20,
        'current_hp': 20,
        'spell_slots_total_json': '[2]',
        'spell_slots_used_json': '[2]',
        'ability_scores_json':
            '{"str":14,"dex":14,"con":14,"int":18,"wis":14,"cha":16}',
        '_classes': [
          {'class_id': 'wizard', 'level': 1, 'spellcasting_ability': 'int'},
        ],
        '_features': [
          {'feature_id': 'spellcasting-wizard', 'name': 'Spellcasting'},
        ],
        '_spells': [
          {
            'spell_id': 'detect-magic',
            'spellcasting_source': 'wizard',
            'is_prepared': 0,
          },
        ],
      });
      Future<void> openRitual() async {
        await journey.searchFor('Detect Magic');
        await journey.tap(find.byKey(const ValueKey('use-spell:detect-magic')));
        await journey.waitFor(find.text('Wizard ritual casting'));
      }

      final original = await journey.character();
      await openRitual();
      final normalCast = find.descendant(
        of: find.byType(NativeCombatWorkspace),
        matching: find.widgetWithText(FilledButton, 'Cast'),
      );
      expect(tester.widget<FilledButton>(normalCast).onPressed, isNull);
      final begin = find.widgetWithText(FilledButton, 'Begin ritual');
      expect(tester.widget<FilledButton>(begin).onPressed, isNull);
      await journey.tap(
        find.text(
          'My spellbook is available and I can provide the required verbal, somatic and material components',
        ),
      );
      await journey.tap(begin, twice: true);
      final finish = find.widgetWithText(
        FilledButton,
        'Complete and record remaining time',
      );
      await journey.waitFor(finish);
      final active = await journey.character();
      final casting = records(
        jsonMap(
          jsonMap(active['combat_state_json'])['classState'],
        )['wizardRituals'],
      ).single;
      expect(casting['status'], 'casting');
      expect(casting['seconds'], 606);
      expect(casting['elapsed'], 0);
      expect(active['revision'], (original['revision'] as int) + 1);
      expect(
        active['spell_slots_used_json'],
        original['spell_slots_used_json'],
      );
      expect(await journey.casts('detect-magic'), isEmpty);

      await journey.restart();
      await openRitual();
      await journey.waitFor(finish);
      expect(tester.widget<FilledButton>(finish).onPressed, isNull);
      await journey.tap(
        find.text(
          'I maintained concentration and spent each turn’s action casting',
        ),
      );
      await journey.tap(finish, twice: true);
      final recordOutcome = find.text('Record target outcome');
      await journey.waitFor(recordOutcome);
      final resolved = await journey.character();
      final state = jsonMap(resolved['combat_state_json']);
      final cast = records(jsonMap(state['classState'])['spellCasts']).single;
      expect(cast['pool'], isNull);
      expect(jsonMap(cast['ritual'])['seconds'], 606);
      expect(jsonMap(cast['ritual'])['castingId'], casting['id']);
      expect(state['concentrationCastId'], cast['id']);
      expect(
        resolved['spell_slots_used_json'],
        original['spell_slots_used_json'],
      );
      expect(resolved['revision'], (active['revision'] as int) + 1);

      await journey.tap(recordOutcome);
      final dialog = find.byType(AlertDialog);
      await journey.enter(
        'Target or affected area (optional)',
        'Room',
        inWidget: dialog,
      );
      await journey.enter(
        'Effect outcome',
        'Located a magic aura',
        inWidget: dialog,
      );
      await journey.tap(
        find.text('The effect has been resolved on the target or scene'),
      );
      await journey.tap(find.text('Save outcome'));
      await journey.waitFor(find.text('Room · Located a magic aura'));

      await journey.restart();
      await journey.openLog();
      expect(
        find.descendant(
          of: find.byType(NativeCombatActivity),
          matching: find.widgetWithText(ListTile, 'Detect Magic'),
        ),
        findsOneWidget,
      );
      await openRitual();
      await journey.waitFor(find.text('Room · Located a magic aura'));
      expect((await journey.character())['spell_slots_used_json'], '[2]');
    }, language: DesktopLanguage.english),
    skip: bundledRulesMissing,
  );

  testWidgets(
    'An artificer ritual consumes its bound material once and preserves the cast log',
    (tester) => LiveCombat.run(tester, (journey) async {
      await journey.open({
        'name': 'Material regression',
        'race_id': 'human',
        'class_id': 'artificer',
        'level': 5,
        'max_hp': 32,
        'current_hp': 32,
        'spell_slots_total_json': '[4,2]',
        'spell_slots_used_json': '[1,0]',
        'ability_scores_json':
            '{"str":13,"dex":14,"con":14,"int":18,"wis":13,"cha":13}',
        '_classes': [
          {'class_id': 'artificer', 'level': 5, 'spellcasting_ability': 'int'},
        ],
        '_features': [
          {
            'feature_id': 'artificer--spellcasting--lvl1',
            'name': 'Spellcasting',
          },
        ],
        '_spells': [
          {
            'spell_id': 'magic-mouth',
            'spellcasting_source': 'artificer',
            'is_prepared': 1,
          },
        ],
        '_inventory': [
          {'equipment_id': 'thieves-tools', 'quantity': 1},
          {'custom_name': 'Jade dust and honeycomb', 'quantity': 2},
        ],
      });
      Json material(Json actor) => records(
        actor['inventory'],
      ).singleWhere((row) => row['custom_name'] == 'Jade dust and honeycomb');
      final before = await journey.character();
      await journey.searchFor('Magic Mouth');
      await journey.tap(find.byKey(const ValueKey('use-spell:magic-mouth')));
      await journey.waitFor(find.text('Artificer ritual casting'));
      final begin = find.widgetWithText(FilledButton, 'Begin ritual');
      await journey.tap(
        find.widgetWithText(DropdownButtonFormField<String>, 'Ritual focus'),
      );
      await journey.tap(find.textContaining('Thieves').hitTestable().last);
      await journey.tap(find.text('I am holding the selected focus'));
      await journey.tap(
        find.text(
          'I can provide the required verbal, somatic and material components',
        ),
      );
      expect(tester.widget<FilledButton>(begin).onPressed, isNull);
      await journey.tap(
        find.widgetWithText(DropdownButtonFormField<String>, 'Material 1'),
      );
      await journey.tap(
        find.text('Jade dust and honeycomb × 2').hitTestable().last,
      );
      await journey.tap(
        find.text(
          'The selected materials satisfy the component and value requirements',
        ),
      );
      await journey.tap(begin, twice: true);
      final finish = find.widgetWithText(
        FilledButton,
        'Complete and record remaining time',
      );
      await journey.waitFor(finish);
      final started = await journey.character();
      expect(started['revision'], (before['revision'] as int) + 1);
      expect(material(started)['quantity'], 2);
      expect(await journey.casts('magic-mouth'), isEmpty);

      await journey.tap(
        find.text(
          'I maintained concentration and spent each turn’s action casting',
        ),
      );
      await journey.tap(finish, twice: true);
      await journey.waitFor(find.text('Record target outcome'));
      final completed = await journey.character();
      expect(completed['revision'], (started['revision'] as int) + 1);
      expect(
        completed['spell_slots_used_json'],
        before['spell_slots_used_json'],
      );
      expect(
        material(completed)['instance_id'],
        material(before)['instance_id'],
      );
      expect(material(completed)['quantity'], 1);
      final cast = (await journey.casts('magic-mouth')).single;
      expect(cast['id'], isNotNull);

      await journey.restart();
      expect(material(await journey.character())['quantity'], 1);
      expect((await journey.casts('magic-mouth')).single['id'], cast['id']);
      await journey.openLog();
      expect(
        find.descendant(
          of: find.byType(NativeCombatActivity),
          matching: find.widgetWithText(ListTile, 'Magic Mouth'),
        ),
        findsOneWidget,
      );
    }, language: DesktopLanguage.english),
    skip: bundledRulesMissing,
  );
}
