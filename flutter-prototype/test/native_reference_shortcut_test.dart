import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/desktop_preferences.dart';
import '../lib/native_app.dart';
import '../lib/native_combat_actions.dart';
import '../lib/native_saving_throws.dart';
import '../lib/native_wizard.dart';
import '../lib/portrait_file.dart';
import '../lib/profile.dart';
import '../lib/rules_client.dart';
import '../lib/theme.dart';
import 'native_cleric_bard_test.dart' show press;
import 'native_sorcerer_learning_test.dart' show pick;

Future<void> _mountWorkbench(
  WidgetTester tester,
  RulesClient worker, [
  DesktopPreferences? preference,
]) async {
  await tester.runAsync(() async {
    await tester.pumpWidget(
      NativeV4App(engine: Future.value(worker), preferences: preference),
    );
    await rootBundle.loadString('assets/catalog.json');
    await tester.pump();
  });
  await tester.pumpAndSettle();
}

Future<void> _launch(
  WidgetTester tester,
  RulesClient worker, [
  DesktopPreferences? preference,
]) async {
  await _mountWorkbench(tester, worker, preference);
  await tester.tap(find.byKey(const ValueKey('open-roster')));
  await tester.pumpAndSettle();
}

Future<void> _closeLookup(WidgetTester tester, String label) async {
  await tester.tap(find.byTooltip(label));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'Android keeps character destinations and combat tools across window sizes',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(360, 800);
      tester.platformDispatcher.textScaleFactorTestValue = 1.5;
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final worker = _ReferenceWorker(showCombatOverview: true);
      final preference = _MemoryPreference();
      final rolls = ValueNotifier(const DiceBatch([]));
      addTearDown(rolls.dispose);
      await tester.runAsync(() async {
        await tester.pumpWidget(
          NativeV4App(
            engine: Future.value(worker),
            mobile: true,
            preferences: preference,
            dice: rolls,
          ),
        );
        await rootBundle.loadString('assets/catalog.json');
        await tester.pump();
      });
      await tester.pumpAndSettle();

      final bottom = find.byType(NavigationBar);
      final rail = find.byType(NavigationRail);
      final result = find.byKey(const ValueKey('dice-result'));
      rolls.value = const DiceBatch([(sides: 20, value: 17)]);
      await tester.pump();
      expect(result, findsOneWidget);
      await tester.pump(const Duration(milliseconds: 2400));

      await tester.tap(find.byTooltip('显示设置'));
      await tester.pumpAndSettle();
      final diceOption = find.widgetWithText(
        CheckedPopupMenuItem<String>,
        '骰子滚动动画',
      );
      await tester.tap(diceOption);
      await tester.pumpAndSettle();
      expect(preference.diceAnimation, isFalse);
      rolls.value = const DiceBatch([(sides: 20, value: 19)]);
      await tester.pump();
      expect(result, findsOneWidget);
      await tester.pump(const Duration(milliseconds: 2400));

      expect(tester.widget<NavigationBar>(bottom).destinations, hasLength(3));
      await tester.tap(find.descendant(of: bottom, matching: find.text('角色')));
      await tester.pumpAndSettle();
      await press(tester, '打开角色');
      await tester.tap(find.byTooltip('角色管理菜单'));
      await tester.pumpAndSettle();
      expect(
        tester.widget<CheckedPopupMenuItem<String>>(diceOption).checked,
        isFalse,
      );
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      const sheetLabels = ['档案', '战斗', '法术', '背包', '特性'];
      final phoneNavigation = tester.widget<NavigationBar>(bottom);
      expect(
        phoneNavigation.destinations.cast<NavigationDestination>().map(
          (destination) => destination.label,
        ),
        sheetLabels,
      );
      expect(phoneNavigation.selectedIndex, 1);
      await tester.tap(
        find.widgetWithIcon(NavigationDestination, Icons.person_outline),
      );
      await tester.pumpAndSettle();
      expect(tester.widget<NavigationBar>(bottom).selectedIndex, 0);
      expect(find.byType(Profile), findsOneWidget);
      await tester.tap(
        find.widgetWithIcon(NavigationDestination, Icons.bolt_outlined),
      );
      await tester.pumpAndSettle();
      expect(tester.widget<NavigationBar>(bottom).selectedIndex, 1);

      final resources = find.byKey(const ValueKey('mobile-combat-resources'));
      expect(
        tester.getTopLeft(resources).dy,
        lessThan(tester.getTopLeft(find.text('行动与法术')).dy),
      );
      expect(find.text('专注追踪'), findsNothing);
      await tester.tap(resources);
      await tester.pumpAndSettle();
      expect(find.text('专注追踪'), findsOneWidget);
      expect(find.text('管理'), findsOneWidget);
      await tester.tap(find.text('资源与专注'));
      await tester.pumpAndSettle();
      expect(find.text('专注追踪'), findsNothing);

      await tester.tap(
        find.byKey(const ValueKey('pending-concentration-badge')),
      );
      await tester.pumpAndSettle();
      expect(find.text('受伤后的专注豁免'), findsOneWidget);

      await tester.tap(find.byKey(const ValueKey('mobile-health')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('hp-amount')), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('hp-amount')), findsNothing);
      expect(tester.widget<NavigationBar>(bottom).destinations, hasLength(5));

      final tactics = find.byKey(const ValueKey('mobile-tactics'));
      await tester.tap(tactics);
      await tester.pumpAndSettle();
      expect(find.text('检定与战报'), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();

      tester.view.physicalSize = const Size(1280, 800);
      await tester.pumpAndSettle();
      final tabletNavigation = tester.widget<NavigationRail>(rail);
      expect(
        tabletNavigation.destinations.map(
          (destination) => (destination.label as Text).data,
        ),
        sheetLabels,
      );
      expect(tabletNavigation.selectedIndex, 1);
      final dock = find.byKey(const ValueKey('combat-tactical-dock'));
      final report = find.descendant(of: dock, matching: find.text('战报'));
      await tester.tap(report);
      await tester.pumpAndSettle();
      await tester.tap(tactics);
      await tester.pumpAndSettle();
      expect(find.text('检定与战报'), findsNothing);
      expect(report.hitTestable(), findsOneWidget);
      expect(
        tester
            .widget<ChoiceChip>(
              find.ancestor(of: report, matching: find.byType(ChoiceChip)),
            )
            .selected,
        isTrue,
      );

      tester.view.physicalSize = const Size(360, 800);
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(
          of: bottom,
          matching: find.byIcon(Icons.backpack_outlined),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.widget<NavigationBar>(bottom).selectedIndex, 3);
      for (final size in [
        const Size(720, 1000),
        const Size(1024, 640),
        const Size(800, 360),
      ]) {
        tester.view.physicalSize = size;
        await tester.pumpAndSettle();
        expect(tester.widget<NavigationRail>(rail).selectedIndex, 3);
        expect(tester.takeException(), isNull, reason: 'Window size $size');
      }
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(tester.widget<NavigationRail>(rail).selectedIndex, 1);
    },
  );

  testWidgets(
    'V4 moves primary links to the bottom and restores a wizard draft',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(400, 920);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      final directory = Directory.systemTemp.createTempSync('dnd-v4-nav-test-');
      final draftFile = File('${directory.path}/wizard-new.json');
      addTearDown(() {
        if (draftFile.existsSync()) draftFile.deleteSync();
        directory.deleteSync();
      });
      final worker = _ReferenceWorker(wizardDirectory: directory.path);
      await _mountWorkbench(tester, worker);
      Finder key(String id) => find.byKey(ValueKey(id));
      bool active(String id) =>
          tester.widget<Semantics>(key(id)).properties.selected == true;
      Future<void> click(String id) async {
        await tester.tap(key(id));
        await tester.pumpAndSettle();
      }

      final bottom = key('workbench-bottom-navigation');
      expect(bottom, findsOneWidget);
      expect(active('open-home'), isTrue);
      expect(tester.getTopLeft(bottom).dy, greaterThan(850));
      expect(find.byTooltip('规则速查').hitTestable(), findsOneWidget);
      expect(find.byTooltip('导入存档').hitTestable(), findsOneWidget);
      await click('open-roster');
      expect(active('open-roster'), isTrue);
      tester.view.physicalSize = const Size(627, 920);
      await tester.pumpAndSettle();
      final search = find.widgetWithText(TextField, '搜索角色、玩家或职业');
      final sort = find.ancestor(
        of: find.text('角色排序方式'),
        matching: find.byWidgetPredicate(
          (widget) => widget is DropdownButtonFormField,
        ),
      );
      expect(
        tester.getTopLeft(sort).dy,
        greaterThan(tester.getBottomLeft(search).dy),
      );
      expect(find.byTooltip('切换羊皮浅色主题').hitTestable(), findsOneWidget);
      await click('open-create');
      expect(active('open-create'), isTrue);
      expect(find.byType(NativeWizard), findsOneWidget);

      await tester.tap(find.text('下一步'));
      await tester.pump();
      expect(draftFile.existsSync(), isFalse);
      await click('open-home');
      expect(active('open-home'), isTrue);
      expect(find.byType(NativeWizard), findsNothing);
      expect(jsonMap(draftFile.readAsStringSync())['step'], 1);

      tester.view.physicalSize = const Size(1120, 920);
      await tester.pumpAndSettle();
      expect(bottom, findsNothing);
      expect(key('workbench-wide-links'), findsOneWidget);
      await tester.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
      await tester.sendKeyEvent(LogicalKeyboardKey.keyN);
      await tester.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
      await tester.pumpAndSettle();
      expect(active('open-create'), isTrue);
      expect(find.text('已恢复本机草稿。'), findsOneWidget);
      expect(find.textContaining('当前步骤 · 种族'), findsOneWidget);
      expect(
        worker.paths.where((path) => path == '/desktop/wizard'),
        hasLength(2),
      );
    },
  );

  testWidgets('leaving a wizard via the top bar checks an unwritable draft', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(1120, 920));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final directory = Directory.systemTemp.createTempSync('dnd-v4-nav-test-');
    addTearDown(directory.deleteSync);
    final worker = _ReferenceWorker(
      wizardDirectory: '${directory.path}/missing',
    );
    await _mountWorkbench(tester, worker);
    await tester.tap(find.byKey(const ValueKey('open-create')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('下一步'));
    await tester.pump(const Duration(milliseconds: 320));
    final roster = find.byKey(const ValueKey('open-roster'));
    await tester.tap(roster);
    await tester.pumpAndSettle();
    expect(find.text('无法保存草稿'), findsOneWidget);
    await press(tester, '取消');
    expect(find.byType(NativeWizard), findsOneWidget);
    await tester.tap(roster);
    await tester.pumpAndSettle();
    await press(tester, '离开');
    expect(find.byType(NativeWizard), findsNothing);
    expect(tester.widget<Semantics>(roster).properties.selected, isTrue);
  });

  testWidgets(
    'the pinned combat overview opens concentration and edits separate temporary HP',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1230, 780));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final worker = _ReferenceWorker(showCombatOverview: true);
      await _launch(tester, worker);
      await press(tester, '打开角色');
      Finder key(String value) => find.byKey(ValueKey(value));
      Future<void> tap(String value) async {
        await tester.tap(key(value));
        await tester.pumpAndSettle();
      }

      await tap('sheet-tab-1');
      final overview = key('combat-overview');
      final alert = key('pending-concentration-badge');
      expect(key('combat-health-meter'), findsOneWidget);
      expect(key('hp-amount'), findsNothing);
      expect(alert, findsOneWidget);
      final top = tester.getTopLeft(overview).dy;
      await tester.drag(key('workbench-page-scroll'), const Offset(0, -400));
      await tester.pumpAndSettle();
      expect(tester.getTopLeft(overview).dy, top);
      await tap('pending-concentration-badge');
      expect(tester.widget<ChoiceChip>(key('sheet-tab-0')).selected, isTrue);
      expect(find.text('受伤后的专注豁免'), findsOneWidget);

      await tester.enterText(key('hp-amount'), '3');
      await tester.pumpAndSettle();
      await tap('edit-temp-hp');
      expect(
        tester
            .widget<EditableText>(
              find.descendant(
                of: key('temp-hp-amount'),
                matching: find.byType(EditableText),
              ),
            )
            .controller
            .text,
        isEmpty,
      );
      await tester.enterText(key('temp-hp-amount'), '7');
      await tester.pumpAndSettle();
      await tap('gain-temp-hp');
      expect(worker.tempActions.single, {
        'type': 'gainTempHp',
        'amount': 7,
        'replace': false,
      });
      expect(key('temp-hp-amount'), findsNothing);
      expect(
        find.descendant(of: overview, matching: find.text('+7')),
        findsOneWidget,
      );
      await tap('edit-temp-hp');
      await tap('clear-temp-hp');
      expect(worker.tempActions.last, {'type': 'clearTempHp'});
      expect(
        find.descendant(of: overview, matching: find.text('+7')),
        findsNothing,
      );
      expect(
        tester
            .widget<EditableText>(
              find.descendant(
                of: key('hp-amount'),
                matching: find.byType(EditableText),
              ),
            )
            .controller
            .text,
        '3',
      );

      await tap('sheet-tab-3');
      await tap('overview-effects');
      expect(tester.widget<ChoiceChip>(key('sheet-tab-0')).selected, isTrue);
      expect(find.text('状态与进阶工具'), findsOneWidget);

      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(627, 920);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.binding.setSurfaceSize(null);
      await tester.pumpAndSettle();
      final armor = tester.getRect(key('overview-armor-class'));
      final initiative = tester.getRect(key('overview-initiative'));
      final speed = tester.getRect(key('overview-speed'));
      final focus = tester.getRect(key('overview-concentration'));
      expect(initiative.width, closeTo(armor.width, 0.1));
      expect(speed.top, closeTo(armor.top, 0.1));
      expect(focus.left, closeTo(armor.left, 0.1));
      expect(focus.top, greaterThan(armor.bottom));

      await tester.tap(find.byTooltip('关闭工作区'));
      await tester.pumpAndSettle();
      await tap('sheet-tab-1');
      final portrait = find.descendant(
        of: find.byType(Profile),
        matching: find.byType(CharacterPortrait),
      );
      final level = find.descendant(
        of: find.byType(Profile),
        matching: find.text('Lv.1'),
      );
      expect(
        tester.getTopLeft(level).dy,
        greaterThan(tester.getBottomLeft(portrait).dy),
      );
    },
  );

  testWidgets(
    'profile sets and resets a statistic through the shared actions',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1250, 820));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final worker = _ReferenceWorker();
      await _launch(tester, worker);
      await press(tester, '打开角色');
      await tester.tap(find.byKey(const ValueKey('sheet-tab-1')));
      await tester.pumpAndSettle();
      final toggle = find.widgetWithText(ExpansionTile, '数值覆盖');
      await tester.ensureVisible(toggle);
      await tester.pump();
      await tester.tap(toggle);
      await tester.pumpAndSettle();
      final panel = find.byKey(const ValueKey('override-panel-armorClass'));
      final field = find.byKey(const ValueKey('override-armorClass'));
      await tester.ensureVisible(field);
      await tester.pump();
      await tester.enterText(field, '17');
      await tester.pumpAndSettle();
      await tester.tap(find.descendant(of: panel, matching: find.text('保存覆盖')));
      await tester.pumpAndSettle();
      expect(worker.statActions.single, {
        'type': 'setOverride',
        'key': 'armorClass',
        'value': 17,
      });
      expect(find.text('自动 10 · 当前 17'), findsOneWidget);
      await tester.tap(
        find.descendant(of: panel, matching: find.text('恢复自动值')),
      );
      await tester.pumpAndSettle();
      expect(worker.statActions.last, {
        'type': 'resetOverride',
        'key': 'armorClass',
      });
      expect(find.text('自动 10 · 当前 10'), findsOneWidget);
    },
  );

  testWidgets(
    'profile and quick skills select checks inline and keep a folded receipt',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1360, 1000));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final worker = _ReferenceWorker(withChecks: true);
      await _launch(tester, worker);
      await press(tester, '打开角色');
      final profile = find.byKey(const ValueKey('sheet-tab-1'));
      final battle = find.byKey(const ValueKey('sheet-tab-0'));
      final check = find.widgetWithText(
        DropdownButtonFormField<String>,
        '检定项目',
      );
      final roll = find.widgetWithText(FilledButton, '掷检定骰');

      Future<void> tapVisible(Finder finder) async {
        await Scrollable.ensureVisible(tester.element(finder), alignment: .4);
        await tester.pumpAndSettle();
        await tester.tap(finder.hitTestable());
        await tester.pumpAndSettle();
      }

      await tapVisible(profile);
      await tapVisible(find.byKey(const ValueKey('profile-skill-athletics')));
      expect(tester.widget<ChoiceChip>(battle).selected, isTrue);
      expect(
        tester
            .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, '检定'))
            .selected,
        isTrue,
      );
      expect(find.byType(AlertDialog), findsNothing);
      expect(
        tester.widget<DropdownButtonFormField<String>>(check).initialValue,
        'athletics',
      );
      expect(worker.checkPreviews.last, containsPair('expectedRevision', 1));
      expect(find.text('额外检定加值'), findsNothing);
      await tapVisible(roll);
      expect(worker.checkRolls.single, containsPair('skill', 'athletics'));
      expect(worker.checkRolls.single, containsPair('attribute', 'str'));
      expect(
        tester.widget<DropdownButtonFormField<String>>(check).initialValue,
        'athletics',
      );
      expect(find.text('运动 14'), findsOneWidget);
      expect(find.textContaining('d20 12 · 总计 14'), findsNothing);
      await tapVisible(find.byKey(const ValueKey('ability-check-records')));
      expect(find.textContaining('d20 12 · 总计 14'), findsOneWidget);
      expect(worker.checkPreviews.last, containsPair('expectedRevision', 2));

      await tapVisible(profile);
      await tapVisible(find.text('被动察觉'));
      expect(
        tester.widget<DropdownButtonFormField<String>>(check).initialValue,
        'perception',
      );
      await tapVisible(find.widgetWithText(OutlinedButton, '运动'));
      expect(
        tester.widget<DropdownButtonFormField<String>>(check).initialValue,
        'athletics',
      );

      await pick<String>(tester, '检定项目', '工具 · 盗贼工具');
      final toolAttribute = find.widgetWithText(
        DropdownButtonFormField<String>,
        '工具检定属性',
      );
      expect(
        tester
            .widget<DropdownButtonFormField<String>>(toolAttribute)
            .initialValue,
        'str',
      );
      expect(tester.widget<FilledButton>(roll).onPressed, isNull);
      final confirmTool = find.text('已确认这套工具可以使用，属性和用途符合当前场景');
      await tapVisible(confirmTool);
      expect(tester.widget<FilledButton>(roll).onPressed, isNotNull);
      await pick<String>(tester, '工具检定属性', '智力');
      expect(tester.widget<FilledButton>(roll).onPressed, isNull);
      await tapVisible(confirmTool);
      await tapVisible(find.text('更多检定选项'));
      final modifier = find.widgetWithText(TextFormField, '额外检定加值');
      await Scrollable.ensureVisible(tester.element(modifier), alignment: .4);
      await tester.enterText(modifier, '2');
      await tester.pumpAndSettle();
      expect(worker.checkPreviews.last, containsPair('extraReason', '手动加值'));
      await tapVisible(roll);
      expect(worker.checkRolls.last, containsPair('attribute', 'int'));
      expect(worker.checkRolls.last, containsPair('extraBonus', 2));
      expect(worker.checkRolls.last, containsPair('extraReason', '手动加值'));
      expect(
        find
            .descendant(of: modifier, matching: find.byType(EditableText))
            .evaluate()
            .single
            .widget,
        isA<EditableText>().having(
          (field) => field.controller.text,
          'cleared modifier',
          isEmpty,
        ),
      );
      expect(
        worker.checkRolls.last,
        containsPair('tool', {'itemKey': 'tool-4', 'usable': true}),
      );
      expect(worker.checkRolls.last.containsKey('skill'), isFalse);
      expect(find.byType(AlertDialog), findsNothing);
    },
  );

  testWidgets(
    'sheet navigation and management stay available after scrolling',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1040, 520));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      await _launch(tester, _ReferenceWorker());
      await press(tester, '打开角色');
      final sheet = find.byKey(const ValueKey('sheet-sticky-header'));
      final pageScroll = find.byKey(const ValueKey('workbench-page-scroll'));
      final backpack = find.byKey(const ValueKey('sheet-tab-3'));
      expect(
        find.descendant(of: backpack, matching: find.text('1')),
        findsOneWidget,
      );
      await tester.tap(find.byKey(const ValueKey('sheet-tab-1')));
      await tester.pumpAndSettle();
      final top = tester.getTopLeft(sheet).dy;
      await tester.drag(pageScroll, const Offset(0, -370));
      await tester.pumpAndSettle();
      expect(
        tester.widget<CustomScrollView>(pageScroll).controller!.offset,
        greaterThan(40),
      );
      expect(tester.getTopLeft(sheet).dy, top);

      await tester.tap(find.byTooltip('角色管理菜单'));
      await tester.pumpAndSettle();
      expect(find.text('复制角色'), findsOneWidget);
      await press(tester, '短休 / 长休');
      expect(find.text('休息与生命骰'), findsOneWidget);
    },
  );

  testWidgets(
    'the sheet separates the header rows and aligns them with the combat body',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1480, 950));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      await _launch(tester, _ReferenceWorker(showCombatOverview: true));
      await press(tester, '打开角色');
      final header = find.byKey(const ValueKey('sheet-sticky-header'));
      final battle = find.byKey(const ValueKey('sheet-tab-0'));
      final overview = find.byKey(const ValueKey('combat-overview'));
      final focus = find.byKey(const ValueKey('overview-concentration'));
      final saves = find.byType(NativeSavingThrowRibbon);
      final body = find.byType(NativeCombatActions);

      for (final width in [1480.0, 650.0]) {
        await tester.binding.setSurfaceSize(Size(width, 950));
        await tester.pumpAndSettle();
        final overviewRect = tester.getRect(overview);
        final bodyRect = tester.getRect(body);
        expect(
          overviewRect.top - tester.getRect(battle).bottom,
          greaterThanOrEqualTo(8),
        );
        expect(
          tester.getRect(saves).top - tester.getRect(focus).bottom,
          greaterThanOrEqualTo(8),
        );
        expect(bodyRect.top - tester.getRect(header).bottom, closeTo(12, 1));
        expect(overviewRect.left, closeTo(bodyRect.left, 1));
        expect(tester.takeException(), isNull);
      }
    },
  );

  testWidgets(
    'sheet header keeps the V4 tools reachable at desktop and narrow widths',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1360, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      await _launch(tester, _ReferenceWorker(useMulticlass: true));
      await press(tester, '打开角色');
      final header = find.byKey(const ValueKey('sheet-sticky-header'));
      final profile = find.byKey(const ValueKey('sheet-tab-1'));
      final battle = find.byKey(const ValueKey('sheet-tab-0'));
      final features = find.byKey(const ValueKey('sheet-tab-4'));
      final navigation = find.byKey(const ValueKey('sheet-navigation-frame'));
      final rules = find.byKey(const ValueKey('sheet-rule-lookup'));
      final hint = find.byKey(const ValueKey('sheet-rule-lookup-key'));
      expect(
        find.descendant(
          of: header,
          matching: find.text('战士 / 勇士 Lv.3 · 游荡者 Lv.2'),
        ),
        findsOneWidget,
      );
      expect(
        find.descendant(of: profile, matching: find.text('档案')),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('sheet-tab-2')),
          matching: find.text('法术'),
        ),
        findsOneWidget,
      );
      expect(hint, findsOneWidget);
      final frame = tester.getRect(navigation);
      final selectedTab = tester.getRect(battle);
      expect(selectedTab.top - frame.top, closeTo(4, .1));
      expect(frame.bottom - selectedTab.bottom, closeTo(4, .1));
      expect(tester.getRect(profile).left - frame.left, closeTo(4, .1));
      expect(frame.right - tester.getRect(features).right, closeTo(4, .1));
      expect(
        tester.getRect(profile).left,
        lessThan(tester.getRect(battle).left),
      );
      expect(
        tester.getCenter(profile).dy,
        closeTo(tester.getCenter(rules).dy, 1),
      );

      await tester.tap(profile);
      await tester.pumpAndSettle();
      final athletics = find.byKey(const ValueKey('profile-skill-athletics'));
      expect(
        find.descendant(
          of: athletics,
          matching: find.byIcon(Icons.casino_outlined),
        ),
        findsOneWidget,
      );

      await tester.binding.setSurfaceSize(const Size(520, 900));
      await tester.pumpAndSettle();
      expect(navigation, findsNothing);
      expect(
        tester.getRect(profile).left,
        lessThan(tester.getRect(battle).left),
      );
      expect(tester.widget<IconButton>(rules).tooltip, contains('快捷键 /'));
      expect(hint, findsNothing);
      expect(
        tester.getTopLeft(profile).dy,
        greaterThan(tester.getCenter(rules).dy),
      );
      expect(tester.takeException(), isNull);
      await tester.tap(rules);
      await tester.pumpAndSettle();
      final dialog = find.byType(AlertDialog);
      expect(dialog, findsOneWidget);
      final search = find.descendant(
        of: dialog,
        matching: find.byType(EditableText),
      );
      expect(tester.widget<EditableText>(search).focusNode.hasFocus, isTrue);
      await _closeLookup(tester, '关闭速查');
      expect(tester.widget<ChoiceChip>(profile).selected, isTrue);
    },
  );

  testWidgets(
    'V4 roster sorts and filters multiclass cards and edits, copies and exports their own records',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(1400, 1000);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      final worker = _RosterWorker();
      await _launch(tester, worker);
      final fighter = find.byKey(const ValueKey('roster-card-1'));
      final wizard = find.byKey(const ValueKey('roster-card-2'));
      final bard = find.byKey(const ValueKey('roster-card-4'));
      Future<void> activate(Finder target) async {
        await tester.ensureVisible(target);
        await tester.tap(target);
        await tester.pumpAndSettle();
      }

      expect(
        tester.getTopLeft(fighter).dx,
        lessThan(tester.getTopLeft(wizard).dx),
      );
      await activate(
        find.ancestor(
          of: find.text('角色排序方式'),
          matching: find.byWidgetPredicate(
            (widget) => widget is DropdownButtonFormField,
          ),
        ),
      );
      await activate(find.text('等级从高到低').last);
      expect(
        tester.getTopLeft(wizard).dx,
        lessThan(tester.getTopLeft(fighter).dx),
      );
      await activate(
        find.ancestor(
          of: find.text('角色排序方式'),
          matching: find.byWidgetPredicate(
            (widget) => widget is DropdownButtonFormField,
          ),
        ),
      );
      await activate(find.text('按姓名排序').last);
      expect(
        tester.getTopLeft(bard).dx,
        lessThan(tester.getTopLeft(fighter).dx),
      );
      expect(
        tester.getTopLeft(fighter).dx,
        lessThan(tester.getTopLeft(wizard).dx),
      );
      expect(find.widgetWithText(ChoiceChip, '吟游诗人'), findsOneWidget);
      await activate(find.widgetWithText(ChoiceChip, '吟游诗人'));
      expect(fighter, findsNothing);
      expect(wizard, findsOneWidget);
      expect(bard, findsOneWidget);

      final search = find.widgetWithText(TextField, '搜索角色、玩家或职业');
      await tester.enterText(search, 'Mira Wizard Half Elf');
      await tester.pumpAndSettle();
      expect(wizard, findsOneWidget);
      expect(bard, findsNothing);
      const dialog = BasicMessageChannel<String>(
        'dnd.prototype.files',
        StringCodec(),
      );
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      String? requested;
      messenger.setMockDecodedMessageHandler(dialog, (command) async {
        requested = command;
        return '';
      });
      addTearDown(() => messenger.setMockDecodedMessageHandler(dialog, null));
      await activate(find.byTooltip('导出 星辉'));
      expect(requested, 'save\n星辉.dnd5e.json');
      expect(worker.paths, contains('/characters/2/export'));
      await activate(find.byTooltip('复制 星辉'));
      expect(find.byKey(const ValueKey('roster-card-3')), findsOneWidget);
      expect(wizard, findsOneWidget);
      expect(find.byType(NativeWizard), findsNothing);
      await activate(find.byTooltip('编辑 星辉'));
      final editor = tester.widget<NativeWizard>(find.byType(NativeWizard));
      expect(editor.character?['id'], 2);
      expect(editor.initialStep, 2);
      expect(worker.paths, contains('/desktop/wizard/2'));
    },
  );

  testWidgets('V4 profile shows current spell numbers and build diagnostics', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(1400, 1000));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await _launch(tester, _ReferenceWorker(withProfileDiagnostics: true));
    await press(tester, '打开角色');
    await tester.tap(find.byKey(const ValueKey('sheet-tab-1')));
    await tester.pumpAndSettle();
    expect(find.text('智力 · 攻 +6 · DC 16 (+2)'), findsOneWidget);
    expect(find.textContaining('DC 11'), findsNothing);
    final diagnostics = find.byKey(const ValueKey('profile-rule-diagnostics'));
    await tester.ensureVisible(diagnostics);
    expect(find.text('规则诊断'), findsOneWidget);
    expect(find.text('角色未满足兼职业的属性要求。'), findsOneWidget);
  });

  testWidgets(
    'V4 rule lookup searches across categories without leaving the sheet',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1400, 1000));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final worker = _ReferenceWorker();
      await _launch(tester, worker);
      await press(tester, '打开角色');

      final sheetSearch = find.byType(TextField).first;
      await tester.ensureVisible(sheetSearch);
      await tester.tap(sheetSearch);
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(LogicalKeyboardKey.slash);
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);

      await tester.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
      await tester.sendKeyEvent(LogicalKeyboardKey.keyK);
      await tester.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
      await tester.pumpAndSettle();
      final dialog = find.byType(AlertDialog);
      expect(dialog, findsOneWidget);
      final search = find.descendant(
        of: dialog,
        matching: find.byType(TextField),
      );
      final editable = find.descendant(
        of: search,
        matching: find.byType(EditableText),
      );
      expect(tester.widget<EditableText>(editable).focusNode.hasFocus, isTrue);
      await tester.enterText(search, '短剑 phb');
      await tester.pumpAndSettle();
      expect(find.text('短剑'), findsOneWidget);
      expect(find.text('短剑条目详情'), findsNothing);
      await press(tester, '短剑');
      expect(find.text('短剑条目详情'), findsOneWidget);
      expect(
        worker.paths,
        contains('/rules/reference/equipment/shortsword?presentation=1'),
      );
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(dialog, findsNothing);

      await tester.tap(find.byKey(const ValueKey('sheet-tab-1')));
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(LogicalKeyboardKey.slash);
      await tester.pumpAndSettle();
      expect(dialog, findsOneWidget);
      await _closeLookup(tester, '关闭速查');
      expect(dialog, findsNothing);
      expect(
        tester
            .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, '档案'))
            .selected,
        isTrue,
      );
    },
  );

  testWidgets(
    'lookup expands ring, class and equipment folders and opens matching paths during search',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1350, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final worker = _ReferenceWorker();
      await _launch(tester, worker);
      await press(tester, '打开角色');
      await press(tester, '规则速查');
      Future<void> tap(String key) async {
        final target = find.byKey(ValueKey(key));
        await tester.ensureVisible(target);
        await tester.tap(target);
        await tester.pumpAndSettle();
      }

      await tap('rule-category-spell');
      final cantrips = find.byKey(const ValueKey('rule-directory-spell:0'));
      final third = find.byKey(const ValueKey('rule-directory-spell:3'));
      expect(
        tester.getTopLeft(cantrips).dy,
        lessThan(tester.getTopLeft(third).dy),
      );
      expect(find.text('火球术'), findsNothing);
      await tap('rule-directory-spell:3');
      expect(find.text('火球术'), findsOneWidget);
      await press(tester, '火球术');
      expect(find.text('射程'), findsOneWidget);
      expect(find.text('150尺'), findsOneWidget);
      expect(find.text('言语、姿势、材料'), findsOneWidget);
      expect(find.text('升环施法'), findsOneWidget);
      expect(find.text('每升一环，伤害增加 1d6。'), findsOneWidget);

      await tap('rule-category-feature');
      await tap('rule-directory-feature:fighter');
      await tap('rule-directory-feature:fighter:base');
      expect(find.text('回气'), findsOneWidget);

      await tap('rule-category-equipment');
      expect(find.text('短剑'), findsNothing);
      await tester.enterText(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.byType(TextField),
        ),
        '军用近战 武器',
      );
      await tester.pumpAndSettle();
      expect(find.text('军用近战武器'), findsOneWidget);
      expect(find.text('短剑'), findsOneWidget);
      expect(
        worker.paths,
        isNot(contains('/rules/reference/equipment/shortsword?presentation=1')),
      );
      await press(tester, '短剑');
      expect(find.text('短剑条目详情'), findsOneWidget);
    },
  );

  testWidgets(
    'lookup finds fractional CR and opens a complete monster card in a narrow window',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(620, 900));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final worker = _ReferenceWorker();
      await _launch(tester, worker);
      await press(tester, '打开角色');
      await tester.tap(find.byKey(const ValueKey('sheet-rule-lookup')));
      await tester.pumpAndSettle();
      final dialog = find.byType(AlertDialog);
      final search = find.descendant(
        of: dialog,
        matching: find.byType(TextField),
      );
      await tester.enterText(search, 'CR 1/4');
      await tester.pumpAndSettle();
      await press(tester, '骨狼');
      expect(find.text('中型 · 不死生物 · CR 1/4'), findsOneWidget);
      expect(find.text('感官'), findsOneWidget);
      expect(find.text('黑暗视觉 60 尺 · 被动察觉 13'), findsOneWidget);
      expect(find.text('钝击'), findsOneWidget);
      expect(find.text('中毒'), findsOneWidget);
      expect(find.text('隐匿 +4'), findsOneWidget);
      expect(find.text('动作'), findsWidgets);
      expect(find.textContaining('啮咬 ', findRichText: true), findsWidgets);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Language changes the profile and bilingual rule lookup in place',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1400, 1000));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final worker = _ReferenceWorker();
      final preference = _MemoryPreference();
      await _launch(tester, worker, preference);
      await press(tester, '打开角色');
      await tester.tap(find.byKey(const ValueKey('sheet-tab-1')));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Switch to English'));
      await tester.pumpAndSettle();
      expect(preference.language, DesktopLanguage.english);
      expect(
        tester
            .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, 'Profile'))
            .selected,
        isTrue,
      );
      const fileDialog = BasicMessageChannel<String>(
        'dnd.prototype.files',
        StringCodec(),
      );
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      String? dialogCommand;
      messenger.setMockDecodedMessageHandler(fileDialog, (command) async {
        dialogCommand = command;
        return '';
      });
      addTearDown(
        () => messenger.setMockDecodedMessageHandler(fileDialog, null),
      );
      await tester.tap(find.text('Portrait').hitTestable());
      await tester.pumpAndSettle();
      expect(dialogCommand, 'en\nportrait');
      expect(find.textContaining('Human · Fighter'), findsOneWidget);
      final strength = find.byKey(const ValueKey('profile-ability-str'));
      await tester.ensureVisible(strength);
      await tester.tap(strength);
      await tester.pumpAndSettle();
      expect(find.text('Strength breakdown'), findsOneWidget);
      expect(find.text('Initial allocation'), findsOneWidget);
      expect(
        Localizations.localeOf(
          tester.element(find.byKey(const ValueKey('ability-score-breakdown'))),
        ).languageCode,
        'en',
      );
      await tester.tap(strength);
      await tester.pumpAndSettle();

      await press(tester, 'Inventory');
      expect(find.text('Shortsword ×1'), findsOneWidget);
      final item = find
          .ancestor(
            of: find.text('Shortsword ×1'),
            matching: find.byType(V4Panel),
          )
          .first;
      expect(
        find.descendant(of: item, matching: find.text('Equipped')),
        findsOneWidget,
      );
      expect(find.widgetWithText(ChoiceChip, 'Equipped'), findsOneWidget);
      await press(tester, 'Profile');
      await press(tester, 'Rules lookup');
      final search = find.widgetWithText(
        TextField,
        'Search rule names, sources, or groups',
      );
      await tester.enterText(search, '短剑 weapons handbook');
      await tester.pumpAndSettle();
      expect(find.text('Shortsword'), findsOneWidget);
      await press(tester, 'Shortsword');
      expect(find.text('A light melee weapon.'), findsOneWidget);
      expect(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.text('Weapons'),
        ),
        findsOneWidget,
      );
      expect(find.text('Player’s Handbook 2014'), findsOneWidget);
      expect(find.text('Damage'), findsOneWidget);
      expect(find.text('1d6 · Piercing'), findsOneWidget);
      await _closeLookup(tester, 'Close lookup');
      expect(
        tester
            .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, 'Profile'))
            .selected,
        isTrue,
      );

      await tester.pumpWidget(const SizedBox.shrink());
      await _launch(tester, worker, preference);
      expect(find.text('D&D 5e Character Sheets'), findsOneWidget);
      await tester.tap(find.byTooltip('切换为中文'));
      await tester.pumpAndSettle();
      expect(preference.language, DesktopLanguage.chinese);
      expect(find.text('打开角色'), findsOneWidget);
    },
  );

  testWidgets('Parchment changes the roster, sheet and detail popup', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(1400, 1000));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final worker = _ReferenceWorker(extraCharacter: true);
    final preference = _MemoryPreference();
    await _launch(tester, worker, preference);

    ThemeData shellTheme() {
      final sheet = find.byKey(const ValueKey('sheet-sticky-header'));
      final target = sheet.evaluate().isNotEmpty
          ? sheet
          : find.text('D&D 5e 角色卡', findRichText: true);
      return Theme.of(tester.element(target));
    }

    Future<void> toggle(String tooltip) async {
      await tester.tap(find.byTooltip(tooltip));
      await tester.pumpAndSettle();
    }

    expect(shellTheme().brightness, Brightness.dark);
    await toggle('切换羊皮浅色主题');
    expect(shellTheme().scaffoldBackgroundColor, const Color(0xfff3ede2));
    expect(shellTheme().colorScheme.onSurface, const Color(0xff1e1914));
    expect(shellTheme().colorScheme.primary, const Color(0xff8e5c1f));
    expect(preference.mode, ThemeMode.light);
    final card = find.byKey(const ValueKey('roster-card-2'));
    expect(Theme.of(tester.element(card)).brightness, Brightness.light);
    final open = find.descendant(of: card, matching: find.text('打开角色'));
    await tester.ensureVisible(open);
    await tester.tap(open);
    await tester.pumpAndSettle();
    expect(worker.paths, contains('/characters/2'));
    final hp = find.byIcon(Icons.favorite_border);
    expect(tester.widget<Icon>(hp).color, const Color(0xff1b6d4a));
    final saveDetails = find.byTooltip('敏捷豁免明细');
    await tester.ensureVisible(saveDetails);
    await tester.tap(saveDetails);
    await tester.pumpAndSettle();
    final saveTitle = find.text('敏捷豁免 +2');
    expect(
      tester.widget<Text>(saveTitle).style?.color,
      const Color(0xff8e5c1f),
    );
    expect(
      Theme.of(
        tester.element(saveTitle),
      ).menuTheme.style?.backgroundColor?.resolve({}),
      const Color(0xfffffdf9),
    );
    await tester.tap(find.byTooltip('关闭'));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const ValueKey('sheet-tab-1')));
    await tester.pumpAndSettle();
    final score = find.byKey(const ValueKey('profile-ability-str'));
    await tester.ensureVisible(score);
    await tester.tap(score);
    await tester.pumpAndSettle();
    final breakdown = find.byKey(const ValueKey('ability-score-breakdown'));
    expect(breakdown, findsOneWidget);
    expect(find.byType(AlertDialog), findsNothing);
    expect(worker.paths, contains('/desktop/profile/2/ability-history'));
    expect(find.text('种族加值'), findsOneWidget);
    expect(find.text('荒野形态属性值'), findsOneWidget);
    expect(
      tester.widget<Text>(find.text('初始分配')).style?.color,
      const Color(0xff66594a),
    );
    await tester.tap(score);
    await tester.pumpAndSettle();
    expect(breakdown, findsNothing);

    await toggle('切换黑曜暗色主题');
    expect(shellTheme().scaffoldBackgroundColor, background);
    expect(preference.mode, ThemeMode.dark);
    expect(
      tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, '档案')).selected,
      isTrue,
    );
    await toggle('切换羊皮浅色主题');
    await tester.pumpWidget(const SizedBox.shrink());
    await _launch(tester, worker, preference);
    expect(shellTheme().brightness, Brightness.light);
  });

  test(
    'Portable theme, language and dice preferences survive queued updates',
    () async {
      final directory = Directory.systemTemp.createTempSync('dnd-theme-');
      final file = File(
        '${directory.path}${Platform.pathSeparator}theme-mode.txt',
      );
      final languageFile = File(
        '${directory.path}${Platform.pathSeparator}language.txt',
      );
      final diceFile = File(
        '${directory.path}${Platform.pathSeparator}dice-animation.txt',
      );
      try {
        final store = DesktopPreferences(directory.path);
        expect(store.loadTheme(), ThemeMode.dark);
        expect(store.loadLanguage(), DesktopLanguage.chinese);
        expect(store.loadDiceAnimation(), isTrue);
        await Future.wait([
          store.saveTheme(ThemeMode.dark),
          store.saveLanguage(DesktopLanguage.english),
          store.saveTheme(ThemeMode.light),
          store.saveDiceAnimation(false),
        ]);
        expect(DesktopPreferences(directory.path).loadTheme(), ThemeMode.light);
        expect(DesktopPreferences(directory.path).loadDiceAnimation(), isFalse);
        expect(
          DesktopPreferences(directory.path).loadLanguage(),
          DesktopLanguage.english,
        );
        await store.saveTheme(ThemeMode.dark);
        expect(DesktopPreferences(directory.path).loadTheme(), ThemeMode.dark);
        await file.writeAsString('invalid');
        await languageFile.writeAsString('invalid');
        expect(DesktopPreferences(directory.path).loadTheme(), ThemeMode.dark);
        expect(
          DesktopPreferences(directory.path).loadLanguage(),
          DesktopLanguage.chinese,
        );
      } finally {
        if (file.existsSync()) file.deleteSync();
        if (languageFile.existsSync()) languageFile.deleteSync();
        if (diceFile.existsSync()) diceFile.deleteSync();
        directory.deleteSync();
      }
    },
  );

  testWidgets('display settings and character menu share the dice toggle', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(1320, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await _launch(tester, _ReferenceWorker());
    final item = find.widgetWithText(CheckedPopupMenuItem<String>, '骰子滚动动画');
    await tester.tap(find.byTooltip('显示设置'));
    await tester.pumpAndSettle();
    expect(tester.widget<CheckedPopupMenuItem<String>>(item).checked, isTrue);
    await tester.tap(item);
    await tester.pumpAndSettle();
    await press(tester, '打开角色');
    await tester.tap(find.byTooltip('角色管理菜单'));
    await tester.pumpAndSettle();
    expect(tester.widget<CheckedPopupMenuItem<String>>(item).checked, isFalse);
  });

  testWidgets('Profile chooses, crops, and removes a portable avatar', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(1400, 1000));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final directory = Directory.systemTemp.createTempSync('dnd-avatar-');
    final source = File(
      '${directory.path}${Platform.pathSeparator}portrait.png',
    );
    final invalid = File(
      '${directory.path}${Platform.pathSeparator}not-a-picture.png',
    );
    const channel = BasicMessageChannel<String>(
      'dnd.prototype.files',
      StringCodec(),
    );
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    String? chosen;
    messenger.setMockDecodedMessageHandler(channel, (command) async {
      expect(command, 'portrait');
      return chosen ?? '';
    });
    addTearDown(() {
      messenger.setMockDecodedMessageHandler(channel, null);
      if (source.existsSync()) source.deleteSync();
      if (invalid.existsSync()) invalid.deleteSync();
      directory.deleteSync();
    });
    final worker = _ReferenceWorker();
    await _launch(tester, worker);
    await press(tester, '打开角色');
    await tester.tap(find.byKey(const ValueKey('sheet-tab-1')));
    await tester.pumpAndSettle();
    final portraitPicker = find.text('更换头像');
    final portraitWithPicker = find.ancestor(
      of: portraitPicker,
      matching: find.byType(CharacterPortrait),
    );
    expect(portraitWithPicker, findsOneWidget);
    final portraitButton = find.ancestor(
      of: portraitPicker,
      matching: find.byWidgetPredicate((widget) => widget is TextButton),
    );
    expect(
      tester.getBottomRight(portraitButton).dy,
      closeTo(tester.getBottomRight(portraitWithPicker).dy, 2),
    );
    await tester.tap(portraitButton.hitTestable());
    await tester.pumpAndSettle();
    expect(worker.portraitWrites, isEmpty);

    await tester.runAsync(() async {
      final recorder = ui.PictureRecorder();
      final canvas = Canvas(recorder);
      for (final (index, color) in [
        Colors.red,
        const Color(0xff005500),
        Colors.blue,
      ].indexed) {
        canvas.drawRect(
          Rect.fromLTWH(300.0 * index, 0, 300, 300),
          Paint()..color = color,
        );
      }
      final scene = recorder.endRecording();
      final wide = await scene.toImage(900, 300);
      try {
        final png = (await wide.toByteData(format: ui.ImageByteFormat.png))!;
        await source.writeAsBytes(png.buffer.asUint8List());
      } finally {
        wide.dispose();
        scene.dispose();
      }
      await invalid.writeAsString('fake PNG file');
      await expectLater(readPortrait(invalid.path), throwsFormatException);
      chosen = source.path;
      await tester.tap(portraitButton.hitTestable());
      for (
        var attempt = 0;
        attempt < 800 && worker.portraitWrites.isEmpty;
        attempt++
      ) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
      }
      final stored = worker.portraitWrites.single as String;
      expect(stored, startsWith('data:image/png;base64,'));
      expect(stored.length, lessThanOrEqualTo(1500000));
      final codec = await ui.instantiateImageCodec(
        base64Decode(stored.split(',').last),
      );
      final rendered = (await codec.getNextFrame()).image;
      try {
        expect((rendered.width, rendered.height), (512, 512));
        final pixels = (await rendered.toByteData())!;
        for (final x in [10, 256, 502]) {
          expect(pixels.getUint32(4 * (256 * 512 + x)), 0x005500ff);
        }
      } finally {
        rendered.dispose();
        codec.dispose();
      }
    });
    await tester.pumpAndSettle();
    expect(find.text('角色头像已更新'), findsOneWidget);
    await tester.tap(find.text('移除头像').hitTestable());
    await tester.pumpAndSettle();
    expect(worker.portraitWrites, hasLength(2));
    expect(worker.portraitWrites.last, isNull);
    expect(find.text('移除头像'), findsNothing);
  });
}

