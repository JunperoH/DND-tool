import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_cast_settlement.dart';
import '../lib/native_combat_activity.dart';
import '../lib/native_combat_workspace.dart';
import '../lib/native_rest.dart';
import '../lib/native_ui.dart' show records;

import 'support/live_combat.dart';

void main() {
  const shieldActor = {
    'name': 'Reaction regression',
    'race_id': 'human',
    'level': 5,
    'max_hp': 30,
    'current_hp': 30,
    'spellcasting_ability_id': 'cha',
    'ability_scores_json':
        '{"str":10,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',
    'spell_slots_total_json': '[4,2]',
    'spell_slots_used_json': '[0,0]',
    'computed_snapshot_json':
        '{"pactSlots":2,"pactLevel":1,"spellSlots":[4,2]}',
    '_classes': [
      {'class_id': 'warlock', 'level': 2, 'spellcasting_ability': 'cha'},
      {'class_id': 'sorcerer', 'level': 3, 'spellcasting_ability': 'cha'},
    ],
    '_spells': [
      {
        'spell_id': 'shield',
        'is_prepared': 1,
        'spellcasting_source': 'sorcerer',
      },
    ],
  };
  const hexOnGuard = {
    'spellId': 'hex',
    'castingClass': 'warlock',
    'slotLevel': 1,
    'targetMark': {
      'target': 'Guard',
      'eligibleCreature': true,
      'hexAbility': 'wis',
    },
  };
  final openShield = find.byKey(const ValueKey('use-spell:shield'));

  testWidgets(
    'Shield spends only its selected slot pool and persists both casts in the log',
    (tester) => LiveCombat.run(tester, (journey) async {
      await journey.open(shieldActor);
      final beginning = await journey.character();

      await journey.searchFor('shield');
      await journey.tap(openShield);
      await journey.tap(find.byTooltip('关闭工作区'));
      expect((await journey.character())['revision'], beginning['revision']);
      expect(await journey.casts('shield'), isEmpty);

      await journey.tap(openShield);
      await journey.chooseSlot('普通 · 1环');
      await journey.castTwice();
      final regular = await journey.character();
      expect(regular['revision'], (beginning['revision'] as int) + 1);
      expect(jsonList(regular['spell_slots_used_json']), [1, 0]);
      expect(regular['pact_slots_used'], 0);
      final first = (await journey.casts('shield')).single;
      expect(first['id'], isA<String>());
      await journey.tap(find.byTooltip('关闭工作区'));

      await journey.tap(openShield);
      await journey.chooseSlot('契约');
      await journey.castTwice();
      final pact = await journey.character();
      expect(pact['revision'], (regular['revision'] as int) + 1);
      expect(jsonList(pact['spell_slots_used_json']), [1, 0]);
      expect(pact['pact_slots_used'], 1);
      expect(await journey.casts('shield'), hasLength(2));

      await journey.restart();
      expect((await journey.character())['revision'], pact['revision']);
      await journey.openLog();
      final receipts = find.descendant(
        of: find.byType(NativeCombatActivity),
        matching: find.widgetWithText(ListTile, '护盾术'),
      );
      expect(receipts, findsNWidgets(2));
      final regularReceipt = find.descendant(
        of: receipts,
        matching: find.text('消耗 1 个 1 环法术位'),
      );
      expect(regularReceipt, findsOneWidget);
      expect(
        find.descendant(of: receipts, matching: find.text('消耗 1 个 1 环契约法术位')),
        findsOneWidget,
      );
      await journey.tap(regularReceipt);
      await journey.waitFor(
        find.text('护盾术 · 施法结算'),
        description: 'first Shield receipt after restart',
      );
      expect(
        tester
            .widget<NativeCastSettlement>(find.byType(NativeCastSettlement))
            .cast['id'],
        first['id'],
      );
      expect((await journey.character())['revision'], pact['revision']);
    }),
    skip: bundledRulesMissing,
  );

  testWidgets(
    'A spent reaction stays locked until the actor starts their own turn',
    (tester) => LiveCombat.run(tester, (journey) async {
      await journey.open({
        ...shieldActor,
        'combat_state_json':
            '{"turnMode":"tracked","version":1,"presets":[],"favorites":[],'
            '"history":[],"concentration":""}',
      });
      final close = find.byTooltip('关闭工作区');
      final cast = find.descendant(
        of: find.byType(NativeCombatWorkspace),
        matching: find.widgetWithText(FilledButton, '施放'),
      );
      await journey.searchFor('shield');
      await journey.tap(openShield);
      await journey.chooseSlot('普通 · 1环');
      await journey.castTwice();
      final spent = await journey.character();
      expect(
        jsonMap(
          jsonMap(spent['combat_state_json'])['classState'],
        )['reactionUsed'],
        isTrue,
      );
      await journey.tap(close);

      await journey.tap(openShield);
      await journey.chooseSlot('契约');
      expect(tester.widget<FilledButton>(cast).onPressed, isNull);
      expect(find.textContaining('反应已用'), findsWidgets);
      expect((await journey.character())['revision'], spent['revision']);
      expect(await journey.casts('shield'), hasLength(1));
      await journey.tap(close);

      Future<void> openTurns() async {
        await journey.tap(find.widgetWithText(OutlinedButton, '状态'));
        await journey.tap(find.text('旧版回合追踪'));
      }

      await openTurns();
      await journey.tap(find.text('下一回合'));
      await journey.waitFor(find.textContaining('· 其他生物'));
      await journey.tap(close);
      await journey.tap(openShield);
      expect(tester.widget<FilledButton>(cast).onPressed, isNull);
      expect((await journey.character())['pact_slots_used'], 0);
      await journey.tap(close);

      await openTurns();
      await journey.tap(find.text('我的回合开始'));
      await journey.waitFor(find.textContaining('· 我的回合'));
      await journey.tap(close);
      await journey.tap(openShield);
      expect(tester.widget<FilledButton>(cast).onPressed, isNotNull);
      await journey.castTwice();
      final after = await journey.character();
      expect(jsonList(after['spell_slots_used_json']), [1, 0]);
      expect(after['pact_slots_used'], 1);
      expect(await journey.casts('shield'), hasLength(2));

      await journey.tap(close);
      await journey.tap(find.text('切至线下结算'));
      await journey.waitFor(
        find.byKey(const ValueKey('combat-tracked-notice')),
        absent: true,
      );
      await journey.restart();
      expect((await journey.combat())['turnMode'], 'manual');
      expect(await journey.casts('shield'), hasLength(2));
    }),
    skip: bundledRulesMissing,
  );

  testWidgets(
    'A physical critical on the first Eldritch Blast beam keeps its own damage and log',
    (tester) => LiveCombat.run(tester, (journey) async {
      await journey.open({
        ...shieldActor,
        'name': 'Eldritch Blast regression',
        'proficiency_bonus': 3,
        '_features': [
          {
            'feature_id': 'eldritch-invocation-agonizing-blast',
            'name': '苦痛魔爆',
            'source_type': 'class:warlock',
          },
        ],
        '_spells': [
          {'spell_id': 'eldritch-blast', 'spellcasting_source': 'warlock'},
          {'spell_id': 'hex', 'spellcasting_source': 'warlock'},
        ],
      });
      await journey.searchFor('eldritch blast');
      await journey.tap(find.byKey(const ValueKey('use-spell:eldritch-blast')));
      await journey.castTwice();
      final castId = (await journey.casts('eldritch-blast')).single['id'];
      final firstBeam = find.byKey(const ValueKey('damage-instance-0'));
      final secondBeam = find.byKey(const ValueKey('damage-instance-1'));
      final firstAttack = find.descendant(
        of: firstBeam,
        matching: find.text('掷命中骰'),
      );
      await journey.tap(firstAttack);
      final dialog = find.byType(AlertDialog);
      final submit = find.descendant(
        of: dialog,
        matching: find.widgetWithText(FilledButton, '掷命中骰'),
      );
      await journey.tap(find.widgetWithText(SwitchListTile, '录入实体命中骰'));
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      final dieField = find.byWidgetPredicate(
        (widget) =>
            widget is TextField && widget.decoration?.labelText == '第 1 个 d20',
      );
      await tester.enterText(dieField, '21');
      await tester.pump();
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await tester.enterText(dieField, '20');
      await tester.pump();
      final mode = find.widgetWithText(
        DropdownButtonFormField<String>,
        '攻击投掷方式',
      );
      await journey.tap(mode);
      await journey.tap(find.text('优势').hitTestable().last);
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await journey.enter('第 2 个 d20', '16', inWidget: dialog);
      expect(tester.widget<FilledButton>(submit).onPressed, isNotNull);
      await journey.tap(mode);
      await journey.tap(find.text('正常').hitTestable().last);
      expect(find.text('第 2 个 d20'), findsNothing);
      await journey.tap(submit);
      final rollDamage = find.descendant(
        of: firstBeam,
        matching: find.text('掷伤害'),
      );
      await journey.tap(rollDamage, twice: true);
      final damageFinished = find.descendant(
        of: firstBeam,
        matching: find.text('掷伤害'),
      );
      await journey.waitFor(damageFinished, absent: true);
      expect(
        find.descendant(of: secondBeam, matching: find.text('掷命中骰')),
        findsOneWidget,
      );

      final saved = await journey.character();
      final history = records(jsonMap(saved['combat_state_json'])['history']);
      expect(
        history.map((row) => row['kind']),
        unorderedEquals(['attack', 'damage']),
      );
      final attack = history.singleWhere((row) => row['kind'] == 'attack');
      final damage = history.singleWhere((row) => row['kind'] == 'damage');
      expect(attack['manual'], isTrue);
      expect(attack['total'], 27);
      expect(records(attack['rows']).single['dice'], [20]);
      expect(damage['critical'], isTrue);
      expect(attack['target'], '桌上目标');
      expect(damage['target'], attack['target']);
      final damagePart = records(damage['rows']).single;
      final dice = jsonList(damagePart['dice']).cast<int>();
      expect(dice, hasLength(2));
      expect(dice, everyElement(inInclusiveRange(1, 10)));
      expect(damagePart['bonus'], 4);
      expect(damage['total'], dice[0] + dice[1] + 4);
      expect(jsonList(saved['spell_slots_used_json']), [0, 0]);
      expect(saved['pact_slots_used'], 0);

      await journey.restart();
      await journey.openLog();
      final activity = find.byType(NativeCombatActivity);
      expect(
        find.descendant(
          of: activity,
          matching: find.text('${damage['total']}'),
        ),
        findsOneWidget,
      );
      await journey.tap(
        find.descendant(
          of: activity,
          matching: find.widgetWithText(ListTile, '魔能爆'),
        ),
      );
      await journey.waitFor(find.text('魔能爆 · 施法结算'));
      final settlement = tester.widget<NativeCastSettlement>(
        find.byType(NativeCastSettlement),
      );
      expect(settlement.cast['id'], castId);
      final beams = records(jsonMap(settlement.cast['rolls'])['instances']);
      expect(jsonMap(beams.first['damage'])['id'], damage['id']);
      expect(beams.last['attack'], isNull);
      expect((await journey.character())['revision'], saved['revision']);
    }),
    skip: bundledRulesMissing,
  );

  testWidgets(
    'Explicit favorites and two damage parts survive reload and preset deletion keeps history',
    (tester) => LiveCombat.run(tester, (journey) async {
      await journey.open({
        'name': 'Preset regression',
        'race_id': 'human',
        'class_id': 'fighter',
        'level': 2,
        'max_hp': 20,
        'current_hp': 20,
        '_classes': [
          {'class_id': 'fighter', 'level': 2},
        ],
        '_inventory': [
          {'equipment_id': 'longsword', 'quantity': 1, 'is_equipped': 1},
        ],
      });
      expect(jsonList((await journey.combat())['favorites']), isEmpty);
      await journey.searchFor('longsword');
      await journey.tap(find.byTooltip('收藏 长剑'));
      await journey.waitFor(find.byTooltip('取消收藏 长剑'));
      expect((await journey.combat())['favorites'], ['weapon:longsword']);

      await journey.tap(find.text('新建预设'));
      final editor = find.byType(AlertDialog);
      await journey.enter('预设名称', '混合伤害验收', inWidget: editor);
      await journey.enter('效果名称', '主伤害', inWidget: editor);
      await journey.enter('骰数', '2', inWidget: editor);
      await journey.enter('固定调整', '3', inWidget: editor);
      await journey.tap(find.text('添加伤害或治疗骰'));
      final extra = find.widgetWithText(ExpansionTile, '2 · 伤害');
      await journey.tap(find.text('2 · 伤害'));
      await journey.enter('骰面', '8', inWidget: extra);
      await journey.tap(
        find.descendant(
          of: extra,
          matching: find.widgetWithText(
            DropdownButtonFormField<String>,
            '伤害或治疗类型',
          ),
        ),
      );
      await journey.tap(find.text('火焰').hitTestable().last);
      await journey.enter('效果名称', '火焰附伤', inWidget: extra);
      await journey.tap(find.text('保存预设'));
      await journey.waitFor(find.text('管理预设'));
      final preset = records((await journey.combat())['presets']).single;
      final presetId = preset['id'];

      await journey.restart();
      final favorites = jsonList((await journey.combat())['favorites']);
      expect(
        favorites,
        unorderedEquals(['weapon:longsword', 'preset:$presetId']),
      );
      await journey.searchFor('混合伤害验收');
      await journey.tap(find.byKey(ValueKey('use-preset:$presetId')));
      await journey.tap(find.text('掷预设效果'));
      await journey.tap(find.text('本次适用重击骰'));
      await journey.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.text('掷骰'),
        ),
      );
      await journey.tap(find.byTooltip('关闭工作区'));
      await journey.openLog();
      final log = find.byType(NativeCombatActivity);
      await journey.waitFor(
        find.descendant(of: log, matching: find.text('混合伤害验收')),
      );
      final settled = await journey.character();
      final storedHistory = jsonMap(settled['combat_state_json'])['history'];
      final roll = records(storedHistory).single;
      final parts = records(roll['rows']);
      expect(roll['critical'], isTrue);
      expect(parts, hasLength(2));
      expect(jsonList(parts[0]['dice']), hasLength(4));
      expect(parts[0]['bonus'], 3);
      expect(parts[1]['damageType'], 'fire');
      expect(jsonList(parts[1]['dice']), hasLength(2));

      await journey.tap(find.text('管理预设'));
      await journey.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.text('删除'),
        ),
      );
      await journey.waitFor(find.text('删除预设'));
      await journey.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.text('删除'),
        ),
      );
      await journey.waitFor(find.text('管理预设'), absent: true);
      await journey.restart();
      final persisted = jsonMap(
        (await journey.character())['combat_state_json'],
      );
      expect(persisted['presets'], isEmpty);
      expect(persisted['favorites'], ['weapon:longsword']);
      expect(persisted['history'], storedHistory);
    }),
    skip: bundledRulesMissing,
  );

  for (final (locale, mobile) in const [
    (DesktopLanguage.chinese, false),
    (DesktopLanguage.english, true),
  ]) {
    testWidgets(
      'Second Wind heals once, spends one use and leaves one persistent log entry (${locale.name})',
      (tester) => LiveCombat.run(
        tester,
        (journey) async {
          await journey.open({
            'name': 'Second Wind regression',
            'race_id': 'human',
            'class_id': 'fighter',
            'level': 2,
            'max_hp': 20,
            'current_hp': 5,
            '_classes': [
              {'class_id': 'fighter', 'level': 2},
            ],
            '_features': [
              {
                'feature_id': 'second-wind',
                'name': 'Second Wind',
                'source_type': 'class:fighter',
              },
            ],
          });
          final initial = await journey.character();
          await journey.searchFor(journey.text('回气', 'Second Wind'));
          await journey.tap(
            find.byKey(const ValueKey('use-feature:second-wind')),
          );
          final resolve = find.widgetWithText(
            FilledButton,
            journey.text('回气并治疗', 'Use Second Wind'),
          );
          await journey.tap(resolve, twice: true);
          await journey.waitFor(
            find.text(journey.text('剩余 0 / 1', 'Remaining 0 / 1')),
          );
          expect(tester.widget<FilledButton>(resolve).onPressed, isNull);
          final record = await journey.character();
          final history = records(
            jsonMap(record['combat_state_json'])['history'],
          );
          final receipt = history.single;
          expect(receipt['nameEn'], 'Second Wind');
          expect(receipt['purpose'], 'healing');
          final face =
              jsonList(records(receipt['rows']).single['dice']).single as int;
          expect(face, inInclusiveRange(1, 10));
          expect(record['current_hp'], 5 + face + 2);
          expect(record['revision'], (initial['revision'] as int) + 1);
          final resources = jsonMap(record['feature_resources_json']);
          expect(jsonMap(resources['rule:fighter:second-wind'])['used'], 1);

          await journey.restart();
          await journey.openLog();
          expect(
            find.descendant(
              of: find.byType(NativeCombatActivity),
              matching: find.textContaining(
                journey.text('恢复 ${face + 2} 点生命', 'Restored ${face + 2} HP'),
              ),
            ),
            findsOneWidget,
          );
          expect((await journey.character())['revision'], record['revision']);
        },
        mobile: mobile,
        language: locale,
      ),
      skip: bundledRulesMissing,
    );
  }

  testWidgets(
    'Flexible Casting creates, spends and expires a separate spell slot',
    (tester) => LiveCombat.run(
      tester,
      (journey) async {
        await journey.open({
          'name': 'Flexible Casting regression',
          'race_id': 'human',
          'class_id': 'sorcerer',
          'level': 7,
          'max_hp': 40,
          'current_hp': 40,
          'ability_scores_json':
              '{"str":10,"dex":14,"con":14,"int":10,"wis":10,"cha":18}',
          '_classes': [
            {'class_id': 'sorcerer', 'level': 7, 'spellcasting_ability': 'cha'},
          ],
          '_features': [
            for (final feature in [
              'font-of-magic',
              'flexible-casting-creating-spell-slots',
              'flexible-casting-converting-spell-slot',
            ])
              {'feature_id': feature, 'name': feature},
          ],
          '_spells': [
            {'spell_id': 'shield', 'spellcasting_source': 'sorcerer'},
          ],
        });
        const slotId = 'created:5';
        Json? createdSlot(Json view) => records(
          view['resources'],
        ).where((slot) => slot['id'] == slotId).firstOrNull;
        int pointsUsed(Json character) =>
            jsonMap(
                  jsonMap(
                    character['feature_resources_json'],
                  )['rule:sorcerer:font-of-magic'],
                )['used']
                as int;
        final before = await journey.character();
        expect(createdSlot(await journey.combat()), isNull);
        await journey.searchFor('Create spell slot');
        await journey.tap(
          find.byKey(
            const ValueKey('use-feature:flexible-casting-creating-spell-slots'),
          ),
        );
        final dialog = find.byType(AlertDialog);
        final create = find.widgetWithText(FilledButton, 'Create spell slot');
        await journey.tap(
          find.widgetWithText(OutlinedButton, 'Create spell slot'),
        );
        await journey.tap(
          find.descendant(
            of: dialog,
            matching: find.byType(DropdownButtonFormField<int>),
          ),
        );
        await journey.tap(
          find.text('Level 5 · 7 sorcery points').hitTestable().last,
        );
        await journey.tap(find.text('My bonus action is available'));
        await journey.tap(find.descendant(of: dialog, matching: create));
        await journey.waitFor(find.text('Sorcery points 0 / 7'));
        final created = await journey.character();
        expect(created['revision'], (before['revision'] as int) + 1);
        expect(pointsUsed(created), 7);
        expect(createdSlot(await journey.combat())?['remaining'], 1);

        await journey.tap(find.byTooltip('Close workspace'));
        await journey.searchFor('shield');
        await journey.tap(openShield);
        await journey.chooseSlot('Created');
        final cast = find.descendant(
          of: find.byType(NativeCombatWorkspace),
          matching: find.widgetWithText(FilledButton, 'Cast'),
        );
        await journey.tap(cast, twice: true);
        await journey.waitFor(find.byType(NativeCastSettlement));
        final spent = await journey.character();
        expect(spent['revision'], (created['revision'] as int) + 1);
        expect(jsonList(spent['spell_slots_used_json']), everyElement(0));
        expect(createdSlot(await journey.combat())?['remaining'], 0);
        expect((await journey.casts('shield')).single['pool'], 'created');
        await journey.restart();
        await journey.openLog();
        expect(find.textContaining('created one level 5 slot'), findsOneWidget);
        final shield = find.descendant(
          of: find.byType(NativeCombatActivity),
          matching: find.widgetWithText(ListTile, 'Shield'),
        );
        expect(shield, findsOneWidget);
        await journey.tap(find.byTooltip('Close workspace'));
        await journey.tap(find.byKey(const ValueKey('mobile-health')));
        await journey.tap(find.text('Short / Long Rest'));
        final restoredRevision = (spent['revision'] as int) + 1;
        await journey.tap(find.widgetWithText(FilledButton, 'Long rest'));
        await journey.waitFor(find.text('Long rest completed'));
        await journey.waitFor(
          find.byWidgetPredicate(
            (widget) =>
                widget is NativeRest &&
                !widget.busy &&
                widget.plan['revision'] == restoredRevision,
          ),
          description: 'refreshed rest projection',
        );
        final rested = await journey.character();
        expect(rested['revision'], restoredRevision);
        expect(pointsUsed(rested), 0);
        final state = jsonMap(
          jsonMap(rested['combat_state_json'])['classState'],
        );
        expect(
          records(jsonMap(state['sorcerer'])['createdSlots']),
          everyElement(containsPair('total', 0)),
        );
        expect(records(state['spellCasts']).single['pool'], 'created');
      },
      mobile: true,
      language: DesktopLanguage.english,
    ),
    skip: bundledRulesMissing,
  );

  testWidgets(
    'Incoming damage raises a concentration save and resolving failure keeps the original receipt',
    (tester) => LiveCombat.run(tester, (journey) async {
      await journey.open(
        {
          ...shieldActor,
          'name': 'Concentration regression',
          'max_hp': 100,
          'current_hp': 100,
          '_spells': [
            {'spell_id': 'hex', 'spellcasting_source': 'warlock'},
          ],
        },
        setup: const [
          ('cast-spell', {...hexOnGuard, 'pool': 'pact'}),
        ],
      );
      final before = await journey.character();
      final amount = find.byKey(const ValueKey('hp-amount'));
      await tester.enterText(amount, '60');
      await tester.pump();
      await journey.tap(find.byKey(const ValueKey('take-damage')));
      final pending = find.byKey(const ValueKey('pending-concentration-badge'));
      await journey.tap(pending);
      final damage = await journey.character();
      expect(damage['current_hp'], 40);
      expect(damage['revision'], (before['revision'] as int) + 1);
      expect(find.textContaining('实际伤害 60 · DC 30'), findsWidgets);

      await journey.tap(find.text('掷专注豁免'));
      await journey.tap(find.widgetWithText(SwitchListTile, '录入实体专注豁免骰'));
      await journey.enter('第 1 个 d20', '5', inWidget: find.byType(AlertDialog));
      await journey.tap(find.text('投掷专注豁免'));
      await journey.waitFor(find.textContaining('失败，等待修正或结束专注'));
      final checked = await journey.character();
      final checkedState = jsonMap(checked['combat_state_json']);
      final pendingCheck = records(
        jsonMap(checkedState['classState'])['concentrationChecks'],
      ).single;
      expect(checkedState['concentration'], 'hex');
      expect(pendingCheck['status'], 'decision');
      final result = jsonMap(pendingCheck['result']);
      expect(result['dice'], [5]);
      expect(result['manual'], isTrue);
      expect(result['total'], 7);
      expect(checked['pact_slots_used'], 1);

      await journey.tap(find.text('结束专注及关联效果'));
      await journey.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.text('确认'),
        ),
      );
      await journey.waitFor(pending, absent: true);
      final resolved = await journey.character();
      final state = jsonMap(resolved['combat_state_json']);
      final classState = jsonMap(state['classState']);
      expect(state['concentration'], '');
      expect(jsonMap(classState['targetMark'])['state'], 'ended');
      expect(
        records(classState['concentrationChecks']).single['status'],
        'failed',
      );
      expect(resolved['pact_slots_used'], 1);
      final saves = records(
        state['history'],
      ).where((row) => row['purpose'] == 'save');
      expect(saves.single['id'], result['id']);

      await journey.restart();
      await journey.openLog();
      await journey.tap(find.widgetWithText(ChoiceChip, '豁免'));
      expect(
        find.descendant(
          of: find.byType(NativeCombatActivity),
          matching: find.widgetWithText(ListTile, '7'),
        ),
        findsOneWidget,
      );
      expect((await journey.character())['revision'], resolved['revision']);
    }),
    skip: bundledRulesMissing,
  );

  testWidgets(
    'Mobile long rest clears a pending concentration save and restores resources exactly once',
    (tester) => LiveCombat.run(tester, (journey) async {
      await journey.open(
        {
          'name': 'Mobile long rest regression',
          'race_id': 'human',
          'level': 4,
          'max_hp': 25,
          'current_hp': 7,
          'temp_hp': 3,
          '_spells': [
            {'spell_id': 'hex', 'spellcasting_source': 'warlock'},
          ],
          '_classes': [
            {'class_id': 'sorcerer', 'level': 2},
            {'class_id': 'warlock', 'level': 2},
          ],
          'hit_dice_used': 3,
          'hit_dice_pools_json':
              '{"sorcerer":{"die":6,"total":2,"used":1},'
              '"warlock":{"die":8,"total":2,"used":2}}',
          'spell_slots_total_json': '[3]',
          'spell_slots_used_json': '[2]',
          'pact_slots_used': 2,
          'feature_resources_json':
              '{"custom:daily":{"name":"Daily use","max":3,"used":2,"reset":"long"}}',
        },
        setup: const [
          ('cast-spell', {...hexOnGuard, 'pool': 'regular'}),
          ('receive-damage', {'amount': 1}),
        ],
      );
      final before = await journey.character();
      final beforeState = jsonMap(before['combat_state_json']);
      expect(beforeState['concentration'], 'hex');
      expect(
        records(
          jsonMap(beforeState['classState'])['concentrationChecks'],
        ).single['status'],
        'unrolled',
      );
      expect(
        find.byKey(const ValueKey('pending-concentration-badge')),
        findsOneWidget,
      );

      final health = find.byKey(const ValueKey('mobile-health'));
      await journey.tap(health);
      await journey.tap(find.text('短休 / 长休'));
      await journey.tap(find.widgetWithText(FilledButton, '长休'), twice: true);
      await journey.waitFor(find.text('长休已完成'));
      final after = await journey.character();
      final state = jsonMap(after['combat_state_json']);
      expect(after['revision'], (before['revision'] as int) + 1);
      expect(after['current_hp'], 25);
      expect(after['temp_hp'], 0);
      expect(after['hit_dice_used'], 1);
      final pools = jsonMap(after['hit_dice_pools_json']).values.map(jsonMap);
      expect(
        pools.fold<int>(0, (used, pool) => used + (pool['used'] as int)),
        1,
      );
      expect(jsonList(after['spell_slots_used_json']), everyElement(0));
      expect(after['pact_slots_used'], 0);
      expect(
        jsonMap(
          jsonMap(after['feature_resources_json'])['custom:daily'],
        )['used'],
        0,
      );
      expect(state['concentration'], '');
      expect(
        records(
          jsonMap(state['classState'])['concentrationChecks'],
        ).single['status'],
        'cancelled',
      );

      await journey.restart();
      expect(find.textContaining('HP 25/25'), findsOneWidget);
      expect(
        find.byKey(const ValueKey('pending-concentration-badge')),
        findsNothing,
      );
      await journey.tap(health);
      await journey.tap(find.text('短休 / 长休'));
      await journey.tap(find.text('生命骰与休息选项'));
      await journey.tap(find.text('调整生命骰恢复'));
      await journey.waitFor(find.text('长休恢复预览'));
      expect((await journey.character())['revision'], after['revision']);
    }, mobile: true),
    skip: bundledRulesMissing,
  );
}
