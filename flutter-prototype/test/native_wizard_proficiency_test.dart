import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_ui.dart';
import '../lib/native_wizard.dart';
import '../lib/rules_client.dart';
import '../lib/theme.dart';

const _rangerCompanion =
    'choice--class-feature--beast-master-ranger-companion-lvl3--3--1';
const _hunterPrey = 'choice--class-feature--hunter-hunter-prey-lvl3--3--1';

class _WizardWorker implements RulesClient {
  _WizardWorker(this.dataDirectory, this.fixture);

  @override
  final String dataDirectory;
  final Json fixture;
  Json? submitted;
  bool? submittedWithId;
  Json? optionsDraft;
  int reviewRequests = 0;
  Object? submittedLanguage;
  int? submittedRevision;
  bool startAtOne = false;
  bool emptyDraft = false;
  String? selectionScenario;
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
    if (path.startsWith('/desktop/wizard/options')) {
      optionsDraft = jsonMap(jsonEncode(request));
      if (path.contains('review=1')) reviewRequests++;
    }
    if (selectionScenario == 'abilityScores') {
      final variants = jsonMap(fixture['abilityScores']);
      if (path == '/desktop/wizard') {
        return {
          ...opening,
          'draft': jsonMap(jsonEncode(jsonMap(variants['opening'])['draft'])),
        };
      }
      if (path.startsWith('/desktop/wizard/options')) {
        final scores = jsonMap(request['baseAbilityScores']);
        final dice = jsonMap(request['nativeAbilityDice']);
        final variant = switch (request['abilityMode']) {
          'dice' =>
            integer(dice['selected'], -1) < 0
                ? 'emptyRolls'
                : jsonMap(dice['assignments']).length < 6
                ? 'repeated'
                : 'fullyAssigned',
          'manual' =>
            scores.values.any(
                  (score) => integer(score) < 1 || integer(score) > 30,
                )
                ? 'manualInvalid'
                : 'standard',
          _ => scores['str'] == 15 ? 'standard' : 'opening',
        };
        return jsonMap(variants[variant])['options'];
      }
    }
    if (selectionScenario == 'customBackground') {
      final variants = jsonMap(fixture['customBackground']);
      if (path == '/desktop/wizard') {
        return {
          ...opening,
          'draft': {
            ...jsonMap(opening['draft']),
            'customBackground': jsonMap(
              jsonMap(variants['missingGear'])['draft'],
            )['customBackground'],
          },
        };
      }
      if (path.startsWith('/desktop/wizard/options')) {
        if (request['backgroundId'] != 'custom') return options['initial'];
        final custom = jsonMap(request['customBackground']);
        final variant = (custom['name'] as String? ?? '').trim().isEmpty
            ? 'missingName'
            : custom['equipmentBackgroundId'] == ''
            ? 'missingGear'
            : 'complete';
        return jsonMap(variants[variant])['options'];
      }
    }
    if (selectionScenario == 'classProgression') {
      final variants = jsonMap(fixture['classProgression']);
      if (path == '/desktop/wizard') {
        return {...opening, 'draft': jsonMap(variants['fixed'])['draft']};
      }
      if (path.startsWith('/desktop/wizard/options')) {
        final classes = records(request['classes']);
        final first = classes.firstOrNull;
        final levels = jsonList(first?['hitPointMethods']);
        final rolls = jsonList(first?['hitDieRolls']);
        final state = classes.length > 1
            ? 'multiclass'
            : levels.lastOrNull != 'roll'
            ? 'fixed'
            : integer(rolls.lastOrNull) > 0
            ? 'rolled'
            : 'pending';
        return jsonMap(variants[state])['options'];
      }
    }
    if (selectionScenario == 'ancestry') {
      final ancestry = jsonMap(fixture['ancestry']);
      if (path.startsWith('/desktop/wizard/options')) {
        return jsonMap(
          ancestry['options'],
        )['${request['raceId']}:${request['subraceId']}'];
      }
      if (path == '/desktop/wizard') {
        return {
          ...opening,
          'draft': {
            ...jsonMap(jsonMap(ancestry['opening'])['draft']),
            'racialBonusMode': 'tasha',
            'customRacialBonuses': [
              {'ability': 'con', 'bonus': 2},
            ],
            'featureChoices': {
              for (final owner in [
                'race',
                'subrace',
                'race_trait',
                'background',
              ])
                owner: [
                  {'ownerType': owner},
                ],
            },
          },
        };
      }
    }
    if (selectionScenario case final scenario?) {
      final selection = jsonMap(fixture['selection']);
      final rules = jsonMap(selection[scenario]);
      if (path.startsWith('/desktop/wizard/options')) {
        if (scenario.startsWith('companion')) {
          final subclass = records(request['classes']).single['subclassId'];
          if (subclass == 'hunter') {
            final prey = records(
              jsonMap(request['featureChoices'])[_hunterPrey],
            );
            return jsonMap(
              selection[prey.isEmpty ? 'hunter' : 'hunterReady'],
            )['options'];
          }
          final anyCompanion = records(
            jsonMap(request['featureChoices'])[_rangerCompanion],
          ).isNotEmpty;
          return jsonMap(
            selection[anyCompanion ? 'companionRestored' : 'companion'],
          )['options'];
        }
        final improvedStrength = records(
          request['levelChoices'],
        ).any((row) => integer(jsonMap(row['abilityIncreases'])['str']) > 0);
        return scenario == 'fighter' && improvedStrength
            ? jsonMap(selection['strongerFighter'])['options']
            : rules['options'];
      }
      if (path == '/desktop/wizard' || path == '/desktop/wizard/12') {
        return jsonDecode(
          jsonEncode({
            'draft': rules['draft'],
            'catalogue': opening['catalogue'],
            'buildRevision': 1,
          }),
        );
      }
      if (path.startsWith('/spells/')) {
        final spellId = path.split('/').last;
        if (spellId == 'light') return selection['light'];
        return records(jsonMap(rules['options'])['casters'])
            .expand((caster) => records(caster['spells']))
            .firstWhere((row) => row['id'] == spellId);
      }
    }
    if (path == '/desktop/wizard')
      return jsonDecode(
        jsonEncode(emptyDraft ? fixture['newWizard'] : opening),
      );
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
      if (emptyDraft) return fixture['emptyOptions'];
      if (request['backgroundId'] == 'sage') {
        final selected = records(
          jsonMap(
            request['featureChoices'],
          )['choice--creation--background--sage--languages'],
        );
        return options[selected.length == 2
            ? 'editedBackgroundComplete'
            : 'edited'];
      }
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
      submittedWithId = request.containsKey('id');
      submittedLanguage = request['language'];
      return submitted;
    }
    if (path == '/desktop/wizard/equipment')
      return fixture['equipmentCatalogue'];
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
  const detailHeaderKey = ValueKey('wizard-choice-detail-header');
  testWidgets('desktop choice header stays visible while its rules scroll', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(1100, 800);
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: NativeList(
              title: 'Choices',
              items: const [
                {'id': 'first'},
                {'id': 'next'},
              ],
              itemBuilder: (row) => row['id'] as String,
              searchable: false,
              scrollableDetail: true,
              detailAction: (row) => actionButton('Select ${row['id']}', () {}),
              detail: (row) => Column(
                children: [
                  Text('Rule ${row['id']}'),
                  const SizedBox(height: 1100),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    final originalRule = find.text('Rule first');
    final header = find.byKey(detailHeaderKey);
    final action = find.descendant(
      of: header,
      matching: find.text('Select first'),
    );
    final headerTop = tester.getTopLeft(action);
    final ruleTop = tester.getTopLeft(originalRule);
    final detail = find.descendant(
      of: find.byType(TwoColumns),
      matching: find.byType(SingleChildScrollView),
    );
    await tester.drag(detail, const Offset(0, -210));
    await tester.pumpAndSettle();
    expect(tester.getTopLeft(action), headerTop);
    expect(tester.getTopLeft(originalRule).dy, lessThan(ruleTop.dy));
    await tester.tap(find.widgetWithText(ListTile, 'next'));
    await tester.pumpAndSettle();
    final nextRule = find.text('Rule next');
    expect(tester.getTopLeft(nextRule).dy, ruleTop.dy);
    tester.view.physicalSize = const Size(680, 800);
    await tester.pumpAndSettle();
    expect(find.byType(SingleChildScrollView), findsOneWidget);
    expect(
      tester.getBottomLeft(header).dy,
      lessThan(tester.getTopLeft(nextRule).dy),
    );
  });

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

  testWidgets('disabling rule sources asks before resetting a creation draft', (
    tester,
  ) async {
    final worker = _worker(tester, fixture)..emptyDraft = true;
    final draft = jsonMap(
      jsonMap(jsonMap(fixture['selection'])['reviewReady'])['draft'],
    );
    File('${worker.dataDirectory}/wizard-new.json').writeAsStringSync(
      jsonEncode({'step': 0, 'furthestStep': 9, 'draft': draft}),
    );
    await _show(tester, worker);
    final coreOnly = find.widgetWithText(OutlinedButton, '仅核心规则');
    expect(find.text('已启用 10 / 11 本扩展'), findsOneWidget);
    await _tap(tester, coreOnly);
    expect(find.text('修改规则来源'), findsOneWidget);
    await _tap(tester, find.widgetWithText(TextButton, '取消'));
    expect(worker.optionsDraft?['raceId'], draft['raceId']);
    await _tap(tester, coreOnly);
    await _tap(tester, find.widgetWithText(FilledButton, '确认'));
    expect(worker.optionsDraft?['raceId'], '');
    expect(records(worker.optionsDraft?['classes']), isEmpty);
    expect(find.text('已启用 0 / 11 本扩展'), findsOneWidget);
    final equipmentStep = _wizardStep(9);
    expect(tester.widget<TextButton>(equipmentStep).onPressed, isNull);
    await _tap(tester, find.widgetWithText(OutlinedButton, '全部启用'));
    expect(find.text('已启用 11 / 11 本扩展'), findsOneWidget);
  });

  testWidgets('editing protects existing sources and permits an expansion', (
    tester,
  ) async {
    final worker = _worker(tester, fixture);
    await _show(tester, worker, character: {'id': fixture['savedId']});
    final enabled = find.byKey(const ValueKey('wizard-source-tcoe2020'));
    final tile = tester.widget<CheckboxListTile>(enabled);
    expect(tile.value, true);
    expect(tile.onChanged, isNull);
    expect(find.text('仅核心规则'), findsNothing);
    final scag = find.byKey(const ValueKey('wizard-source-scag2015'));
    expect(tester.widget<CheckboxListTile>(scag).value, false);
    await _tap(tester, scag);
    expect(tester.widget<CheckboxListTile>(scag).value, true);
    expect(
      jsonList(worker.optionsDraft?['enabledExpansionSources']),
      contains('scag2015'),
    );
    expect(worker.optionsDraft?['raceId'], isNotEmpty);
  });

  testWidgets('new characters must finish the race step before continuing', (
    tester,
  ) async {
    final worker = _worker(tester, fixture)..emptyDraft = true;
    await _show(tester, worker);
    expect(find.text('已启用 11 / 11 本扩展'), findsOneWidget);
    final review = _wizardStep(10);
    expect(tester.widget<TextButton>(review).onPressed, isNull);
    await _next(tester, 1);
    expect(find.text('请选择一个种族'), findsOneWidget);
    expect(find.text('尚未选择种族'), findsOneWidget);
    expect(tester.widget<TextButton>(review).onPressed, isNull);
    expect(
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, '下一步'))
          .onPressed,
      isNull,
    );
  });

  testWidgets(
    'race overview updates for the variant and clears obsolete picks',
    (tester) async {
      final worker = _worker(tester, fixture)..selectionScenario = 'ancestry';
      await _show(tester, worker, initialStep: 1);
      expect(find.text('速度 30 尺'), findsOneWidget);
      expect(find.text('体型 中型'), findsOneWidget);
      expect(find.text('敏捷 +2'), findsOneWidget);
      expect(find.text('通用语、精灵语'), findsOneWidget);
      expect(find.text('黑暗视觉'), findsOneWidget);
      final next = find.widgetWithText(FilledButton, '下一步');
      expect(tester.widget<FilledButton>(next).onPressed, isNull);

      final variantPicker = find.byWidgetPredicate(
        (widget) =>
            widget is DropdownButtonFormField<String> &&
            widget.initialValue == null,
      );
      await _tap(tester, variantPicker);
      await _tap(tester, find.textContaining('高等精灵').last);
      expect(worker.optionsDraft?['subraceId'], 'high-elf');
      expect(find.text('智力 +1'), findsOneWidget);
      expect(worker.optionsDraft?['racialBonusMode'], 'default');
      expect(jsonList(worker.optionsDraft?['customRacialBonuses']), isEmpty);
      expect(
        jsonMap(worker.optionsDraft?['featureChoices']).keys,
        unorderedEquals(['race', 'background']),
      );

      final racePicker = find.byKey(const ValueKey(('wizard-race', 'elf')));
      final menu = tester.widget<DropdownButton<String>>(
        find.descendant(
          of: racePicker,
          matching: find.byType(DropdownButton<String>),
        ),
      );
      expect(menu.items!.first.enabled, false);
      await _tap(tester, racePicker);
      expect(find.text('玩家手册 2014'), findsWidgets);
      final human = find.text('人类 · Human').last;
      await tester.ensureVisible(human);
      await tester.pumpAndSettle();
      await _tap(tester, human.hitTestable());
      expect(worker.optionsDraft?['raceId'], 'human');
      expect(worker.optionsDraft?['subraceId'], '');
      expect(jsonMap(worker.optionsDraft?['featureChoices']).keys, [
        'background',
      ]);
      expect(find.text('敏捷 +1'), findsOneWidget);
      expect(find.text('黑暗视觉'), findsNothing);
      final group = find.byKey(
        const ValueKey('wizard-origin-choice-choice--race--human--0--1'),
      );
      Finder language(String name) => find.descendant(
        of: group,
        matching: find.widgetWithText(CheckboxListTile, name),
      );
      await _tap(tester, language('深渊语'));
      expect(
        tester.widget<CheckboxListTile>(language('水族语')).onChanged,
        isNull,
      );
      await _tap(
        tester,
        find.descendant(
          of: group,
          matching: find.widgetWithText(TextButton, '清除'),
        ),
      );
      expect(
        tester.widget<CheckboxListTile>(language('水族语')).onChanged,
        isNotNull,
      );
    },
  );

  testWidgets('class cards preview casting and require a chosen HP roll', (
    tester,
  ) async {
    final worker = _worker(tester, fixture)
      ..selectionScenario = 'classProgression';
    await _show(tester, worker, initialStep: 2);
    final wizard = find.byKey(const ValueKey('wizard-class-wizard'));
    expect(
      find.descendant(of: wizard, matching: find.text('完整施法者')),
      findsOneWidget,
    );
    expect(find.text('戏法 3 · 最高环位 1环'), findsOneWidget);
    expect(find.text('首级最大值 · 6'), findsOneWidget);
    final wizardLevelTwo = find.byKey(
      const ValueKey('wizard-hp-level-wizard-2'),
    );
    final hpMethod = find.descendant(
      of: wizardLevelTwo,
      matching: find.byType(DropdownButtonFormField<String>),
    );
    final next = find.widgetWithText(FilledButton, '下一步');
    expect(tester.widget<FilledButton>(next).onPressed, isNotNull);
    await _tap(tester, hpMethod);
    await _tap(tester, find.text('自动掷骰').last);
    expect(find.text('尚未掷骰'), findsOneWidget);
    expect(tester.widget<FilledButton>(next).onPressed, isNull);
    await _tap(tester, find.widgetWithText(OutlinedButton, '掷 d6'));
    final roll = jsonList(
      records(worker.optionsDraft?['classes']).single['hitDieRolls'],
    ).last;
    expect(roll, inInclusiveRange(1, 6));
    expect(find.text('d6 = $roll'), findsOneWidget);
    expect(tester.widget<FilledButton>(next).onPressed, isNotNull);

    await _tap(tester, hpMethod);
    await _tap(tester, find.text('固定值 4').last);
    expect(
      jsonList(
        records(worker.optionsDraft?['classes']).single['hitDieRolls'],
      ).last,
      0,
    );
    final fighter = find.byKey(const ValueKey('wizard-class-fighter'));
    await _tap(tester, find.descendant(of: fighter, matching: find.text('战士')));
    expect(find.text('总等级 3 / 20'), findsOneWidget);
    expect(
      find.byKey(const ValueKey('wizard-hp-level-fighter-1')),
      findsOneWidget,
    );
    expect(find.text('固定值 6'), findsOneWidget);
    expect(find.text('首级最大值 · 10'), findsNothing);
    await _tap(tester, find.descendant(of: fighter, matching: find.text('战士')));
    expect(
      records(worker.optionsDraft?['classes']).single['classId'],
      'wizard',
    );
    expect(
      find.byKey(const ValueKey('wizard-hp-level-fighter-1')),
      findsNothing,
    );
  });

  testWidgets(
    'custom background revalidates its name and borrowed gear immediately',
    (tester) async {
      final worker = _worker(tester, fixture)
        ..selectionScenario = 'customBackground';
      await _show(tester, worker, initialStep: 3);
      final criminal = find.byKey(const ValueKey('wizard-background-criminal'));
      expect(
        find.descendant(of: criminal, matching: find.text('罪犯接头人')),
        findsOneWidget,
      );
      final custom = find.byKey(const ValueKey('wizard-background-custom'));
      await _tap(
        tester,
        find.descendant(of: custom, matching: find.text('自设背景')),
      );
      expect(worker.optionsDraft?['backgroundId'], 'custom');
      expect(
        jsonMap(
          worker.optionsDraft?['featureChoices'],
        ).values.expand(records).any((row) => row['ownerType'] == 'background'),
        false,
      );
      final tool = find.byKey(
        const ValueKey(
          'custom-background-toolProficiencies-alchemists-supplies',
        ),
      );
      final otherTool = find.byKey(
        const ValueKey('custom-background-toolProficiencies-thieves-tools'),
      );
      expect(tester.widget<FilterChip>(tool).selected, true);
      expect(tester.widget<FilterChip>(otherTool).onSelected, isNull);
      final next = find.widgetWithText(FilledButton, '下一步');
      expect(tester.widget<FilledButton>(next).onPressed, isNull);

      final equipment = find.widgetWithText(
        DropdownButtonFormField<String>,
        '借用背景装备包',
      );
      await _tap(tester, equipment);
      final sailor = find.text('水手').last;
      await tester.ensureVisible(sailor);
      await tester.pumpAndSettle();
      await _tap(tester, sailor.hitTestable());
      expect(tester.widget<FilledButton>(next).onPressed, isNotNull);

      final name = find.byKey(const ValueKey('custom-background-name'));
      await tester.ensureVisible(name);
      await tester.enterText(name, '');
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(next).onPressed, isNull);
      await tester.enterText(name, '边境抄写员');
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(next).onPressed, isNotNull);
      expect(
        jsonMap(
          worker.optionsDraft?['customBackground'],
        )['equipmentBackgroundId'],
        'sailor',
      );
    },
  );

  testWidgets('ability scores use five sets and assign each die value once', (
    tester,
  ) async {
    final worker = _worker(tester, fixture)
      ..selectionScenario = 'abilityScores';
    await _show(tester, worker, initialStep: 4);
    await _tap(tester, find.widgetWithText(ChoiceChip, '掷骰法'));
    final next = find.widgetWithText(FilledButton, '下一步');
    expect(tester.widget<FilledButton>(next).onPressed, isNull);
    expect(find.byKey(const ValueKey('wizard-dice-set-0')), findsNothing);
    await _tap(tester, find.widgetWithText(FilledButton, '掷骰'));
    final initial = jsonMap(worker.optionsDraft?['nativeAbilityDice']);
    final sets = jsonList(initial['sets']).map(jsonList);
    expect(sets, hasLength(5));
    for (final set in sets) {
      expect(set, hasLength(6));
      expect(set, everyElement(inInclusiveRange(3, 18)));
    }
    await _tap(tester, find.byKey(const ValueKey('wizard-dice-set-1')));
    for (final (index, id) in abilities.keys.indexed) {
      final wrapper = find.byKey(ValueKey('wizard-dice-assignment-$id'));
      final button = find.descendant(
        of: wrapper,
        matching: find.byType(DropdownButton<int>),
      );
      final choices = tester.widget<DropdownButton<int>>(button).items!;
      expect(choices, hasLength(6 - index));
      final label = (choices.first.child as Text).data!;
      await _tap(tester, button);
      final item = find.text(label).hitTestable().last;
      await _tap(tester, item);
    }
    expect(find.text('已分配 6/6'), findsOneWidget);
    final dice = jsonMap(worker.optionsDraft?['nativeAbilityDice']);
    final assignments = jsonMap(dice['assignments']);
    expect(assignments.values.toSet(), {0, 1, 2, 3, 4, 5});
    for (final id in abilities.keys) {
      expect(
        jsonMap(worker.optionsDraft?['baseAbilityScores'])[id],
        jsonList(jsonList(dice['sets'])[1])[assignments[id] as int],
      );
    }
    expect(tester.widget<FilledButton>(next).onPressed, isNotNull);
    await _tap(tester, find.byKey(const ValueKey('wizard-dice-set-0')));
    expect(find.text('已分配 0/6'), findsOneWidget);
    expect(tester.widget<FilledButton>(next).onPressed, isNull);
  });

  testWidgets(
    'ability scores support standard array and show invalid manual input',
    (tester) async {
      final worker = _worker(tester, fixture)
        ..selectionScenario = 'abilityScores';
      await _show(tester, worker, initialStep: 4);
      await _tap(tester, find.widgetWithText(OutlinedButton, '标准数组'));
      expect(find.text('已用 27/27 点'), findsOneWidget);
      expect(jsonMap(worker.optionsDraft?['baseAbilityScores'])['str'], 15);
      expect(find.text('属性总览'), findsOneWidget);
      await _tap(tester, find.widgetWithText(ChoiceChip, '自由输入'));
      final score = find.byKey(const ValueKey('wizard-manual-score-str'));
      await tester.ensureVisible(score);
      await tester.enterText(score, '31');
      await tester.pumpAndSettle();
      final next = find.widgetWithText(FilledButton, '下一步');
      expect(tester.widget<FilledButton>(next).onPressed, isNull);
      await tester.enterText(score, '20');
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(next).onPressed, isNotNull);
      await _tap(tester, find.widgetWithText(ChoiceChip, '自定义分配（塔莎规则）'));
      final bonus = find.widgetWithText(
        DropdownButtonFormField<String>,
        '种族加值 +2 的目标属性',
      );
      final menu = tester.widget<DropdownButton<String>>(
        find.descendant(
          of: bonus,
          matching: find.byType(DropdownButton<String>),
        ),
      );
      expect(
        menu.items!.singleWhere((row) => row.value == 'str').enabled,
        false,
      );
      expect(
        menu.items!.singleWhere((row) => row.value == 'int').enabled,
        false,
      );
    },
  );

  testWidgets(
    'editing identifies a stale draft and removes it on confirmation',
    (tester) async {
      final worker = _worker(tester, fixture);
      final save = File(
        '${worker.dataDirectory}/wizard-${fixture['savedId']}.json',
      );
      save.writeAsStringSync(
        jsonEncode({
          'buildRevision': -1,
          'step': 10,
          'draft': {'characterName': '过期草稿'},
        }),
      );
      await _show(
        tester,
        worker,
        character: {'id': fixture['savedId'], 'level': 2},
      );
      expect(find.text('草稿基于旧版本角色。'), findsOneWidget);
      expect(find.text('过期草稿'), findsNothing);
      await _tap(tester, find.text('丢弃草稿'));
      await _tap(tester, find.text('丢弃'));
      expect(save.existsSync(), isFalse);
      expect(find.text('草稿基于旧版本角色。'), findsNothing);
    },
  );

  testWidgets('wizard pins navigation while a long step scrolls', (
    tester,
  ) async {
    final worker = _worker(tester, fixture);
    tester.view.physicalSize = const Size(1080, 720);
    await _show(tester, worker, initialStep: 5);
    final content = find.byKey(const ValueKey('wizard-scroll'));
    final scroller = find
        .descendant(of: content, matching: find.byType(Scrollable))
        .first;
    final position = tester.state<ScrollableState>(scroller).position;
    expect(position.pixels, 0);
    final next = find.widgetWithText(FilledButton, '下一步');
    final previous = find.widgetWithText(OutlinedButton, '上一步');
    final initialCenter = tester.getCenter(next);
    expect(initialCenter.dy, lessThan(720));
    await tester.drag(content, const Offset(0, -620));
    await tester.pumpAndSettle();
    expect(position.pixels, greaterThan(160));
    expect(tester.getCenter(next), initialCenter);
    expect(
      tester.getTopLeft(find.byKey(const ValueKey('wizard-step-tabs'))).dy,
      0,
    );
    expect(_wizardStep(4).hitTestable(), findsOneWidget);
    expect(previous.hitTestable(), findsOneWidget);
    await tester.tap(previous);
    await tester.pumpAndSettle();
    expect(position.pixels, 0);
    expect(find.text('当前步骤 · 属性').hitTestable(), findsOneWidget);
  });

  testWidgets('narrow wizard selects a previously unlocked step', (
    tester,
  ) async {
    final worker = _worker(tester, fixture);
    tester.view.physicalSize = const Size(800, 940);
    await _show(tester, worker, initialStep: 5);
    expect(find.byKey(const ValueKey('wizard-step-tabs')), findsNothing);
    final picker = find.descendant(
      of: find.byKey(const ValueKey('wizard-step-picker')),
      matching: find.byType(DropdownButtonFormField<int>),
    );
    await _tap(tester, picker);
    expect(
      tester
          .widget<DropdownMenuItem<int>>(
            find.widgetWithText(DropdownMenuItem<int>, '11 · 确认').last,
          )
          .enabled,
      isFalse,
    );
    await _tap(tester, find.text('5 · 属性').last);
    expect(find.text('当前步骤 · 属性'), findsOneWidget);
    expect(
      find.descendant(of: picker, matching: find.text('5 · 属性')).hitTestable(),
      findsOneWidget,
    );
  });

  testWidgets(
    'creation keeps replacement kinds separate and waits for lawful expertise',
    (tester) async {
      final worker = _worker(tester, fixture);
      Json? saved;
      await _show(
        tester,
        worker,
        initialStep: 5,
        onSaved: (character) => saved = character,
      );
      expect(find.text('重复技能熟练替代'), findsOneWidget);
      expect(find.text('重复工具熟练替代'), findsOneWidget);
      expect(find.textContaining('背景 · 罪犯'), findsWidgets);
      expect(find.text('背景技能'), findsOneWidget);
      expect(find.text('已选 4/4'), findsOneWidget);
      final nature = find.byKey(const ValueKey('wizard-skill-status-nature'));
      expect(
        find.descendant(of: nature, matching: find.text('无熟练')),
        findsOneWidget,
      );
      expect(
        find.descendant(of: nature, matching: find.text('智力')),
        findsOneWidget,
      );
      final deception = find.byKey(
        const ValueKey('wizard-skill-status-deception'),
      );
      expect(
        find.descendant(of: deception, matching: find.text('自动')),
        findsOneWidget,
      );
      expect(
        find.descendant(of: deception, matching: find.text('+2')),
        findsOneWidget,
      );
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
      final athletics = find.byKey(
        const ValueKey('wizard-skill-status-athletics'),
      );
      expect(
        find.descendant(of: athletics, matching: find.text('双倍熟练')),
        findsOneWidget,
      );
      expect(
        find.descendant(of: athletics, matching: find.text('+4')),
        findsOneWidget,
      );
      expect(
        find.descendant(of: athletics, matching: find.text('重复熟练替代、游荡者 1 级专精')),
        findsOneWidget,
      );
      expect(find.text('盗贼工具 · 双倍熟练'), findsOneWidget);

      await _next(tester, 5);
      await _tap(tester, find.widgetWithText(FilledButton, '保存角色'));
      expect(saved?['id'], fixture['savedId']);
      expect(worker.submittedWithId, isFalse);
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

  for (final (scenario, status, source, bonus) in [
    ('athleteSkills', '半熟练 · 向上取整', '杰出运动员', '+2'),
    ('bardSkills', '半熟练 · 向下取整', '万事通', '+1'),
  ]) {
    testWidgets('skill overview shows rounding and source for $scenario', (
      tester,
    ) async {
      final worker = _worker(tester, fixture)..selectionScenario = scenario;
      await _show(tester, worker, initialStep: 5);
      final athletics = find.byKey(
        const ValueKey('wizard-skill-status-athletics'),
      );
      for (final text in [status, source, bonus, '力量']) {
        expect(
          find.descendant(of: athletics, matching: find.text(text)),
          findsOneWidget,
        );
      }
      final arcana = find.byKey(const ValueKey('wizard-skill-status-arcana'));
      expect(
        find.descendant(of: arcana, matching: find.text('有熟练')),
        findsOneWidget,
      );
      expect(
        find.descendant(of: arcana, matching: find.text('+3')),
        findsOneWidget,
      );
    });
  }

  testWidgets(
    'editing removes expired replacement and dependent expertise after the source changes',
    (tester) async {
      final worker = _worker(tester, fixture);
      await _show(
        tester,
        worker,
        character: {'id': fixture['savedId'], 'level': 2},
      );
      await _tap(tester, _wizardStep(5));
      expect(find.text('重复技能熟练替代'), findsOneWidget);
      await _tap(tester, _wizardStep(3));
      final sage = find.byKey(const ValueKey('wizard-background-sage'));
      expect(
        find.descendant(of: sage, matching: find.text('研究员')),
        findsOneWidget,
      );
      await _tap(tester, find.descendant(of: sage, matching: find.text('智者')));
      final group =
          records(
            jsonMap(jsonMap(fixture['options'])['edited'])['groups'],
          ).singleWhere(
            (row) =>
                row['id'] == 'choice--creation--background--sage--languages',
          );
      final choices = find.byKey(
        ValueKey('wizard-origin-choice-${group['id']}'),
      );
      final selected = <Object?>[];
      for (final option in records(group['options'])) {
        final tile = find.descendant(
          of: choices,
          matching: find.widgetWithText(
            CheckboxListTile,
            ruleName({...option, 'id': option['option_id']}),
          ),
        );
        if (tester.widget<CheckboxListTile>(tile).onChanged == null) continue;
        await _tap(tester, tile);
        selected.add(option['option_id']);
        if (selected.length == 2) break;
      }
      expect(selected, hasLength(2));
      await _next(tester, 2);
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
      await _show(
        tester,
        worker,
        initialStep: 4,
        language: DesktopLanguage.english,
      );
      expect(find.text('Strength'), findsOneWidget);
      await _next(tester, 1, label: 'Next');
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
      await _next(tester, 5, label: 'Next');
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
      await _next(tester, 3);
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
      await _next(tester, 5);
      await _tap(tester, find.widgetWithText(FilledButton, '保存角色'));
      expect(saved?['level'], 2);
      expect(worker.submittedWithId, isTrue);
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
  testWidgets('create filters chosen features across the page', (tester) async {
    final worker = _worker(tester, fixture)..selectionScenario = 'fighter';
    await _show(tester, worker, initialStep: 6);
    final group = find.byKey(
      const ValueKey('wizard-group-choice--core--fighter-fighting-style--1'),
    );
    final all = find.byKey(const ValueKey('wizard-show-all'));
    final selected = find.byKey(const ValueKey('wizard-show-selected'));
    expect(group, findsOneWidget);
    expect(find.text('已获特性'), findsOneWidget);
    await _tap(tester, selected);
    expect(group, findsNothing);
    expect(find.text('已获特性'), findsNothing);
    expect(find.text('战士子职'), findsOneWidget);

    await _tap(tester, all);
    final archery = find.descendant(
      of: group,
      matching: find.widgetWithText(ListTile, '战斗风格：箭术'),
    );
    final choose = find.descendant(
      of: group,
      matching: find.widgetWithText(FilledButton, '选择'),
    );
    await _tap(tester, archery);
    expect(
      tester.getTopLeft(archery).dx,
      lessThan(tester.getTopLeft(choose).dx),
    );
    await _tap(tester, choose);
    await _tap(tester, selected);
    expect(archery, findsOneWidget);
    expect(
      find.descendant(of: group, matching: find.byType(ListTile)),
      findsOneWidget,
    );
    await _tap(tester, find.descendant(of: group, matching: find.text('取消选择')));
    expect(group, findsNothing);
  });

  testWidgets(
    'class features keep multiclass choices separate and prevent duplicate picks',
    (tester) async {
      final worker = _worker(tester, fixture)
        ..selectionScenario = 'multiclassFeatures';
      await _show(tester, worker, initialStep: 6);
      final fighter = find.byKey(
        const ValueKey('wizard-feature-class-fighter'),
      );
      final paladin = find.byKey(
        const ValueKey('wizard-feature-class-paladin'),
      );
      Finder within(Finder panel, Finder child) =>
          find.descendant(of: panel, matching: child);
      expect(within(fighter, find.text('战士子职')), findsOneWidget);
      expect(within(paladin, find.text('Lv.3 解锁子职业')), findsOneWidget);
      final fighterGranted = within(
        fighter,
        find.byKey(const ValueKey('wizard-granted-fighter')),
      );
      final paladinGranted = within(
        paladin,
        find.byKey(const ValueKey('wizard-granted-paladin')),
      );
      expect(
        tester
            .widget<NativeList>(fighterGranted)
            .items
            .any((row) => row['id'] == 'second-wind'),
        isTrue,
      );
      expect(
        tester
            .widget<NativeList>(paladinGranted)
            .items
            .any((row) => row['id'] == 'second-wind'),
        isFalse,
      );
      expect(
        tester
            .widget<NativeList>(fighterGranted)
            .items
            .any((row) => row['id'] == 'fighter-fighting-style-archery'),
        isFalse,
      );

      const fighterStyleId = 'choice--core--fighter-fighting-style--1';
      const paladinStyleId = 'choice--core--paladin-fighting-style--2';
      final fighterStyle = within(
        fighter,
        find.byKey(const ValueKey('wizard-group-$fighterStyleId')),
      );
      final paladinStyle = within(
        paladin,
        find.byKey(const ValueKey('wizard-group-$paladinStyleId')),
      );
      final source = jsonMap(
        jsonMap(jsonMap(fixture['selection'])['multiclassFeatures'])['options'],
      );
      final rule = records(
        source['groups'],
      ).firstWhere((row) => row['id'] == fighterStyleId);
      final options = records(rule['options']);
      final archery = options.firstWhere(
        (row) => row['option_id'] == 'fighter-fighting-style-archery',
      );
      await _tap(
        tester,
        within(fighterStyle, find.widgetWithText(ListTile, ruleName(archery))),
      );
      expect(
        within(fighterStyle, find.text(archery['description_zh'] as String)),
        findsOneWidget,
      );
      final sharedStyle = options.firstWhere(
        (row) => row['option_id'] == 'tcoe2020--fighting-style-blind-fighting',
      );
      final optionName = ruleName(sharedStyle);
      final shortcut = _abilityButton('选择 · $optionName');
      await _tap(tester, within(fighterStyle, shortcut));
      final selected = jsonMap(worker.optionsDraft?['featureChoices']);
      expect(
        records(selected[fighterStyleId]).single['id'],
        sharedStyle['option_id'],
      );
      await _tap(
        tester,
        within(paladinStyle, find.widgetWithText(ListTile, optionName)),
      );
      expect(within(paladinStyle, find.text('已在其他特性选择组中选择。')), findsOneWidget);
      expect(
        tester
            .widget<IconButton>(
              within(paladinStyle, _abilityButton('不可选择 · $optionName')),
            )
            .onPressed,
        isNull,
      );
      expect(
        tester
            .widget<FilledButton>(
              within(paladinStyle, find.widgetWithText(FilledButton, '选择')),
            )
            .onPressed,
        isNull,
      );
      await _tap(tester, find.byKey(const ValueKey('wizard-show-selected')));
      expect(fighter, findsOneWidget);
      expect(paladin, findsNothing);
      expect(fighterGranted, findsNothing);
      expect(
        within(fighterStyle, find.widgetWithText(ListTile, optionName)),
        findsOneWidget,
      );
    },
  );

  testWidgets(
    'class features render a granted psionic spell table in the detail pane',
    (tester) async {
      final worker = _worker(tester, fixture)
        ..selectionScenario = 'tableFeature';
      await _show(tester, worker, initialStep: 6);
      final reference = jsonMap(
        jsonMap(jsonMap(fixture['selection'])['tableFeature'])['feature'],
      );
      final granted = find.byKey(const ValueKey('wizard-granted-sorcerer'));
      final row = find.descendant(
        of: granted,
        matching: find.widgetWithText(ListTile, ruleName(reference)),
      );
      await _tap(tester, row);
      final table = find.descendant(of: granted, matching: find.byType(Table));
      expect(table, findsOneWidget);
      expect(tester.getTopLeft(row).dx, lessThan(tester.getTopLeft(table).dx));
      final ruleTable = records(
        jsonMap(reference['blocks'])['zh'],
      ).firstWhere((block) => block['kind'] == 'table');
      expect(
        find.descendant(
          of: table,
          matching: find.widgetWithText(
            SelectableText,
            jsonList(ruleTable['headers']).first as String,
          ),
        ),
        findsOneWidget,
      );
    },
  );

  testWidgets('edit filters chosen feats and allocated ability points', (
    tester,
  ) async {
    final worker = _worker(tester, fixture)..selectionScenario = 'fighter';
    await _show(tester, worker, character: {'id': 12}, initialStep: 7);
    final fourth = find.byKey(const ValueKey('wizard-advancement-fighter-4'));
    final sixth = find.byKey(const ValueKey('wizard-advancement-fighter-6'));
    final all = find.byKey(const ValueKey('wizard-show-all'));
    final selected = find.byKey(const ValueKey('wizard-show-selected'));
    Finder within(Finder panel, String text) =>
        find.descendant(of: panel, matching: find.text(text));
    expect(fourth, findsOneWidget);
    expect(sixth, findsOneWidget);
    await _tap(tester, within(fourth, '提升属性'));
    await _tap(tester, selected);
    expect(fourth, findsNothing);
    expect(sixth, findsNothing);
    await _tap(tester, all);
    final score = find.descendant(
      of: fourth,
      matching: _abilityButton('增加力量提升'),
    );
    await _tap(tester, score);
    await _tap(tester, score);
    expect(tester.widget<IconButton>(score).onPressed, isNull);
    await _tap(tester, selected);
    expect(within(fourth, '属性点 2/2'), findsOneWidget);
    expect(sixth, findsNothing);

    await _tap(tester, all);
    await _tap(tester, within(sixth, '改选专长'));
    final alert = find.descendant(
      of: sixth,
      matching: find.widgetWithText(ListTile, '警觉'),
    );
    await _tap(tester, alert);
    await _tap(
      tester,
      find.descendant(of: sixth, matching: _abilityButton('选择 · 警觉')),
    );
    await _tap(tester, selected);
    expect(alert, findsOneWidget);
    expect(
      find.descendant(of: sixth, matching: find.byType(ListTile)),
      findsOneWidget,
    );
    await _tap(tester, within(sixth, '清除本级选择'));
    expect(sixth, findsNothing);
    expect(fourth, findsOneWidget);
  });

  testWidgets(
    'ability improvement updates feat availability before selecting',
    (tester) async {
      final worker = _worker(tester, fixture)..selectionScenario = 'fighter';
      await _show(tester, worker, initialStep: 7);
      final fourth = find.byKey(const ValueKey('wizard-advancement-fighter-4'));
      final sixth = find.byKey(const ValueKey('wizard-advancement-fighter-6'));
      Finder within(Finder panel, Finder child) =>
          find.descendant(of: panel, matching: child);
      await _tap(tester, within(fourth, find.text('提升属性')));
      final strength = within(fourth, _abilityButton('增加力量提升'));
      final constitution = within(fourth, _abilityButton('增加体质提升'));
      expect(tester.widget<IconButton>(constitution).onPressed, isNull);
      await _tap(tester, within(sixth, find.text('改选专长')));
      final search = within(sixth, find.byType(TextField));
      await tester.enterText(search, '擒抱者');
      await tester.pumpAndSettle();
      final pick = within(sixth, find.widgetWithText(FilledButton, '选择专长'));
      expect(
        find.ancestor(
          of: pick,
          matching: within(sixth, find.byKey(detailHeaderKey)),
        ),
        findsOneWidget,
      );
      final reason = within(sixth, find.text('需要力量达到 13（当前 12）'));
      expect(reason, findsOneWidget);
      expect(tester.widget<FilledButton>(pick).onPressed, isNull);
      await _tap(tester, strength);
      expect(reason, findsNothing);
      expect(tester.widget<FilledButton>(pick).onPressed, isNotNull);
      await _tap(tester, within(fourth, _abilityButton('减少力量提升')));
      expect(reason, findsOneWidget);
      expect(tester.widget<FilledButton>(pick).onPressed, isNull);
    },
  );

  testWidgets(
    'racial feat details explain the first-class gate and block a duplicate',
    (tester) async {
      final worker = _worker(tester, fixture)..selectionScenario = 'variant';
      await _show(
        tester,
        worker,
        initialStep: 7,
        language: DesktopLanguage.english,
      );
      final group = find.byKey(
        const ValueKey('wizard-group-choice--subrace--variant-human--0--3'),
      );
      final fourth = find.byKey(const ValueKey('wizard-advancement-paladin-4'));
      Finder within(Finder panel, Finder child) =>
          find.descendant(of: panel, matching: child);
      final metamagic = within(
        group,
        find.widgetWithText(ListTile, 'Metamagic Adept'),
      );
      await tester.scrollUntilVisible(
        metamagic,
        160,
        scrollable: _listScroll(group),
      );
      await tester.pumpAndSettle();
      await _tap(tester, metamagic);
      expect(
        within(group, find.textContaining('from your first class at level 1')),
        findsOneWidget,
      );
      final racialPick = within(
        group,
        find.widgetWithText(FilledButton, 'Select'),
      );
      expect(tester.widget<FilledButton>(racialPick).onPressed, isNull);
      final alert = within(group, find.widgetWithText(ListTile, 'Alert'));
      await tester.scrollUntilVisible(
        alert,
        -160,
        scrollable: _listScroll(group),
      );
      await tester.pumpAndSettle();
      await _tap(tester, alert);
      await _tap(tester, racialPick);

      await _tap(tester, within(fourth, find.text('Choose a feat instead')));
      final levelAlert = within(fourth, find.widgetWithText(ListTile, 'Alert'));
      await _tap(tester, levelAlert);
      expect(
        within(fourth, find.text('You cannot select the same feat twice.')),
        findsOneWidget,
      );
      final levelPick = within(
        fourth,
        find.widgetWithText(FilledButton, 'Choose feat'),
      );
      expect(tester.widget<FilledButton>(levelPick).onPressed, isNull);
      await _tap(tester, within(group, find.text('Deselect')));
      expect(tester.widget<FilledButton>(levelPick).onPressed, isNotNull);
    },
  );

  testWidgets(
    'create accepts a custom companion and finds it under chosen features',
    (tester) async {
      final worker = _worker(tester, fixture)..selectionScenario = 'companion';
      await _show(tester, worker, initialStep: 6);
      final group = find.byKey(
        const ValueKey('wizard-group-$_rangerCompanion'),
      );
      final input = find.descendant(
        of: group,
        matching: find.byType(TextField),
      );
      final add = find.descendant(
        of: group,
        matching: find.widgetWithText(FilledButton, '添加自定义选项'),
      );
      final next = find.widgetWithText(FilledButton, '下一步');
      final selected = find.byKey(const ValueKey('wizard-show-selected'));
      await _tap(tester, selected);
      expect(group, findsNothing);
      await _tap(tester, find.byKey(const ValueKey('wizard-show-all')));
      expect(tester.widget<FilledButton>(next).onPressed, isNull);
      expect(tester.widget<FilledButton>(add).onPressed, isNull);
      await tester.ensureVisible(input);
      await tester.enterText(input, '  雷鸣 Thunder  ');
      await tester.pumpAndSettle();
      await _tap(tester, add);
      final stored = records(
        jsonMap(worker.optionsDraft?['featureChoices'])[_rangerCompanion],
      ).single;
      expect(stored['name_zh'], '雷鸣 Thunder');
      expect(
        stored['id'],
        'custom:$_rangerCompanion:${Uri.encodeComponent('雷鸣 thunder')}',
      );
      expect(stored['optionType'], 'companion');
      expect(jsonMap(stored['metadata_json'])['custom'], isTrue);
      expect(tester.widget<FilledButton>(next).onPressed, isNotNull);
      expect(tester.widget<FilledButton>(add).onPressed, isNull);
      await _tap(tester, selected);
      expect(input, findsNothing);
      expect(
        find.descendant(
          of: group,
          matching: find.widgetWithText(ListTile, '雷鸣 Thunder'),
        ),
        findsOneWidget,
      );
      expect(
        find.descendant(of: group, matching: find.text('自定义伙伴')),
        findsOneWidget,
      );
      await _tap(
        tester,
        find.descendant(of: group, matching: find.text('取消选择')),
      );
      expect(group, findsNothing);
      expect(tester.widget<FilledButton>(next).onPressed, isNull);
    },
  );

  testWidgets(
    'edit restores the companion in features and review and clears it on subclass change',
    (tester) async {
      final worker = _worker(tester, fixture)
        ..selectionScenario = 'companionRestored';
      await _show(tester, worker, character: {'id': 12}, initialStep: 6);
      final group = find.byKey(
        const ValueKey('wizard-group-$_rangerCompanion'),
      );
      await _tap(tester, find.byKey(const ValueKey('wizard-show-selected')));
      expect(
        find.descendant(
          of: group,
          matching: find.widgetWithText(ListTile, '灰牙 Greyfang'),
        ),
        findsOneWidget,
      );
      await _tap(tester, _wizardStep(10));
      expect(find.text('灰牙 Greyfang'), findsOneWidget);
      await _tap(tester, _wizardStep(6));
      final subclass = find.byWidgetPredicate(
        (widget) =>
            widget is DropdownButtonFormField<String> &&
            widget.initialValue == 'beast-master',
      );
      await _tap(tester, subclass);
      await _tap(tester, find.textContaining('猎人 (Hunter)').last);
      expect(group, findsNothing);
      final prey = find.byKey(const ValueKey('wizard-group-$_hunterPrey'));
      await _tap(
        tester,
        find.descendant(
          of: prey,
          matching: find.widgetWithText(FilledButton, '选择'),
        ),
      );
      await _next(tester, 4);
      expect(find.text('灰牙 Greyfang'), findsNothing);
      expect(find.text('职业伙伴'), findsNothing);
    },
  );

  testWidgets('equipment purchases debit budget and preserve equipped state', (
    tester,
  ) async {
    final worker = _worker(tester, fixture)..selectionScenario = 'reviewReady';
    await _show(tester, worker, initialStep: 9);
    await _tap(tester, find.widgetWithText(ChoiceChip, '自由选购'));
    expect(find.text('初始资金 100 gp'), findsOneWidget);
    expect(find.text('剩余 100 gp'), findsOneWidget);
    final search = find.byWidgetPredicate(
      (widget) => widget is TextField && widget.decoration?.hintText == '搜索',
    );
    await tester.enterText(search, 'chain mail');
    await tester.pumpAndSettle();
    await _tap(tester, find.widgetWithText(FilledButton, '添加装备'));
    expect(find.text('已花费 75 gp'), findsOneWidget);
    expect(find.text('剩余 25 gp'), findsOneWidget);
    await _tap(tester, find.widgetWithText(OutlinedButton, '装备'));
    expect(
      records(worker.optionsDraft?['inventory']).single['isEquipped'],
      true,
    );
    await tester.enterText(search, 'chain shirt');
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, '资金不足'))
          .onPressed,
      isNull,
    );
    await _tap(tester, find.byTooltip('移除 锁子甲'));
    expect(find.text('剩余 100 gp'), findsOneWidget);
    expect(records(worker.optionsDraft?['inventory']), isEmpty);
  });

  testWidgets('equipment package category uses searchable rule candidates', (
    tester,
  ) async {
    final worker = _worker(tester, fixture)..selectionScenario = 'wizard';
    await _show(tester, worker, initialStep: 9);
    await _tap(tester, find.widgetWithText(ChoiceChip, '装备包'));
    expect(find.text('职业固定装备'), findsOneWidget);
    await _tap(tester, find.widgetWithText(ListTile, '自选 奥术法器'));
    await _tap(tester, find.widgetWithText(OutlinedButton, '选择'));
    expect(find.text('从「奥术法器」中选择 1 项'), findsOneWidget);
    final search = find.byWidgetPredicate(
      (widget) => widget is TextField && widget.decoration?.labelText == '搜索装备',
    );
    await tester.enterText(search, 'crystal');
    await tester.pumpAndSettle();
    await _tap(tester, find.widgetWithText(CheckboxListTile, '水晶'));
    await _tap(tester, find.widgetWithText(FilledButton, '确认选择（1/1）'));
    final inventory = records(worker.optionsDraft?['inventory']);
    expect(
      inventory.map((row) => row['equipmentId']),
      containsAll(['crystal', 'spellbook']),
    );
    final choices = jsonMap(worker.optionsDraft?['nativeEquipmentChoices']);
    expect(
      records(jsonMap(choices['1'])['category']).single['equipment'],
      'crystal',
    );
  });

  testWidgets('editing equipment shows the carried items and saved currency', (
    tester,
  ) async {
    final worker = _worker(tester, fixture);
    final equipment = records(jsonMap(fixture['equipmentCatalogue'])['items']);
    await _show(
      tester,
      worker,
      initialStep: 9,
      character: {
        'id': fixture['savedId'],
        'inventory': [
          for (final row in equipment)
            if (['leather-armor', 'dagger'].contains(row['id']))
              {...row, 'equipment_id': row['id']},
        ],
      },
    );
    expect(find.text('保留当前装备与货币'), findsOneWidget);
    expect(find.text('86 gp'), findsOneWidget);
    expect(find.text('皮甲 ×1'), findsOneWidget);
    expect(find.text('匕首 ×2'), findsOneWidget);
    expect(find.text('已装备'), findsNWidgets(2));
    expect(find.text('自由选购'), findsNothing);
  });

  testWidgets(
    'review shows calculated package equipment and combat stats before naming',
    (tester) async {
      final worker = _worker(tester, fixture)
        ..selectionScenario = 'reviewReady';
      await _show(tester, worker, initialStep: 10);
      expect(worker.reviewRequests, 1);
      expect(find.text('自动战斗数据'), findsOneWidget);
      final options = jsonMap(
        jsonMap(jsonMap(fixture['selection'])['reviewReady'])['options'],
      );
      final computed = jsonMap(jsonMap(options['review'])['computed']);
      for (final stat in [
        'maxHp',
        'armorClass',
        'initiative',
        'proficiencyBonus',
        'speed',
      ]) {
        final value = tester
            .widget<Text>(find.byKey(ValueKey('review-combat-$stat')))
            .data;
        if (stat == 'initiative' || stat == 'proficiencyBonus') {
          expect(value, signed(integer(computed[stat])));
        } else if (stat == 'speed') {
          expect(value, '${computed[stat]} ft');
        } else {
          expect(value, '${computed[stat]}');
        }
      }
      expect(
        find.byKey(const ValueKey('review-weapon-rapier')),
        findsOneWidget,
      );
      expect(find.text('工具熟练'), findsOneWidget);
      expect(find.text('15 gp'), findsOneWidget);
      final save = find.widgetWithText(FilledButton, '保存角色');
      expect(tester.widget<FilledButton>(save).onPressed, isNull);
      await tester.enterText(find.byType(TextFormField).first, '霜刃');
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(save).onPressed, isNotNull);
      expect(worker.reviewRequests, 1);
      await _tap(tester, find.widgetWithText(OutlinedButton, '重新开始'));
      expect(find.byType(AlertDialog), findsOneWidget);
      worker
        ..selectionScenario = null
        ..emptyDraft = true;
      await _tap(
        tester,
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.widgetWithText(FilledButton, '重新开始'),
        ),
      );
      expect(find.text('当前步骤 · 规则设定'), findsOneWidget);
      expect(find.text('霜刃'), findsNothing);
    },
  );

  testWidgets(
    'review keeps combat stats while pointing back to incomplete spell selection',
    (tester) async {
      final worker = _worker(tester, fixture)
        ..selectionScenario = 'reviewBlocked';
      await _show(
        tester,
        worker,
        character: {'id': 12},
        initialStep: 10,
        language: DesktopLanguage.english,
      );
      expect(find.byKey(const ValueKey('review-combat-maxHp')), findsOneWidget);
      expect(find.text('Before saving'), findsOneWidget);
      expect(find.textContaining('Choose 3 cantrips'), findsOneWidget);
      expect(find.text('Start over'), findsNothing);
      await _tap(tester, find.byKey(const ValueKey('wizard-review-step-8')));
      expect(find.text('Current step · Spells'), findsOneWidget);
      expect(
        find.byKey(const ValueKey('wizard-show-selected')),
        findsOneWidget,
      );
    },
  );

  testWidgets('advancement shows unavailable Metamagic Adept replacements', (
    tester,
  ) async {
    final worker = _worker(tester, fixture)..selectionScenario = 'adept';
    await _show(
      tester,
      worker,
      character: {'id': 12},
      advancing: true,
      initialStep: 7,
    );
    final group = find.byKey(
      const ValueKey('wizard-group-choice--feat--metamagic-adept--0--1'),
    );
    expect(
      find.descendant(of: group, matching: find.text('可用替换机会 1，当前更换 2 项。')),
      findsOneWidget,
    );
    expect(
      find.descendant(of: group, matching: find.text('请保留更多原选项。')),
      findsOneWidget,
    );
    final next = find.widgetWithText(FilledButton, '下一步');
    expect(tester.widget<FilledButton>(next).onPressed, isNull);
  });

  testWidgets(
    'spell shortcut and details agree when cantrip allowance is full',
    (tester) async {
      final worker = _worker(tester, fixture)..selectionScenario = 'wizardFull';
      await _show(tester, worker, initialStep: 8);
      final spells = find.byKey(const ValueKey('wizard-spells'));
      Finder within(Finder child) =>
          find.descendant(of: spells, matching: child);
      final search = find.byType(TextField);
      await tester.enterText(search, 'acid-splash');
      await tester.pumpAndSettle();
      expect(within(find.text('戏法 (1)')), findsOneWidget);
      expect(within(find.text('法师的戏法名额已满。')), findsOneWidget);
      expect(
        tester
            .widget<IconButton>(within(_abilityButton('不可选择 · 酸液飞溅')))
            .onPressed,
        isNull,
      );
      expect(
        tester
            .widget<FilledButton>(
              within(find.widgetWithText(FilledButton, '选择法术')),
            )
            .onPressed,
        isNull,
      );

      await tester.enterText(search, 'fire-bolt');
      await tester.pumpAndSettle();
      await _tap(tester, within(_abilityButton('取消选择 · 火焰箭')));
      await tester.enterText(search, 'acid-splash');
      await tester.pumpAndSettle();
      await _tap(tester, within(_abilityButton('选择 · 酸液飞溅')));
      expect(
        jsonList(worker.optionsDraft?['selectedSpells']),
        contains('acid-splash'),
      );
      expect(
        jsonList(worker.optionsDraft?['selectedSpells']),
        isNot(contains('fire-bolt')),
      );
      expect(within(find.text('当前计入 法师')), findsOneWidget);
    },
  );

  testWidgets(
    'automatic Divine Soul spell is selected and locked on both sides',
    (tester) async {
      final worker = _worker(tester, fixture)..selectionScenario = 'divine';
      await _show(tester, worker, initialStep: 8);
      const grant = 'choice--class-feature--divine-soul-option-good--1--1';
      final group = find.byKey(const ValueKey('wizard-group-$grant'));
      final scenario = jsonMap(jsonMap(fixture['selection'])['divine']);
      final rules = jsonMap(scenario['options']);
      final selected = records(
        jsonMap(rules['spellChoiceChanges'])[grant],
      ).single;
      final label = ruleName(selected);
      Finder within(Finder child) =>
          find.descendant(of: group, matching: child);
      expect(within(find.widgetWithText(ListTile, label)), findsOneWidget);
      final shortcut = within(_abilityButton('已获得 · $label'));
      expect(tester.widget<IconButton>(shortcut).onPressed, isNull);
      final detail = within(find.widgetWithText(OutlinedButton, '自动获得'));
      expect(
        find.ancestor(
          of: detail,
          matching: within(find.byKey(detailHeaderKey)),
        ),
        findsOneWidget,
      );
      expect(tester.widget<OutlinedButton>(detail).onPressed, isNull);
      expect(within(find.text('清除本组选择')), findsNothing);
      await _tap(tester, find.byKey(const ValueKey('wizard-show-selected')));
      expect(within(find.widgetWithText(ListTile, label)), findsOneWidget);
    },
  );

  testWidgets(
    'spell allowances explain shared spells and keep old picks removable',
    (tester) async {
      final worker = _worker(tester, fixture)
        ..selectionScenario = 'sharedSpell';
      await _show(tester, worker, initialStep: 8);
      expect(find.text('圣武士 · 2级解锁施法能力'), findsOneWidget);
      expect(find.textContaining('最高可选 1环'), findsNWidgets(2));
      expect(find.text('各职业的法术名额和可选环级分别计算。法术位用于施法。'), findsOneWidget);
      expect(find.text('有 1 个已选法术适用于多个职业，职业计数只含已确定归属的法术。'), findsOneWidget);
      await _tap(tester, find.byKey(const ValueKey('wizard-show-selected')));
      await _tap(tester, find.byType(DropdownButtonFormField<String>));
      await _tap(tester, find.text('法师').last);
      await tester.enterText(find.byType(TextField), 'animal-friendship');
      await tester.pumpAndSettle();
      expect(find.text('原选择 (1)'), findsOneWidget);
      final choose = find.descendant(
        of: find.byKey(detailHeaderKey),
        matching: find.widgetWithText(OutlinedButton, '取消选择'),
      );
      await _tap(tester, choose);
      expect(jsonList(worker.optionsDraft?['selectedSpells']), ['fire-bolt']);
    },
  );

  testWidgets(
    'Android previews a spell before the wizard applies a selection',
    (tester) async {
      final worker = _worker(tester, fixture)..selectionScenario = 'wizard';
      tester.view.physicalSize = const Size(360, 840);
      await _show(tester, worker, initialStep: 8, mobile: true);
      final ordinary = find.byKey(const ValueKey('wizard-spells'));
      final group = find.byKey(
        const ValueKey('wizard-group-choice--race-trait--cantrip--0--1'),
      );
      final dialog = find.byType(AlertDialog);
      final selected = find.byKey(const ValueKey('wizard-show-selected'));
      await _tap(tester, selected);
      await _tap(
        tester,
        find.descendant(
          of: ordinary,
          matching: find.widgetWithText(ListTile, '魔法飞弹'),
        ),
      );
      expect(dialog, findsOneWidget);
      expect(jsonList(worker.optionsDraft?['selectedSpells']), [
        'magic-missile',
      ]);
      await _tap(
        tester,
        find.descendant(of: dialog, matching: find.text('关闭')),
      );
      expect(jsonList(worker.optionsDraft?['selectedSpells']), [
        'magic-missile',
      ]);

      await _tap(tester, find.byKey(const ValueKey('wizard-show-all')));
      final grant = find.descendant(
        of: group,
        matching: find.widgetWithText(ListTile, '光亮术'),
      );
      final list = _listScroll(group);
      await tester.ensureVisible(list);
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(grant, 170, scrollable: list);
      await _tap(tester, grant);
      expect(
        find.descendant(of: dialog, matching: find.textContaining('你触碰')),
        findsOneWidget,
      );
      await _tap(
        tester,
        find.descendant(
          of: dialog,
          matching: find.widgetWithText(FilledButton, '选择'),
        ),
      );
      expect(dialog, findsNothing);
      await _tap(tester, selected);
      expect(find.text('显示 2 个已选法术'), findsOneWidget);
    },
  );

  testWidgets('advance searches selected class and granted spells together', (
    tester,
  ) async {
    final worker = _worker(tester, fixture)..selectionScenario = 'wizard';
    await _show(
      tester,
      worker,
      character: {'id': 12},
      advancing: true,
      initialStep: 8,
    );
    final group = find.byKey(
      const ValueKey('wizard-group-choice--race-trait--cantrip--0--1'),
    );
    final spells = find.byKey(const ValueKey('wizard-spells'));
    final selected = find.byKey(const ValueKey('wizard-show-selected'));
    final all = find.byKey(const ValueKey('wizard-show-all'));
    final search = find.byType(TextField);
    expect(group, findsOneWidget);
    await _tap(tester, selected);
    expect(group, findsNothing);
    expect(find.text('显示 1 个已选法术'), findsOneWidget);
    await _tap(tester, all);
    final grant = find.descendant(
      of: group,
      matching: find.widgetWithText(ListTile, '光亮术'),
    );
    await tester.scrollUntilVisible(grant, 170, scrollable: _listScroll(group));
    await _tap(tester, grant);
    await _tap(tester, find.descendant(of: group, matching: find.text('选择')));
    await _tap(tester, selected);
    expect(find.text('显示 2 个已选法术'), findsOneWidget);
    expect(spells, findsOneWidget);
    expect(
      find.descendant(of: group, matching: find.byType(ListTile)),
      findsOneWidget,
    );

    await tester.enterText(search, '塑能系');
    await tester.pumpAndSettle();
    expect(spells, findsOneWidget);
    expect(grant, findsOneWidget);
    await tester.enterText(search, '光亮术');
    await tester.pumpAndSettle();
    expect(grant, findsOneWidget);
    expect(spells, findsNothing);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    expect(spells, findsOneWidget);
    await _tap(tester, find.descendant(of: group, matching: find.text('取消选择')));
    expect(group, findsNothing);
    expect(find.text('显示 1 个已选法术'), findsOneWidget);
  });
}

