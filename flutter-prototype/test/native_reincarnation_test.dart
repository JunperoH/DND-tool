import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_reincarnation.dart';
import '../lib/rules_client.dart';

class _Rules implements RulesClient {
  final requests = <(String, Object?)>[];

  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Object? body,
    int? revision,
    int? buildRevision,
  }) async {
    requests.add((path, body));
    if (path.endsWith('/sources')) {
      return {
        'known': {
          'languages': ['common'],
        },
        'uncertain': {
          'skills': ['perception'],
        },
        'sharedSpells': [
          {
            'spellId': 'light',
            'classIds': ['sorcerer'],
            'level': 0,
          },
        ],
      };
    }
    if (path == '/races')
      return [
        {'id': 'human', 'name_zh': '人类'},
      ];
    if (path == '/rules/labels') {
      return [
        {'id': 'perception', 'name_zh': '察觉'},
        {'id': 'light', 'name_zh': '光亮术'},
        {'id': 'sorcerer', 'name_zh': '术士'},
      ];
    }
    final complete = jsonList(jsonMap(body)['choices']).isNotEmpty;
    const choice = {
      'id': 'racial-language',
      'owner_type': 'race',
      'owner_id': 'human',
      'name_zh': '额外语言',
      'choose_count': 1,
      'options': [
        {'option_type': 'language', 'option_id': 'elvish', 'name_zh': '精灵语'},
      ],
    };
    return {
      'revision': 5,
      'ready': complete,
      'maxHp': 18,
      'groups': [choice],
      'missing': [if (!complete) choice],
      'snapshot': {'armorClass': 13, 'speed': 30},
    };
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  testWidgets(
    'reincarnation freezes the body, reviews sources and records restored HP',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1200, 1100));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final engine = _Rules();
      final commands = <Json>[];
      Future<void> view(String status) async {
        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: SingleChildScrollView(
                child: NativeReincarnation(
                  state: {
                    'events': [
                      {
                        'id': 'death',
                        'status': status,
                        if (status == 'pending-body')
                          'selected': {
                            'body': {'raceId': 'human'},
                            'roll': 52,
                          },
                      },
                    ],
                  },
                  character: {
                    'id': 2,
                    'revision': status == 'pending-soul' ? 4 : 5,
                  },
                  engine: engine,
                  busy: false,
                  commit: (command) async {
                    commands.add(command);
                    return true;
                  },
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
      }

      Future<void> press(String label) async {
        final widget = find.text(label).last;
        await tester.ensureVisible(widget);
        await tester.tap(widget);
        await tester.pumpAndSettle();
      }

      await view('pending-soul');
      await press('处理死亡资格和灵魂意愿');
      await press('是否返回新身体');
      await press('愿意返回');
      await press('确认死者为类人生物，且灵魂自由、愿意返回');
      await press('保存灵魂决定');
      expect(commands.single, {
        'type': 'soul',
        'eventId': 'death',
        'expectedRevision': 4,
        'choice': {
          'returns': true,
          'humanoid': true,
          'soulFree': true,
          'willing': true,
          'body': {'kind': 'roll'},
        },
      });

      await view('pending-body');
      expect(find.text('新身体 · 人类 · d100 = 52'), findsOneWidget);
      final preview = find.widgetWithText(OutlinedButton, '预览新身体和规则选择');
      expect(tester.widget<OutlinedButton>(preview).onPressed, isNull);
      await press('保留技能熟练 · 察觉');
      await press('光亮术 · 保留职业来源');
      await press('术士');
      await press('已核对职业、背景与其他非种族来源');
      await press('预览新身体和规则选择');
      expect(find.text('还有 1 组必选项需要填写。'), findsOneWidget);
      expect(find.text('确认复活生命并落实新身体'), findsNothing);
      await press('精灵语');
      await press('预览新身体和规则选择');
      await press('确认复活生命并落实新身体');
      await tester.enterText(
        find.widgetWithText(TextField, '转生后生命（1–18）'),
        '7',
      );
      await tester.enterText(
        find.widgetWithText(TextField, '生命裁定说明'),
        '主持人裁定恢复 7 点生命',
      );
      await tester.pumpAndSettle();
      await press('复活并保存角色');
      final previewRequest = engine.requests
          .where((row) => row.$1.endsWith('/preview'))
          .last
          .$2;
      expect(commands.last, {
        ...jsonMap(previewRequest),
        'type': 'finish',
        'expectedRevision': 5,
        'hitPoints': 7,
        'hpRuling': '主持人裁定恢复 7 点生命',
      });
      expect(jsonMap(commands.last['review'])['skills'], ['perception']);
    },
  );
}
