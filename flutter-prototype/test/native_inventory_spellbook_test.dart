import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_app.dart';
import '../lib/native_combat_actions.dart';
import '../lib/native_combat_workspace.dart';
import '../lib/native_features.dart';
import '../lib/native_inventory.dart';
import '../lib/native_inventory_item.dart';
import '../lib/native_spell_preparation.dart';
import '../lib/native_spellbook.dart';
import '../lib/native_ui.dart';
import '../lib/rules_client.dart';
import '../lib/theme.dart';
import 'native_sorcerer_learning_test.dart' show pick;

void main() {
  final file = Platform.environment['DND_FLUTTER_INVENTORY_FIXTURE'];
  if (file == null) {
    test(
      'inventory and spellbook desktop fixture',
      () {},
      skip: 'generate desktop-inventory-spellbook.test.ts fixture first',
    );
    return;
  }
  final fixture = jsonMap(File(file).readAsStringSync());

  testWidgets(
    'V4 home resumes a character and spell cards open their class workflow',
    (tester) async {
      final worker = _InventoryWorker({
        ...fixture,
        'spellbook': fixture['withPreset'],
      });
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(1420, 1040);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.runAsync(() async {
        await tester.pumpWidget(NativeV4App(engine: Future.value(worker)));
        await rootBundle.loadString('assets/catalog.json');
        await tester.pump();
      });
      await tester.pumpAndSettle();
      expect(find.text('跑团角色卡'), findsOneWidget);
      expect(find.text('快速回到跑团桌面'), findsOneWidget);
      await _tap(tester, find.text('角色档案'));
      expect(
        tester
            .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, '档案'))
            .selected,
        isTrue,
      );
      await _tap(tester, find.widgetWithText(ChoiceChip, '法术'));

      Finder card(String spell) => find
          .ancestor(
            of: find.byKey(ValueKey('spellbook-title-$spell')),
            matching: find.byType(V4Panel),
          )
          .first;
      Finder inCard(String spell, String label) =>
          find.descendant(of: card(spell), matching: find.text(label));
      final missile = card('magic-missile');
      expect(
        find.descendant(of: missile, matching: find.textContaining('普通法术位')),
        findsOneWidget,
      );
      final missileTitle = find.byKey(
        const ValueKey('spellbook-title-magic-missile'),
      );
      expect(missileTitle, findsOneWidget);
      expect(find.text('飞弹战斗预设'), findsNothing);
      await _tap(tester, missileTitle);
      expect(inCard('magic-missile', '成分'), findsOneWidget);
      await _tap(tester, missileTitle);
      expect(find.text('收藏'), findsNothing);
      expect(find.text('法师准备法术'), findsNothing);
      await _tap(tester, inCard('detect-magic', '调整法师准备'));
      final targeted = find.widgetWithText(CheckboxListTile, '1环 · 侦测魔法');
      expect(targeted, findsOneWidget);
      expect(tester.widget<CheckboxListTile>(targeted).selected, isTrue);
      expect(tester.widget<CheckboxListTile>(targeted).value, true);
      expect(find.byType(AlertDialog), findsNothing);
      expect(worker.actions, isEmpty);
      await _tap(tester, find.byKey(const ValueKey('spellbook-management')));

      final bookSearch = find.descendant(
        of: find.byType(NativeSpellbook),
        matching: find.byType(TextField),
      );
      final prepared = find.byKey(const ValueKey('spellbook-filter-prepared'));
      expect(
        tester.getCenter(bookSearch).dy,
        closeTo(tester.getCenter(prepared).dy, 1),
      );
      await _tap(tester, prepared);
      await tester.enterText(bookSearch, '魔法飞弹');
      await tester.pumpAndSettle();
      await _tap(tester, missileTitle);
      await _tap(tester, inCard('magic-missile', '立即施放'));
      final workspace = find.byType(NativeCombatWorkspace);
      expect(workspace, findsOneWidget);
      expect(
        find.descendant(of: workspace, matching: find.text('魔法飞弹')),
        findsOneWidget,
      );
      expect(
        find.descendant(of: workspace, matching: find.text('施放与配置')),
        findsOneWidget,
      );
      await _tap(
        tester,
        find.descendant(of: workspace, matching: find.byTooltip('关闭工作区')),
      );
      await _tap(
        tester,
        find.byKey(const ValueKey('sorcery-point-uses-toggle')),
      );
      final open = find.widgetWithText(OutlinedButton, '打开对应操作');
      expect(tester.widget<OutlinedButton>(open).onPressed, isNull);
      await pick<String>(tester, '术法点用途', '魔法飞弹');
      expect(find.textContaining('强效、追踪在掷骰记录中使用'), findsOneWidget);
      expect(workspace, findsNothing);
      await _tap(tester, open);
      expect(
        find.descendant(of: workspace, matching: find.text('魔法飞弹')),
        findsOneWidget,
      );
      expect(worker.actions, isEmpty);
      final battleSearch = find.widgetWithText(TextField, '搜索武器、法术、特性或伤害类型');
      final battleFilter = find.byKey(const ValueKey('combat-filter-spell'));
      await tester.enterText(battleSearch, '魔法飞弹');
      await tester.pumpAndSettle();
      await _tap(tester, battleFilter);
      await _tap(tester, find.widgetWithText(ChoiceChip, '法术'));
      expect(workspace, findsNothing);
      expect(tester.widget<TextField>(bookSearch).controller!.text, '魔法飞弹');
      expect(tester.widget<ChoiceChip>(prepared).selected, isTrue);
      expect(inCard('magic-missile', '成分'), findsOneWidget);
      await _tap(tester, find.widgetWithText(ChoiceChip, '战斗'));
      expect(tester.widget<TextField>(battleSearch).controller!.text, '魔法飞弹');
      expect(tester.widget<ChoiceChip>(battleFilter).selected, isTrue);
      expect(
        find.descendant(of: workspace, matching: find.text('魔法飞弹')),
        findsOneWidget,
      );
      final inventoryTab = find.widgetWithText(ChoiceChip, '背包');
      final search = find.widgetWithText(TextField, '搜索背包物品、基础装备或效果');
      await _tap(tester, inventoryTab);
      await tester.enterText(search, '盾');
      await tester.pumpAndSettle();
      await _tap(tester, find.text('展开完整数据与效果'));
      expect(find.text('规则参考价'), findsOneWidget);
      await _tap(tester, find.widgetWithText(ChoiceChip, '档案'));
      expect(search, findsNothing);
      await _tap(tester, inventoryTab);
      expect(tester.widget<TextField>(search).controller!.text, '盾');
      expect(find.text('规则参考价'), findsOneWidget);
      await _tap(tester, find.byTooltip('首页'));
      expect(find.text('上次'), findsOneWidget);
    },
  );

  testWidgets(
    'spellbook selects prepared spells and spends or restores the exact pool',
    (tester) async {
      final view = jsonMap(fixture['spellbook']);
      final book = jsonMap(view['spellbook']);
      final requests = <Json>[];
      await _show(
        tester,
        NativeSpellbook(
          spells: records(book['entries']),
          resources: records(book['resources']),
          busy: false,
          adjust: (slot, spend) =>
              requests.add(spellSlotAdjustment(slot, spend)),
          detail: ruleDetail,
          overview: book,
        ),
      );
      final preparedKey = find.byKey(
        const ValueKey('spellbook-filter-prepared'),
      );
      await _tap(tester, preparedKey);
      expect(find.textContaining('魔法飞弹'), findsWidgets);
      expect(find.textContaining('侦测魔法'), findsNothing);
      await _tap(tester, find.byKey(const ValueKey('spellbook-filter-all')));
      await tester.enterText(find.byType(TextField), 'detect magic');
      await tester.pumpAndSettle();
      expect(find.textContaining('侦测魔法'), findsWidgets);
      expect(find.textContaining('魔法飞弹'), findsNothing);

      await _tap(tester, find.text('法术特性'));
      expect(find.text('契约魔法'), findsOneWidget);
      await _tap(tester, find.text('法术特性'));
      for (final (id, pool) in [
        ('regular:1', 'regular'),
        ('pact', 'pact'),
        ('created:1', 'created'),
      ]) {
        await _tap(tester, find.byKey(ValueKey('spellbook-pip-$id-0')));
        expect(requests.last, {
          'type': 'spendSpellSlot',
          'pool': pool,
          if (pool != 'pact') 'level': 1,
        });
      }
      final exhausted = records(
        book['resources'],
      ).map((slot) => {...slot, 'remaining': 0}).toList();
      await tester.pumpWidget(
        _frame(
          NativeSpellbook(
            spells: records(book['entries']),
            resources: exhausted,
            busy: false,
            adjust: (slot, spend) =>
                requests.add(spellSlotAdjustment(slot, spend)),
            detail: ruleDetail,
            overview: book,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await _tap(tester, find.byKey(const ValueKey('spellbook-pip-pact-0')));
      expect(requests.last, {'type': 'returnSpellSlot', 'pool': 'pact'});
    },
  );

  testWidgets(
    'Polymorph keeps the original spellbook visible and prevents casting',
    (tester) async {
      final worker = _InventoryWorker({
        ...fixture,
        'spellbook': fixture['polymorphed'],
      });
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(960, 900);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.runAsync(() async {
        await tester.pumpWidget(NativeV4App(engine: Future.value(worker)));
        await rootBundle.loadString('assets/catalog.json');
        await tester.pump();
      });
      await tester.pumpAndSettle();
      await _tap(tester, find.text('角色档案'));
      await _tap(tester, find.widgetWithText(ChoiceChip, '法术'));
      expect(find.text('法术 (5)'), findsOneWidget);
      expect(find.textContaining('变形期间可以查阅本体法术'), findsOneWidget);
      final original = jsonMap(jsonMap(fixture['polymorphed'])['spellbook']);
      final book = tester.widget<NativeSpellbook>(find.byType(NativeSpellbook));
      expect(records(original['stats']), isNotEmpty);
      expect(records(book.overview['stats']), isEmpty);
      final cast = find.byKey(const ValueKey('spellbook-use-magic-missile'));
      final pip = find.byKey(const ValueKey('spellbook-pip-pact-0'));
      expect(tester.widget<FilledButton>(cast).onPressed, isNull);
      expect(tester.widget<IconButton>(pip).onPressed, isNotNull);
      await _tap(
        tester,
        find.byKey(const ValueKey('spellbook-title-magic-missile')),
      );
      expect(find.text('成分'), findsOneWidget);
      expect(worker.actions, isEmpty);
    },
  );

  testWidgets(
    'unavailable artificer cantrips are still readable from the spellbook',
    (tester) async {
      final book = jsonMap(jsonMap(fixture['review'])['spellbook']);
      await _show(
        tester,
        NativeSpellbook(
          spells: records(book['entries']),
          resources: records(book['resources']),
          busy: false,
          adjust: (_, _) {},
          openCasting: (_) => fail('An unlearned cantrip was cast'),
          detail: ruleDetail,
        ),
      );
      expect(find.text('法术 (3)'), findsOneWidget);
      expect(find.text('未掌握'), findsNWidgets(3));
      expect(
        find.byKey(const ValueKey('spellbook-use-fire-bolt')),
        findsNothing,
      );
      await _tap(
        tester,
        find.byKey(const ValueKey('spellbook-title-fire-bolt')),
      );
      expect(find.text('成分'), findsOneWidget);
    },
  );

  testWidgets('combat cards only expose the web quick-cast slot choices', (
    tester,
  ) async {
    final view = jsonMap(fixture['bareSpellbook']);
    final opened = <String>[];
    await _show(
      tester,
      NativeCombatActions(
        view: view,
        selected: null,
        slots: const {},
        setSlot: (_, _) {},
        inspect: (_) {},
        use: (row) => opened.add(row['spellId'] as String),
        favorite: (_) {},
        busy: false,
      ),
    );
    await _tap(tester, find.byKey(const ValueKey('combat-filter-spell')));

    final spells = records(view['spells']);
    String action(String spell) =>
        spells.singleWhere((row) => row['spellId'] == spell)['id'] as String;
    Finder slots(String id) => find.descendant(
      of: find.byKey(ValueKey('combat-card-$id')),
      matching: find.byType(DropdownButtonFormField<String>),
    );
    expect(slots(action('arms-of-hadar')), findsOneWidget);
    final hex = action('hex');
    expect(slots(hex), findsNothing);
    await _tap(tester, find.byKey(ValueKey('use-$hex')));
    expect(opened, ['hex']);
  });

  for (final source in ['wizard', 'artificer']) {
    testWidgets('inline $source preparation requires its rule confirmation', (
      tester,
    ) async {
      final plans = jsonMap(fixture['preparation']);
      final artificer = source == 'artificer';
      final requests = <(String, Json)>[];
      final titleKey = GlobalKey();
      await _show(
        tester,
        StatefulBuilder(
          builder: (context, update) => NativeSpellPreparation(
            source: source,
            plan: jsonMap(
              plans[requests.isEmpty ? '${source}Open' : '${source}Closed'],
            ),
            titleKey: titleKey,
            busy: false,
            focusItems: artificer ? records(plans['focusItems']) : [],
            spellNames: const {},
            shortcut: (
              source: source,
              spell: artificer ? 'cure-wounds' : 'detect-magic',
              sequence: 1,
            ),
            command: (type, fields) async {
              update(() => requests.add((type, fields)));
              return true;
            },
          ),
        ),
      );
      final save = find.widgetWithText(FilledButton, '保存准备清单');
      final confirmation = find.byKey(ValueKey('prepare-$source-confirmation'));
      expect(tester.widget<FilledButton>(save).onPressed, isNull);
      if (artificer) {
        expect(tester.widget<CheckboxListTile>(confirmation).onChanged, isNull);
        final focus = records(plans['focusItems']).single;
        await pick<String>(tester, '用于准备的法器', ruleName(focus));
      }
      await _tap(tester, confirmation);
      expect(tester.widget<FilledButton>(save).onPressed, isNotNull);
      await _tap(tester, save);
      final (type, fields) = requests.single;
      expect(type, 'prepare-$source-spells');
      expect(
        fields['spells'],
        contains(artificer ? 'cure-wounds' : 'detect-magic'),
      );
      expect(fields[artificer ? 'tinkered' : 'studied'], true);
      expect(fields['expectedRest'], jsonMap(plans['${source}Open'])['rests']);
      if (artificer) {
        expect(
          jsonMap(fields['focus'])['itemKey'],
          records(plans['focusItems']).single['itemKey'],
        );
        expect(jsonMap(fields['focus'])['held'], true);
        expect(find.textContaining('上次准备 · 1 分钟'), findsOneWidget);
      }
      expect(tester.widget<FilledButton>(save).onPressed, isNull);
      expect(tester.widget<CheckboxListTile>(confirmation).onChanged, isNull);
    });
  }

  testWidgets('V4 feature cards filter sources and render rule tables', (
    tester,
  ) async {
    final worker = _InventoryWorker(fixture);
    await _show(
      tester,
      NativeFeatures(character: worker.character, engine: worker),
    );
    await _tap(tester, find.byKey(const ValueKey('feature-source-class')));
    expect(find.text('授予法术表'), findsOneWidget);
    final feature = records(
      fixture['features'],
    ).firstWhere((row) => row['name'] == '授予法术表');
    final stripe = tester.widget<ColoredBox>(
      find.byKey(ValueKey('feature-source-accent-${feature['id']}')),
    );
    expect(stripe.color, brass);
    await _tap(tester, find.text('全部展开'));
    expect(find.byType(Table), findsOneWidget);
    expect(find.text('魔法飞弹'), findsOneWidget);
    expect(find.text('迷踪步'), findsOneWidget);
    await _tap(tester, find.text('全部收起'));
    expect(find.byType(Table), findsNothing);
    await tester.enterText(find.byType(TextField), '术士 迷踪步');
    await tester.pumpAndSettle();
    expect(find.text('授予法术表'), findsOneWidget);
  });

  testWidgets(
    'pending backpack removal finishes after leaving the character sheet',
    (tester) async {
      final worker = _InventoryWorker({
        ...fixture,
        'character': jsonMap(fixture['initial'])['character'],
      });
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(1420, 1040);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.runAsync(() async {
        await tester.pumpWidget(NativeV4App(engine: Future.value(worker)));
        await rootBundle.loadString('assets/catalog.json');
        await tester.pump();
      });
      await tester.pumpAndSettle();
      await _tap(tester, find.text('角色档案'));
      await _tap(tester, find.widgetWithText(ChoiceChip, '背包'));
      final shield = records(
        worker.character['inventory'],
      ).firstWhere((row) => row['equipment_id'] == 'shield');
      final card = find.byKey(ValueKey('inventory-card-${shield['id']}'));
      await _tap(tester, find.descendant(of: card, matching: find.text('移除')));
      expect(find.text('撤销'), findsOneWidget);
      expect(worker.actions, isEmpty);
      await _tap(tester, find.byTooltip('返回角色列表'));
      await tester.pump(const Duration(seconds: 6));
      await tester.pumpAndSettle();
      expect(worker.removalActor, worker.character['id']);
      expect(worker.actions.single, {
        'type': 'removeInventory',
        'itemId': shield['id'],
      });
    },
  );

  testWidgets(
    'coins convert to change, shield preview opens, and staged removal can be undone',
    (tester) async {
      final worker = _InventoryWorker(fixture);
      final correctionResponse = Completer<bool>();
      await _show(
        tester,
        StatefulBuilder(
          builder: (context, update) => NativeInventory(
            character: worker.character,
            engine: worker,
            busy: false,
            action: (action) async {
              worker.actions.add(action);
              if (action['type'] == 'setCurrency') {
                return correctionResponse.future;
              }
              update(
                () => worker.stage = switch (action['type']) {
                  'adjustCurrency' => 'spent',
                  'updateInventory' => 'equipped',
                  _ => worker.stage,
                },
              );
              return true;
            },
            command: (_, _) async => false,
          ),
        ),
      );
      expect(find.text('8.5 / 120 lb'), findsOneWidget);
      expect(
        find.byKey(const ValueKey('inventory-weight-meter')),
        findsOneWidget,
      );
      final shield = find.byKey(
        ValueKey(
          'inventory-card-${records(worker.character['inventory']).firstWhere((row) => row['equipment_id'] == 'shield')['id']}',
        ),
      );
      Finder shieldButton(String label) =>
          find.descendant(of: shield, matching: find.text(label));
      expect(shieldButton('提供 AC +2'), findsOneWidget);
      expect(shieldButton('未装备，当前不计入角色 AC。'), findsOneWidget);
      expect(shieldButton('规则参考价'), findsNothing);
      await _tap(tester, shieldButton('展开完整数据与效果'));
      expect(shieldButton('规则参考价'), findsOneWidget);
      await _tap(tester, shieldButton('收起完整数据与效果'));
      expect(shieldButton('规则参考价'), findsNothing);
      final goldCoin = find.byKey(const ValueKey('wallet-coin-gold'));
      final silverCoin = find.byKey(const ValueKey('wallet-coin-silver'));
      expect(
        tester.getTopRight(goldCoin).dx,
        lessThan(tester.getTopLeft(silverCoin).dx),
      );
      await _tap(tester, find.text('记录大额收支'));
      await pick<String>(tester, '收支方向', '花费');
      await tester.enterText(_input('银币'), '1');
      await tester.pumpAndSettle();
      await tester.enterText(_input('铜币'), '2');
      await tester.pumpAndSettle();
      await _tap(tester, find.text('记账'));
      expect(worker.actions.single, {
        'type': 'adjustCurrency',
        'direction': 'expense',
        'gold': 0,
        'silver': 1,
        'copper': 2,
      });
      expect(worker.character['silver'], 8);
      expect(find.text('货币收支已记录'), findsOneWidget);
      await _tap(tester, find.text('记录大额收支'));

      await _tap(tester, find.text('直接校正总额'));
      final silver = _input('银币');
      expect(_value(tester, silver), '8');
      await tester.enterText(silver, '9');
      await tester.pumpAndSettle();
      await _tap(tester, find.text('保存货币'));
      expect(worker.actions.last, {
        'type': 'setCurrency',
        'gold': worker.character['gold'],
        'silver': 9,
        'copper': worker.character['copper'],
      });
      expect(tester.widget<TextField>(silver).enabled, isFalse);
      correctionResponse.complete(false);
      await tester.pumpAndSettle();
      expect(tester.widget<TextField>(silver).enabled, isTrue);
      expect(_value(tester, silver), '9');
      await _tap(tester, find.text('直接校正总额'));

      await _tap(tester, shieldButton('装备'));
      expect(shieldButton('已装备，按基础装备参与自动 AC 计算。'), findsOneWidget);
      await _tap(tester, shieldButton('修改物品'));
      expect(
        find.descendant(
          of: shield,
          matching: find.byType(NativeInventoryItemEditor),
        ),
        findsOneWidget,
      );
      expect(find.byType(AlertDialog), findsNothing);
      await tester.enterText(_input('额外 AC（高于基础装备）'), '1');
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pumpAndSettle();
      expect(worker.lastPreview, endsWith('equipmentId=enhanced%3Ashield%3A1'));
      expect(find.textContaining('保存后角色 AC'), findsOneWidget);
      await _tap(tester, find.text('取消'));

      await _tap(tester, shieldButton('移除'));
      expect(find.text('盾牌 ×1'), findsNothing);
      await _tap(tester, find.text('撤销'));
      await tester.pump(const Duration(seconds: 6));
      expect(find.text('盾牌 ×1'), findsOneWidget);
      expect(
        worker.actions.where((row) => row['type'] == 'removeInventory'),
        isEmpty,
      );
    },
  );

  testWidgets(
    'V4 add draft survives hide and catalog retry but Cancel clears it',
    (tester) async {
      final worker = _InventoryWorker(fixture)..catalogFailures = 1;
      await _show(
        tester,
        NativeInventory(
          character: worker.character,
          engine: worker,
          busy: false,
          action: (action) async {
            worker.actions.add(action);
            return true;
          },
          command: (_, _) async => false,
        ),
      );
      final name = _input('名称（可使用装备库名称）');
      final quantity = _input('数量');
      final notes = _input('特殊效果 / DM 说明');
      final charges = _input('最大充能（留空不追踪）');
      final advanced = find.text('装备来源与高级设置');
      final addButton = find.widgetWithText(FilledButton, '添加物品');
      await _tap(tester, addButton);
      expect(notes, findsNothing);
      await tester.enterText(name, '备用护符');
      await tester.enterText(quantity, '3');
      await _tap(tester, advanced);
      final retry = find.text('重试加载装备库');
      expect(retry, findsOneWidget);
      await tester.enterText(notes, '合上再继续修改');
      await _tap(tester, retry);
      expect(retry, findsNothing);
      expect(_value(tester, name), '备用护符');
      expect(_value(tester, notes), '合上再继续修改');
      final catalogSearch = _input('检索装备（支持 +1 / +2 / +3）');
      expect(catalogSearch, findsNothing);
      await pick<String>(tester, '录入方式', '从装备库选择');
      await tester.enterText(catalogSearch, '盾牌 +1');
      await tester.pumpAndSettle();
      final enhancedShield = records(
        fixture['catalog'],
      ).firstWhere((row) => row['id'] == 'enhanced:shield:1');
      await pick<String>(
        tester,
        '选择规则装备',
        '${ruleName(enhancedShield)} · ${enhancedShield['weight']} lb',
      );
      await pick<String>(tester, '录入方式', 'DM / 自定义物品');
      expect(catalogSearch, findsNothing);
      final base = find.widgetWithText(
        DropdownButtonFormField<String>,
        '基础装备（可选）',
      );
      expect(
        tester.widget<DropdownButtonFormField<String>>(base).initialValue,
        'shield',
      );
      expect(_value(tester, _input('额外 AC（高于基础装备）')), '1');
      await pick<String>(tester, '录入方式', '从装备库选择');
      expect(_value(tester, catalogSearch), '');
      await _tap(tester, find.text('魔法属性、同调与充能'));
      await tester.ensureVisible(charges);
      await tester.enterText(charges, '4');

      await _tap(tester, find.text('收起添加'));
      expect(name, findsNothing);
      expect(notes, findsNothing);
      expect(worker.actions, isEmpty);
      await _tap(tester, addButton);
      expect(_value(tester, name), '备用护符');
      expect(_value(tester, quantity), '3');
      expect(_value(tester, notes), '合上再继续修改');
      expect(_value(tester, charges), '4');

      await _tap(tester, find.text('取消'));
      await _tap(tester, addButton);
      expect(_value(tester, name), '');
      expect(_value(tester, quantity), '1');
      expect(notes, findsNothing);
      expect(charges, findsNothing);
      expect(worker.actions, isEmpty);
    },
  );

  testWidgets(
    'filtering and Undo preserve an item draft without leaving empty columns',
    (tester) async {
      final worker = _InventoryWorker(fixture)..stalePreview = true;
      await _show(
        tester,
        NativeInventory(
          character: worker.character,
          engine: worker,
          busy: false,
          action: (action) async {
            worker.actions.add(action);
            return false;
          },
          command: (_, _) async => false,
        ),
      );
      final inventory = records(worker.character['inventory']);
      final shield = find.byKey(
        ValueKey('inventory-card-${inventory.first['id']}'),
      );
      final charm = find.byKey(
        ValueKey('inventory-card-${inventory.last['id']}'),
      );
      Finder inShield(Finder finder) =>
          find.descendant(of: shield, matching: finder);
      final name = inShield(_input('名称（可使用装备库名称）'));
      final bonus = inShield(_input('额外 AC（高于基础装备）'));
      final search = _input('搜索背包物品、基础装备或效果');
      final firstColumn = tester.getTopLeft(shield).dx;
      expect(tester.getTopLeft(charm).dx, greaterThan(firstColumn));
      await _tap(tester, inShield(find.text('修改物品')));
      await tester.enterText(name, '尚未保存的盾');
      await tester.enterText(bonus, '2');
      await tester.pumpAndSettle();
      expect(inShield(find.text('当前装备预览不可用。')), findsOneWidget);

      await tester.enterText(search, '星辉');
      await tester.pumpAndSettle();
      expect(shield, findsNothing);
      expect(tester.getTopLeft(charm).dx, closeTo(firstColumn, 1));
      await tester.enterText(search, 'xyz-no-matching-item');
      await tester.pumpAndSettle();
      expect(shield, findsNothing);
      expect(charm, findsNothing);
      expect(find.text('没有匹配的物品。'), findsOneWidget);
      await tester.enterText(search, '');
      await tester.pumpAndSettle();
      expect(_value(tester, name), '尚未保存的盾');
      expect(_value(tester, bonus), '2');

      await _tap(tester, inShield(find.text('移除')));
      expect(shield, findsNothing);
      await _tap(tester, find.text('撤销'));
      await tester.pump(const Duration(seconds: 6));
      expect(_value(tester, name), '尚未保存的盾');
      expect(_value(tester, bonus), '2');
      expect(worker.actions, isEmpty);

      await _tap(tester, inShield(find.text('移除')));
      await _tap(tester, find.text('立即移除'));
      expect(worker.actions.single, {
        'type': 'removeInventory',
        'itemId': inventory.first['id'],
      });
      expect(_value(tester, name), '尚未保存的盾');
      await _tap(tester, inShield(find.text('取消')));
      await _tap(tester, inShield(find.text('修改物品')));
      expect(_value(tester, name), '');
      expect(_value(tester, bonus), '0');
    },
  );

  testWidgets(
    'DM item editor saves explicit calculation fields and charge details',
    (tester) async {
      final worker = _InventoryWorker(fixture);
      await _show(
        tester,
        NativeInventory(
          character: worker.character,
          engine: worker,
          busy: false,
          action: (action) async {
            worker.actions.add(action);
            return true;
          },
          command: (_, _) async => false,
        ),
      );
      await _tap(tester, find.text('添加物品'));
      expect(find.byType(NativeInventoryItemEditor), findsOneWidget);
      expect(find.byType(AlertDialog), findsNothing);
      await tester.enterText(_input('名称（可使用装备库名称）'), '星光护符');
      await tester.enterText(_input('数量'), '2');
      await _tap(tester, find.text('装备来源与高级设置'));
      await tester.enterText(_input('单件重量 lb（可留空）'), '1.25');
      await tester.enterText(_input('特殊效果 / DM 说明'), '持用时发光');
      await tester.enterText(_input('法术豁免 DC 加值'), '2');
      await _tap(tester, find.text('魔法属性、同调与充能'));
      await _tap(tester, find.text('魔法物品'));
      await _tap(tester, find.text('需要同调'));
      await _tap(tester, find.text('已完成同调'));
      await tester.ensureVisible(_input('最大充能（留空不追踪）'));
      await tester.enterText(_input('最大充能（留空不追踪）'), '3');
      await tester.pumpAndSettle();
      await tester.ensureVisible(_input('剩余充能'));
      await tester.enterText(_input('剩余充能'), '2');
      await tester.ensureVisible(_input('充能恢复规则'));
      await tester.enterText(_input('充能恢复规则'), '黎明恢复');
      await _tap(tester, find.text('添加到背包'));
      expect(find.byType(NativeInventoryItemEditor), findsNothing);
      expect(find.text('星光护符 · 物品已保存'), findsOneWidget);
      expect(worker.actions.single, {
        'type': 'addInventory',
        'customName': '星光护符',
        'customWeight': 1.25,
        'quantity': 2,
        'notes': '持用时发光',
        'itemDetails': {
          'magical': true,
          'requiresAttunement': true,
          'attuned': true,
          'spellSaveDcBonus': 2,
          'charges': {'max': 3, 'current': 2, 'recharge': '黎明恢复'},
        },
      });
    },
  );
}

Widget _frame(Widget child) => MaterialApp(
  theme: v4Theme(),
  home: Scaffold(
    body: SingleChildScrollView(
      padding: const EdgeInsets.all(12),
      child: child,
    ),
  ),
);

Future<void> _show(WidgetTester tester, Widget child) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = const Size(1350, 1050);
  addTearDown(tester.view.resetDevicePixelRatio);
  addTearDown(tester.view.resetPhysicalSize);
  await tester.pumpWidget(_frame(child));
  await tester.pumpAndSettle();
}

Finder _input(String label) => find.byWidgetPredicate(
  (widget) => widget is TextField && widget.decoration?.labelText == label,
);

String _value(WidgetTester tester, Finder field) => tester
    .widget<EditableText>(
      find.descendant(of: field, matching: find.byType(EditableText)),
    )
    .controller
    .text;

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pump();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

class _InventoryWorker implements RulesClient {
  _InventoryWorker(this.data);

  final Json data;
  final actions = <Json>[];
  String stage = 'initial';
  String? lastPreview;
  int catalogFailures = 0;
  bool stalePreview = false;
  Object? removalActor;
  Json get character => jsonMap(jsonMap(data[stage])['character']);

  @override
  Future<Json> action(Json character, Json input) async {
    if (input['type'] != 'removeInventory')
      throw StateError('${input['type']}');
    removalActor = character['id'];
    actions.add(input);
    return {
      ...this.character,
      'inventory': records(
        this.character['inventory'],
      ).where((item) => item['id'] != input['itemId']).toList(),
    };
  }

  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Object? body,
    int? revision,
    int? buildRevision,
  }) async {
    if (path == '/desktop/inventory/${character['id']}')
      return jsonMap(data[stage])['view'];
    if (path == '/desktop/features/${character['id']}') return data['features'];
    if (path == '/characters?view=status') return data['roster'];
    if (path == '/characters/${character['id']}') return data['character'];
    if (path == '/desktop/combat/${character['id']}') return data['spellbook'];
    if (path == '/equipment?includeMagic=true') {
      if (catalogFailures > 0) {
        catalogFailures--;
        throw StateError('Equipment catalog unavailable');
      }
      return data['catalog'];
    }
    if (path.contains('/preview?')) {
      lastPreview = path;
      return {
        ...jsonMap(data['preview']),
        'revision': integer(character['revision']) + (stalePreview ? 1 : 0),
      };
    }
    throw StateError(path);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
