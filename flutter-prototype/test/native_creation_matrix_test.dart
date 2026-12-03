import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_smoke.dart';
import '../lib/native_ui.dart' show integer, records;
import '../lib/native_wizard.dart';
import '../lib/rules_client.dart';
import '../lib/theme.dart';

typedef BuildCase = ({
  String race,
  String subrace,
  String cls,
  String? subclass,
  int level,
});

void main() {
  final needsRuntime = Platform.environment['DND_FLUTTER_RULES_DIR'] == null;
  testWidgets(
    'Android layout saves a resumed Fierna draft through the live engine',
    (tester) async {
      tester.view.physicalSize = const Size(430, 920);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final data = (await tester.runAsync(
        () => Directory.systemTemp.createTemp('dnd-native-draft-'),
      ))!;
      final engine = (await tester.runAsync(
        () => RulesClient.start(dataDirectory: data.path),
      ))!;
      try {
        final draftFile = File('${data.path}/wizard-new.json');
        await tester.runAsync(() async {
          final opening = jsonMap(await engine.call('/desktop/wizard'));
          final equipment = jsonMap(
            await engine.call('/desktop/wizard/equipment'),
          );
          final draft = await _completeDraft(engine, opening, equipment, (
            race: 'tiefling',
            subrace: 'mtof2018-tiefling-fierna',
            cls: 'fighter',
            subclass: 'champion',
            level: 8,
          ), false);
          await draftFile.writeAsString(
            jsonEncode({'step': 10, 'furthestStep': 10, 'draft': draft}),
          );
        });
        Json? saved;
        await tester.pumpWidget(
          MaterialApp(
            theme: v4Theme(),
            locale: const Locale('en'),
            localizationsDelegates: const [DesktopLanguage.delegate],
            home: Scaffold(
              body: NativeWizard(
                engine: engine,
                mobile: true,
                onSaved: (record) => saved = record,
                onCancel: () {},
              ),
            ),
          ),
        );
        final save = find.widgetWithText(FilledButton, 'Save character');
        await _waitForUi(
          tester,
          () =>
              save.evaluate().isNotEmpty &&
              tester.widget<FilledButton>(save).onPressed != null,
        );
        final input = find.byWidgetPredicate(
          (widget) =>
              widget is TextField &&
              widget.decoration?.labelText == 'Character name',
        );
        final name = List.filled(41, '👩‍💻').join();
        await tester.ensureVisible(input);
        await tester.enterText(input, name);
        await tester.pump();
        expect(find.text('41/200'), findsOneWidget);
        await tester.ensureVisible(save);
        await tester.pump();
        await tester.tap(save);
        await _waitForUi(tester, () => saved != null);
        final persisted = (await tester.runAsync(
          () => engine.call('/characters/${saved!['id']}'),
        ))!;
        final record = jsonMap(persisted);
        expect(record['subrace_id'], 'mtof2018-tiefling-fierna');
        expect(record['level'], 8);
        expect(record['name'], name);
        expect(draftFile.existsSync(), isFalse);
      } finally {
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.runAsync(() async {
          await engine.close();
          await data.delete(recursive: true);
        });
      }
    },
    skip: needsRuntime,
  );
  test(
    'bundled rules retain the native application workflow',
    () async {
      final directory = await Directory.systemTemp.createTemp(
        'dnd-native-workflow-',
      );
      try {
        final output = '${directory.path}/character.dnd5e.json';
        await smokeNativeRules(
          output,
          dataDirectory: '${directory.path}/characters',
        );
        final document = jsonMap(await File(output).readAsString());
        expect(document['format'], 'dnd5e-character');
        expect(jsonMap(document['character'])['level'], 2);
      } finally {
        await directory.delete(recursive: true);
      }
    },
    skip: needsRuntime
        ? 'run app test:flutter to build the bundled rules'
        : null,
  );
  test(
    'a shared spell is saved and cast only from its assigned class',
    () async {
      final directory = await Directory.systemTemp.createTemp(
        'dnd-spell-source-',
      );
      try {
        final engine = await RulesClient.start(dataDirectory: directory.path);
        try {
          final opening = jsonMap(await engine.call('/desktop/wizard'));
          final draft = {
            ...jsonMap(opening['draft']),
            'enabledExpansionSources': [],
            'characterName': 'Multiclass spell assignment',
            'raceId': 'half-orc',
            'backgroundId': 'sage',
            'classes': [
              {'classId': 'cleric', 'subclassId': 'life', 'level': 1},
              {'classId': 'wizard', 'level': 1},
            ],
            'abilityMode': 'manual',
            'baseAbilityScores': {
              'str': 14,
              'dex': 14,
              'con': 14,
              'int': 14,
              'wis': 14,
              'cha': 14,
            },
            'selectedSpells': [
              'light',
              'guidance',
              'resistance',
              'acid-splash',
              'blade-ward',
              'chill-touch',
              'bane',
              'healing-word',
              'shield-of-faith',
              'magic-missile',
              'shield',
              'sleep',
            ],
          };
          final selections = <String, dynamic>{};
          draft['featureChoices'] = selections;
          for (var attempt = 0; attempt < 8; attempt++) {
            final options = await _options(engine, draft);
            if (jsonMap(options['stepIssues']).isEmpty) break;
            _completeGroups(options, selections);
          }
          final review = await _options(engine, draft, review: true);
          expect(
            review['stepIssues'],
            isEmpty,
            reason: '${review['stepIssues']}',
          );
          expect(jsonMap(review['assignedSpellSources'])['light'], 'cleric');
          final payload = await engine.call(
            '/desktop/wizard/payload',
            method: 'POST',
            body: {'draft': draft},
          );
          final saved = jsonMap(
            await engine.call('/characters', method: 'POST', body: payload),
          );
          final light = records(
            saved['spells'],
          ).singleWhere((row) => row['spell_id'] == 'light');
          expect(light['spellcasting_source'], 'cleric');
          await expectLater(
            engine.command(saved, 'cast-spell', {
              'spellId': 'light',
              'castingClass': 'wizard',
            }),
            throwsA(isA<RulesError>()),
          );
          await engine.command(saved, 'cast-spell', {
            'spellId': 'light',
            'castingClass': 'cleric',
          });
        } finally {
          await engine.close();
        }
      } finally {
        await directory.delete(recursive: true);
      }
    },
    skip: needsRuntime,
  );
  test(
    'all catalog ancestries save at levels 1 and 8',
    () async {
      await _verifyMatrix((engine, opening) async {
        final result = <BuildCase>[];
        final draft = jsonMap(opening['draft']);
        final races = records(jsonMap(opening['catalogue'])['races']);
        var subraceCount = 0;
        var parents = 0;
        final availableSubraces = <String>{};
        for (final race in races) {
          final id = race['id'] as String;
          final options = await _options(engine, {...draft, 'raceId': id});
          final variants = records(jsonMap(options['race'])['subraces']);
          subraceCount += variants.length;
          availableSubraces.addAll(variants.map((row) => '$id/${row['id']}'));
          if (options['raceNeedsSubrace'] == true) {
            expect(
              jsonMap(options['stepIssues']).containsKey('1'),
              isTrue,
              reason: id,
            );
            parents++;
          }
          for (final subrace in [
            if (options['raceNeedsSubrace'] != true) '',
            ...variants.map((row) => row['id'] as String),
          ]) {
            for (final level in [1, 8]) {
              result.add((
                race: id,
                subrace: subrace,
                cls: 'fighter',
                subclass: level == 8 ? 'champion' : null,
                level: level,
              ));
            }
          }
        }
        expect(races, hasLength(58));
        expect(subraceCount, 52);
        expect(parents, 7);
        expect(
          availableSubraces,
          containsAll([
            'dwarf/hill-dwarf',
            'dwarf/mountain-dwarf',
            'elf/drow',
            'elf/high-elf',
            'elf/wood-elf',
            'gnome/forest-gnome',
            'gnome/rock-gnome',
            'halfling/lightfoot-halfling',
            'halfling/stout-halfling',
            'human/variant-human',
          ]),
        );
        expect(result, hasLength(206));
        return result;
      });
    },
    skip: needsRuntime
        ? 'run app test:flutter to build the bundled rules'
        : null,
    timeout: const Timeout(Duration(minutes: 8)),
  );

  test(
    'all 40 PHB subclasses save with starting equipment',
    () async {
      await _verifyMatrix((engine, opening) async {
        final cases = <BuildCase>[];
        final draft = {
          ...jsonMap(opening['draft']),
          'enabledExpansionSources': [],
        };
        final classes = records(jsonMap(opening['catalogue'])['classes']);
        for (final cls in classes.where((row) => row['source'] == 'phb2014')) {
          final id = cls['id'] as String;
          final options = await _options(engine, {
            ...draft,
            'classes': [
              {'classId': id, 'level': 3},
            ],
          });
          for (final subclass in records(
            records(options['sections']).single['subclasses'],
          )) {
            if (subclass['source'] != 'phb2014') continue;
            cases.add((
              race: 'half-orc',
              subrace: '',
              cls: id,
              subclass: subclass['id'] as String,
              level: 3,
            ));
          }
        }
        expect(cases, hasLength(40));
        return cases;
      }, coreOnly: true);
    },
    skip: needsRuntime
        ? 'run app test:flutter to build the bundled rules'
        : null,
    timeout: const Timeout(Duration(minutes: 5)),
  );
}

