import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_glimmer.dart';
import '../lib/native_guardian.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;

Json _view({
  List<Json> guardian = const [],
  List<Json> glimmer = const [],
  List<Json> history = const [],
}) => {
  'history': history,
  'classActions': {
    'armorer': {
      'armor': {'id': 'armor'},
      'state': {
        'guardian': {'records': guardian, 'used': guardian.length},
        'glimmer': glimmer,
      },
      'perfectedGuardian': {
        'ready': true,
        'limit': 5,
        'dc': 18,
        'weapons': [
          {
            'id': 'weapon:armorer:thunder-gauntlets',
            'sourceId': 'armorer:thunder-gauntlets',
            'name': '雷霆战拳',
          },
        ],
      },
      'glimmerModes': [
        {'id': 'normal', 'outgoing': 'advantage', 'incoming': 'disadvantage'},
      ],
    },
  },
};

void main() {
  testWidgets(
    'Guardian saves, pulls, and rolls its one frozen reaction attack',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1020, 930));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      Future<void> display([
        List<Json> guardian = const [],
        List<Json> history = const [],
      ]) => showPanel(
        tester,
        NativeGuardian(
          view: _view(guardian: guardian, history: history),
          command: commands.run,
          busy: false,
        ),
      );
      await display();
      await press(tester, '反应 · 掷目标力量豁免');
      await enter(tester, '结束回合的生物', '食人魔');
      await press(tester, '可以看见目标，且目标刚结束自己的回合');
      await press(tester, '消耗反应并掷骰');
      commands.check('perfected-guardian', {
        'armorId': 'armor',
        'target': '食人魔',
        'size': 'Medium',
        'distance': 30.0,
        'visible': true,
        'targetTurnEnded': true,
        'saveModifier': 0,
        'saveMode': 'normal',
      });
      const receipt = {
        'id': 'pull',
        'target': '食人魔',
        'distance': 30,
        'dc': 18,
        'save': {'total': 11, 'passed': false},
      };
      await display([
        {...receipt, 'status': 'pull'},
      ]);
      await press(tester, '登记实际拉拽');
      await enter(tester, '目的地', '门边');
      await press(tester, '目标已沿合法直线移入未占据的位置');
      await press(tester, '记录实际拉拽');
      commands.check('guardian-pull', {
        'pullId': 'pull',
        'distance': 25.0,
        'remaining': 5.0,
        'destination': '门边',
        'straightUnoccupied': true,
        'appliedInScene': true,
      });
      await display([
        {...receipt, 'status': 'attack'},
      ]);
      await press(tester, '掷武器攻击');
      expect(find.text('本击目标 · 食人魔'), findsOneWidget);
      await press(tester, '攻击所用手部没有持物');
      await press(tester, '掷攻击骰');
      final attack = commands.calls.last.$2;
      expect(commands.calls.last.$1, 'guardian-strike');
      expect(attack['kind'], 'attack');
      expect(attack['pullId'], 'pull');
      expect(attack['weapon']['armorWeapon'], {'handFree': true});
      expect(attack['weapon']['context']['attackTarget'], {
        'target': '食人魔',
        'creature': true,
      });
      await display(
        [
          {
            ...receipt,
            'status': 'attack',
            'weaponId': 'armorer:thunder-gauntlets',
            'attackId': 'hit',
            'outcome': 'critical',
          },
        ],
        [
          {
            'id': 'hit',
            'kind': 'attack',
            'target': '食人魔',
            'total': 24,
            'mode': 'normal',
          },
        ],
      );
      expect(find.text('命中伤害'), findsNothing);
      await press(tester, '重击伤害');
      final damage = commands.calls.last.$2;
      expect(commands.calls.last.$1, 'guardian-strike');
      expect(damage['kind'], 'damage');
      expect(damage['pullId'], 'pull');
      expect(damage['weapon']['attackId'], isNull);
      expect(damage['weapon']['options']['critical'], isTrue);
    },
  );

  testWidgets(
    'Glimmer confirms actual damage and rolls the ally critical separately',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1020, 930));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      Future<void> display(Json glimmer) => showPanel(
        tester,
        NativeGlimmer(
          view: _view(glimmer: [glimmer]),
          command: commands.run,
          busy: false,
        ),
      );
      const record = {'id': 'glimmer', 'target': '兽人', 'rolledLightning': 11};
      await display(record);
      await press(tester, '登记实际闪电伤害');
      await enter(tester, '减免后的实际闪电伤害', '5');
      await press(tester, '已在目标卡应用上述伤害');
      await press(tester, '保存实际伤害');
      commands.check('glimmer-actual-damage', {
        'effectId': 'glimmer',
        'actualLightning': 5,
        'appliedInScene': true,
      });
      const glowing = {...record, 'actualLightning': 5, 'active': true};
      await display(glowing);
      await press(tester, '投掷队友的下一击');
      expect(find.text('2d20 · 取高'), findsOneWidget);
      await enter(tester, '攻击者', '斥候');
      await press(tester, '这是对发光目标的下一次攻击，尚未登记');
      await press(tester, '掷攻击骰');
      commands.check('glimmer-external-attack', {
        'effectId': 'glimmer',
        'modifier': 0,
        'otherMode': 'normal',
        'attacker': '斥候',
        'nextAttackInScene': true,
      });
      const claim = {
        'external': true,
        'attacker': '斥候',
        'natural': 20,
        'total': 26,
        'outcome': 'critical',
        'attackId': 'ally',
      };
      await display({...glowing, 'claim': claim});
      await press(tester, '登记命中并掷闪电附伤');
      expect(find.text('本击掷 2d6 闪电附伤。'), findsOneWidget);
      await press(tester, '结算结果');
      commands.check('glimmer-external-result', {
        'effectId': 'glimmer',
        'attackId': 'ally',
        'outcome': 'critical',
      });
      await display({
        ...glowing,
        'claim': {...claim, 'damageId': 'damage', 'bonus': 8},
      });
      await press(tester, '伤害已应用到目标卡');
      await press(tester, '登记');
      commands.check('glimmer-bonus-applied', {
        'effectId': 'glimmer',
        'damageId': 'damage',
        'appliedOnTargetSheet': true,
      });
    },
  );
}
