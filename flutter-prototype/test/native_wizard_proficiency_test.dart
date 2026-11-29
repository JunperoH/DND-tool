import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_ui.dart';
import '../lib/native_wizard.dart';
import '../lib/rules_client.dart';

class _WizardWorker implements RulesClient {
  _WizardWorker(this.dataDirectory, this.fixture);

  @override
  final String dataDirectory;
  final Json fixture;
  Json? submitted;
  Object? submittedLanguage;
  int? submittedRevision;
  bool startAtOne = false;
  Completer<void>? waitForOptions;

  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Object? body,
    int? revision,
    int? buildRevision,
  }) async {
    final options = jsonMap(fixture['options']);
    final opening = jsonMap(fixture['opening']);
    final request = jsonMap(body);
    if (path == '/desktop/wizard') return jsonDecode(jsonEncode(opening));
    if (path == '/desktop/wizard/${fixture['savedId']}') {
      return jsonDecode(
        jsonEncode({
          ...jsonMap(fixture[startAtOne ? 'levelOne' : 'editing']),
          'catalogue': opening['catalogue'],
        }),
      );
    }
    if (path.startsWith('/desktop/wizard/options')) {
      if (waitForOptions case final pending?) await pending.future;
      if (request['backgroundId'] == 'sage') return options['edited'];
      if (integer(records(request['classes']).single['level']) > 1)
        return options['advanced'];
      final choices = jsonMap(request['featureChoices']);
      if (records(choices[fixture['skillId']]).isEmpty)
        return options['initial'];
      if (records(choices[fixture['toolId']]).isEmpty)
        return options['withSkill'];
      return options[switch (records(choices[fixture['expertiseId']]).length) {
        0 => 'withoutExpertise',
        1 => 'singleExpertise',
        _ => 'complete',
      }];
    }
    if (path == '/desktop/wizard/payload') {
      submitted = jsonMap(request['draft']);
      submittedLanguage = request['language'];
      return submitted;
    }
    if (path == '/characters')
      return {'id': fixture['savedId'], 'name': '验收角色'};
    if (method == 'PUT' && path == '/characters/${fixture['savedId']}') {
      submittedRevision = buildRevision;
      return {
        'id': fixture['savedId'],
        'level': records(submitted?['classes']).single['level'],
      };
    }
    throw StateError('Unexpected test route $method $path');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  final fixturePath = Platform.environment['DND_FLUTTER_PROFICIENCY_FIXTURE'];
  if (fixturePath == null) {
    test(
      'wizard proficiency fixture',
      () {},
      skip:
          'set DND_FLUTTER_PROFICIENCY_FIXTURE to the desktop proficiency test output',
    );
    return;
  }
  final fixture = jsonMap(File(fixturePath).readAsStringSync());

  testWidgets(
    'creation keeps replacement kinds separate and waits for lawful expertise',
    (tester) async {
      final worker = _worker(tester, fixture);
      Json? saved;
      await _show(tester, worker, onSaved: (character) => saved = character);
      await _step(tester, '6 技能');
      expect(find.text('重复技能熟练替代'), findsOneWidget);
      expect(find.text('重复工具熟练替代'), findsOneWidget);
      expect(find.textContaining('背景 · 罪犯'), findsWidgets);
      final next = find.widgetWithText(FilledButton, '下一步');
      expect(tester.widget<FilledButton>(next).onPressed, isNull);
      final options = jsonMap(fixture['options']);
      final plans = records(
        jsonMap(options['initial'])['proficiencyReplacements'],
      );
      final skill = _optionName(plans[0], 'athletics');
      final tool = _optionName(plans[1], 'disguise-kit');
      final skillChip = _chip(fixture['skillId'], skill);
      final toolChip = _chip(fixture['toolId'], tool);

      worker.waitForOptions = Completer<void>();
      await tester.ensureVisible(skillChip);
      await tester.tap(skillChip);
      await tester.pump();
      expect(tester.widget<FilterChip>(toolChip).onSelected, isNull);
      worker.waitForOptions!.complete();
      worker.waitForOptions = null;
      await tester.pumpAndSettle();
      await _tap(tester, toolChip);
      expect(tester.widget<FilledButton>(next).onPressed, isNull);

      final expertise = records(
        jsonMap(options['withoutExpertise'])['expertiseGroups'],
      ).single;
      final expertiseId = fixture['expertiseId'];
      final thieves = _optionName(expertise, 'thieves-tools');
      await _tap(tester, _chip(expertiseId, skill));
      expect(tester.widget<FilledButton>(next).onPressed, isNull);
      await _tap(tester, _chip(expertiseId, '$thieves · 工具'));
      expect(tester.widget<FilledButton>(next).onPressed, isNotNull);

      await _step(tester, '11 确认');
      await _tap(tester, find.widgetWithText(FilledButton, '保存角色'));
      expect(saved?['id'], fixture['savedId']);
      final submitted = jsonMap(worker.submitted?['featureChoices']);
      expect(records(submitted[fixture['skillId']]).single['id'], 'athletics');
      expect(
        records(submitted[fixture['toolId']]).single['id'],
        'disguise-kit',
      );
      expect(records(submitted[expertiseId]).map((row) => row['id']), [
        'athletics',
        'thieves-tools',
      ]);
    },
  );

  testWidgets(
    'editing removes expired replacement and dependent expertise after the source changes',
    (tester) async {
      final worker = _worker(tester, fixture);
      await _show(
        tester,
        worker,
        character: {'id': fixture['savedId'], 'level': 2},
      );
      await _step(tester, '6 技能');
      expect(find.text('重复技能熟练替代'), findsOneWidget);
      await _step(tester, '4 背景');
      await tester.enterText(find.byType(TextField), 'sage');
      await tester.pumpAndSettle();
      await _tap(tester, find.widgetWithText(FilledButton, '选择背景'));
      await _step(tester, '6 技能');
      expect(find.text('重复技能熟练替代'), findsNothing);
      expect(find.text('重复工具熟练替代'), findsNothing);
      final edited = jsonMap(jsonMap(fixture['options'])['edited']);
      final expertise = records(edited['expertiseGroups']).single;
      final thieves = _optionName(expertise, 'thieves-tools');
      expect(
        tester
            .widget<FilterChip>(_chip(fixture['expertiseId'], '$thieves · 工具'))
            .selected,
        isTrue,
      );
      expect(
        records(expertise['options']).any((row) => row['id'] == 'athletics'),
        isFalse,
      );
      expect(
        tester
            .widget<FilledButton>(find.widgetWithText(FilledButton, '下一步'))
            .onPressed,
        isNull,
      );
    },
  );
  testWidgets(
    'English creation keeps tool, skill and expertise choices distinct',
    (tester) async {
      final worker = _worker(tester, fixture);
      await _show(tester, worker, language: DesktopLanguage.english);
      await _step(tester, '5 Abilities');
      expect(find.text('Strength'), findsOneWidget);
      await _step(tester, '6 Skills');
      expect(
        find.text('Replace duplicate skill proficiencies'),
        findsOneWidget,
      );
      expect(find.text('Replace duplicate tool proficiencies'), findsOneWidget);
      expect(find.textContaining('Background · Criminal'), findsWidgets);
      final options = jsonMap(fixture['options']);
      final plans = records(
        jsonMap(options['initial'])['proficiencyReplacements'],
      );
      String englishName(Json group, String id) => ruleName(
        records(group['options']).firstWhere((row) => row['id'] == id),
        language: DesktopLanguage.english,
      );
      final athletics = englishName(plans[0], 'athletics');
      await _tap(tester, _chip(fixture['skillId'], athletics));
      await _tap(
        tester,
        _chip(fixture['toolId'], englishName(plans[1], 'disguise-kit')),
      );
      final expertise = records(
        jsonMap(options['withoutExpertise'])['expertiseGroups'],
      ).single;
      expect(find.textContaining('Rogue level 1 · Expertise'), findsOneWidget);
      await _tap(tester, _chip(fixture['expertiseId'], athletics));
      await _tap(
        tester,
        _chip(
          fixture['expertiseId'],
          '${englishName(expertise, 'thieves-tools')} · Tool',
        ),
      );
      await _step(tester, '11 Review');
      await _tap(tester, find.widgetWithText(FilledButton, 'Save character'));
      expect(worker.submittedLanguage, 'en');
      final picks = jsonMap(worker.submitted?['featureChoices']);
      expect(records(picks[fixture['skillId']]).single['id'], 'athletics');
      expect(records(picks[fixture['toolId']]).single['id'], 'disguise-kit');
      expect(records(picks[fixture['expertiseId']]).map((row) => row['id']), [
        'athletics',
        'thieves-tools',
      ]);
    },
  );
  testWidgets(
    'advancement retains both replacements and expertise when increasing the level',
    (tester) async {
      final worker = _worker(tester, fixture)..startAtOne = true;
      Json? saved;
      await _show(
        tester,
        worker,
        character: {'id': fixture['savedId'], 'level': 1},
        advancing: true,
        onSaved: (character) => saved = character,
      );
      await _tap(tester, find.byType(DropdownButtonFormField<int>));
      await _tap(tester, find.text('Lv.2').last);
      await _step(tester, '6 技能');
      final opts = jsonMap(jsonMap(fixture['options'])['advanced']);
      final plans = records(opts['proficiencyReplacements']);
      expect(
        tester
            .widget<FilterChip>(
              _chip(fixture['skillId'], _optionName(plans[0], 'athletics')),
            )
            .selected,
        isTrue,
      );
      expect(
        tester
            .widget<FilterChip>(
              _chip(fixture['toolId'], _optionName(plans[1], 'disguise-kit')),
            )
            .selected,
        isTrue,
      );
      await _step(tester, '11 确认');
      await _tap(tester, find.widgetWithText(FilledButton, '保存角色'));
      expect(saved?['level'], 2);
      expect(
        worker.submittedRevision,
        jsonMap(fixture['levelOne'])['buildRevision'],
      );
      final kept = jsonMap(worker.submitted?['featureChoices']);
      expect(records(kept[fixture['expertiseId']]).map((row) => row['id']), [
        'athletics',
        'thieves-tools',
      ]);
    },
  );
}

