import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_cast_settlement.dart';
import '../lib/native_cavalcade.dart';
import '../lib/native_hound.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;

Json _view(Json sorcerer) => {
  'classActions': {'sorcerer': sorcerer},
};

Future<void> _wide(WidgetTester tester) async {
  await tester.binding.setSurfaceSize(const Size(1150, 980));
  addTearDown(() => tester.binding.setSurfaceSize(null));
}

Future<void> _pick(WidgetTester tester, String label, String option) async {
  final field = find.widgetWithText(DropdownButtonFormField<String>, label);
  await tester.ensureVisible(field);
  await tester.tap(field);
  await tester.pumpAndSettle();
  await press(tester, option);
}

void main() {
  testWidgets(
    'Clockwork Cavalcade plans healing, dispels and repairs against a single allowance',
    (tester) async {
      await _wide(tester);
      final commands = Commands();
      Future<void> display([Json state = const {}]) => showPanel(
        tester,
        NativeCavalcade(
          view: _view({
            'availablePoints': 9,
            'actionSources': [
              {'id': 'surge', 'name': '动作如潮', 'source': 'surge'},
            ],
            'cavalcade': {
              'ready': true,
              'state': state,
              'selfSpells': [
                {
                  'id': 'mirror:cast',
                  'name': 'Mirror Image',
                  'kind': 'mirror',
                  'level': 2,
                },
                {'id': 'curse', 'name': '瘫痪后遗症', 'kind': 'effect'},
              ],
            },
          }),
          command: commands.run,
          busy: false,
        ),
      );
      await display();
      await press(tester, '安排时钟骑兵');
      await enter(tester, '立方区域位置与方向', '向桥东延伸');
      await press(tester, '30 尺立方区域从本人所在位置延伸');
      await press(tester, '下一步');
      await press(tester, '本人位于立方区域中');
      await enter(tester, '分配给本人的治疗', '35');
      await press(tester, '解除本人所受的 6 环及以下法术');
      expect(find.text('原施放环级 · 2环'), findsOneWidget);
      await press(tester, '这是仍在持续的法术');
      await press(tester, '下一步');
      await press(tester, '添加区域内目标');
      await enter(tester, '目标名称（选填）', '斥候');
      await enter(tester, '分配给目标的治疗', '66');
      await press(tester, '解除所受的 6 环及以下法术');
      await press(tester, '添加目标所受法术');
      await enter(tester, '法术 1 名称', '高阶防护');
      await _pick(tester, '法术 1 施放环级', '7环');
      await press(tester, '确认目标位于立方区域内');
      await press(tester, '保存区域目标');
      expect(find.text('已分配 101 / 100 点治疗'), findsOneWidget);
      await press(tester, '修复与确认');
      await enter(tester, '完整位于区域内的受损物件（每行一个）', '桥栏');
      await press(tester, '已列出所有完整位于区域内的受损物件');
      await press(tester, '已列出所有选中目标所受的持续法术');
      final submit = find.widgetWithText(FilledButton, '使用长休次数并执行计划');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '本人');
      await enter(tester, '分配给本人的治疗', '34');
      await press(tester, '修复与确认');
      await press(tester, '使用长休次数并执行计划');
      final target = {
        'name': '斥候',
        'kind': 'creature',
        'healing': 66,
        'dispel': true,
        'inCube': true,
        'spells': [
          {'name': '高阶防护', 'level': 7},
        ],
      };
      commands.check('clockwork-cavalcade', {
        'source': 'surge',
        'cube': '向桥东延伸',
        'appearance': 'Modrons',
        'cubeFromYou': true,
        'selfHealing': 34,
        'selfInCube': true,
        'selfDispel': true,
        'selfSpells': [
          {'effectId': 'mirror:cast', 'ongoing': true, 'level': 2},
          {'effectId': 'curse', 'ongoing': false},
        ],
        'targets': [target],
        'objects': ['桥栏'],
        'allDamagedObjectsIncluded': true,
        'allSpellsIncluded': true,
      });
      await display({
        'used': true,
        'records': [
          {
            'id': 'record',
            'cube': '向桥东延伸',
            'appearance': 'Modrons',
            'points': 0,
            'selfRestored': 30,
            'selfHealing': 34,
            'targets': [target],
            'objects': [
              {'name': '桥栏', 'applied': false},
            ],
          },
        ],
      });
      expect(find.text('保留 · 高阶防护（7环）'), findsOneWidget);
      await press(tester, '目标卡已处理');
      commands.check('cavalcade-applied', {
        'id': 'record',
        'kind': 'target',
        'index': 0,
        'appliedInScene': true,
      });
      await press(tester, '物件已修复');
      commands.check('cavalcade-applied', {
        'id': 'record',
        'kind': 'object',
        'index': 0,
        'appliedInScene': true,
      });
    },
  );

  testWidgets(
    'Hound keeps its own turn, movement and bite from summon through disappearance',
    (tester) async {
      await _wide(tester);
      final commands = Commands();
      Future<void> display([Json? hound]) => showPanel(
        tester,
        NativeHound(
          view: _view({
            'availablePoints': 6,
            'hounds': {
              'ready': true,
              'tempHp': 3,
              'records': [if (hound != null) hound],
            },
          }),
          command: commands.run,
          busy: false,
        ),
      );
      await display();
      await press(tester, '召唤猎犬 · 3 术法点');
      await enter(tester, '指定目标名称（选填，可与法术目标同名）', '敌法师');
      await press(tester, '能看见 120 尺内的指定目标');
      await press(tester, '出生点在目标 30 尺内且未被占据');
      await press(tester, '消耗 3 术法点并掷猎犬先攻');
      commands.check('hound-of-ill-omen', {
        'target': '敌法师',
        'visibleWithin120': true,
        'unoccupiedWithin30': true,
        'targetNotCharmer': false,
      });
      const hound = {
        'id': 'pet',
        'target': '敌法师',
        'distance': 20,
        'movement': 50,
        'hp': 37,
        'temp': 3,
        'initiative': 18,
        'remaining': 300,
      };
      await display(hound);
      await press(tester, '开始猎犬回合');
      await press(tester, '已核对猎犬的独立先攻顺序');
      await press(tester, '登记回合开始');
      commands.check('hound-turn', {
        'id': 'pet',
        'phase': 'start',
        'itsTurn': true,
      });
      await display({...hound, 'active': true, 'turn': 1});
      await press(tester, '向目标移动');
      await enter(tester, '本次移动（尺）', '15');
      await enter(tester, '移动后与目标的距离（尺）', '5');
      await press(tester, '穿越生物、物体或其他困难地形');
      await press(tester, '沿最直接的路线接近指定目标');
      expect(find.text('本次消耗 30.0 尺移动'), findsOneWidget);
      await press(tester, '调整移动与距离');
      commands.check('hound-move', {
        'id': 'pet',
        'feet': 15.0,
        'distance': 5.0,
        'difficult': true,
        'towardTargetDirectly': true,
      });
      await display({
        ...hound,
        'active': true,
        'turn': 1,
        'distance': 5,
        'movement': 20,
      });
      expect(find.text('指定目标对你的法术豁免具有劣势。'), findsOneWidget);
      await press(tester, '啮咬 · 借机攻击');
      await press(tester, '指定目标在 5 尺内引发了借机攻击');
      await press(tester, '集群战术 · 目标 5 尺内有未失能的猎犬盟友');
      await press(tester, '掷命中并结算啮咬伤害');
      commands.check('hound-attack', {
        'id': 'pet',
        'within5': true,
        'ac': 10,
        'reaction': true,
        'provokes': true,
        'packTactics': true,
        'advantage': false,
        'disadvantage': false,
        'resistant': false,
        'vulnerable': false,
        'immune': false,
      });
      const attack = {
        'id': 'bite',
        'outcome': 'critical',
        'dice': [4, 20],
        'total': 25,
        'ac': 10,
        'damageDice': [2, 4, 5, 6],
        'damage': 20,
      };
      await display({
        ...hound,
        'ended': 'expired',
        'attacks': [attack],
      });
      expect(find.text('已消失 · 持续时间到期'), findsOneWidget);
      await press(tester, '掷目标力量豁免 · DC 13');
      await press(tester, '投掷力量豁免');
      commands.check('hound-bite-save', {
        'id': 'pet',
        'attackId': 'bite',
        'bonus': 0,
        'mode': 'normal',
      });
      await display({
        ...hound,
        'ended': 'expired',
        'attacks': [
          {
            ...attack,
            'save': {'total': 8, 'passed': false},
          },
        ],
      });
      await press(tester, '伤害和倒地结果已应用');
      commands.check('hound-applied', {
        'id': 'pet',
        'attackId': 'bite',
        'appliedOnTarget': true,
      });
    },
  );

  testWidgets(
    'The hound disadvantage stays bound to the spell target and requires matching table confirmation',
    (tester) async {
      await _wide(tester);
      final commands = Commands();
      await showPanel(
        tester,
        NativeCastSettlement(
          cast: const {
            'id': 'paid',
            'name': '定身术',
            'saves': {
              'profile': {
                'ability': 'wis',
                'abilities': ['wis'],
                'dc': 16,
              },
              'targets': [
                {
                  'name': '敌法师',
                  'nextNumber': 2,
                  'houndIds': ['pet'],
                  'saveModes': {
                    'normal': {'mode': 'disadvantage'},
                    'advantage': {'mode': 'normal'},
                  },
                },
              ],
            },
          },
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '再次结算目标豁免');
      expect(find.text('本次掷 2d20，取低值。'), findsOneWidget);
      await _pick(tester, '结算方式', '桌上已判定失败');
      final send = find.widgetWithText(FilledButton, '结算目标豁免');
      expect(tester.widget<FilledButton>(send).onPressed, isNull);
      await press(tester, '目标另有优势');
      expect(find.text('本次掷 1d20。'), findsOneWidget);
      expect(tester.widget<FilledButton>(send).onPressed, isNull);
      await press(tester, '目标已满足本法术再次豁免的触发条件');
      await press(tester, '结算目标豁免');
      commands.check('spell-target-save', {
        'castId': 'paid',
        'index': 0,
        'number': 2,
        'saveAbility': 'wis',
        'result': 'failed',
        'resolvedWithRequiredMode': false,
        'advantage': true,
      });
    },
  );
}
