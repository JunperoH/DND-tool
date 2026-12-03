import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_ui.dart';
import '../lib/native_wild_magic.dart';
import '../lib/native_wild_surge_choices.dart';

Future<void> showSurge(
  WidgetTester tester,
  List<(String, Json)> calls, {
  int? face,
  int? flumphCount,
  Json effects = const {},
}) async {
  await tester.binding.setSurfaceSize(const Size(1100, 1000));
  addTearDown(() => tester.binding.setSurfaceSize(null));
  await tester.pumpWidget(
    MaterialApp(
      home: Scaffold(
        body: SingleChildScrollView(
          child: NativeWildMagic(
            ability: 'wild-magic-surge',
            view: {
              'classActions': {
                'ownTurn': true,
                'sorcerer': {
                  'surge': {
                    'casterName': '术士',
                    'records': [
                      if (face != null)
                        {
                          'id': 'surge',
                          'name': '浪涌施法',
                          'rolls': [face],
                          'choice': 0,
                          if (flumphCount != null) 'flumphCount': flumphCount,
                        },
                    ],
                    ...effects,
                  },
                },
              },
            },
            command: (action, payload) async {
              calls.add((action, payload));
              return true;
            },
            busy: false,
          ),
        ),
      ),
    ),
  );
}

Future<void> press(WidgetTester tester, String text) async {
  final target = find.text(text);
  await tester.ensureVisible(target);
  await tester.tap(target);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('all d100 faces render exactly one primary settlement entry', (
    tester,
  ) async {
    expect(
      surgeAutomaticEffects.keys.toSet().intersection(
        surgeSpecialEffects.keys.toSet(),
      ),
      isEmpty,
    );
    expect({
      ...surgeAutomaticEffects.keys,
      ...surgeSpecialEffects.keys,
    }, hasLength(50));
    for (var face = 1; face <= 100; face++) {
      final calls = <(String, Json)>[];
      await showSurge(tester, calls, face: face);
      final band = surgeBand(face);
      final label =
          surgeAutomaticEffects[band] ??
          (band == 37 ? '掷 1d6 决定气孢数量' : surgeSpecialEffects[band]!);
      expect(
        find.widgetWithText(FilledButton, label),
        findsOneWidget,
        reason: 'd100 $face',
      );
      expect(find.byType(FilledButton), findsOneWidget, reason: 'd100 $face');
      if (surgeAutomaticEffects.containsKey(band)) {
        await press(tester, label);
        expect(calls.single.$1, 'wild-surge-effect', reason: 'd100 $face');
        expect(calls.single.$2, {'id': 'surge'}, reason: 'd100 $face');
      } else if (band != 37) {
        await press(tester, label);
        expect(find.byType(AlertDialog), findsOneWidget, reason: 'd100 $face');
        expect(calls, isEmpty, reason: 'd100 $face');
        await press(tester, '取消');
      }
    }
    expect(surgeAutomaticEffects[39], '掷 2d10 并恢复生命');
    expect(surgeAutomaticEffects[97], '附近响起音乐');
  });

  testWidgets(
    'roll the flumph count before entering exactly that many placements',
    (tester) async {
      final calls = <(String, Json)>[];
      await showSurge(tester, calls, face: 38);
      await press(tester, '掷 1d6 决定气孢数量');
      expect(calls.single.$1, 'wild-surge-flumph-count');
      await showSurge(tester, calls, face: 38, flumphCount: 2);
      await press(tester, '放置气孢');
      final submit = find.widgetWithText(FilledButton, '登记放置');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      expect(find.text('气孢 3 的名称'), findsNothing);
      for (var index = 0; index < 2; index++) {
        await tester.enterText(
          find.widgetWithText(TextField, '气孢 ${index + 1} 的名称'),
          '气孢-${index + 1}',
        );
        await tester.enterText(
          find.widgetWithText(TextField, '位置').at(index),
          '区域-${index + 1}',
        );
        await tester.enterText(
          find.widgetWithText(TextField, '距离（尺）').at(index),
          '${index + 1}',
        );
      }
      for (final text in ['已在场景中将所有生物放入未被占据的空间', '由主持人控制', '气孢恐惧施法者']) {
        await press(tester, text);
      }
      await press(tester, '登记放置');
      final choice = jsonMap(calls.last.$2['flumphs']);
      expect(calls.last.$1, 'wild-surge-effect');
      expect(records(choice['creatures']).map((row) => row['creature']), [
        '气孢-1',
        '气孢-2',
      ]);
      expect(choice['frightenedOfCaster'], isTrue);
    },
  );

  testWidgets('same-level regular and pact slots require a pool choice', (
    tester,
  ) async {
    final calls = <(String, Json)>[];
    await showSurge(
      tester,
      calls,
      face: 59,
      effects: {
        'restoreSlots': [
          {'pool': 'regular', 'level': 1, 'label': '普通'},
          {'pool': 'pact', 'level': 1, 'label': '契约'},
        ],
      },
    );
    await press(tester, '恢复一个法术位');
    final submit = find.widgetWithText(FilledButton, '确认恢复');
    expect(tester.widget<FilledButton>(submit).onPressed, isNull);
    await press(tester, '最低环位中要恢复的法术位');
    await press(tester, '契约 · 1 环');
    await press(tester, '确认恢复');
    expect(calls.single.$2, {'id': 'surge', 'pool': 'pact'});
  });

  testWidgets('lightning shows the shared damage for each creature', (
    tester,
  ) async {
    final calls = <(String, Json)>[];
    await showSurge(
      tester,
      calls,
      effects: {
        'lightning': [
          {
            'id': 'lightning',
            'base': 27,
            'rolls': [6, 7, 8, 6],
            'targets': [
              {'name': '狼', 'applied': false},
              {'name': '地精', 'applied': false},
            ],
          },
          {
            'id': 'earlier-lightning',
            'base': 27,
            'rolls': [6, 7, 8, 6],
            'targets': [
              {'name': '守卫', 'applied': true, 'finalDamage': 13},
            ],
          },
        ],
      },
    );
    expect(find.text('狼 · 27 点闪电伤害'), findsOneWidget);
    expect(find.text('地精 · 27 点闪电伤害'), findsOneWidget);
    expect(find.text('守卫 · 13 点闪电伤害'), findsOneWidget);
    expect(find.text('结算闪电 · 地精'), findsNothing);
    expect(calls, isEmpty);
  });

  testWidgets('piercing vulnerability is shown while its duration remains', (
    tester,
  ) async {
    await showSurge(
      tester,
      [],
      effects: {
        'piercing': [
          {
            'id': 'active',
            'seconds': 6,
            'others': [
              {'name': '狼', 'applied': false},
            ],
          },
          {
            'id': 'expired',
            'seconds': 0,
            'others': [
              {'name': '地精', 'applied': false},
            ],
          },
        ],
      },
    );
    expect(find.text('浪涌穿刺易伤'), findsOneWidget);
    expect(find.text('狼'), findsOneWidget);
    expect(find.text('地精'), findsNothing);
  });

  testWidgets('necrotic healing only opens after self and target settle', (
    tester,
  ) async {
    final calls = <(String, Json)>[];
    Json effects(int? targetDamage) => {
      'necrotic': [
        {
          'id': 'necrotic',
          'roll': 7,
          'selfDamage': 3,
          'others': [
            {'name': '狼', 'damage': targetDamage},
          ],
        },
      ],
    };
    await showSurge(tester, calls, effects: effects(null));
    final heal = find.widgetWithText(FilledButton, '按实际伤害总和治疗本卡');
    expect(tester.widget<FilledButton>(heal).onPressed, isNull);
    await press(tester, '结算黯蚀 · 狼');
    await press(tester, '登记实际伤害');
    expect(calls.single.$1, 'wild-surge-necrotic-target');
    expect(calls.single.$2['finalDamage'], 7);
    await showSurge(tester, calls, effects: effects(7));
    await press(tester, '按实际伤害总和治疗本卡');
    expect(calls.last.$1, 'wild-surge-necrotic-heal');
  });

  testWidgets('manual light tracks the next confirmed end for each target', (
    tester,
  ) async {
    final calls = <(String, Json)>[];
    await showSurge(
      tester,
      calls,
      effects: {
        'manual': true,
        'glows': [
          {
            'id': 'light',
            'seconds': 30,
            'targets': [
              {'name': '地精', 'lastTurn': 2, 'blind': true, 'synced': true},
            ],
          },
        ],
      },
    );
    await press(tester, '记录该目标回合结束');
    expect(find.text('地精 · 第 3 次回合结束记录'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, '结束回合时的距离（尺）'), '6');
    await tester.pumpAndSettle();
    await press(tester, '该生物已结束自己的回合，位置和免疫已核对');
    await press(tester, '应用该回合的目盲状态');
    expect(calls.single.$1, 'wild-surge-glow-turn');
    expect(calls.single.$2, {
      'id': 'light',
      'name': '地精',
      'feet': 6,
      'targetTurn': 3,
      'targetTurnEnded': true,
      'immune': false,
    });
  });
}