Finder _listScroll(Finder panel) => find.descendant(
  of: find.descendant(of: panel, matching: find.byType(ListView)),
  matching: find.byType(Scrollable),
);

Finder _abilityButton(String tooltip) => find.ancestor(
  of: find.byTooltip(tooltip),
  matching: find.byType(IconButton),
);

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
  int? initialStep,
  bool mobile = false,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      locale: language?.locale,
      localizationsDelegates: language == null
          ? null
          : const [DesktopLanguage.delegate],
      home: Scaffold(
        body: NativeWizard(
          engine: worker,
          character: character,
          advancing: advancing,
          initialStep: initialStep,
          mobile: mobile,
          onSaved: onSaved ?? (_) {},
          onCancel: () {},
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Finder _wizardStep(int index) => find.byKey(ValueKey('wizard-step-$index'));

Future<void> _next(
  WidgetTester tester,
  int steps, {
  String label = '下一步',
}) async {
  for (var i = 0; i < steps; i++) {
    final next = find.widgetWithText(FilledButton, label);
    expect(tester.widget<FilledButton>(next).onPressed, isNotNull);
    await _tap(tester, next);
  }
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  expect(finder, findsOneWidget);
  if (finder.hitTestable().evaluate().isEmpty) {
    await Scrollable.ensureVisible(tester.element(finder), alignment: .35);
    await tester.pump();
  }
  expect(finder.hitTestable(), findsOneWidget);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

String _optionName(Json group, String id) =>
    ruleName(records(group['options']).firstWhere((row) => row['id'] == id));

Finder _chip(Object? group, String name) => find.descendant(
  of: find.byKey(ValueKey('wizard-proficiency-$group')),
  matching: find.widgetWithText(FilterChip, name),
);
