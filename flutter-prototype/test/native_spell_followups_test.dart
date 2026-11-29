import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_allied_healing.dart';
import '../lib/native_cast_settlement.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;
import 'native_sorcerer_learning_test.dart' show pick;

void main() {
  Future<void> open(
    WidgetTester tester,
    Commands commands,
    Json cast, {
    Json checks = const {},
    Future<Json> Function(Json)? checkPreview,
  }) async {
    await tester.binding.setSurfaceSize(const Size(1250, 1000));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await showPanel(
      tester,
      NativeCastSettlement(
        cast: cast,
        command: commands.run,
        busy: false,
        checks: checks,
        checkPreview: checkPreview,
      ),
    );
  }

  testWidgets(
    'Foe Slayer selects a humanoid enemy or adjusts a bound spell result',
    (tester) async {
      final commands = Commands();
      const profile = {'kind': 'attack', 'attackBonus': 8};
      const options = {
        'wisdom': 3,
        'enemies': [
          {
            'choice': {
              'kind': 'humanoids',
              'races': ['豺狼人', '兽人'],
            },
          },
        ],
      };
      await open(tester, commands, const {
        'id': 'cast',
        'name': '荆棘之鞭',
        'attackOptions': {'foeSlayer': options},
        'rolls': {
          'profile': profile,
          'instances': [
            {'target': ''},
          ],
        },
      });
      await press(tester, '掷攻击骰');
      await enter(tester, '攻击目标', '豺狼人守卫');
      await pick<String>(tester, '屠灭众敌的目标资格', '已选宿敌');
      await pick<String>(tester, '目标所属宿敌', '豺狼人');
      await press(tester, '确认目标符合所选资格，且本次结果尚未应用');
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.widgetWithText(FilledButton, '掷攻击骰'),
        ),
      );
      await tester.pumpAndSettle();
      commands.check('spell-roll-attack', {
        'castId': 'cast',
        'index': 0,
        'target': '豺狼人守卫',
        'mode': 'normal',
        'foeSlayer': {
          'source': 'enemy',
          'beforeEffects': true,
          'enemy': {
            'type': 'humanoid',
            'race': '豺狼人',
            'target': '豺狼人守卫',
            'confirmed': true,
          },
        },
      });
      await open(tester, commands, const {
        'id': 'cast',
        'name': '荆棘之鞭',
        'rolls': {
          'profile': profile,
          'instances': [
            {
              'target': '看守',
              'attack': {
                'id': 'hit',
                'dice': [12],
                'total': 20,
              },
              'outcome': 'pending',
            },
          ],
        },
        'ranger': [
          {
            'windows': [
              {
                'kind': 'attack',
                'rollId': 'hit',
                'total': 20,
                'markTarget': '看守',
                'wisdom': 3,
              },
            ],
          },
        ],
      });
      await press(tester, '屠灭众敌 · 调整命中');
      await pick<String>(tester, '屠灭众敌的目标资格', '宿怨标记');
      await press(tester, '确认目标符合所选资格，且本次结果尚未应用');
      await press(tester, '应用感知调整');
      commands.check('foe-slayer-after', {
        'rollId': 'hit',
        'choice': {'source': 'mark', 'beforeEffects': true},
      });
    },
  );

  testWidgets(
    'a new Favored Foe can sponsor Foe Slayer only for confirmed damage',
    (tester) async {
      final commands = Commands();
      await open(tester, commands, const {
        'id': 'cast',
        'name': '荆棘之鞭',
        'rolls': {
          'profile': {'kind': 'attack'},
          'instances': [
            {
              'target': '看守',
              'attack': {
                'id': 'attack',
                'dice': [12],
                'total': 19,
              },
              'outcome': 'hit',
            },
          ],
        },
        'ranger': [
          {
            'favored': {
              'mark': true,
              'markDamage': true,
              'concentration': true,
              'die': 8,
            },
            'slayer': {'wisdom': 3, 'newMark': true},
          },
        ],
      });
      await press(tester, '掷伤害');
      await pick<String>(tester, '宿怨 · 本次伤害', '标记本次命中的目标');
      await press(tester, '这次命中也追加 1d8');
      final confirmDamage = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.widgetWithText(FilledButton, '掷伤害'),
      );
      expect(tester.widget<FilledButton>(confirmDamage).onPressed, isNull);
      await press(tester, '结束当前专注，改为维持宿怨');
      await press(tester, '确认是本人回合首次对该目标造成命中伤害');
      await pick<String>(tester, '屠灭众敌的目标资格', '宿怨标记');
      await press(tester, '确认目标符合所选资格，且本次结果尚未应用');
      await tester.tap(confirmDamage);
      await tester.pumpAndSettle();
      commands.check('spell-roll-damage', {
        'castId': 'cast',
        'index': 0,
        'favoredFoe': {
          'mode': 'mark',
          'addDamage': true,
          'replaceConcentration': true,
          'firstHitThisTurn': true,
        },
        'foeSlayer': {'source': 'mark', 'beforeEffects': true},
      });
    },
  );

  testWidgets(
    'allied Empowered Healing binds selected dice to the original app roll',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1250, 1050));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final commands = Commands();
      const plan = {
        'ready': true,
        'spells': {
          'prayer-of-healing': {
            'name': '治疗祷言',
            'level': 2,
            'count': 2,
            'sides': 8,
            'upcast': 1,
            'targets': 6,
          },
        },
      };
      Future<void> show(Json view) => showPanel(
        tester,
        NativeAlliedHealing(
          plan: view,
          turn: 14,
          busy: false,
          command: commands.run,
        ),
      );
      await show(plan);
      await press(tester, '掷盟友治疗骰');
      await enter(tester, '施法并掷骰的盟友', '牧师');
      await enter(tester, '治疗目标 1', '前卫');
      await press(tester, '添加共享治疗目标');
      await enter(tester, '治疗目标 2', '斥候');
      await pick<int>(tester, '实际施法环级', '3 环');
      await enter(tester, '盟友施法调整值', '4');
      await press(tester, '掷骰盟友在本人 5 尺内');
      await press(tester, '已核对盟友施法费用、治疗触发与目标条件，本次治疗尚未落实');
      await press(tester, '掷原始治疗骰');
      final chips = tester
          .widgetList<FilterChip>(find.byType(FilterChip))
          .toList();
      final original = chips
          .map(
            (chip) => int.parse((chip.label as Text).data!.split(' · ').last),
          )
          .toList();
      expect(original, hasLength(3));
      expect(original.every((die) => die >= 1 && die <= 8), isTrue);
      await press(tester, (chips[1].label as Text).data!);
      await press(tester, '消耗 1 术法点并重掷');
      final payload = commands.calls.last.$2;
      expect(payload['sourceRollId'], matches(RegExp(r'^[0-9a-f-]{36}$')));
      commands.check('empower-allied-healing', {
        'sourceRollId': payload['sourceRollId'],
        'caster': '牧师',
        'spellId': 'prayer-of-healing',
        'level': 3,
        'bonus': 4,
        'targets': ['前卫', '斥候'],
        'original': original,
        'selected': [1],
        'withinFiveFeet': true,
        'spellDiceNow': true,
        'eligibleTargets': true,
      });
      await show({
        ...plan,
        'ready': false,
        'records': [
          {
            'id': 'receipt',
            'caster': '牧师',
            'name': '治疗祷言',
            'targets': ['前卫', '斥候'],
            'total': 11,
            'original': original,
            'values': [1, 2, 4],
            'applied': false,
          },
        ],
      });
      await press(tester, '同步所有目标的治疗');
      commands.check('apply-allied-healing', {
        'id': 'receipt',
        'appliedOnTargets': true,
      });
    },
  );

  testWidgets('spell temporary HP exposes source, expiry and manual Heroism', (
    tester,
  ) async {
    final commands = Commands();
    await open(tester, commands, const {
      'id': 'armor',
      'name': '黯冰狱铠',
      'temporaryHp': {
        'spellId': 'armor-of-agathys',
        'formula': '5 × 3',
        'amount': 15,
        'current': 9,
        'ownsCurrent': true,
        'seconds': 3600,
        'status': 'applied',
        'canAdvanceTime': true,
      },
    });
    expect(find.text('此法术提供的临时生命剩余 9 点。'), findsOneWidget);
    await press(tester, '推进临时生命时间');
    await enter(tester, '经过的游戏秒数', '3600');
    await press(tester, '游戏中已经过这段时间');
    await press(tester, '推进游戏时间');
    commands.check('spell-temp-hp-time', {'castId': 'armor', 'seconds': 3600});
    const heroism = {
      'id': 'hero',
      'name': '英雄气概',
      'temporaryHp': {
        'formula': '4',
        'amount': 4,
        'status': 'waiting',
        'seconds': 60,
        'recurring': true,
      },
    };
    await open(tester, commands, heroism);
    expect(find.text('本人回合开始'), findsNothing);
    await open(tester, commands, {
      ...heroism,
      'temporaryHp': {...jsonMap(heroism['temporaryHp']), 'canStartTurn': true},
    });
    await press(tester, '本人回合开始');
    commands.check('spell-temp-hp-turn', {
      'castId': 'hero',
      'turnStarted': true,
    });
  });

  testWidgets(
    'Hex check takes the target modifier and handles canceled disadvantage',
    (tester) async {
      final commands = Commands();
      const cast = {
        'id': 'hex',
        'name': '妖术',
        'spellId': 'hex',
        'markCheckReady': true,
        'mark': {'state': 'active', 'target': '看守', 'hexAbility': 'wis'},
      };
      await open(tester, commands, cast);
      await press(tester, '掷妖术目标检定');
      await enter(tester, '目标检定总加值', '-2');
      expect(find.text('本次投掷 · 2d20 取低 -2'), findsOneWidget);
      await pick<String>(tester, '其他优势／劣势', '另有优势');
      expect(find.text('本次投掷 · 1d20 -2'), findsOneWidget);
      await enter(tester, '目标检定 DC（选填）', '12');
      await press(tester, '确认目标能进行这次属性检定');
      await press(tester, '掷目标检定');
      commands.check('roll-hex-target-check', {
        'castId': 'hex',
        'target': '看守',
        'attribute': 'wis',
        'targetModifier': -2,
        'targetCanCheck': true,
        'otherMode': 'advantage',
        'dc': 12,
      });
      await open(tester, commands, {
        ...cast,
        'markCheckReady': false,
        'markChecks': [
          {
            'id': 'check',
            'subject': 'target',
            'name': '看守 · 感知',
            'mode': 'normal',
            'dc': 12,
            'original': {
              'id': 'roll',
              'dice': [11],
              'total': 9,
            },
            'outcome': 'failed',
          },
        ],
      });
      expect(find.text('掷妖术目标检定'), findsNothing);
      expect(find.text('看守 · 感知 · 正常 · d20 11 · 总计 9 / DC 12'), findsOneWidget);
      await press(tester, '关闭检定');
      commands.check('close-ability-check', {
        'checkId': 'check',
        'resolvedOrCancelled': true,
      });
    },
  );

  testWidgets(
    'Hunter’s Mark binds Wisdom tracking to the currently marked target',
    (tester) async {
      final commands = Commands();
      await open(
        tester,
        commands,
        const {
          'id': 'hunter',
          'name': '猎人印记',
          'spellId': 'hunters-mark',
          'markCheckReady': true,
          'mark': {'state': 'active', 'target': '维尔'},
        },
        checks: const {
          'skills': {
            'perception': ['wis', '察觉'],
            'survival': ['wis', '求生'],
          },
        },
        checkPreview: (_) async => {'mode': 'normal', 'bonus': 4, 'floor': 1},
      );
      await press(tester, '寻找标记目标');
      await pick<String>(tester, '检定项目', '求生（感知）');
      await pick<String>(tester, '掷骰方式', '劣势');
      await press(tester, '本次正在寻找猎人印记的目标 · 维尔');
      await tester.pump(const Duration(milliseconds: 150));
      await tester.pumpAndSettle();
      await press(tester, '掷检定');
      commands.check('roll-ability-check', {
        'attribute': 'wis',
        'skill': 'survival',
        'mode': 'disadvantage',
        'fearSourceVisible': false,
        'sightBased': false,
        'extraBonus': 0,
        'extraReason': '',
        'context': '寻找维尔',
        'markSearch': {
          'castId': 'hunter',
          'target': '维尔',
          'findingTarget': true,
        },
      });
    },
  );

  testWidgets(
    'Shared spell healing rerolls selected dice through the original result',
    (tester) async {
      final commands = Commands();
      const roll = {
        'id': 'initial',
        'values': [1, 2, 6],
        'total': 13,
      };
      await open(tester, commands, const {
        'id': 'paid',
        'name': '群体疗伤术',
        'healing': {
          'count': 3,
          'sides': 8,
          'bonus': 4,
          'sharedDice': true,
          'targets': [
            {'name': '守卫', 'roll': roll},
            {'name': '斥候', 'roll': roll},
          ],
        },
        'healingEmpower': [true, false],
      });
      expect(find.text('强效治疗 · 重掷选定骰'), findsOneWidget);
      await press(tester, '强效治疗 · 重掷选定骰');
      await press(tester, '第 2 骰 · 2');
      await press(tester, '第 1 骰 · 1');
      await press(tester, '治疗仍在结算，尚未应用到目标卡');
      await press(tester, '消耗 1 术法点并重掷');
      commands.check('empower-spell-healing', {
        'castId': 'paid',
        'index': 0,
        'rollId': 'initial',
        'stillResolving': true,
        'dice': [0, 1],
      });
    },
  );

  testWidgets(
    'Spell attacks preserve actual targeting and condition confirmations',
    (tester) async {
      final commands = Commands();
      await open(tester, commands, const {
        'id': 'paid',
        'name': '火焰箭',
        'rolls': {
          'profile': {'kind': 'attack', 'attackBonus': 8},
          'instances': [
            {'target': ''},
          ],
        },
        'attackOptions': {
          'charmed': true,
          'invisible': true,
          'frightened': true,
          'siege': true,
          'minimum': 10,
        },
      });
      await press(tester, '掷攻击骰');
      await enter(tester, '攻击目标', '木门');
      await press(tester, '攻击目标是生物');
      final submit = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.widgetWithText(FilledButton, '掷攻击骰'),
      );
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '此物件符合本法术的攻击目标条件');
      await press(tester, '恐惧来源在视线内');
      await press(tester, '本次攻击无法获得隐形优势');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '目标不是魅惑我的生物');
      await tester.ensureVisible(submit);
      await tester.tap(submit);
      await tester.pumpAndSettle();
      commands.check('spell-roll-attack', {
        'castId': 'paid',
        'index': 0,
        'target': '木门',
        'mode': 'normal',
        'formTarget': {
          'creature': false,
          'packTactics': false,
          'bloodFrenzy': false,
        },
        'eligibleObject': true,
        'fearSourceVisible': true,
        'ignoreInvisibility': true,
        'targetNotCharmer': true,
      });
    },
  );

  testWidgets('late saves use the original cast and reject duplicate targets', (
    tester,
  ) async {
    final commands = Commands();
    await open(tester, commands, const {
      'id': 'paid',
      'name': '哈达之臂',
      'charmed': true,
      'lateSaveProfile': {'ability': 'str', 'dc': 18},
    });
    await press(tester, '补录豁免目标');
    expect(find.textContaining('DC 18'), findsOneWidget);
    await enter(tester, '目标 1', 'Guard');
    await press(tester, '再加一个豁免目标');
    await enter(tester, '目标 2', 'guard');
    await press(tester, '所列目标在效果范围内，需要进行本次豁免');
    await press(tester, '所列目标不违反我的魅惑限制');
    final submit = find.widgetWithText(FilledButton, '记录目标豁免');
    expect(tester.widget<FilledButton>(submit).onPressed, isNull);
    await enter(tester, '目标 2', 'Scout');
    await press(tester, '所列目标在效果范围内，需要进行本次豁免');
    await press(tester, '所列目标不违反我的魅惑限制');
    await press(tester, '记录目标豁免');
    commands.check('spell-roll-targets', {
      'castId': 'paid',
      'targets': ['Guard', 'Scout'],
      'eligibleTargets': true,
      'targetNotCharmer': true,
    });
  });

  testWidgets(
    'Restore Balance rechecks effective advantage and binds to the same attack',
    (tester) async {
      final commands = Commands();
      await open(tester, commands, const {
        'id': 'paid',
        'name': '火焰箭',
        'attackOptions': {
          'balanceAvailable': 2,
          'balanceModes': {
            'normal/false/false/false': 'disadvantage',
            'advantage/false/false/false': 'normal',
          },
        },
        'rolls': {
          'profile': {'kind': 'attack', 'attackBonus': 6},
          'instances': [
            {'target': '守卫'},
          ],
        },
      });
      await press(tester, '掷攻击骰');
      expect(find.text('本次掷 2d20，取低值。'), findsOneWidget);
      const restore = '恢复平衡 · 能看见自己，消耗反应与 1 次使用（剩余 2）';
      await press(tester, restore);
      expect(find.text('本次掷 1d20。'), findsOneWidget);
      final mode = find.widgetWithText(
        DropdownButtonFormField<String>,
        '攻击投掷方式',
      );
      final submit = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.widgetWithText(FilledButton, '掷攻击骰'),
      );
      await tester.tap(mode);
      await tester.pumpAndSettle();
      await tester.tap(find.text('优势').last);
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await tester.tap(mode);
      await tester.pumpAndSettle();
      await tester.tap(find.text('正常').last);
      await tester.pumpAndSettle();
      await tester.tap(submit);
      await tester.pumpAndSettle();
      commands.check('spell-roll-attack', {
        'castId': 'paid',
        'index': 0,
        'target': '守卫',
        'mode': 'normal',
        'restoreBalance': {'visible': true},
      });
    },
  );

  testWidgets(
    'Favored by the Gods is confirmed against the missed spell attack',
    (tester) async {
      final commands = Commands();
      await open(tester, commands, const {
        'id': 'paid',
        'name': '火焰箭',
        'attackOptions': {'favoredRemaining': 1},
        'rolls': {
          'profile': {'kind': 'attack'},
          'instances': [
            {},
            {
              'target': '守卫',
              'outcome': 'miss',
              'attack': {
                'id': 'missed',
                'dice': [7],
                'total': 13,
              },
            },
          ],
        },
      });
      final available = find.text('众神眷恩 · 追加 2d4');
      expect(available, findsOneWidget);
      expect(find.text('掷伤害'), findsNothing);
      await press(tester, '众神眷恩 · 追加 2d4');
      expect(commands.calls, isEmpty);
      await press(tester, '追加 2d4');
      commands.check('favored-by-gods-spell-attack', {
        'castId': 'paid',
        'index': 1,
        'attackId': 'missed',
        'stillResolving': true,
      });
    },
  );

  testWidgets(
    'mandatory preset groups stay included and optional IDs are sent separately',
    (tester) async {
      final commands = Commands();
      await open(tester, commands, const {
        'id': 'paid',
        'name': '粉碎音波',
        'rolls': {
          'profile': {'kind': 'save'},
          'instances': [
            {'target': ''},
          ],
        },
        'preset': {
          'parts': [
            {
              'id': 'fixed',
              'name': '固定附伤',
              'damageType': 'thunder',
              'count': 1,
              'die': 6,
              'condition': '目标受标记',
            },
            {
              'id': 'opt',
              'name': '可选治疗',
              'damageType': 'healing',
              'count': 1,
              'die': 4,
              'optional': true,
              'enabled': true,
            },
          ],
        },
      });
      await press(tester, '掷伤害');
      expect(find.textContaining('固定附伤 · 1d6'), findsOneWidget);
      final submit = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.widgetWithText(FilledButton, '掷伤害'),
      );
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '所选预设的触发条件和独立消耗均已核对');
      await tester.tap(submit);
      await tester.pumpAndSettle();
      commands.check('spell-roll-damage', {
        'castId': 'paid',
        'index': 0,
        'presetParts': ['opt'],
        'presetConditionsConfirmed': true,
      });
    },
  );

  testWidgets(
    'elemental affinity follows one damage group and can buy resistance',
    (tester) async {
      final commands = Commands();
      await open(tester, commands, const {
        'id': 'paid',
        'name': '灼热射线',
        'affinity': {'type': 'fire', 'bonus': 4, 'canResist': true},
        'rolls': {
          'profile': {
            'kind': 'attack',
            'parts': [
              {'id': 'spell-base', 'type': 'fire', 'count': 2, 'sides': 6},
            ],
          },
          'instances': [
            {
              'target': '守卫',
              'attack': {
                'id': 'hit',
                'dice': [16],
                'total': 22,
              },
              'outcome': 'hit',
            },
          ],
        },
      });
      await press(tester, '掷伤害');
      await press(tester, '元素亲和 · 火焰 +4');
      await press(tester, '同时消耗 1 术法点，获得该类型抗性 1 小时');
      final submit = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.widgetWithText(FilledButton, '掷伤害'),
      );
      await tester.tap(submit);
      await tester.pumpAndSettle();
      commands.check('spell-roll-damage', {
        'castId': 'paid',
        'index': 0,
        'elementalAffinity': {
          'partId': 'spell-base',
          'spellDamageNow': true,
          'resistance': true,
        },
      });
    },
  );

  testWidgets(
    'a staged spell sends the canonical affinity group after its trigger',
    (tester) async {
      final commands = Commands();
      await open(tester, commands, const {
        'id': 'paid',
        'name': '火墙术',
        'affinity': {'type': 'fire', 'bonus': 4, 'canResist': false},
        'rolls': {
          'profile': {'kind': 'manual'},
          'instances': [
            {'target': ''},
          ],
        },
        'stages': [
          {
            'id': 'wall',
            'label': ['进入火墙'],
            'parts': [
              {'type': 'fire', 'count': 5, 'sides': 8},
            ],
            'instances': [
              [''],
            ],
            'affinityParts': {
              '': ['spell-base'],
            },
          },
        ],
      });
      await press(tester, '进入火墙');
      await press(tester, '元素亲和 · 火焰 +4');
      expect(find.textContaining('同时消耗 1 术法点'), findsNothing);
      final submit = find.widgetWithText(FilledButton, '结算本阶段');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '本阶段已实际触发');
      await press(tester, '结算本阶段');
      commands.check('spell-stage-damage', {
        'castId': 'paid',
        'index': 0,
        'stageId': 'wall',
        'target': '',
        'damageTriggered': true,
        'critical': false,
        'elementalAffinity': {
          'partId': 'spell-base',
          'spellDamageNow': true,
          'resistance': false,
        },
      });
    },
  );

  testWidgets(
    'siege keeps damage type modifiers and independent target receipts',
    (tester) async {
      final commands = Commands();
      final damage = <String, dynamic>{
        'id': 'roll',
        'revision': 3,
        'total': 15,
        'siegeSource': false,
        'parts': [
          {'type': 'thunder', 'total': 5},
          {'type': 'thunder', 'total': 4},
          {'type': 'cold', 'total': 6},
        ],
      };
      final cast = {
        'id': 'shatter',
        'spellId': 'shatter',
        'name': '粉碎音波',
        'rolls': {
          'profile': {'kind': 'save'},
          'instances': [
            {'damage': damage},
          ],
        },
      };
      await open(tester, commands, cast);
      expect(find.text('结算物件伤害'), findsNothing);
      damage['siegeSource'] = true;
      await showPanel(
        tester,
        NativeCastSettlement(cast: cast, command: commands.run, busy: false),
      );
      await press(tester, '结算物件伤害');
      expect(find.text('雷鸣 · 9 × 2 = 18 点减免前伤害'), findsOneWidget);
      await enter(tester, '物件或建筑名称', '铁门');
      await tester.tap(find.text('抗性').first);
      await tester.pumpAndSettle();
      await press(tester, '这个物件符合该法术的条件，并被本次效果波及');
      await press(tester, '记录物件伤害');
      commands.check('spell-object-damage', {
        'castId': 'shatter',
        'index': 0,
        'damageId': 'roll',
        'expectedDamageRevision': 3,
        'target': '铁门',
        'eligibleObject': true,
        'modifiers': [
          {'type': 'thunder', 'resistant': true},
        ],
      });
      damage['objects'] = [
        {
          'id': 'gate',
          'target': '铁门',
          'total': 21,
          'groups': [
            {'type': 'thunder', 'base': 18, 'total': 9},
          ],
        },
      ];
      await showPanel(
        tester,
        NativeCastSettlement(cast: cast, command: commands.run, busy: false),
      );
      await press(tester, '确认已扣除 铁门 的生命');
      commands.check('spell-object-applied', {
        'castId': 'shatter',
        'index': 0,
        'objectId': 'gate',
      });
    },
  );

  testWidgets(
    'preset healing rerolls only healing dice and confirms the latest receipt',
    (tester) async {
      final commands = Commands();
      final damage = <String, dynamic>{
        'id': 'roll',
        'revision': 4,
        'total': 12,
        'healingRevision': 1,
        'parts': [
          {'type': 'force', 'total': 12},
        ],
        'healing': [
          {
            'name': '辅助治疗',
            'total': 3,
            'sides': 4,
            'dice': [
              {'original': 3, 'value': 3},
            ],
          },
        ],
      };
      final cast = <String, dynamic>{
        'id': 'spell',
        'name': '预设法术',
        'presetHealingEmpower': [true],
        'rolls': {
          'profile': {'kind': 'save'},
          'instances': [
            {'damage': damage},
          ],
        },
      };
      await open(tester, commands, cast);
      await press(tester, '强效治疗 · 选择重掷骰');
      await press(tester, '第 1 颗 · 3');
      await press(tester, '所选是这次法术的原始治疗骰，治疗尚未应用');
      await press(tester, '花费 1 点术法点并重掷');
      commands.check('empower-preset-healing', {
        'castId': 'spell',
        'index': 0,
        'damageId': 'roll',
        'expectedHealingRevision': 1,
        'spellHealingDice': true,
        'stillResolving': true,
        'dice': [
          {'part': 0, 'die': 0},
        ],
      });
      cast['presetHealingEmpower'] = [false];
      damage['healingRevision'] = 2;
      await showPanel(
        tester,
        NativeCastSettlement(cast: cast, command: commands.run, busy: false),
      );
      await press(tester, '确认预设治疗已落实');
      await enter(tester, '受治疗的生物', '斥候');
      await press(tester, '治疗结果已应用到该目标的角色卡');
      await press(tester, '登记治疗已应用');
      commands.check('spell-preset-healing-applied', {
        'castId': 'spell',
        'index': 0,
        'damageId': 'roll',
        'expectedHealingRevision': 2,
        'target': '斥候',
        'appliedOnTarget': true,
      });
    },
  );

  testWidgets(
    'Confusion splits the forced direction route and spends the existing movement budget',
    (tester) async {
      final commands = Commands();
      await open(tester, commands, const {
        'id': 'confusion',
        'spellId': 'confusion',
        'name': '困惑术',
        'confusionMovement': {
          'spent': 5,
          'dashes': 0,
          'speeds': {
            'walk': {'speed': 30, 'extraCost': 0},
          },
        },
        'saves': {
          'profile': {'ability': 'wis', 'dc': 15},
          'targets': [
            {
              'name': '诗人',
              'issue': 'self-turn-save',
              'confusion': {'active': true, 'own': true, 'currentOwn': true},
              'confusionTurns': [
                {
                  'id': 'wander',
                  'behavior': 'wander',
                  'direction': 3,
                  'roll': 1,
                  'targetTurn': 1,
                  'ownTurn': 8,
                  'applied': false,
                },
              ],
            },
          ],
        },
      });
      expect(
        tester
            .widget<OutlinedButton>(
              find.widgetWithText(OutlinedButton, '行为已结算'),
            )
            .onPressed,
        isNull,
      );
      await press(tester, '记录向东的移动');
      expect(find.text('本段剩余移动额度 25 尺。'), findsOneWidget);
      Future<void> route(
        String feet,
        String cost,
        String location,
        String basis,
      ) async {
        await enter(tester, '实际移动距离（尺）', feet);
        await enter(tester, '移动消耗（尺）', cost);
        await enter(tester, '路线与终点', location);
        await enter(tester, '地形和移动消耗依据', basis);
        await press(tester, '已核对指定方向、距离和移动消耗');
      }

      await route('5', '5', '向东到碎石处', '普通地形');
      await press(tester, '加入本段并继续');
      expect(find.text('本段剩余移动额度 20 尺。'), findsOneWidget);
      await route('10', '20', '向东穿过碎石', '困难地形');
      await press(tester, '保存指定方向移动');
      commands.check('spell-confusion-move', {
        'castId': 'confusion',
        'index': 0,
        'behaviorId': 'wander',
        'direction': 3,
        'mode': 'walk',
        'locomotion': 'walk',
        'fixedSupport': false,
        'walkingSpeed': false,
        'budget': 20,
        'feet': 10,
        'cost': 20,
        'route': '向东穿过碎石',
        'basis': '困难地形',
        'obstacle': '',
        'allMovementAccounted': true,
        'priorSegments': [
          {
            'mode': 'walk',
            'locomotion': 'walk',
            'fixedSupport': false,
            'walkingSpeed': false,
            'budget': 25,
            'feet': 5,
            'cost': 5,
            'route': '向东到碎石处',
            'basis': '普通地形',
          },
        ],
      });
    },
  );

  testWidgets(
    'Confusion keeps a designated attack bound to its original target and weapon',
    (tester) async {
      final commands = Commands();
      await open(tester, commands, const {
        'id': 'cast',
        'spellId': 'confusion',
        'name': '困惑术',
        'saves': {
          'profile': {'ability': 'wis', 'dc': 15},
          'targets': [
            {
              'name': '术士',
              'issue': 'self-turn-save',
              'confusion': {'active': true, 'own': true, 'currentOwn': true},
              'confusionTurns': [
                {
                  'id': 'strike',
                  'behavior': 'attack',
                  'roll': 7,
                  'targetTurn': 1,
                  'ownTurn': 8,
                  'candidates': ['卫兵', '队友'],
                  'chosen': 1,
                  'attackTotal': 26,
                  'applied': false,
                  'strike': {
                    'attackId': 'hit',
                    'weaponId': 'mace',
                    'attackAbility': 'str',
                    'grip': 'one',
                    'natural': 20,
                  },
                },
              ],
            },
          ],
        },
      });
      expect(find.text('登记未命中并结束行为'), findsNothing);
      expect(find.text('命中 · 掷指定攻击伤害'), findsNothing);
      await press(tester, '重击 · 掷指定攻击伤害');
      await press(tester, '随机目标 队友 在本次攻击触及范围内');
      await press(tester, '该击已重击随机目标');
      await press(tester, '掷伤害');
      commands.check('weapon-roll', {
        'weaponId': 'mace',
        'kind': 'damage',
        'hit': true,
        'confusion': {
          'castId': 'cast',
          'behaviorId': 'strike',
          'targetInReach': true,
        },
        'options': {
          'delivery': 'melee',
          'mode': 'normal',
          'critical': true,
          'ability': 'str',
          'grip': 'one',
        },
        'context': {
          'attackTarget': {'target': '队友', 'creature': true},
          'targetNotCharmer': false,
        },
      });
    },
  );

  testWidgets('manual self Confusion end opens the actual repeat save', (
    tester,
  ) async {
    final commands = Commands();
    await open(tester, commands, const {
      'id': 'cast',
      'spellId': 'confusion',
      'name': '困惑术',
      'confusionManualBoundary': 'end',
      'saves': {
        'profile': {'ability': 'wis', 'dc': 15},
        'targets': [
          {
            'name': '术士',
            'issue': 'self-turn-save',
            'confusion': {'active': true, 'own': true, 'currentOwn': true},
            'confusionTurns': [
              {
                'id': 'idle',
                'behavior': 'idle',
                'roll': 2,
                'targetTurn': 1,
                'ownTurn': 8,
                'applied': true,
              },
            ],
          },
        ],
      },
    });
    expect(find.text('结算目标豁免'), findsNothing);
    await press(tester, '结束回合并准备感知豁免');
    commands.check('manual-effect', {'effect': 'confusion-own-end'});
  });
}
