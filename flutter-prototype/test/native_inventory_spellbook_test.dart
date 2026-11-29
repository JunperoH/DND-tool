import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_app.dart';
import '../lib/native_combat_workspace.dart';
import '../lib/native_features.dart';
import '../lib/native_inventory.dart';
import '../lib/native_inventory_item.dart';
import '../lib/native_spellbook.dart';
import '../lib/native_ui.dart';
import '../lib/rules_client.dart';
import '../lib/theme.dart';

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
      final worker = _InventoryWorker(fixture);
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
      await _tap(tester, find.byTooltip('首页'));
      expect(find.text('快速回到跑团桌面'), findsOneWidget);
      await _tap(tester, find.text('角色档案'));
      expect(
        tester
            .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, '角色档案'))
            .selected,
        isTrue,
      );
      await _tap(tester, find.widgetWithText(ChoiceChip, '法术簿'));

      Finder card(String spell) => find
          .ancestor(of: find.text(spell), matching: find.byType(V4Panel))
          .first;
      Finder inCard(String spell, String label) =>
          find.descendant(of: card(spell), matching: find.text(label));
      await _tap(tester, inCard('侦测魔法', '调整法师准备'));
      final targeted = find.widgetWithText(CheckboxListTile, '1环 · 侦测魔法');
      expect(targeted, findsOneWidget);
      expect(tester.widget<CheckboxListTile>(targeted).selected, isTrue);
      await _tap(tester, find.text('取消'));

      await _tap(tester, inCard('魔法飞弹', '立即施放'));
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
      await _tap(tester, find.byTooltip('首页'));
      expect(find.text('上次'), findsOneWidget);
    },
  );

  testWidgets(
    'spellbook selects prepared spells and spends or restores the exact pool',
    (tester) async {
      final view = jsonMap(fixture['spellbook']);
      final requests = <Json>[];
      await _show(
        tester,
        NativeSpellbook(
          spells: records(view['spells']),
          resources: records(view['resources']),
          busy: false,
          adjust: (slot, spend) =>
              requests.add(spellSlotAdjustment(slot, spend)),
          detail: ruleDetail,
          overview: jsonMap(view['spellbook']),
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

      await _tap(tester, find.text('施法方式'));
      expect(find.text('契约魔法'), findsOneWidget);
      await _tap(tester, find.text('施法方式'));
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
        view['resources'],
      ).map((slot) => {...slot, 'remaining': 0}).toList();
      await tester.pumpWidget(
        _frame(
          NativeSpellbook(
            spells: records(view['spells']),
            resources: exhausted,
            busy: false,
            adjust: (slot, spend) =>
                requests.add(spellSlotAdjustment(slot, spend)),
            detail: ruleDetail,
            overview: jsonMap(view['spellbook']),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await _tap(tester, find.byKey(const ValueKey('spellbook-pip-pact-0')));
      expect(requests.last, {'type': 'returnSpellSlot', 'pool': 'pact'});
    },
  );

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
    'coins convert to change, shield preview opens, and staged removal can be undone',
    (tester) async {
      final worker = _InventoryWorker(fixture);
      await _show(
        tester,
        StatefulBuilder(
          builder: (context, update) => NativeInventory(
            character: worker.character,
            engine: worker,
            busy: false,
            action: (action) async {
              worker.actions.add(action);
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
      await _tap(tester, find.text('登记收支'));
      await _tap(tester, find.text('支出'));
      await tester.enterText(_input('银币'), '1');
      await tester.pumpAndSettle();
      await tester.enterText(_input('铜币'), '2');
      await tester.pumpAndSettle();
      await _tap(tester, find.text('应用收支'));
      expect(worker.actions.single, {
        'type': 'adjustCurrency',
        'direction': 'expense',
        'gold': 0,
        'silver': 1,
        'copper': 2,
      });
      expect(worker.character['silver'], 8);
      expect(find.text('收支已登记。'), findsOneWidget);
      await _tap(tester, find.text('登记收支'));

      await _tap(tester, find.text('盾牌 ×1'));
      await _tap(tester, find.text('装备'));
      await _tap(tester, find.text('修改物品'));
      await tester.enterText(_input('额外 AC（高于基础装备）'), '1');
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pumpAndSettle();
      expect(worker.lastPreview, endsWith('equipmentId=enhanced%3Ashield%3A1'));
      expect(find.textContaining('保存后角色 AC'), findsOneWidget);
      await _tap(tester, find.text('取消'));

      await _tap(tester, find.text('移除'));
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
    'DM item editor saves explicit calculation fields and charge details',
    (tester) async {
      final actions = <Json>[];
      await _show(
        tester,
        Builder(
          builder: (context) {
            return TextButton(
              onPressed: () => showDialog<void>(
                context: context,
                builder: (_) => NativeInventoryItemEditor(
                  catalog: Future.value(records(fixture['catalog'])),
                  maxSpellDc: 10,
                  action: (action) async {
                    actions.add(action);
                    return true;
                  },
                ),
              ),
              child: const Text('打开背包编辑'),
            );
          },
        ),
      );
      await _tap(tester, find.text('打开背包编辑'));
      await tester.enterText(_input('名称（可使用装备库名称）'), '星光护符');
      await tester.enterText(_input('数量'), '2');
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
      expect(actions.single, {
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

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

class _InventoryWorker implements RulesClient {
  _InventoryWorker(this.data);

  final Json data;
  final actions = <Json>[];
  String stage = 'initial';
  String? lastPreview;
  Json get character => jsonMap(jsonMap(data[stage])['character']);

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
    if (path == '/equipment?includeMagic=true') return data['catalog'];
    if (path.contains('/preview?')) {
      lastPreview = path;
      return data['preview'];
    }
    throw StateError(path);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