Future<void> _verifyMatrix(
  Future<List<BuildCase>> Function(RulesClient, Json) cases, {
  bool coreOnly = false,
}) async {
  final data = await Directory.systemTemp.createTemp('dnd-creation-matrix-');
  try {
    final saved = <int, BuildCase>{};
    var engine = await RulesClient.start(dataDirectory: data.path);
    try {
      final opening = jsonMap(await engine.call('/desktop/wizard'));
      final equipment = jsonMap(await engine.call('/desktop/wizard/equipment'));
      final allCases = await cases(engine, opening);
      for (final entry in allCases) {
        try {
          final id = await _create(engine, opening, equipment, entry, coreOnly);
          expect(saved.containsKey(id), isFalse);
          saved[id] = entry;
        } catch (error) {
          fail('$entry could not be created: $error');
        }
      }
    } finally {
      await engine.close();
    }
    engine = await RulesClient.start(dataDirectory: data.path);
    try {
      for (final savedCase in saved.entries) {
        final record = jsonMap(
          await engine.call('/characters/${savedCase.key}'),
        );
        final entry = savedCase.value;
        expect(record['race_id'], entry.race, reason: '$entry');
        expect(
          record['subrace_id'],
          entry.subrace.isEmpty ? null : entry.subrace,
          reason: '$entry',
        );
        expect(record['class_id'], entry.cls, reason: '$entry');
        expect(record['subclass_id'], entry.subclass, reason: '$entry');
        expect(record['background_id'], 'sage', reason: '$entry');
        expect(record['gold'], 10, reason: '$entry');
        expect(record['level'], entry.level, reason: '$entry');
        expect(records(record['inventory']), isNotEmpty, reason: '$entry');
      }
    } finally {
      await engine.close();
    }
  } finally {
    await data.delete(recursive: true);
  }
}

