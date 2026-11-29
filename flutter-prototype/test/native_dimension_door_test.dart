import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_dimension_door.dart';

void main() {
  for (final failed in [false, true]) {
    testWidgets(
      'Dimension Door binds an original receipt with failed=$failed',
      (tester) async {
        final calls = <(String, Json)>[];
        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: NativeDimensionDoor(
                character: {'id': 9, 'revision': 2, 'name': '同伴'},
                view: {},
                busy: false,
                readCandidates: () async => {
                  'revision': 2,
                  'candidates': [
                    {
                      'castId': 'door',
                      'casterId': 15,
                      'casterName': '施法者',
                      'casterRevision': 3,
                      'failed': failed,
                      'forceDamage': failed ? 18 : 0,
                      'to': '塔楼',
                      'plane': 'Material',
                    },
                  ],
                },
                readReview: (_) async => {},
                command: (type, payload) async {
                  calls.add((type, payload));
                  return true;
                },
              ),
            ),
          ),
        );
        await tester.tap(find.text('查找同行施法'));
        await tester.pumpAndSettle();
        expect(
          find.text(failed ? '落点 塔楼 被占据 · 基础力场伤害 18' : '抵达 塔楼'),
          findsOneWidget,
        );
        final submit = find.widgetWithText(FilledButton, '结算并更新双方回执');
        expect(tester.widget<FilledButton>(submit).onPressed, isNull);
        if (failed) {
          await tester.tap(find.text('场景力场抗性'));
          await tester.pumpAndSettle();
          await tester.enterText(
            find.widgetWithText(TextField, '场景防御来源'),
            '力场护符',
          );
          await tester.pumpAndSettle();
        } else {
          expect(find.text('场景力场抗性'), findsNothing);
        }
        final confirm = find.text('确认本卡是施法时在 5 尺内且自愿同行的同伴，尚未结算此结果');
        await tester.ensureVisible(confirm);
        await tester.tap(confirm);
        await tester.pumpAndSettle();
        await tester.tap(submit);
        await tester.pumpAndSettle();
        expect(calls.single.$1, 'dimension-door-companion');
        expect(calls.single.$2, {
          'casterId': 15,
          'casterRevision': 3,
          'castId': 'door',
          'plane': 'Material',
          'confirmed': true,
          if (failed)
            'defense': {
              'external': {
                'source': '力场护符',
                'confirmed': true,
                'resistant': true,
              },
            },
        });
      },
    );
  }

  testWidgets(
    'old cast migration requires both confirmations and every copy revision',
    (tester) async {
      final calls = <(String, Json)>[];
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: NativeDimensionDoor(
              character: {'id': 9, 'revision': 4, 'name': '施法者'},
              busy: false,
              view: {
                'casts': [
                  {
                    'id': 'old-door',
                    'dimensionDoor': {'companionPending': true, 'to': '图书馆'},
                  },
                ],
              },
              readCandidates: () async => {},
              readReview: (id) async => {
                'castId': id,
                'revision': 4,
                'eligible': true,
                'copies': [
                  {
                    'characterId': 9,
                    'revision': 4,
                    'name': '施法者',
                    'companion': '同伴',
                    'to': '图书馆',
                    'failed': false,
                  },
                  {
                    'characterId': 11,
                    'revision': 8,
                    'name': '副本',
                    'companion': '同伴',
                    'to': '图书馆',
                    'failed': false,
                  },
                ],
              },
              command: (type, payload) async {
                calls.add((type, payload));
                return true;
              },
            ),
          ),
        ),
      );
      await tester.tap(find.text('核对旧回执 · 图书馆'));
      await tester.pumpAndSettle();
      expect(find.text('#11 · 副本 · 同伴 · 图书馆 · 成功传送'), findsOneWidget);
      await tester.tap(find.text('已核对全部副本，本卡是此次施法的原施法者'));
      await tester.pumpAndSettle();
      final submit = find.widgetWithText(FilledButton, '登记原施法者');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await tester.tap(find.text('同伴的位置及失败伤害尚未在任何角色卡或场景中结算'));
      await tester.pumpAndSettle();
      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(calls.single.$1, 'dimension-door-migrate');
      expect(calls.single.$2, {
        'castId': 'old-door',
        'copies': [
          {'characterId': 9, 'revision': 4},
          {'characterId': 11, 'revision': 8},
        ],
        'originalConfirmed': true,
        'unresolvedConfirmed': true,
      });
    },
  );
}
