import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_attack_actions.dart';
import '../lib/native_checks.dart';
import '../lib/native_class_actions.dart';
import '../lib/native_weapon_strike.dart';
import '../lib/native_stunning_save.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;
import 'native_sorcerer_learning_test.dart' show pick;

const _wood = {
  'id': 'weapon:quarterstaff',
  'sourceId': 'quarterstaff',
  'name': '木棍',
  'equipped': true,
};
const _preset = {
  'id': 'preset:wood',
  'name': '焰纹木棍',
  'sourceId': 'quarterstaff',
  'preset': {
    'id': 'wood',
    'enabledParts': ['flame'],
  },
};
const _hit = {
  'id': 'rolled',
  'kind': 'attack',
  'sourceActionId': 'preset:wood',
  'target': '守卫',
  'mode': 'normal',
  'total': 26,
  'markAttack': {'target': '守卫', 'creature': true},
  'rows': [
    {
      'dice': [20],
    },
  ],
  'weaponSequence': {'id': 'series', 'source': 'action', 'index': 0},
};
const _strike = {
  'attackId': 'rolled',
  'weaponId': 'quarterstaff',
  'presetId': 'wood',
  'natural': 20,
  'attackAbility': 'str',
  'grip': 'two',
  'delivery': 'melee',
};

Json _view({
  Json action = const {},
  Json magic = const {},
  List<Json> history = const [],
  Json colleges = const {},
  Json bard = const {},
}) => {
  'turnMode': 'manual',
  'history': history,
  'classActions': {
    'ownTurn': true,
    'bardColleges': colleges,
    'bard': bard,
    'attackActions': {
      'state': {'action': action, 'magic': magic},
      'profile': {'count': 2},
      'weapons': [_wood, _preset],
      'canStart': true,
      'canContinue': true,
      'magicReady': true,
      'actionSources': [
        {'id': 'normal', 'source': 'normal', 'name': '本回合动作'},
      ],
      'standaloneAttackIds': [
        for (final h in history)
          if (h['weaponSequence'] == null) h['id'],
      ],
    },
  },
};

Future<void> _wide(WidgetTester tester) async {
  await tester.binding.setSurfaceSize(const Size(1200, 900));
  addTearDown(() => tester.binding.setSurfaceSize(null));
}