class _MemoryPreference implements DesktopPreferences {
  ThemeMode mode = ThemeMode.dark;
  DesktopLanguage language = DesktopLanguage.chinese;
  bool diceAnimation = true;
  int? recent;

  @override
  ThemeMode loadTheme() => mode;

  @override
  Future<void> saveTheme(ThemeMode value) async {
    mode = value;
  }

  @override
  DesktopLanguage loadLanguage() => language;

  @override
  Future<void> saveLanguage(DesktopLanguage value) async {
    language = value;
  }

  @override
  bool loadDiceAnimation() => diceAnimation;

  @override
  Future<void> saveDiceAnimation(bool enabled) async {
    diceAnimation = enabled;
  }

  @override
  int? loadRecentCharacter() => recent;

  @override
  Future<void> saveRecentCharacter(int id) async {
    recent = id;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _RosterWorker extends _ReferenceWorker {
  bool copied = false;
  static const wizard = {
    'id': 2,
    'revision': 1,
    'name': '星辉',
    'player_name': 'Mira',
    'level': 5,
    'race_id': 'half-elf',
    'class_id': 'wizard',
    'raceName': {'zh': '半精灵', 'en': 'Half-Elf'},
    'nameOrder': {'zh': 2, 'en': 1},
    'classNames': [
      {'id': 'wizard', 'zh': '法师', 'en': 'Wizard'},
      {'id': 'bard', 'zh': '吟游诗人', 'en': 'Bard'},
    ],
    'status': {'hp': 7, 'maxHp': 22, 'tempHp': 3, 'life': 'alive'},
  };

  @override
  String get dataDirectory => Directory.systemTemp.path;

  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Object? body,
    int? revision,
    int? buildRevision,
  }) async {
    paths.add(path);
    return switch (path) {
      '/characters?view=status' => [
        {
          ..._ReferenceWorker.character,
          'nameOrder': {'zh': 1, 'en': 2},
        },
        wizard,
        {
          'id': 4,
          'name': '阿达',
          'level': 2,
          'class_id': 'bard',
          'nameOrder': {'zh': 0, 'en': 0},
          'classNames': [
            {'id': 'bard', 'zh': '吟游诗人', 'en': 'Bard'},
          ],
        },
        if (copied) {...wizard, 'id': 3, 'name': '星辉副本'},
      ],
      '/characters/2' => wizard,
      '/characters/2/export' => {
        'format': 'dnd5e-character',
        'character': wizard,
      },
      '/characters/2/copy' => _copy(),
      '/desktop/wizard/2' => {
        'draft': {
          'classes': [
            {'classId': 'wizard', 'level': 5},
          ],
        },
        'catalogue': {},
        'buildRevision': 1,
      },
      '/desktop/wizard/options?id=2' => <String, dynamic>{},
      _ => throw StateError('Unexpected test route $method $path'),
    };
  }

