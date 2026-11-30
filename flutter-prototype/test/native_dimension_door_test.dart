import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_dimension_door.dart';
import 'native_sorcerer_learning_test.dart' show pick;

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  for (final failed in [false, true]) {
    testWidgets('Dimension Door binds an original receipt with failed=$failed', (
      tester,
    ) async {
      final calls = <(String, Json)>[];
      final language = failed
          ? DesktopLanguage.english
          : DesktopLanguage.chinese;
      final l = language.text;
      await tester.pumpWidget(
        MaterialApp(
          locale: language.locale,
          supportedLocales: DesktopLanguage.supportedLocales,
          localizationsDelegates: const [
            DesktopLanguage.delegate,
            ...GlobalMaterialLocalizations.delegates,
          ],
          home: Scaffold(
            body: SingleChildScrollView(
              child: NativeDimensionDoor(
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
        ),
      );
      await _tap(
        tester,
        find.text(l('接受任意门同行传送', 'Resolve accompanying Dimension Door')),
      );
      await _tap(tester, find.text(l('查找同行施法', 'Find caster')));
      expect(find.byType(AlertDialog), findsNothing);
      expect(
        find.text(
          failed
              ? 'Destination 塔楼 is occupied · Base force damage 18'
              : '抵达 塔楼',
        ),
        findsOneWidget,
      );
      final submit = find.widgetWithText(
        FilledButton,
        l('结算并更新双方回执', 'Resolve and update both receipts'),
      );
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      final confirm = find.text(
        l(
          '确认本卡是施法时在 5 尺内且自愿同行的同伴，尚未结算此结果',
          'Confirm this is the named willing companion within 5 ft at casting and the result has yet to be applied.',
        ),
      );
      if (failed) {
        await _tap(tester, confirm);
        expect(tester.widget<FilledButton>(submit).onPressed, isNotNull);
        await _tap(tester, find.text('Scene force resistance'));
        expect(tester.widget<FilledButton>(submit).onPressed, isNull);
        await tester.enterText(
          find.widgetWithText(TextField, 'Scene defense source'),
          '力场护符',
        );
        await tester.pumpAndSettle();
      } else {
        expect(find.text('场景力场抗性'), findsNothing);
      }
      await _tap(tester, confirm);
      await _tap(tester, submit);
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
    });
  }

  testWidgets(
    'old cast migration requires both confirmations and every copy revision',
    (tester) async {
      final calls = <(String, Json)>[];
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: NativeDimensionDoor(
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
        ),
      );
      await _tap(tester, find.text('恢复旧任意门同伴回执'));
      await pick<String>(tester, '选择旧回执', '图书馆');
      await _tap(tester, find.text('核对全部现存副本'));
      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text('#11 · 副本 · 同伴 · 图书馆 · 成功传送'), findsOneWidget);
      await _tap(tester, find.text('已核对全部副本，本卡是此次施法的原施法者'));
      final submit = find.widgetWithText(FilledButton, '登记原施法者');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await _tap(tester, find.text('同伴的位置及失败伤害尚未在任何角色卡或场景中结算'));
      await _tap(tester, submit);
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
