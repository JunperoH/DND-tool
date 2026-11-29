import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_cast_settlement.dart';
import '../lib/native_combat.dart';
import '../lib/native_combat_workspace.dart';
import '../lib/rules_client.dart';
import '../lib/theme.dart';
import 'native_cleric_bard_test.dart' show press;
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
}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = Size(width, 1100);
  addTearDown(tester.view.resetDevicePixelRatio);
  addTearDown(tester.view.resetPhysicalSize);
  final worker = _WorkspaceWorker(longList);
  Json character = {'id': 7, 'revision': 1, 'current_hp': 20, 'max_hp': 20};
  await tester.pumpWidget(
    MaterialApp(
      theme: v4Theme(),
      home: Scaffold(
        body: SingleChildScrollView(
          child: StatefulBuilder(
            builder: (context, refresh) => NativeCombat(
              engine: worker,
              character: character,
              action: (command) async {
                worker.cast = command;
                if (!worker.accept) return false;
                refresh(() => character = {...character, 'revision': 2});
                return true;
              },
              patch: (_) async => true,
              command: (name, data) async {
                worker.followUps.add((name, data));
                return true;
              },
              reincarnate: (_) async => true,
              repairSorcererLearning: (_) async => true,
              editCharacter: () {},
              busy: false,
            ),
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return worker;
}

void main() {
  testWidgets(
    'wide V4 keeps actions and resources visible, shares the chosen slot and opens the exact receipt',
    (tester) async {
      final worker = await show(tester, 1400);
      final card = key('combat-card-spell:magic-missile');
      expect(card, findsOneWidget);
      expect(pane, findsNothing);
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
      await tester.enterText(
        inside(pane, find.widgetWithText(TextFormField, '目标 1')),
        '守卫',
      );
      await tester.pump();
      await tap(tester, inside(pane, find.text('所有目标均可见且在范围内')));
      await tap(tester, inside(pane, find.text('掷飞弹伤害')));
      final (followUp, payload) = worker.followUps.single;
      expect(followUp, 'surge-missile-roll');
      expect(payload, {
        'castId': command['requestId'],
        'targetsVisibleInRange': true,
        'targets': [
          {'name': '守卫', 'darts': 3},
        ],
      });

      await tap(tester, inside(pane, find.byTooltip('关闭工作区')));
      await tap(tester, find.widgetWithText(ChoiceChip, '施法结算'));
      await press(tester, '打开结算记录');
      expect(
        tester.widget<NativeCastSettlement>(receipt).cast['id'],
        command['requestId'],
      );
      await tap(tester, inside(pane, find.byTooltip('关闭工作区')));
      await tap(tester, find.widgetWithText(ChoiceChip, '行动与法术'));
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
    },
  );

  testWidgets('action search and rule pins work in the narrow V4 workspace', (
    tester,
  ) async {
    await show(tester, 1050);
    final search = find.widgetWithText(TextField, '搜索武器、法术、特性或伤害类型');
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
    'a small window opens the same rules as a bottom sheet and closes via backdrop',
    (tester) async {
      await show(tester, 650);
      await tap(tester, key('inspect-spell:magic-missile'));
      expect(tester.getBottomLeft(pane).dy, closeTo(1100, 3));
      expect(inside(pane, find.text('魔法飞弹')), findsOneWidget);
      await tester.tapAt(const Offset(12, 12));
      await tester.pumpAndSettle();
      expect(pane, findsNothing);
    },
  );
}

class _WorkspaceWorker implements RulesClient {
  _WorkspaceWorker(this.longList);

  final bool longList;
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
    if (path != '/desktop/combat/7') throw StateError(path);
    return {
      'suggestedActions': ['spell:magic-missile'],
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
        {
          'id': 'spell:magic-missile',
          'spellId': 'magic-missile',
          'name': '魔法飞弹',
          'nameEn': 'Magic Missile',
          'category': 'action',
          'spell': {'spell_id': 'magic-missile', 'level': 1},
          'sources': ['wizard'],
          'defaultSlotId': 'regular:2',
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
        },
      ],
      'casts': [
        {'id': 'other-cast', 'spellId': 'shield', 'name': '护盾术'},
        if (cast != null)
          {
            'id': cast!['requestId'],
            'spellId': 'magic-missile',
            'name': '魔法飞弹',
            'missileCount': 3,
          },
      ],
    };
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