  Json _copy() {
    copied = true;
    return {...wizard, 'id': 3, 'name': '星辉副本'};
  }
}

class _ReferenceWorker implements RulesClient {
  _ReferenceWorker({
    this.extraCharacter = false,
    this.showCombatOverview = false,
    this.useMulticlass = false,
    this.withChecks = false,
    this.withProfileDiagnostics = false,
    this.wizardDirectory,
  });

  final bool extraCharacter;
  final bool showCombatOverview;
  final bool useMulticlass;
  final bool withChecks;
  final bool withProfileDiagnostics;
  final String? wizardDirectory;
  @override
  String get dataDirectory => wizardDirectory ?? Directory.systemTemp.path;
  final checkPreviews = <Json>[];
  final checkRolls = <Json>[];
  final checkRecords = <Json>[];

  Json get firstCharacter => useMulticlass
      ? {
          ...character,
          'level': 5,
          'classes': const [
            {
              'class_id': 'fighter',
              'class_name_zh': '战士',
              'class_name_en': 'Fighter',
              'subclass_id': 'champion',
              'subclass_name_zh': '勇士',
              'subclass_name_en': 'Champion',
              'level': 3,
            },
            {'class_id': 'rogue', 'class_name_zh': '游荡者', 'level': 2},
          ],
        }
      : withProfileDiagnostics
      ? {
          ...character,
          'derived': {
            'snapshot': {
              'warnings': ['角色未满足兼职业的属性要求。'],
              'spellcastingStats': [
                {'ability': 'int', 'attackBonus': 3, 'saveDC': 11},
              ],
            },
          },
        }
      : character;
  final paths = <String>[];
  final portraitWrites = <Object?>[];
  final statActions = <Json>[];
  final tempActions = <Json>[];
  int tempHp = 0;
  static const character = {
    'id': 1,
    'revision': 1,
    'name': '规则速查验收',
    'level': 1,
    'max_hp': 9,
    'current_hp': 9,
    'race_id': 'human',
    'class_id': 'fighter',
    'derived': {
      'defaults': {'armorClass': 10},
    },
    'input_json': {
      'baseAbilityScores': {'str': 10},
    },
    'inventory': [
      {
        'id': 1,
        'equipment_id': 'shortsword',
        'name_zh': '短剑',
        'name_en': 'Shortsword',
        'quantity': 1,
        'is_equipped': 1,
      },
    ],
  };
  static final other = {...character, 'id': 2, 'name': '主题切换验收'};

