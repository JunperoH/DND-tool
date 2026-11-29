import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_sorcerer_learning.dart';
import 'native_cleric_bard_test.dart' show Commands, press, showPanel;

Future<void> pick<T>(WidgetTester tester, String label, String choice) async {
  final field = find.widgetWithText(DropdownButtonFormField<T>, label);
  await tester.ensureVisible(field);
  await tester.tap(field);
  await tester.pumpAndSettle();
  await tester.tap(find.text(choice).last);
  await tester.pumpAndSettle();
}

void main() {
  Future<void> open(
    WidgetTester tester,
    Json learning,
    Commands commands, {
    Future<bool> Function(Json)? repair,
    VoidCallback? edit,
  }) async {
    await tester.binding.setSurfaceSize(const Size(1150, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await showPanel(
      tester,
      NativeSorcererLearning(
        learning: learning,
        revision: 8,
        busy: false,
        command: commands.run,
        repair: repair ?? (_) async => false,
        edit: edit ?? () {},
      ),
    );
  }

  testWidgets(
    'psionic cantrip uses the selected level without consuming the ordinary credit',
    (tester) async {
      final commands = Commands();
      var edited = false;
      await open(
        tester,
        const {
          'psionic': {
            'pending': [2, 3],
            'rows': [
              {
                'spell': 'mind-sliver',
                'name': '心灵之楔',
                'level': 0,
                'levels': [2, 3],
                'candidates': [
                  {'id': 'friends', 'name': '交友术', 'school': 'enchantment'},
                ],
              },
              {
                'spell': 'detect-thoughts',
                'name': '侦测思想',
                'level': 2,
                'levels': [3],
                'candidates': [],
              },
            ],
          },
          'ordinary': {
            'pending': [2, 3],
            'used': [4],
          },
        },
        commands,
        edit: () => edited = true,
      );
      await press(tester, '灵能法术 · 升级替换');
      final grant = find.widgetWithText(
        DropdownButtonFormField<String>,
        '要替换的赠法',
      );
      await tester.tap(grant);
      await tester.pumpAndSettle();
      expect(find.text('侦测思想 · 2环'), findsOneWidget);
      await tester.tap(find.text('心灵之楔 · 戏法').last);
      await tester.pumpAndSettle();
      await pick<int>(tester, '使用哪一级机会', '术士 3 级');
      final submit = find.widgetWithText(FilledButton, '确认升级替换');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await pick<String>(tester, '要替换的赠法', '心灵之楔 · 戏法');
      await pick<String>(tester, '学习新法术', '交友术 · 惑控');
      await press(tester, '确认升级替换');
      commands.check('psionic-replace', {
        'at': 3,
        'slot': 'mind-sliver',
        'spell': 'friends',
      });
      expect(find.text('2、3 级各有一次换法机会，普通法术与神圣魔法赠法共用次数。'), findsOneWidget);
      await press(tester, '编辑角色与法术');
      expect(edited, isTrue);
    },
  );

  testWidgets(
    'clockwork saves a chosen manifestation or rolls it independently of the grant replacement',
    (tester) async {
      final commands = Commands();
      await open(tester, const {
        'clockwork': {
          'manifestation': 2,
          'pending': [2],
          'rows': [
            {
              'spell': 'alarm',
              'name': '警报术',
              'level': 1,
              'levels': [2],
              'candidates': [
                {'id': 'shield', 'name': '护盾术', 'school': 'abjuration'},
              ],
            },
          ],
        },
      }, commands);
      await press(tester, '时钟魔法 · 升级替换');
      expect(find.text('当前显现 · 眼中旋转着时钟指针'), findsOneWidget);
      await pick<int>(tester, '施法时的秩序显现', '皮肤泛出黄铜光泽');
      await press(tester, '保存显现');
      commands.check('clockwork-manifestation', {'choice': 3});
      await press(tester, '掷 d6 随机选择');
      commands.check('clockwork-manifestation', {});
      await pick<String>(tester, '要替换的赠法', '警报术 · 1环');
      await pick<String>(tester, '学习新法术', '护盾术 · 防护');
      await press(tester, '确认升级替换');
      commands.check('clockwork-replace', {
        'at': 2,
        'slot': 'alarm',
        'spell': 'shield',
      });
    },
  );

  testWidgets(
    'legacy review requires legal sources and commits with the reviewed revision',
    (tester) async {
      final commands = Commands();
      Json? saved;
      const sorcerer = {'id': 'sorcerer', 'name': '术士'};
      await open(
        tester,
        const {
          'ordinary': {
            'level': 1,
            'maxKnown': 1,
            'review': ['old class assignment'],
            'reviewSpells': [
              {
                'id': 'shield',
                'name': '护盾术',
                'level': 1,
                'sources': [sorcerer],
              },
              {
                'id': 'burning-hands',
                'name': '燃烧之手',
                'level': 1,
                'sources': [sorcerer],
              },
              {
                'id': 'charm-person',
                'name': '魅惑人类',
                'level': 1,
                'sources': [
                  sorcerer,
                  {'id': 'warlock', 'name': '邪术师'},
                ],
              },
            ],
          },
        },
        commands,
        repair: (value) async {
          saved = value;
          return true;
        },
      );
      final save = find.widgetWithText(FilledButton, '保存术士法术核对');
      expect(find.text('术士 1 级 · 普通已知法术 2/1'), findsOneWidget);
      expect(tester.widget<FilledButton>(save).onPressed, isNull);
      await pick<String>(tester, '燃烧之手 · 1环', '从法术表移除');
      expect(tester.widget<FilledButton>(save).onPressed, isNull);
      await pick<String>(tester, '魅惑人类 · 1环', '邪术师');
      await press(tester, '保存术士法术核对');
      expect(saved, {
        'expectedRevision': 8,
        'selections': {
          'shield': 'sorcerer',
          'burning-hands': null,
          'charm-person': 'warlock',
        },
      });
    },
  );
}
