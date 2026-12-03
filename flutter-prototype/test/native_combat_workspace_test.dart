import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_cast_settlement.dart';
import '../lib/native_combat.dart';
import '../lib/native_combat_actions.dart';
import '../lib/native_combat_activity.dart';
import '../lib/native_combat_resources.dart';
import '../lib/native_combat_workspace.dart';
import '../lib/native_ui.dart' show records;
import '../lib/rules_client.dart';
import '../lib/theme.dart';
import 'native_sorcerer_learning_test.dart' show pick;

Finder key(String id) => find.byKey(ValueKey(id));
final pane = find.byType(NativeCombatWorkspace);
Finder inside(Finder scope, Finder item) =>
    find.descendant(of: scope, matching: item);

Future<void> tap(WidgetTester tester, Finder item) async {
  await tester.ensureVisible(item);
  await tester.tap(item);
  await tester.pumpAndSettle();
}

Future<_WorkspaceWorker> show(
  WidgetTester tester,
  double width, {
  bool longList = false,
  bool mobile = false,
  bool longDock = false,
  bool retainedShape = false,
  bool legacyArmor = false,
  bool markingSpell = false,
  bool fog = false,
  bool spellbook = false,
  Json? surge,
  Json? shapeFixture,
  double height = 1100,
  ValueNotifier<bool>? battleTab,
}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = Size(width, height);
  addTearDown(tester.view.resetDevicePixelRatio);
  addTearDown(tester.view.resetPhysicalSize);
  final worker = _WorkspaceWorker(
    longList,
    retainedShape: retainedShape,
    legacyArmor: legacyArmor,
    markingSpell: markingSpell,
    fog: fog,
    surge: surge,
    shapeFixture: shapeFixture,
  );
  Json character = {
    ...jsonMap(shapeFixture?['character']),
    'id': 7,
    'revision': 1,
    'current_hp': 20,
    'max_hp': 20,
    if (legacyArmor)
      'combat_state_json': {
        'turnMode': 'tracked',
        'history': [
          {'id': 'prior-initiative', 'name': '先攻'},
        ],
      },
    if (longDock)
      'feature_resources_json': {
        for (var i = 1; i <= 40; i++)
          'custom-test-$i': {
            'name': '测试资源 $i',
            'max': 3,
            'used': 1,
            'reset': 'short',
          },
      },
  };
  await tester.pumpWidget(
    MaterialApp(
      theme: v4Theme(),
      home: Scaffold(
        body: SingleChildScrollView(
          child: StatefulBuilder(
            builder: (context, refresh) {
              Widget combat(bool battleVisible) => NativeCombat(
                engine: worker,
                mobile: mobile,
                character: character,
                action: (command) async {
                  worker.cast = command;
                  if (!worker.accept) return false;
                  refresh(() => character = {...character, 'revision': 2});
                  return true;
                },
                patch: (fields) async {
                  worker.patch = fields;
                  refresh(
                    () => character = {...character, ...fields, 'revision': 3},
                  );
                  return true;
                },
                command: (name, data) async {
                  worker.followUps.add((name, data));
                  if (shapeFixture != null && name == 'end-wild-shape') {
                    worker.shapeEnded = true;
                    refresh(() => character = {...character, 'revision': 4});
                  }
                  return true;
                },
                reincarnate: (_) async => true,
                repairSorcererLearning: (_) async => true,
                editCharacter: () {},
                busy: false,
                spellbook: spellbook,
                battleVisible: battleVisible,
                sheetLayout: battleTab == null
                    ? null
                    : (overview, content, _) =>
                          Column(children: [overview, content]),
              );
              final tab = battleTab;
              return tab == null
                  ? combat(true)
                  : ValueListenableBuilder<bool>(
                      valueListenable: tab,
                      builder: (_, visible, _) => combat(visible),
                    );
            },
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return worker;
}

void main() {
  testWidgets('spellbook shows no pending surge for recorded lightning', (
    tester,
  ) async {
    await show(
      tester,
      1000,
      spellbook: true,
      surge: {
        'lightning': [
          {
            'id': 'earlier-lightning',
            'base': 20,
            'rolls': [5, 5, 5, 5],
            'targets': [
              {'name': '狼', 'applied': false},
            ],
          },
        ],
      },
    );
    expect(find.text('魔法飞弹'), findsWidgets);
    expect(find.text('狂野魔法浪涌'), findsNothing);
  });

  testWidgets('wrapped spell cards move only the slot picker to the left', (
    tester,
  ) async {
    final actions = <String>[];
    final card = key('combat-card-shield');
    final slot = inside(card, find.byType(DropdownButtonFormField<String>));
    final cast = key('use-shield');
    final favorite = inside(card, find.byType(IconButton));
    Future<void> resize(double width) async {
      await tester.binding.setSurfaceSize(Size(width, 620));
      await tester.pumpAndSettle();
    }

    addTearDown(() => tester.binding.setSurfaceSize(null));
    await resize(660);
    await tester.pumpWidget(
      MaterialApp(
        theme: v4Theme(),
        home: Scaffold(
          body: NativeCombatActions(
            view: {
              'suggestedActions': ['shield'],
              'spells': [
                {
                  'id': 'shield',
                  'name': '护盾术',
                  'category': 'reaction',
                  'spell': {'level': 1},
                  'quickSlotIds': ['normal-1'],
                  'slots': [
                    {'id': 'normal-1', 'level': 1, 'remaining': 4, 'total': 4},
                  ],
                },
              ],
            },
            selected: null,
            slots: const {},
            setSlot: (_, _) {},
            inspect: (_) {},
            use: (row) => actions.add('cast-${row['id']}'),
            favorite: (row) => actions.add('favorite-${row['id']}'),
            busy: false,
          ),
        ),
      ),
    );

    double rightInset(Finder item) =>
        tester.getRect(card).right - tester.getRect(item).right;
    final castInset = rightInset(cast);
    final favoriteInset = rightInset(favorite);
    expect(tester.getRect(slot).right, lessThan(tester.getRect(cast).left));
    expect(tester.getRect(slot).left, greaterThan(tester.getCenter(card).dx));

    for (final width in [500.0, 320.0]) {
      await resize(width);
      expect(
        tester.getRect(slot).left,
        closeTo(tester.getRect(card).left + 11, 1),
      );
      expect(tester.getCenter(slot).dy, closeTo(tester.getCenter(cast).dy, 1));
      expect(rightInset(cast), closeTo(castInset, 1));
      expect(rightInset(favorite), closeTo(favoriteInset, 1));
    }
    await tap(tester, cast);
    await tap(tester, favorite);
    expect(actions, ['cast-shield', 'favorite-shield']);
    expect(tester.takeException(), isNull);
  });

  testWidgets('Android landscape keeps the focused cast field above the IME', (
    tester,
  ) async {
    await show(tester, 800, height: 360, markingSpell: true, mobile: true);
    await tap(tester, key('use-spell:hex'));
    final target = inside(
      pane,
      find.widgetWithText(TextFormField, '标记目标名称（选填）'),
    );
    await tester.enterText(target, '山丘巨人');

    tester.view.viewInsets = const FakeViewPadding(bottom: 200);
    addTearDown(tester.view.resetViewInsets);
    await tester.pumpAndSettle();
    expect(tester.getRect(pane).bottom, lessThanOrEqualTo(160));
    expect(target.hitTestable(), findsOneWidget);
    expect(tester.getCenter(target).dy, lessThan(160));
    expect(find.text('山丘巨人'), findsOneWidget);

    tester.view.padding = const FakeViewPadding(top: 38);
    tester.view.viewInsets = const FakeViewPadding(bottom: 304);
    addTearDown(tester.view.resetPadding);
    await tester.pumpAndSettle();
    final editable = tester.state<EditableTextState>(
      find.descendant(of: target, matching: find.byType(EditableText)),
    );
    final render = editable.renderEditable;
    final caret = render.getLocalRectForCaret(
      editable.widget.controller.selection.extent,
    );
    final line = render.localToGlobal(caret.center).dy;
    expect(line, inInclusiveRange(38.0, 56.0));

    tester.view.resetViewInsets();
    await tester.pumpAndSettle();
    expect(find.text('山丘巨人'), findsOneWidget);
  });

  final shapePath = Platform.environment['DND_FLUTTER_SHAPE_ACTION_FIXTURE'];
  testWidgets(
    'V4 finds the current Wild Shape in both languages and each eligible action category',
    (tester) async {
      final fixture = jsonMap(File(shapePath!).readAsStringSync());
      final worker = await show(tester, 1400, shapeFixture: fixture);
      final row = records(
        jsonMap(fixture['active'])['actions'],
      ).singleWhere((row) => row['classAbility'] == 'wild-shape');
      final id = row['id'];
      final card = key('combat-card-$id');
      final search = find.widgetWithText(TextField, '搜索武器、法术、特性或伤害类型');
      await tester.enterText(search, 'Wolf Bite');
      await tester.pumpAndSettle();
      expect(card, findsOneWidget);
      await tester.enterText(search, '狼 啮咬');
      await tester.pumpAndSettle();
      for (final (group, label) in const [
        ('action', '动作 1'),
        ('bonus', '附赠 1'),
        ('other', '特性 1'),
        ('reaction', '反应 1'),
      ]) {
        final filter = key('combat-filter-$group');
        expect(inside(filter, find.text(label)), findsOneWidget);
        await tap(tester, filter);
        expect(card, findsOneWidget);
      }
      await tap(tester, key('use-$id'));
      expect(inside(pane, key('active-wild-shape')), findsOneWidget);
      expect(inside(pane, key('natural-attack-context')), findsOneWidget);
      expect(inside(pane, find.textContaining('啮咬')), findsWidgets);
      expect(worker.followUps, isEmpty);
      await tap(tester, inside(pane, find.text('恢复原形 · 附赠')));
      expect(worker.followUps.single.$1, 'end-wild-shape');
      expect(inside(pane, key('active-wild-shape')), findsNothing);
      expect(card, findsNothing);
      expect(
        inside(key('combat-filter-reaction'), find.text('反应 0')),
        findsOneWidget,
      );
    },
    skip: shapePath == null,
  );

  testWidgets('V4 exposes equipment and legacy mode notices above actions', (
    tester,
  ) async {
    final worker = await show(tester, 1400, legacyArmor: true);
    final armor = key('combat-armor-notice');
    final legacy = key('combat-tracked-notice');
    final actions = key('combat-card-spell:magic-missile');
    expect(inside(armor, find.text('未熟练穿戴：软甲；暂时不能施法。')), findsOneWidget);
    expect(inside(armor, find.text('敏捷（隐匿）劣势：软甲')), findsOneWidget);
    expect(tester.getTopLeft(armor).dy, lessThan(tester.getTopLeft(legacy).dy));
    expect(
      tester.getTopLeft(legacy).dy,
      lessThan(tester.getTopLeft(actions).dy),
    );
    await tap(tester, inside(legacy, find.text('切至线下结算')));
    final combat = jsonMap(worker.patch?['combat_state_json']);
    expect(combat['turnMode'], 'manual');
    expect(records(combat['history']).single['id'], 'prior-initiative');
    expect(legacy, findsNothing);
    expect(actions, findsOneWidget);

    final dock = key('combat-tactical-dock');
    await tap(tester, inside(dock, find.text('状态')));
    await tap(tester, inside(pane, find.text('职业效果与待结算记录')));
    await tap(tester, inside(pane, find.text('接受任意门同行传送')));
    expect(inside(pane, find.text('查找同行施法')), findsOneWidget);
    expect(actions, findsOneWidget);
  });

  testWidgets('a retained wild shape can be ended from the main action stage', (
    tester,
  ) async {
    final worker = await show(tester, 1400, retainedShape: true);
    final panel = key('combat-retained-wild-shape');
    expect(panel, findsOneWidget);
    expect(inside(panel, find.text('狼')), findsOneWidget);
    expect(inside(panel, find.text('形态生命 8/11 · 本体生命 20/20')), findsOneWidget);
    expect(inside(panel, key('wild-shape-picker')), findsNothing);
    expect(
      tester
          .widget<OutlinedButton>(
            inside(panel, find.widgetWithText(OutlinedButton, '选择另一形态')),
          )
          .onPressed,
      isNull,
    );
    await tap(tester, inside(panel, find.text('恢复原形 · 附赠')));
    expect(worker.followUps.single.$1, 'end-wild-shape');
    expect(worker.followUps.single.$2, isEmpty);
  });

  for (final width in [1100.0, 1440.0]) {
    testWidgets(
      'tactical tools scroll below the fixed focus and tabs at ${width.toInt()}px',
      (tester) async {
        await show(tester, width, longDock: true, height: 730);
        final focus = find.text('专注与持续状态');
        final tabs = find.widgetWithText(ChoiceChip, '资源池');
        final header = tester.getTopLeft(focus);
        final nav = tester.getTopLeft(tabs);
        final stage = tester.getTopLeft(key('combat-card-spell:magic-missile'));
        final body = key('combat-dock-body-scroll');
        final scrollable = inside(body, find.byType(Scrollable));
        final initial = tester.state<ScrollableState>(scrollable).position;
        expect(initial.maxScrollExtent, greaterThan(0));
        await tester.drag(body, const Offset(0, -300));
        await tester.pumpAndSettle();
        expect(initial.pixels, greaterThan(200));
        expect(tester.getTopLeft(focus), header);
        expect(tester.getTopLeft(tabs), nav);
        expect(
          tester.getTopLeft(key('combat-card-spell:magic-missile')),
          stage,
        );
        await tap(tester, find.widgetWithText(ChoiceChip, '检定'));
        expect(find.text('专注与持续状态').hitTestable(), findsOneWidget);
        expect(
          find.widgetWithText(ChoiceChip, '资源池').hitTestable(),
          findsOneWidget,
        );
      },
    );
  }

  testWidgets(
    'a hidden narrow battle tab retains its cast draft without the backdrop',
    (tester) async {
      final battleTab = ValueNotifier(true);
      addTearDown(battleTab.dispose);
      final worker = await show(tester, 1050, battleTab: battleTab);
      await tap(tester, key('use-spell:magic-missile'));
      await tap(tester, inside(pane, find.widgetWithText(FilledButton, '施放')));
      await tap(tester, inside(pane, find.byTooltip('少分一枚')));
      await tap(tester, inside(pane, find.text('添加飞弹目标')));
      final backdrop = find
          .byType(ModalBarrier)
          .hitTestable(at: Alignment.topCenter);
      expect(backdrop, findsOneWidget);

      battleTab.value = false;
      await tester.pumpAndSettle();
      expect(pane, findsNothing);
      expect(backdrop, findsNothing);

      battleTab.value = true;
      await tester.pumpAndSettle();
      expect(inside(pane, find.text('目标 2')), findsOneWidget);
      expect(backdrop, findsOneWidget);
      await tap(tester, inside(pane, find.text('掷飞弹伤害')));
      expect(worker.followUps.single.$2['targets'], [
        {'name': '桌上目标 1', 'darts': 2},
        {'name': '桌上目标 2', 'darts': 1},
      ]);
    },
  );

  testWidgets(
    'resource meters and steppers stay available with management closed',
    (tester) async {
      final actions = <Json>[];
      await tester.pumpWidget(
        MaterialApp(
          theme: v4Theme(),
          home: Scaffold(
            body: SizedBox(
              width: 360,
              child: NativeCombatResources(
                character: const {},
                view: const {
                  'resources': [
                    {'id': 'regular:1', 'level': 1, 'remaining': 0, 'total': 4},
                    {
                      'id': 'pact',
                      'pact': true,
                      'level': 1,
                      'remaining': 2,
                      'total': 2,
                    },
                  ],
                },
                busy: false,
                managing: false,
                toggleManagement: () {},
                action: (action) async {
                  actions.add(action);
                  return true;
                },
                openAction: (_) {},
              ),
            ),
          ),
        ),
      );
      final regular = key('combat-resource-regular:1');
      final pact = key('combat-resource-pact');
      final spend = find.byIcon(Icons.remove);
      final recover = find.byIcon(Icons.add);
      expect(
        tester
            .widget<LinearProgressIndicator>(
              inside(regular, find.byType(LinearProgressIndicator)),
            )
            .value,
        0.0,
      );
      expect(
        tester
            .widget<LinearProgressIndicator>(
              inside(pact, find.byType(LinearProgressIndicator)),
            )
            .value,
        1.0,
      );
      expect(find.text('添加资源'), findsNothing);
      await tap(tester, inside(regular, spend));
      await tap(tester, inside(pact, recover));
      expect(actions, isEmpty);
      await tap(tester, inside(regular, recover));
      await tap(tester, inside(pact, spend));
      expect(actions, [
        {'type': 'returnSpellSlot', 'pool': 'regular', 'level': 1},
        {'type': 'spendSpellSlot', 'pool': 'pact'},
      ]);
    },
  );

  testWidgets(
    'wide V4 keeps actions and resources visible, shares the chosen slot and opens the exact receipt',
    (tester) async {
      final worker = await show(tester, 1400);
      final card = key('combat-card-spell:magic-missile');
      expect(card, findsOneWidget);
      expect(pane, findsNothing);
      final tools = find.widgetWithText(OutlinedButton, '新建预设');
      final actionSearch = find.widgetWithText(TextField, '搜索武器、法术、特性或伤害类型');
      expect(
        tester.getCenter(tools).dy,
        closeTo(tester.getCenter(actionSearch).dy, 1),
      );
      final castControls = [
        inside(
          card,
          find.widgetWithText(DropdownButtonFormField<String>, '法术位'),
        ),
        key('use-spell:magic-missile'),
        inside(card, find.byTooltip('收藏 魔法飞弹')),
      ];
      final controlLine = tester.getCenter(castControls.first).dy;
      for (final control in castControls.skip(1)) {
        expect(tester.getCenter(control).dy, closeTo(controlLine, 1));
      }
      expect(find.text('普通 · 1环 · 0/4'), findsNothing);
      await pick<String>(tester, '法术位', '契约 · 1环 · 1/2');
      await tap(tester, key('use-spell:magic-missile'));
      expect(pane, findsOneWidget);
      expect(tester.getTopRight(card).dx, lessThan(tester.getTopLeft(pane).dx));
      expect(
        tester.getTopRight(pane).dx,
        lessThan(tester.getTopLeft(find.text('资源')).dx),
      );
      expect(inside(pane, find.text('契约 · 1环 · 1/2')), findsOneWidget);
      expect(find.byType(NativeCastSettlement), findsNothing);
      final cast = inside(pane, find.widgetWithText(FilledButton, '施放'));
      worker.accept = false;
      await tap(tester, cast);
      expect(find.byType(NativeCastSettlement), findsNothing);
      worker.accept = true;
      await tap(tester, cast);
      final command = worker.cast!;
      expect(command['type'], 'resolveClassAction');
      expect(command['tabletopResults'], isTrue);
      expect(command['expectedRevision'], 1);
      expect(jsonMap(command['selection']), containsPair('pool', 'pact'));
      expect(
        jsonMap(command['selection']),
        containsPair('spellId', 'magic-missile'),
      );
      final receipt = find.byType(NativeCastSettlement);
      expect(
        tester.widget<NativeCastSettlement>(receipt).cast['id'],
        command['requestId'],
      );
      expect(inside(pane, find.text('魔法飞弹 · 施法结算')), findsOneWidget);
      expect(find.byType(ModalBarrier).hitTestable(), findsNothing);
      await tap(tester, inside(pane, find.text('掷飞弹伤害')));
      final (followUp, payload) = worker.followUps.single;
      expect(followUp, 'surge-missile-roll');
      expect(payload, {
        'castId': command['requestId'],
        'targetsVisibleInRange': true,
        'targets': [
          {'name': '桌上目标 1', 'darts': 3},
        ],
      });

      await tap(tester, inside(pane, find.byTooltip('关闭工作区')));
      expect(find.widgetWithText(ChoiceChip, '施法结算'), findsNothing);
      expect(find.widgetWithText(ChoiceChip, '职业动作'), findsNothing);
      await tap(tester, find.widgetWithText(ChoiceChip, '战报'));
      final activity = find.byType(NativeCombatActivity);
      final castRow = inside(activity, find.widgetWithText(ListTile, '魔法飞弹'));
      expect(card, findsOneWidget);
      await tap(tester, castRow);
      expect(
        tester.widget<NativeCastSettlement>(receipt).cast['id'],
        command['requestId'],
      );
      await tap(tester, inside(pane, find.byTooltip('关闭工作区')));
      await tap(tester, key('use-spell:magic-missile'));
      expect(inside(pane, find.text('契约 · 1环 · 0/2')), findsOneWidget);
      expect(inside(pane, find.text('所选法术位已用尽或失效，请选择其他法术位。')), findsOneWidget);
      expect(tester.widget<FilledButton>(cast).onPressed, isNull);
    },
  );

  testWidgets(
    'the center remains visible after opening an entry far down the action list',
    (tester) async {
      await show(tester, 1400, longList: true);
      await tap(tester, key('combat-filter-all'));
      final last = key('inspect-feature:long-list-22');
      await tap(tester, last);
      expect(inside(pane, find.text('特性 22 的规则。')), findsOneWidget);
      expect(
        inside(pane, find.byTooltip('关闭工作区')).hitTestable(),
        findsOneWidget,
      );
      expect(last.hitTestable(), findsOneWidget);
      final search = find.widgetWithText(TextField, '搜索武器、法术、特性或伤害类型');
      await tap(tester, search);
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(pane, findsNothing);
    },
  );

  testWidgets('action search and rule pins work in the narrow V4 workspace', (
    tester,
  ) async {
    await show(tester, 1050);
    final search = find.widgetWithText(TextField, '搜索武器、法术、特性或伤害类型');
    await tap(tester, key('combat-filter-favorite'));
    expect(find.textContaining('还没有收藏行动'), findsOneWidget);
    await tap(tester, find.widgetWithText(OutlinedButton, '回到推荐'));
    expect(key('combat-card-spell:magic-missile'), findsOneWidget);
    await tester.enterText(search, 'nothing matches this');
    await tester.pumpAndSettle();
    expect(find.text('没有找到匹配的行动或法术。'), findsOneWidget);
    await tap(tester, find.widgetWithText(OutlinedButton, '清除搜索'));
    expect(tester.widget<TextField>(search).controller!.text, isEmpty);
    expect(key('combat-card-spell:magic-missile'), findsOneWidget);
    await tester.enterText(search, 'Arms 力量');
    await tester.pumpAndSettle();
    expect(key('combat-card-spell:magic-missile'), findsNothing);
    await tap(tester, key('inspect-spell:arms-of-hadar'));
    expect(inside(pane, find.text('源自哈达的卷须。')), findsOneWidget);
    expect(inside(pane, find.text('施放与配置')), findsOneWidget);
    expect(tester.getCenter(pane).dx, closeTo(525, 2));
    await tap(tester, inside(pane, find.widgetWithText(FilterChip, '固定对照')));
    expect(inside(pane, find.text('固定对照栏')), findsOneWidget);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await tester.pumpAndSettle();
    expect(pane, findsNothing);
    expect(key('combat-card-spell:arms-of-hadar'), findsOneWidget);
    await tap(tester, find.byTooltip('清除搜索'));
    await tap(tester, key('inspect-spell:magic-missile'));
    final pinned = inside(pane, find.widgetWithText(ListTile, '哈达之臂'));
    await tap(tester, pinned);
    expect(inside(pane, find.text('源自哈达的卷须。')), findsOneWidget);
  });

  testWidgets(
    'an ordinary saving throw spell casts without entering target names',
    (tester) async {
      final worker = await show(tester, 1050);
      final search = find.widgetWithText(TextField, '搜索武器、法术、特性或伤害类型');
      await tester.enterText(search, '哈达之臂');
      await tester.pumpAndSettle();
      await tap(tester, key('inspect-spell:arms-of-hadar'));
      await tap(tester, inside(pane, find.widgetWithText(ChoiceChip, '施放与配置')));
      expect(inside(pane, find.text('设置豁免目标')), findsNothing);
      expect(inside(pane, find.byType(TextField)), findsNothing);
      worker.accept = false;
      await tap(tester, inside(pane, find.widgetWithText(FilledButton, '施放')));
      final selection = jsonMap(worker.cast?['selection']);
      expect(selection['spellId'], 'arms-of-hadar');
      expect(selection['slotLevel'], 1);
      expect(jsonMap(selection['targets'])['targets'], [
        {'name': '桌上目标', 'metamagic': false},
      ]);
    },
  );

  testWidgets(
    'the cast workspace keeps mark options inline when choosing another slot',
    (tester) async {
      final worker = await show(tester, 1380, markingSpell: true);
      await tap(tester, key('use-spell:hex'));
      final target = inside(
        pane,
        find.widgetWithText(TextFormField, '标记目标名称（选填）'),
      );
      final ability = inside(
        pane,
        find.widgetWithText(DropdownButtonFormField<String>, '诅咒属性检定'),
      );
      final cast = inside(pane, find.widgetWithText(FilledButton, '施放'));
      expect(target, findsOneWidget);
      expect(find.byType(AlertDialog), findsNothing);
      expect(tester.widget<FilledButton>(cast).onPressed, isNotNull);
      await tester.enterText(target, '卫兵');
      await tester.pumpAndSettle();
      await pick<String>(tester, '诅咒属性检定', '感知');
      final picker = inside(
        pane,
        find.widgetWithText(DropdownButtonFormField<String>, '法术位'),
      );
      expect(
        tester.getTopLeft(picker).dy,
        greaterThan(tester.getBottomLeft(ability).dy),
      );
      await tap(tester, picker);
      await tap(tester, find.text('契约 · 1环 · 1/2').last);
      expect(
        tester
            .widget<EditableText>(inside(target, find.byType(EditableText)))
            .controller
            .text,
        '卫兵',
      );
      await tester.enterText(target, '哨兵');
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(cast).onPressed, isNotNull);
      worker.accept = false;
      await tap(tester, cast);
      expect(find.byType(AlertDialog), findsNothing);
      expect(target, findsOneWidget);
      final selection = jsonMap(worker.cast?['selection']);
      expect(selection, containsPair('pool', 'pact'));
      expect(selection['targetMark'], {
        'target': '哨兵',
        'eligibleCreature': true,
        'respectsCharmed': false,
        'hexAbility': 'wis',
      });
      worker.accept = true;
      await tap(tester, cast);
      expect(inside(pane, find.text('脆弱诅咒 · 施法结算')), findsOneWidget);
      expect(inside(pane, find.text('已施放')), findsOneWidget);
      expect(inside(pane, find.text('施法记录完整规则。')), findsNothing);
      expect(inside(pane, find.text('标记目标 · 哨兵')), findsOneWidget);
      await tap(tester, inside(pane, find.byTooltip('关闭工作区')));
      await tap(tester, key('use-spell:hex'));
      expect(inside(pane, find.text('标记目标 · 哨兵')), findsOneWidget);
      expect(inside(pane, find.text('专注剩余 60 分钟')), findsOneWidget);
      expect(inside(pane, find.text('记录目标归零')), findsOneWidget);
    },
  );

  testWidgets(
    'a spell requiring sight records current fog evidence inside its cast pane',
    (tester) async {
      final worker = await show(tester, 1380, fog: true);
      await tap(tester, key('use-spell:magic-missile'));
      final cast = inside(pane, find.widgetWithText(FilledButton, '施放'));
      final target = inside(
        pane,
        find.widgetWithText(TextFormField, '目标 1 名称（选填）'),
      );
      final verify = inside(
        pane,
        find.widgetWithText(OutlinedButton, '确认当前目标视线'),
      );
      expect(find.byType(AlertDialog), findsNothing);
      expect(tester.widget<FilledButton>(cast).onPressed, isNull);
      await tester.enterText(target, '卫兵');
      await tester.pumpAndSettle();
      await pick<String>(tester, '云雾视线 · 庭院', '视线穿过云雾');
      expect(tester.widget<OutlinedButton>(verify).onPressed, isNull);
      expect(tester.widget<FilledButton>(cast).onPressed, isNull);
      await pick<String>(tester, '云雾视线 · 庭院', '双方在区域外，视线不穿过云雾');
      await tap(tester, verify);
      await tester.enterText(target, '哨兵');
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(cast).onPressed, isNull);
      await pick<String>(tester, '云雾视线 · 庭院', '双方在区域外，视线不穿过云雾');
      await tap(tester, verify);
      await tap(tester, cast);
      expect(find.byType(AlertDialog), findsNothing);
      expect(inside(pane, find.text('魔法飞弹 · 施法结算')), findsOneWidget);
      final selection = jsonMap(worker.cast?['selection']);
      expect(records(jsonMap(selection['targets'])['targets']).single, {
        'name': '哨兵',
        'metamagic': false,
        'visual': {
          'observerId': 7,
          'revision': 1,
          'target': '哨兵',
          'targetInvisible': false,
          'otherObstruction': false,
          'fog': [
            {
              'castId': '11111111-1111-4111-8111-111111111111',
              'location': '庭院',
              'relation': 'clear',
            },
          ],
        },
      });
    },
  );

  testWidgets(
    'a small window opens the same rules as a bottom sheet and closes via backdrop',
    (tester) async {
      await show(tester, 650);
      await tap(tester, key('inspect-spell:magic-missile'));
      expect(tester.getBottomLeft(pane).dy, closeTo(1100, 3));
      expect(inside(pane, key('combat-workspace-handle')), findsOneWidget);
      expect(inside(pane, find.text('魔法飞弹')), findsOneWidget);
      await tester.tapAt(const Offset(12, 12));
      await tester.pumpAndSettle();
      expect(pane, findsNothing);
    },
  );
}

class _WorkspaceWorker implements RulesClient {
  _WorkspaceWorker(
    this.longList, {
    required this.retainedShape,
    required this.legacyArmor,
    required this.markingSpell,
    required this.fog,
    this.surge,
    this.shapeFixture,
  });

  final bool longList, retainedShape, legacyArmor, markingSpell, fog;
  final Json? surge, shapeFixture;
  bool shapeEnded = false;
  Json? patch;
  Json? cast;
  bool accept = true;
  final followUps = <(String, Json)>[];

  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Object? body,
    int? revision,
    int? buildRevision,
  }) async {
    if (shapeFixture case final fixture?) {
      switch (path) {
        case '/desktop/combat/7':
          return fixture[shapeEnded ? 'ended' : 'active'];
        case '/characters/7/wild-shape-forms':
          return fixture['catalogue'];
      }
    }
    if (path != '/desktop/combat/7') throw StateError(path);
    final targetMark = jsonMap(jsonMap(cast?['selection'])['targetMark']);
    return {
      'suggestedActions': [
        'spell:magic-missile',
        if (markingSpell) 'spell:hex',
      ],
      if (fog)
        'spellCasting': {
          'targetVisibility': {
            'observerId': 7,
            'revision': 1,
            'canSee': true,
            'fog': [
              {
                'castId': '11111111-1111-4111-8111-111111111111',
                'location': '庭院',
              },
            ],
          },
        },
      if (legacyArmor) ...{
        'turnMode': patch == null ? 'tracked' : 'manual',
        if (patch == null)
          'initiative': {
            'encounter': {'id': 'test-encounter'},
          },
        'armorNotice': {
          'spellIssue': '未熟练穿戴：软甲；暂时不能施法。',
          'stealth': [
            {'name': '软甲', 'nameEn': 'Padded Armor'},
          ],
        },
      },
      if (surge != null)
        'classActions': {
          'sorcerer': {'surge': surge},
        }
      else if (retainedShape)
        'classActions': {
          'ownTurn': true,
          'druid': {
            'shape': {
              'id': 'retained-wolf',
              'form': {
                'id': 'wolf',
                'name': '狼',
                'nameEn': 'Wolf',
                'maxHp': 11,
              },
              'currentHp': 8,
              'remainingSeconds': 3600,
            },
          },
          'druidControls': {
            'active': true,
            'limits': {'enabled': false},
            'bonusReady': true,
            'body': {'hp': 20, 'max': 20},
            'movement': {'walk': 40},
          },
        },
      if (longList)
        'actions': [
          for (var n = 1; n <= 22; n++)
            {
              'id': 'feature:long-list-$n',
              'name': '特性 $n',
              'category': 'other',
              'description': '特性 $n 的规则。',
            },
        ],
      'spells': [
        if (markingSpell)
          {
            'id': 'spell:hex',
            'spellId': 'hex',
            'name': '脆弱诅咒',
            'category': 'bonus',
            'spell': {'spell_id': 'hex', 'level': 1},
            'sources': ['warlock'],
            'defaultSlotId': 'regular:1',
            'quickSlotIds': null,
            'slots': [
              for (final (id, label) in [('regular:1', '普通'), ('pact', '契约')])
                {
                  'id': id,
                  'label': label,
                  'level': 1,
                  'remaining': 1,
                  'availability': '1/2',
                  'pact': id == 'pact',
                },
            ],
          },
        {
          'id': 'spell:magic-missile',
          'spellId': 'magic-missile',
          'name': '魔法飞弹',
          'nameEn': 'Magic Missile',
          'category': 'action',
          'spell': {'spell_id': 'magic-missile', 'level': 1},
          'sources': ['wizard'],
          'defaultSlotId': 'regular:2',
          if (fog)
            'targetVisibility': {'visibleTarget': true, 'fogRequired': true},
          'summary': {
            'zh': {'timing': '动作', 'damage': '1d4+1 力场'},
          },
          'slots': [
            {
              'id': 'regular:1',
              'label': '普通',
              'level': 1,
              'remaining': 0,
              'availability': '0/4',
            },
            {
              'id': 'regular:2',
              'label': '普通',
              'level': 2,
              'remaining': 1,
              'availability': '1/2',
            },
            {
              'id': 'pact',
              'label': '契约',
              'level': 1,
              'remaining': cast != null && accept ? 0 : 1,
              'availability': cast != null && accept ? '0/2' : '1/2',
              'pact': true,
            },
          ],
        },
        {
          'id': 'spell:arms-of-hadar',
          'spellId': 'arms-of-hadar',
          'name': '哈达之臂',
          'nameEn': 'Arms of Hadar',
          'category': 'action',
          'spell': {
            'spell_id': 'arms-of-hadar',
            'level': 1,
            'desc_zh': '源自哈达的卷须。',
          },
          'summary': {
            'zh': {'roll': '力量 DC 16'},
          },
          'save': {'ability': 'str', 'dc': 16},
          'defaultTargets': {
            'targets': [
              {'name': '桌上目标', 'metamagic': false},
            ],
            'eligibleTargets': true,
          },
          'defaultSlotId': 'regular:1',
          'slots': [
            {
              'id': 'regular:1',
              'label': '普通',
              'level': 1,
              'remaining': 1,
              'availability': '1/2',
            },
          ],
        },
      ],
      'activity': [
        if (cast != null)
          {
            'kind': 'cast',
            'id': cast!['requestId'],
            'name': markingSpell ? '脆弱诅咒' : '魔法飞弹',
            'detail': '消耗 1 个 1 环契约法术位',
          },
      ],
      'casts': [
        {'id': 'other-cast', 'spellId': 'shield', 'name': '护盾术'},
        if (cast != null)
          {
            'id': cast!['requestId'],
            'spellId': markingSpell ? 'hex' : 'magic-missile',
            'name': markingSpell ? '脆弱诅咒' : '魔法飞弹',
            if (markingSpell)
              'rolls': {
                'profile': {'rules': '施法记录完整规则。'},
              },
            if (markingSpell && targetMark.isNotEmpty) ...{
              'markActive': true,
              'mark': {
                'target': targetMark['target'],
                'hexAbility': targetMark['hexAbility'],
                'state': 'active',
                'remainingSeconds': 3600,
              },
            },
            if (!markingSpell) 'missileCount': 3,
          },
      ],
    };
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