void main() {
  testWidgets(
    'a thrown dagger keeps its attack configuration and omits melee hit features',
    (tester) async {
      await _wide(tester);
      final commands = Commands();
      const dagger = {
        'id': 'weapon:dagger',
        'sourceId': 'dagger',
        'name': '匕首',
        'weapon': {
          'subcategory': 'simple melee',
          'properties_json': '["thrown","finesse"]',
        },
      };
      Json view(List<Json> history) => {
        ..._view(history: history),
        'classActions': {
          'weaponHitFeatures': {
            'smite': true,
            'stunning': {'dc': 14, 'remaining': 3},
          },
        },
        'resources': [
          {
            'id': 'regular:1',
            'label': '普通',
            'level': 1,
            'total': 2,
            'remaining': 2,
          },
        ],
      };
      Future<void> mount(List<Json> history) => showPanel(
        tester,
        NativeWeaponStrike(
          row: dagger,
          view: view(history),
          command: commands.run,
          busy: false,
        ),
      );
      await mount([]);
      await press(tester, '掷武器攻击');
      await enter(tester, '攻击目标', '守卫');
      await pick<String>(tester, '攻击距离类型', '投掷');
      await pick<String>(tester, '武器属性', '敏捷');
      await press(tester, '掷攻击骰');
      commands.check('weapon-roll', {
        'weaponId': 'dagger',
        'kind': 'attack',
        'context': {
          'attackTarget': {'target': '守卫', 'creature': true},
          'targetNotCharmer': false,
        },
        'options': {
          'delivery': 'ranged',
          'ability': 'dex',
          'mode': 'normal',
          'critical': false,
        },
      });
      await mount([
        {
          'id': 'dart-hit',
          'sourceActionId': 'weapon:dagger',
          'kind': 'attack',
          'mode': 'normal',
          'total': 25,
          'target': '守卫',
          'rows': [
            {
              'dice': [20],
            },
          ],
          'markAttack': {
            'target': '守卫',
            'creature': true,
            'weaponRoll': {
              'delivery': 'ranged',
              'ability': 'dex',
              'grip': 'one',
              'mode': 'normal',
            },
          },
        },
      ]);
      await press(tester, '重击伤害');
      expect(find.text('至圣斩'), findsNothing);
      expect(find.text('震慑拳'), findsNothing);
      commands.check('weapon-roll', {
        'weaponId': 'dagger',
        'kind': 'damage',
        'attackId': 'dart-hit',
        'hit': true,
        'context': {
          'attackTarget': {'target': '守卫', 'creature': true},
          'targetNotCharmer': false,
        },
        'options': {
          'delivery': 'ranged',
          'ability': 'dex',
          'grip': 'one',
          'mode': 'normal',
          'critical': true,
        },
      });
    },
  );

  testWidgets(
    'a sequenced critical can combine Sneak Attack, Smite and Stunning Strike',
    (tester) async {
      await _wide(tester);
      final commands = Commands();
      final weapon = {
        'id': 'weapon:rapier',
        'sourceId': 'rapier',
        'name': '细剑',
        'weapon': {
          'subcategory': 'martial melee',
          'properties_json': '["finesse"]',
        },
      };
      final attack = {
        ..._hit,
        'sourceActionId': 'weapon:rapier',
        'mode': 'advantage',
        'markAttack': {
          'target': '守卫',
          'creature': true,
          'weaponRoll': {
            'mode': 'advantage',
            'delivery': 'melee',
            'ability': 'dex',
            'grip': 'one',
          },
        },
      };
      final strike = {
        ..._strike,
        'presetId': null,
        'weaponId': 'rapier',
        'attackAbility': 'dex',
        'grip': 'one',
      };
      final base = _view(history: [attack]);
      final view = {
        ...base,
        'resources': [
          {
            'id': 'regular:1',
            'level': 1,
            'label': '普通',
            'remaining': 0,
            'total': 4,
          },
          {
            'id': 'created:2',
            'level': 2,
            'label': '创造',
            'remaining': 1,
            'total': 1,
            'created': true,
          },
        ],
        'classActions': {
          ...jsonMap(base['classActions']),
          'weaponHitFeatures': {
            'sneak': {'dice': 2, 'used': false},
            'smite': true,
            'stunning': {'dc': 14, 'remaining': 2},
          },
        },
      };
      await showPanel(
        tester,
        NativeWeaponStrike(
          row: weapon,
          view: view,
          command: commands.run,
          busy: false,
          sequence: WeaponSequenceStrike('series', 'action', 0, strike),
        ),
      );
      await press(tester, '重击伤害');
      await press(tester, '追加 4d6 武器伤害');
      expect(find.text('目标 5 尺内有另一个未失能的敌人'), findsNothing);
      await press(tester, '使用 1 个法术位追加光耀伤害');
      expect(find.text('创造 · 2环 · 1/1'), findsOneWidget);
      await press(tester, '命中的是不死生物或邪魔');
      expect(find.text('8d8 光耀伤害'), findsOneWidget);
      await press(tester, '消耗 1 气 · 体质豁免 DC 14');
      await press(tester, '继续结算本击');
      commands.check('sequence-strike', {
        'kind': 'damage',
        'sequenceId': 'series',
        'source': 'action',
        'index': 0,
        'weaponId': 'rapier',
        'hit': true,
        'stunTarget': '守卫',
        'context': {
          'attackTarget': {'target': '守卫', 'creature': true},
          'targetNotCharmer': false,
        },
        'options': {
          'mode': 'advantage',
          'ability': 'dex',
          'delivery': 'melee',
          'grip': 'one',
          'critical': true,
          'sneak': true,
          'smite': {'pool': 'created', 'level': 2, 'undeadOrFiend': true},
          'stunning': true,
        },
      });
    },
  );

  testWidgets(
    'a pending Stunning Strike save rolls Constitution for the saved target',
    (tester) async {
      await _wide(tester);
      final commands = Commands();
      await showPanel(
        tester,
        NativeStunningSave(
          stun: const {
            'id': 'saved-hit',
            'target': '守卫',
            'dc': 14,
            'save': 'pending',
          },
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '掷目标体质豁免');
      await pick<String>(tester, '目标投掷方式', '劣势');
      await enter(tester, '目标体质豁免加值', '-2');
      await press(tester, '掷豁免骰');
      commands.check('monk-stun-save', {
        'effectId': 'saved-hit',
        'save': 'roll',
        'mode': 'disadvantage',
        'bonus': -2,
      });
    },
  );

  testWidgets(
    'caught missile uses one bound projectile and checks range before rolling',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1250, 950));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      const ammunition = {'id': 'longbow', 'name_zh': '长弓弹药'};
      Future<void> read(
        Json missile, {
        int ki = 2,
        List<Json> history = const [],
      }) => showPanel(
        tester,
        NativeClassAction(
          action: const {
            'name': '拨挡飞弹',
            'classAbility': 'deflect-missiles',
            'classId': 'monk',
          },
          character: {
            'current_hp': 21,
            'feature_resources_json': {
              'rule:monk:ki': {'max': 2, 'used': 2 - ki},
            },
          },
          view: {
            'classActions': {
              'reactionUsed': true,
              'monk': {'missile': missile},
              'returnedWeapons': [ammunition],
            },
            'history': history,
          },
          command: commands.run,
          busy: false,
        ),
      );
      await read(const {'id': 'caught'});
      await pick<String>(tester, '接住的投掷武器／弹药来源', '长弓弹药');
      await press(tester, '掷武器攻击');
      await enter(tester, '攻击目标', '弓手');
      await enter(tester, '目标距离（尺）', '61');
      final send = find.widgetWithText(FilledButton, '掷攻击骰');
      expect(tester.widget<FilledButton>(send).onPressed, isNull);
      await enter(tester, '目标距离（尺）', '35');
      expect(find.text('回掷射程 20／60 尺。这次攻击会计入长射程劣势。'), findsOneWidget);
      await press(tester, '掷攻击骰');
      commands.check('return-missile', {
        'missileId': 'caught',
        'weaponId': 'longbow',
        'kind': 'attack',
        'distanceFeet': 35,
        'context': {
          'attackTarget': {'target': '弓手', 'creature': true},
          'targetNotCharmer': false,
        },
        'options': {'mode': 'normal', 'critical': false},
      });
      await read(
        {
          'id': 'caught',
          'weaponId': 'longbow',
          'attackId': 'roll',
          'outcome': 'critical',
          'markAttack': {'target': '弓手', 'creature': true},
        },
        ki: 0,
        history: [
          {
            'id': 'roll',
            'kind': 'attack',
            'target': '弓手',
            'total': 25,
            'mode': 'disadvantage',
          },
        ],
      );
      expect(find.text('接住的投掷武器／弹药来源'), findsNothing);
      expect(find.text('命中伤害'), findsNothing);
      await press(tester, '重击伤害');
      commands.check('return-missile', {
        'missileId': 'caught',
        'weaponId': 'longbow',
        'kind': 'damage',
        'hit': true,
        'context': {
          'attackTarget': {'target': '弓手', 'creature': true},
          'targetNotCharmer': false,
        },
        'options': {'mode': 'disadvantage', 'critical': true},
      });
      await press(tester, '结束本次反应');
      commands.check('return-missile', {
        'missileId': 'caught',
        'kind': 'keep',
        'options': {},
      });
    },
  );

  testWidgets(
    'Favored by the Gods keeps the weapon hit bound to the original attack',
    (tester) async {
      final commands = Commands();
      const attack = {
        'id': 'weapon-d20',
        'kind': 'attack',
        'sourceActionId': 'weapon:quarterstaff',
        'target': '守卫',
        'total': 12,
        'mode': 'normal',
        'rows': [
          {
            'dice': [8],
          },
        ],
      };
      Future<void> read(List<Json> history, bool ready) => showPanel(
        tester,
        NativeWeaponStrike(
          row: _wood,
          view: {
            'history': history,
            'classActions': {
              'sorcerer': {
                'favoredByGods': {'attackId': 'weapon-d20', 'ready': ready},
              },
            },
          },
          command: commands.run,
          busy: false,
        ),
      );
      await read([attack], true);
      await press(tester, '众神眷恩 · 追加 2d4');
      expect(find.textContaining('确认本次武器攻击已判定未命中'), findsOneWidget);
      await press(tester, '追加 2d4');
      commands.check('favored-weapon-attack', {
        'attackId': 'weapon-d20',
        'missed': true,
        'stillResolving': true,
      });
      await read([
        {
          'id': 'favored',
          'adjustmentOf': 'weapon-d20',
          'total': 19,
          'favoredByGods': {
            'dice': [3, 4],
          },
        },
        attack,
      ], false);
      expect(find.text('守卫 · 命中 19'), findsOneWidget);
      expect(find.text('众神眷恩 · 2d4［3、4］ · 新合计 19'), findsOneWidget);
      await press(tester, '命中伤害');
      expect(commands.calls.last.$2['attackId'], 'weapon-d20');
    },
  );

  testWidgets(
    'Favored save confirms tabletop failure and displays the revised total',
    (tester) async {
      final commands = Commands();
      const original = {
        'id': 'save',
        'purpose': 'save',
        'name': '感知豁免',
        'total': 8,
        'formula': 'd20+2',
      };
      Future<void> read(List<Json> history, List<String> ids) => showPanel(
        tester,
        NativeChecks(
          view: {
            'history': history,
            'classActions': {
              'sorcerer': {
                'favoredByGods': {'ready': true, 'saveIds': ids},
              },
            },
          },
          command: commands.run,
          busy: false,
        ),
      );
      await read([original], ['save']);
      await press(tester, '众神眷恩 · 追加 2d4');
      expect(find.textContaining('确认本次豁免已判定失败'), findsOneWidget);
      await press(tester, '追加 2d4');
      commands.check('favored-by-gods-save', {
        'rollId': 'save',
        'failedSave': true,
        'stillResolving': true,
      });
      await read([
        {
          'id': 'new',
          'purpose': 'save',
          'adjustmentOf': 'save',
          'total': 13,
          'favoredByGods': {
            'dice': [1, 4],
            'outcome': 'pending',
          },
        },
        original,
      ], []);
      expect(find.text('众神眷恩 · 2d4［1、4］ · 新合计 13'), findsOneWidget);
      expect(find.text('众神眷恩 · 追加 2d4'), findsNothing);
    },
  );

  testWidgets(
    'Weapon sequence preserves the original preset and advances independently',
    (tester) async {
      await _wide(tester);
      final commands = Commands();
      Future<void> display(Json view) => showPanel(
        tester,
        NativeAttackActions(
          view: view,
          character: const {},
          command: commands.run,
          busy: false,
        ),
      );
      await display(_view());
      await press(tester, '开始攻击动作');
      await press(tester, '开始逐击结算');
      commands.check('start-attack-action', {
        'source': 'normal',
        'actionAvailable': true,
        'reason': '',
      });
      await display(
        _view(
          action: const {
            'id': 'series',
            'source': 'normal',
            'strikes': [_strike, <String, dynamic>{}],
          },
          history: const [_hit],
        ),
      );
      expect(find.text('命中伤害'), findsNothing);
      expect(find.text('登记未命中'), findsNothing);
      await press(tester, '第 1 击');
      await press(tester, '重击伤害');
      commands.check('sequence-strike', {
        'weaponId': 'quarterstaff',
        'presetId': 'wood',
        'enabledParts': ['flame'],
        'kind': 'damage',
        'sequenceId': 'series',
        'source': 'action',
        'index': 0,
        'hit': true,
        'context': {
          'attackTarget': {'target': '守卫', 'creature': true},
          'targetNotCharmer': false,
        },
        'options': {
          'mode': 'normal',
          'ability': 'str',
          'grip': 'two',
          'delivery': 'melee',
          'critical': true,
        },
      });
      await display(
        _view(
          action: const {
            'id': 'series',
            'source': 'normal',
            'strikes': [
              {..._strike, 'damageId': 'damage', 'outcome': 'critical'},
              <String, dynamic>{},
            ],
          },
          history: const [
            _hit,
            {'id': 'damage', 'kind': 'damage', 'total': 17},
          ],
        ),
      );
      expect(
        tester
            .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, '第 2 击'))
            .selected,
        isTrue,
      );
      await press(tester, '掷武器攻击');
      await enter(tester, '攻击目标', '斥候');
      await press(tester, '掷攻击骰');
      expect(commands.calls.last.$1, 'sequence-strike');
      expect(commands.calls.last.$2['kind'], 'attack');
      expect(commands.calls.last.$2['index'], 1);
      expect(commands.calls.last.$2['weaponId'], 'quarterstaff');
      expect(commands.calls.last.$2['context']['attackTarget']['target'], '斥候');
      await press(tester, '第 1 击 ✓');
      expect(find.text('重击 · 17 点伤害'), findsOneWidget);
    },
  );

  testWidgets('Master Flourish consumes no inspiration on a sequenced hit', (
    tester,
  ) async {
    await _wide(tester);
    final commands = Commands();
    final view = _view(
      history: const [_hit],
      colleges: const {
        'flourish': true,
        'masterFlourish': true,
        'inspiration': 0,
      },
    );
    await showPanel(
      tester,
      NativeWeaponStrike(
        row: _preset,
        view: view,
        command: commands.run,
        busy: false,
        bardAbility: 'blade-flourish',
        sequence: const WeaponSequenceStrike('series', 'action', 0, _strike),
      ),
    );
    await press(tester, '重击伤害');
    expect(find.text('本击消耗 0 次激励 · 剩余 0 次'), findsOneWidget);
    expect(find.text('这一击属于自己回合的攻击动作'), findsNothing);
    await press(tester, '结算此击');
    final damage = commands.calls.last.$2;
    expect(damage['options']['flourish'], {
      'kind': 'defensive',
      'master': true,
    });
    expect(damage['bard'], {
      'target': '守卫',
      'attackAction': true,
      'slashingTargets': <String>[],
      'move': false,
    });
    expect(damage['attackId'], isNull);
  });

  testWidgets('Battle Magic binds one bonus attack to its triggering spell', (
    tester,
  ) async {
    await _wide(tester);
    final commands = Commands();
    await showPanel(
      tester,
      NativeAttackActions(
        view: _view(
          magic: const {
            'id': 'cast',
            'featureId': 'valor--battle-magic--lvl14',
            'spellName': '雷鸣波',
            'strike': <String, dynamic>{},
          },
        ),
        character: const {},
        command: commands.run,
        castId: 'cast',
        busy: false,
      ),
    );
    expect(find.text('战斗魔法 · 附赠攻击'), findsOneWidget);
    expect(find.text('开始攻击动作'), findsNothing);
    await press(tester, '掷武器攻击');
    await enter(tester, '攻击目标', '守卫');
    await press(tester, '本次可以使用附赠动作');
    await press(tester, '掷攻击骰');
    expect(commands.calls.last.$1, 'sequence-strike');
    final fields = commands.calls.last.$2;
    expect(fields['sequenceId'], 'cast');
    expect(fields['source'], 'magic');
    expect(fields['index'], 0);
    expect(fields['bonusAvailable'], isTrue);
  });

  testWidgets(
    'A sequence hit cannot be finished through an ordinary weapon row',
    (tester) async {
      await _wide(tester);
      final commands = Commands();
      Future<void> display(List<Json> history) => showPanel(
        tester,
        NativeWeaponStrike(
          row: _preset,
          view: _view(history: history),
          command: commands.run,
          busy: false,
        ),
      );
      await display([_hit]);
      expect(find.text('重击伤害'), findsNothing);
      final ordinary = {..._hit, 'id': 'ordinary', 'weaponSequence': null};
      await display([_hit, ordinary]);
      expect(find.text('重击伤害'), findsOneWidget);
      await press(tester, '重击伤害');
      expect(commands.calls.last.$1, 'weapon-roll');
      expect(commands.calls.last.$2['attackId'], 'ordinary');
      await display([
        _hit,
        {'id': 'damage', 'kind': 'damage', 'weaponDamageOf': 'ordinary'},
        ordinary,
      ]);
      expect(find.text('重击伤害'), findsNothing);
    },
  );
}