Future<int> _create(
  RulesClient engine,
  Json opening,
  Json equipment,
  BuildCase entry,
  bool coreOnly,
) async {
  final draft = await _completeDraft(
    engine,
    opening,
    equipment,
    entry,
    coreOnly,
  );
  final payload = await engine.call(
    '/desktop/wizard/payload',
    method: 'POST',
    body: {'draft': draft},
  );
  final saved = jsonMap(
    await engine.call('/characters', method: 'POST', body: payload),
  );
  final snapshot = jsonMap(saved['input_json']);
  expect(snapshot['raceId'], entry.race);
  expect(snapshot['backgroundId'], 'sage');
  expect(snapshot['equipmentMode'], 'package');
  expect(records(snapshot['inventory']), isNotEmpty);
  expect(records(snapshot['classes']).single['classId'], entry.cls);
  expect(records(snapshot['classes']).single['subclassId'], entry.subclass);
  return saved['id'] as int;
}

Future<Json> _completeDraft(
  RulesClient engine,
  Json opening,
  Json equipment,
  BuildCase entry,
  bool coreOnly,
) async {
  final catalogue = jsonMap(opening['catalogue']);
  final draft = {
    ...jsonMap(opening['draft']),
    if (coreOnly) 'enabledExpansionSources': [],
    'characterName':
        'Matrix ${entry.race} ${entry.subrace} ${entry.cls} ${entry.subclass ?? ''} ${entry.level}',
    'raceId': entry.race,
    'subraceId': entry.subrace,
    'backgroundId': 'sage',
    'abilityMode': 'manual',
    'baseAbilityScores': {
      'str': 14,
      'dex': 14,
      'con': 14,
      'int': 14,
      'wis': 14,
      'cha': 14,
    },
    'classes': [
      {
        'classId': entry.cls,
        'subclassId': entry.subclass,
        'level': entry.level,
      },
    ],
    'levelChoices': [
      for (final level in [4, 6, 8])
        if (level <= entry.level)
          {
            'classId': entry.cls,
            'type': 'asi',
            'level': level,
            'abilityIncreases': {'str': 1, 'con': 1},
          },
    ],
    'equipmentMode': 'package',
    'nativeEquipmentChoices': _equipmentChoices(
      catalogue,
      equipment,
      entry.cls,
    ),
  };
  final choices = <String, dynamic>{};
  draft['featureChoices'] = choices;
  for (var attempt = 0; attempt < 8; attempt++) {
    final options = await _options(engine, draft);
    if (jsonMap(options['stepIssues']).isEmpty) break;
    _completeGroups(options, choices);
    draft['selectedSpells'] = _selectSpells(options);
  }
  final review = await _options(engine, draft, review: true);
  expect(review['stepIssues'], isEmpty, reason: '${review['stepIssues']}');
  return draft;
}

