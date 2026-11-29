import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_cast_settlement.dart';
import '../lib/native_combat.dart';
import '../lib/native_combat_activity.dart';
import '../lib/native_ui.dart';
import '../lib/rules_client.dart';
import '../lib/theme.dart';
import 'native_cleric_bard_test.dart' show press;

Future<void> _tab(WidgetTester tester, String label) async {
  final chip = find.widgetWithText(ChoiceChip, label);
  await tester.ensureVisible(chip);
  await tester.tap(chip);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'the V4 dock keeps rest available and routes skills and casts to their real panels',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(1550, 1300);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      final worker = _CombatWorker();
      Json character = {
        'id': 1,
        'revision': 1,
        'current_hp': 8,
        'max_hp': 8,
        'combat_state_json': {'notes': _oldNotes},
      };
      await tester.pumpWidget(
        MaterialApp(
          theme: v4Theme(),
          home: Scaffold(
            body: SingleChildScrollView(
              child: StatefulBuilder(
                builder: (context, redraw) => NativeCombat(
                  engine: worker,
                  character: character,
                  action: (_) async => true,
                  patch: (patch) async {
                    worker.saved = jsonMap(patch['combat_state_json']);
                    redraw(
                      () => character = {...character, ...patch, 'revision': 2},
                    );
                    return true;
                  },
                  command: (_, _) async => true,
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
      expect(find.text('资源'), findsOneWidget);
      expect(find.text('休息'), findsOneWidget);
      expect(find.text('专注 · 祝福术'), findsOneWidget);
      expect(find.text('近期掷骰与施法'), findsNothing);

      await _tab(tester, '检定');
      expect(find.text('资源'), findsNothing);
      expect(find.text('休息'), findsOneWidget);
      await press(tester, '隐匿');
      expect(find.byType(AlertDialog), findsOneWidget);
      expect(worker.preview, containsPair('skill', 'stealth'));
      expect(worker.preview, containsPair('attribute', 'dex'));
      await press(tester, '取消');

      await _tab(tester, '行动与法术');
      await _tab(tester, '战报');
      final activity = find.byType(NativeCombatActivity);
      final cast = find.descendant(of: activity, matching: find.text('祝福术'));
      await tester.ensureVisible(cast);
      await tester.tap(cast);
      await tester.pumpAndSettle();
      final settle = tester.widget<NativeCastSettlement>(
        find.byType(NativeCastSettlement),
      );
      expect(settle.cast['id'], 'bless-cast');

      await press(tester, '查看记录');
      await _tab(tester, '豁免');
      expect(find.text('对手豁免'), findsOneWidget);
      expect(find.text('自己的攻击'), findsNothing);
      await press(tester, '写备注');
      await tester.enterText(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.byType(TextField),
        ),
        '  回合结束前解除专注  ',
      );
      await tester.pump();
      await press(tester, '保存备注');
      final notes = records(worker.saved?['notes']);
      expect(notes.map((row) => row['text']), ['回合结束前解除专注', '旧备注']);
      expect(find.text('回合结束前解除专注'), findsOneWidget);
    },
  );

  testWidgets(
    'activity keeps the note draft on failure and opens a feature in place',
    (tester) async {
      final saves = <String>[];
      await tester.pumpWidget(
        MaterialApp(
          theme: v4Theme(),
          home: Scaffold(
            body: NativeCombatActivity(
              view: const {},
              features: const [
                {'name': '回气', 'description': '恢复战士生命值。'},
              ],
              openCast: (_) {},
              saveNote: (text) async {
                saves.add(text);
                return saves.length == 2;
              },
              busy: false,
            ),
          ),
        ),
      );
      await press(tester, '回气');
      expect(find.text('恢复战士生命值。'), findsOneWidget);
      await press(tester, '查看记录');
      await press(tester, '写备注');
      await tester.enterText(find.byType(TextField), '伤害已登记');
      await tester.pump();
      await press(tester, '保存备注');
      expect(find.text('备注未保存，草稿已保留。'), findsOneWidget);
      expect(find.text('伤害已登记'), findsOneWidget);
      await press(tester, '保存备注');
      expect(find.byType(AlertDialog), findsNothing);
      expect(saves, ['伤害已登记', '伤害已登记']);
    },
  );
}

const _oldNotes = [
  {'id': 'old-note', 'at': '2026-11-29T01:00:00Z', 'text': '旧备注'},
];

class _CombatWorker implements RulesClient {
  Json? preview, saved;

  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Object? body,
    int? revision,
    int? buildRevision,
  }) async {
    if (path.endsWith('ability-check-plan')) {
      preview = jsonMap(body);
      return {'bonus': 3, 'mode': 'normal'};
    }
    if (path != '/desktop/combat/1') throw StateError(path);
    return {
      'rests': const {},
      'rest': {'life': 'alive', 'revision': saved == null ? 1 : 2},
      'concentration': 'bless',
      'spells': [
        {
          'id': 'spell:bless',
          'name': '祝福术',
          'spell': {'spell_id': 'bless', 'level': 1},
        },
      ],
      'checks': {
        'skills': {
          'stealth': ['dex', '隐匿', 'Stealth'],
        },
        'abilityCheck': {'revision': 1},
      },
      'history': [
        {
          'id': 'attack',
          'at': '2026-11-29T01:10:00Z',
          'name': '自己的攻击',
          'total': 15,
        },
      ],
      'casts': [
        {'id': 'bless-cast', 'at': '2026-11-29T01:02:00Z', 'name': '祝福术'},
      ],
      'activity': {
        'events': [
          {
            'id': 'save',
            'at': '2026-11-29T01:03:00Z',
            'name': '对手豁免',
            'savingThrow': true,
          },
        ],
        'notes': saved?['notes'] ?? _oldNotes,
      },
    };
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
