import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_bend_luck.dart';
import '../lib/native_draconic_presence.dart';
import '../lib/native_revelation_flesh.dart';
import '../lib/native_shadow_transform.dart';
import '../lib/native_warping_implosion.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;

Json _view(Json sorcerer, {bool charmed = false, String? concentration}) => {
  'spellCasting': {'charmed': charmed},
  'classActions': {'sorcerer': sorcerer},
  'concentration': concentration,
};

Future<void> _wide(WidgetTester tester) async {
  await tester.binding.setSurfaceSize(const Size(1150, 990));
  addTearDown(() => tester.binding.setSurfaceSize(null));
}

void main() {
  testWidgets(
    'Revelation purchases individual benefits and escapes the selected restraint',
    (tester) async {
      await _wide(tester);
      final commands = Commands();
      Future<void> display(Json flesh) => showPanel(
        tester,
        NativeRevelationFlesh(
          view: _view({'availablePoints': 2, 'flesh': flesh}),
          command: commands.run,
          busy: false,
        ),
      );
      await display({'bonusReady': true});
      await press(tester, '选择血肉启示效果');
      await press(tester, '飞行 · 获得等于步行速度的飞行速度，可以悬浮');
      await press(tester, '柔软身躯 · 携带装备穿过至少 1 英寸的缝隙，可消耗 5 尺移动脱离擒抱或非魔法束缚');
      await press(tester, '支付术法点并变形');
      commands.check('revelation-in-flesh', {
        'benefits': ['flight', 'pliable'],
      });
      await display({
        'pliable': true,
        'flight': 30,
        'canEscape': true,
        'escapes': [
          {
            'id': 'rope',
            'condition': 'restrained',
            'name': '麻绳',
            'remaining': 5,
          },
        ],
        'forms': [
          {
            'benefits': ['flight', 'pliable'],
            'remaining': 588,
          },
        ],
      });
      expect(find.text('飞行 30 尺 · 可悬浮'), findsOneWidget);
      await press(tester, '脱离擒抱或束缚 · 5 尺移动');
      await press(tester, '本回合有足够的剩余移动');
      final submit = find.widgetWithText(FilledButton, '消耗 5 尺移动并脱离');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '这项束缚由非魔法效果造成');
      await press(tester, '消耗 5 尺移动并脱离');
      commands.check('flesh-escape', {
        'effectId': 'rope',
        'condition': 'restrained',
        'nonmagical': true,
        'movementAvailable': true,
      });
      await press(tester, '推进游戏时间');
      await press(tester, '游戏中已经过这段时间');
      final timeButton = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.widgetWithText(FilledButton, '推进游戏时间'),
      );
      await tester.tap(timeButton);
      await tester.pumpAndSettle();
      commands.check('flesh-time', {'seconds': 60, 'elapsedInGame': true});
    },
  );

  testWidgets(
    'Bend Luck binds the original cross-card save and verifies each fog source',
    (tester) async {
      await _wide(tester);
      final commands = Commands();
      await showPanel(
        tester,
        NativeBendLuck(
          view: _view({
            'availablePoints': 5,
            'bendLuck': {
              'ready': true,
              'observerId': 10,
              'revision': 8,
              'sightSourceId': 'sight',
              'fog': [
                {'castId': 'fog', 'location': '南桥'},
              ],
            },
          }),
          readTargets: () async => [
            {
              'characterId': 20,
              'name': '牧师',
              'revision': 13,
              'castId': 'cast',
              'rollId': 'roll',
              'total': 12,
              'dc': 15,
            },
          ],
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '联动变形术豁免');
      final target = find.widgetWithText(
        DropdownButtonFormField<String>,
        '待结算的角色豁免',
      );
      await tester.ensureVisible(target);
      await tester.tap(target);
      await tester.pumpAndSettle();
      await press(tester, '牧师 · 12 / DC 15');
      await press(tester, '目标隐形，使用浪涌视力');
      await press(tester, '我可以看见这是另一名生物');
      await press(tester, '原掷骰已完成，效果尚未发生');
      final submit = find.widgetWithText(FilledButton, '消耗反应和 2 术法点并掷 d4');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '尚未核对');
      await press(tester, '双方在区域外，视线不穿过云雾');
      await press(tester, '我可以看见这是另一名生物');
      await press(tester, '消耗反应和 2 术法点并掷 d4');
      commands.check('bend-luck', {
        'target': '牧师',
        'kind': 'saving-throw',
        'direction': 'bonus',
        'original': 12,
        'otherVisibleCreature': true,
        'beforeEffects': true,
        'targetNotCharmer': false,
        'targetSave': {
          'characterId': 20,
          'revision': 13,
          'castId': 'cast',
          'rollId': 'roll',
        },
        'visual': {
          'observerId': 10,
          'revision': 8,
          'target': '牧师',
          'targetInvisible': true,
          'otherObstruction': false,
          'surgeSightSourceId': 'sight',
          'fog': [
            {'castId': 'fog', 'location': '南桥', 'relation': 'clear'},
          ],
        },
        'surgeSight': {'sourceId': 'sight', 'lineOfSight': true},
      });
    },
  );

  testWidgets(
    'Warping Implosion binds a surge action and distinct saves to one damage roll',
    (tester) async {
      await _wide(tester);
      final commands = Commands();
      Future<void> display(Json state) => showPanel(
        tester,
        NativeWarpingImplosion(
          view: _view({
            'availablePoints': 8,
            'surge': {
              'planarPosition': {'plane': 'Astral'},
            },
            'implosion': state,
            'actionSources': [
              {
                'id': 'grant',
                'source': 'normal',
                'name': '狂野浪涌',
                'wildActionId': 'grant',
              },
            ],
          }, charmed: true),
          command: commands.run,
          busy: false,
        ),
      );
      await display({'used': true});
      await press(tester, '传送并爆裂');
      await enter(tester, '原位置', '石桥');
      await enter(tester, '目的地', '露台');
      await enter(tester, '传送距离（尺）', '100');
      await press(tester, '目的地可见且未被占据');
      await enter(tester, '原处 30 尺内的生物（每行一个）', '守卫\n史莱姆');
      await press(tester, '已列出原处范围内所有生物');
      await press(tester, '消耗 5 术法点再次使用');
      final send = find.widgetWithText(FilledButton, '传送并掷 3d10');
      expect(tester.widget<FilledButton>(send).onPressed, isNull);
      await press(tester, '受影响的生物均不是魅惑来源');
      await press(tester, '传送并掷 3d10');
      commands.check('warping-implosion', {
        'source': 'normal',
        'wildActionId': 'grant',
        'destinationPlane': 'Astral',
        'from': '石桥',
        'to': '露台',
        'feet': 100.0,
        'targets': ['守卫', '史莱姆'],
        'visibleUnoccupied': true,
        'allCreaturesWithin30': true,
        'spendPoints': true,
        'targetNotCharmer': true,
      });
      const record = {
        'id': 'cast',
        'from': '石桥',
        'to': '露台',
        'feet': 100,
        'dice': [9, 3, 2],
        'base': 14,
        'dc': 18,
      };
      const guard = {
        'name': '守卫',
        'save': {'passed': true, 'total': 19, 'damage': 7},
      };
      const ooze = {'name': '史莱姆'};
      await display({
        'used': true,
        'records': [
          {
            ...record,
            'targets': [guard, ooze],
          },
        ],
      });
      await press(tester, '结算力量豁免');
      await press(tester, '无');
      await press(tester, '震慑');
      await enter(tester, '失败时拉拽落点', '桥头空地');
      await press(tester, '落点沿直线指向原位置，且为最近的可用空位');
      await press(tester, '力场免疫');
      await press(tester, '结算目标豁免');
      commands.check('implosion-save', {
        'id': 'cast',
        'index': 1,
        'bonus': 0,
        'advantage': false,
        'disadvantage': false,
        'automaticFailure': 'stunned',
        'pullTo': '桥头空地',
        'closestUnoccupied': true,
        'immune': true,
        'resistant': false,
        'vulnerable': false,
      });
      await press(tester, '伤害与拉拽已应用');
      commands.check('implosion-applied', {
        'id': 'cast',
        'index': 0,
        'appliedToTarget': true,
      });
    },
  );

  testWidgets(
    'Shadow Walk freezes the lighting and Umbral movement enforces the shared allowance',
    (tester) async {
      await _wide(tester);
      final commands = Commands();
      Future<void> display(String ability, Json shadow) => showPanel(
        tester,
        NativeShadowTransform(
          ability: ability,
          view: _view({
            'availablePoints': 10,
            'shadowTransform': shadow,
            'surge': {
              'planarPosition': {'plane': 'Ethereal'},
            },
          }),
          command: commands.run,
          busy: false,
        ),
      );
      await display('shadow-walk', {'bonusReady': true});
      await press(tester, '登记幽影传送');
      await enter(tester, '传送起点', '塔里');
      await enter(tester, '传送落点', '井边');
      await press(tester, '落点可见且未被占据');
      await press(tester, '使用附赠动作传送');
      commands.check('shadow-walk', {
        'from': '塔里',
        'to': '井边',
        'feet': 30.0,
        'originLight': 'dim',
        'destinationLight': 'dim',
        'destinationVisibleUnoccupied': true,
        'destinationPlane': 'Ethereal',
      });
      await display('umbral-form', const {'bonusReady': true});
      await press(tester, '进入幽暗形态 · 6 术法点');
      await press(tester, '变化');
      commands.check('umbral-form', {'manifest': true});
      await display('umbral-form', const {
        'active': true,
        'bonusReady': false,
        'canMove': true,
        'levitating': true,
        'form': {'remaining': 42, 'insideObject': true},
        'passage': [
          {'walking': false, 'costPerFoot': 2, 'remaining': 20},
          {'walking': true, 'costPerFoot': 3, 'remaining': 12},
        ],
      });
      expect(find.textContaining('5 点力场伤害'), findsOneWidget);
      await press(tester, '穿越生物或物体');
      await enter(tester, '穿越路线', '井壁');
      await press(tester, '用步行速度攀行');
      await press(tester, '可触及固定表面并借力推拉');
      await press(tester, '本回合有足够的剩余移动');
      final submit = find.widgetWithText(FilledButton, '记录穿越并扣除移动');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await enter(tester, '穿越距离（尺）', '4');
      await press(tester, '本回合有足够的剩余移动');
      await press(tester, '记录穿越并扣除移动');
      commands.check('umbral-move', {
        'feet': 4.0,
        'route': '井壁',
        'movementAvailable': true,
        'endsInsideObject': false,
        'fixedSupport': true,
        'walkingSpeed': true,
      });
      await press(tester, '更新实际位置');
      await press(tester, '确认位置');
      commands.check('umbral-position', {
        'insideObject': false,
        'positionConfirmed': true,
      });
    },
  );

  testWidgets(
    'Draconic Presence replaces concentration and tracks each hostile turn and immunity',
    (tester) async {
      await _wide(tester);
      final commands = Commands();
      Future<void> display(Json state) => showPanel(
        tester,
        NativeDraconicPresence(
          view: _view({
            'availablePoints': 12,
            'actionSources': [
              {'id': 'surge', 'name': '动作如潮', 'source': 'surge'},
            ],
            'presence': state,
          }, concentration: 'hex'),
          command: commands.run,
          busy: false,
        ),
      );
      await display({'dc': 18});
      await press(tester, '开启龙族灵光');
      final start = find.widgetWithText(FilledButton, '消耗 5 术法点');
      expect(tester.widget<FilledButton>(start).onPressed, isNull);
      await press(tester, '结束当前专注并替换为龙族灵光');
      await press(tester, '消耗 5 术法点');
      commands.check('draconic-presence', {
        'mode': 'awe',
        'source': 'surge',
        'actionAvailable': true,
        'replaceConcentration': true,
      });
      const aura = {'id': 'aura', 'mode': 'awe', 'remaining': 54, 'dc': 18};
      const last = {'total': 8, 'dc': 18, 'success': false, 'auraMode': 'awe'};
      const target = {
        'id': 'guard',
        'name': '守卫',
        'affectedBy': 'aura',
        'saves': [last],
      };
      await display({
        'aura': aura,
        'active': true,
        'targets': [target],
      });
      expect(find.text('被你的灵光魅惑'), findsOneWidget);
      await press(tester, '登记回合开始的感知豁免');
      await enter(tester, '感知豁免调整值', '-1');
      await press(tester, '该敌对生物正在 60 尺内开始回合');
      await press(tester, '结算感知豁免');
      commands.check('presence-roll-save', {
        'targetId': 'guard',
        'auraId': 'aura',
        'number': 2,
        'hostileTurnStartsWithin60': true,
        'conditionImmune': false,
        'advantage': false,
        'disadvantage': false,
        'bonus': -1,
        'note': '',
      });
      await display({
        'aura': aura,
        'active': true,
        'targets': [
          {...target, 'affectedBy': null, 'immuneSeconds': 86400},
        ],
      });
      expect(find.text('灵光免疫 · 剩余 86400 秒'), findsOneWidget);
      expect(find.text('登记回合开始的感知豁免'), findsNothing);
    },
  );
}