_WizardWorker _worker(WidgetTester tester, Json fixture) {
  tester.view.physicalSize = const Size(1550, 1800);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final folder = Directory.systemTemp.createTempSync('dnd-wizard-proficiency-');
  addTearDown(() => folder.deleteSync(recursive: true));
  return _WizardWorker(folder.path, fixture);
}

Future<void> _show(
  WidgetTester tester,
  _WizardWorker worker, {
  Json? character,
  ValueChanged<Json>? onSaved,
  bool advancing = false,
  DesktopLanguage? language,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      locale: language?.locale,
      localizationsDelegates: language == null
          ? null
          : const [DesktopLanguage.delegate],
      home: Scaffold(
        body: SingleChildScrollView(
          child: NativeWizard(
            engine: worker,
            character: character,
            advancing: advancing,
            onSaved: onSaved ?? (_) {},
            onCancel: () {},
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _step(WidgetTester tester, String label) =>
    _tap(tester, find.widgetWithText(ChoiceChip, label));

Future<void> _tap(WidgetTester tester, Finder finder) async {
  expect(finder, findsOneWidget);
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

String _optionName(Json group, String id) =>
    ruleName(records(group['options']).firstWhere((row) => row['id'] == id));

Finder _chip(Object? group, String name) => find.descendant(
  of: find.byKey(ValueKey('wizard-proficiency-$group')),
  matching: find.widgetWithText(FilterChip, name),
);