Future<void> _waitForUi(WidgetTester tester, bool Function() ready) async {
  for (var attempt = 0; attempt < 200; attempt++) {
    if (ready()) return;
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 30)),
    );
    await tester.pump(const Duration(milliseconds: 30));
  }
  fail('Timed out waiting for the Flutter wizard and rules process');
}

Future<Json> _options(
  RulesClient engine,
  Json draft, {
  bool review = false,
}) async => jsonMap(
  await engine.call(
    '/desktop/wizard/options${review ? '?review=1' : ''}',
    method: 'POST',
    body: draft,
  ),
);

void _completeGroups(Json options, Json selections) {
  for (final group in records(options['groups'])) {
    if (integer(group['minPicks']) == 0 ||
        jsonList(group['forcedSpellIds']).isNotEmpty)
      continue;
    final choices = records(group['options']);
    if (group['choice_type'] == 'Feat') {
      choices.sort(
        (a, b) => (a['option_id'] == 'tough' ? 0 : 1).compareTo(
          b['option_id'] == 'tough' ? 0 : 1,
        ),
      );
    }
    selections[group['id'] as String] = [
      for (final option in choices.take(integer(group['minPicks'])))
        _pick(
          option,
          group['id'],
          group['owner_type'],
          group['owner_id'],
          group['classId'],
          group['level'],
        ),
    ];
  }
  for (final group in records(options['skillGroups'])) {
    selections[group['choiceId'] as String] = [
      for (final option in records(
        group['options'],
      ).take(integer(group['maxPicks'])))
        _pick(
          option,
          group['choiceId'],
          'class',
          group['ownerId'],
          group['classId'],
          1,
        ),
    ];
  }
  for (final group in records(options['proficiencyReplacements'])) {
    final count = integer(group['requiredCount']);
    if (count > 0)
      selections[group['choiceId'] as String] = records(
        group['options'],
      ).take(count).toList();
  }
  final expertise = <String>{};
  for (final group in records(options['expertiseGroups'])) {
    selections[group['choiceId'] as String] = records(group['options'])
        .where((row) => !expertise.contains(row['id']))
        .take(integer(group['maxPicks']))
        .map((row) {
          expertise.add(row['id'] as String);
          return row;
        })
        .toList();
  }
}

Json _pick(
  Json option,
  Object? id,
  Object? ownerType,
  Object? ownerId,
  Object? cls,
  Object? level,
) => {
  'id': option['option_id'],
  'choiceId': id,
  'ownerType': ownerType,
  'ownerId': ownerId,
  'optionType': option['option_type'],
  'classId': cls,
  'level': integer(level),
  'name_en': option['name_en'] ?? option['option_id'],
  'name_zh': option['name_zh'],
  'metadata_json': option['metadata_json'],
};

List<String> _selectSpells(Json options) {
  final grants = jsonList(options['automaticSpellIds']).toSet();
  final spells = <String>[];
  for (final caster in records(options['casters'])) {
    final candidates = records(
      caster['spells'],
    ).where((row) => !grants.contains(row['id']));
    spells.addAll(
      candidates
          .where((row) => row['level'] == 0)
          .take(integer(caster['cantrips']))
          .map((row) => row['id'] as String),
    );
    spells.addAll(
      candidates
          .where((row) => row['level'] != 0)
          .take(integer(caster['known']))
          .map((row) => row['id'] as String),
    );
  }
  return spells;
}

Json _equipmentChoices(Json catalogue, Json equipment, String cls) {
  final classRow = records(
    catalogue['classes'],
  ).firstWhere((row) => row['id'] == cls);
  final background = records(
    catalogue['backgrounds'],
  ).firstWhere((row) => row['id'] == 'sage');
  final categories = {
    for (final row in records(equipment['packageCategories']))
      row['id']: jsonList(row['itemIds']),
  };
  final groups = [
    ...records(jsonMap(classRow['starting_equipment_json'])['options']),
    ...records(jsonList(background['equipment_options_json'])),
  ];
  return {
    for (final (index, group) in groups.indexed)
      '${group['id'] ?? index}': _equipmentGroup(group, categories),
  };
}

Json _equipmentGroup(Json group, Map<dynamic, List<dynamic>> categories) {
  final choices = records(group['items']);
  final first =
      choices.firstOrNull ??
      {'category': group['category'], 'quantity': group['choose']};
  final parts = first['group'] == null ? [first] : records(first['group']);
  return {
    'option': 0,
    'category': [
      for (final part in parts)
        if (part['category'] != null)
          for (var i = 0; i < integer(part['quantity'], 1); i++)
            {'equipment': categories[part['category']]!.first},
    ],
  };
}