  @override
  Future<Json> command(
    Json row,
    String ability, [
    Json selection = const {},
  ]) async {
    if (!withChecks || ability != 'roll-ability-check')
      throw StateError('Unexpected resolution $ability');
    checkRolls.add(selection);
    final name = switch (selection['skill']) {
      'athletics' => '运动',
      'perception' => '察觉',
      _ => '盗贼工具',
    };
    checkRecords.add({
      ...selection,
      'id': 'check-${checkRecords.length + 1}',
      'name': name,
      'outcome': 'pending',
      'original': {
        'id': 'result-${checkRecords.length + 1}',
        'dice': [12],
        'total': 14,
      },
    });
    return {...row, 'revision': (row['revision'] as int) + 1};
  }

  @override
  Future<Json> action(Json row, Json command) async {
    if (command['type'] == 'clearTempHp' || command['type'] == 'gainTempHp') {
      tempActions.add(command);
      tempHp = command['amount'] as int? ?? 0;
      return {
        ...row,
        'temp_hp': tempHp,
        'revision': (row['revision'] as int) + 1,
      };
    }
    statActions.add(command);
    return {
      ...row,
      'custom_overrides_json': command['type'] == 'setOverride'
          ? {command['key'] as String: command['value']}
          : <String, dynamic>{},
      'revision': (row['revision'] as int) + 1,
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
    paths.add(path);
    if (path == '/characters/1' && method == 'PUT') {
      final portrait = (body as Map)['portrait_data_url'];
      portraitWrites.add(portrait);
      return {
        ...character,
        'portrait_data_url': portrait,
        'revision': revision! + 1,
      };
    }
    if (path == '/desktop/combat/1/ability-check-plan' && withChecks) {
      final selection = jsonMap(body);
      checkPreviews.add(selection);
      return {
        'mode': 'normal',
        'originalMode': 'normal',
        'bonus': 2,
        'floor': 1,
      };
    }
    return switch (path) {
      '/characters?view=status' => [firstCharacter, if (extraCharacter) other],
      '/characters/1' => firstCharacter,
      '/characters/2' => other,
      '/desktop/wizard' => {
        'draft': <String, dynamic>{'enabledExpansionSources': <String>[]},
        'catalogue': <String, dynamic>{},
      },
      '/desktop/wizard/options' => <String, dynamic>{},
      '/desktop/inventory/1' => {
        'revision': 1,
        'totalWeight': 2,
        'capacity': 150,
      },
      '/desktop/combat/1' => <String, dynamic>{
        if (withProfileDiagnostics)
          'profileProjection': {
            'spellcasting': [
              {
                'castingAbility': 'int',
                'attackBonus': 6,
                'dc': 16,
                'equipmentBonus': 2,
              },
            ],
          },
        if (withChecks)
          'checks': {
            'abilityCheck': {'revision': checkRecords.length + 1},
            'skills': {
              'athletics': ['str', '运动', 'Athletics'],
              'perception': ['wis', '察觉', 'Perception'],
            },
            'records': checkRecords.toList(),
            'toolCheck': {
              'options': [
                {
                  'itemKey': 'tool-4',
                  'name': '盗贼工具',
                  'nameEn': "Thieves' Tools",
                },
              ],
            },
          },
        if (showCombatOverview) ...{
          'vitals': {'hp': 9, 'maxHp': 9, 'tempHp': tempHp},
          'savingThrows': {
            'options': {
              'dex': {'modifier': 2, 'total': 2},
            },
          },
          'concentration': 'fog-cloud',
          'concentrationTracker': {
            'options': [
              {'id': 'fog-cloud', 'name': '云雾术', 'nameEn': 'Fog Cloud'},
            ],
          },
          'concentrationCheck': {
            'id': 'check-1',
            'pending': true,
            'status': 'unrolled',
            'focusName': '云雾术',
            'dc': 10,
            'damage': 3,
          },
        },
      },
      '/desktop/combat/2' => {
        'profileProjection': {
          'form': 'wild-shape',
          'abilityScores': {'str': 18},
        },
        'savingThrows': {
          'options': {
            'dex': {'modifier': 2, 'total': 2},
          },
        },
      },
      '/desktop/profile/1/ability-history' ||
      '/desktop/profile/2/ability-history' => {
        'initial': {'str': 10},
        'calculated': {'str': 11},
        'verified': true,
        'changes': [
          {
            'kind': 'ancestry',
            'amounts': {'str': 1},
          },
        ],
      },
      '/rules/reference?directory=1' => [
        {
          'kind': 'spell',
          'id': 'fireball',
          'name_zh': '火球术',
          'name_en': 'Fireball',
          'level': 3,
          'source': 'phb',
          'directory': [
            {'id': '3', 'zh': '3环', 'en': 'Level 3', 'order': 3},
          ],
        },
        {
          'kind': 'spell',
          'id': 'fire-bolt',
          'name_zh': '火焰箭',
          'name_en': 'Fire Bolt',
          'level': 0,
          'source': 'phb',
          'directory': [
            {'id': '0', 'zh': '戏法', 'en': 'Cantrips', 'order': 0},
          ],
        },
        {
          'kind': 'feature',
          'id': 'second-wind',
          'name_zh': '回气',
          'name_en': 'Second Wind',
          'directory': [
            {'id': 'fighter', 'zh': '战士', 'en': 'Fighter'},
            {
              'id': 'base',
              'zh': '基础职业特性',
              'en': 'Base class features',
              'order': -1,
            },
          ],
        },
        {
          'kind': 'equipment',
          'id': 'shortsword',
          'name_zh': '短剑',
          'name_en': 'Shortsword',
          'source': 'phb',
          'sourceNameZh': '玩家手册 2014',
          'sourceNameEn': 'Player’s Handbook 2014',
          'directory': [
            {'id': 'weapon', 'zh': '武器', 'en': 'Weapons', 'order': 0},
            {
              'id': 'martial-melee',
              'zh': '军用近战武器',
              'en': 'Martial melee weapons',
              'order': 0,
            },
          ],
        },
        {
          'kind': 'monster',
          'id': 'test-skeletal-wolf',
          'name_zh': '骨狼',
          'name_en': 'Skeletal Wolf',
          'cr': 0.25,
        },
      ],
      '/rules/reference/spell/fireball?presentation=1' => {
        'name_zh': '火球术',
        'description_zh': '火球术条目详情',
        'presentation': {
          'zh': {
            'kind': 'rule',
            'facts': [
              {'label': '施法时间', 'value': '1个动作'},
              {'label': '射程', 'value': '150尺'},
              {'label': '成分', 'value': '言语、姿势、材料'},
            ],
            'blocks': [
              {'kind': 'paragraph', 'text': '火球术条目详情'},
            ],
            'material': '蝙蝠粪和硫磺',
            'upcast': '每升一环，伤害增加 1d6。',
          },
        },
      },
      '/rules/reference/equipment/shortsword?presentation=1' => {
        'name_zh': '短剑',
        'name_en': 'Shortsword',
        'presentation': {
          'zh': {
            'kind': 'rule',
            'facts': [
              {'label': '伤害', 'value': '1d6 · 穿刺'},
            ],
            'blocks': [
              {'kind': 'paragraph', 'text': '短剑条目详情'},
            ],
          },
          'en': {
            'kind': 'rule',
            'facts': [
              {'label': 'Damage', 'value': '1d6 · Piercing'},
            ],
            'blocks': [
              {'kind': 'paragraph', 'text': 'A light melee weapon.'},
            ],
          },
        },
      },
      '/rules/reference/monster/test-skeletal-wolf?presentation=1' => {
        'presentation': {
          'zh': {
            'kind': 'monster',
            'summary': ['中型 · 不死生物 · CR 1/4', 'AC 12 · HP 11 (2d8 + 2)'],
            'facts': [
              {'label': '感官', 'value': '黑暗视觉 60 尺 · 被动察觉 13'},
              {'label': '熟练项', 'value': '隐匿 +4'},
              {'label': '伤害易伤', 'value': '钝击'},
              {'label': '状态免疫', 'value': '中毒'},
            ],
            'sections': [
              {
                'label': '动作',
                'entries': [
                  {'name': '啮咬', 'desc': '对一个目标进行近战攻击。'},
                ],
              },
            ],
          },
        },
      },
      _ => throw StateError('Unexpected test route $method $path'),
    };
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
