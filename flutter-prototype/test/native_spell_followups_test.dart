import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_allied_healing.dart';
import '../lib/native_cast_settlement.dart';
import '../lib/native_sorcerer_utility.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;
import 'native_sorcerer_learning_test.dart' show pick;

void main() {
  testWidgets(
    'Telepathic Speech records the bonus action without asking for a target',
    (tester) async {
      final commands = Commands();
      await showPanel(
        tester,
        NativeSorcererUtility(
          ability: 'telepathic-speech',
          busy: false,
          command: commands.run,
          view: const {
            'vitals': {'hp': 10},
            'classActions': {
              'ownTurn': true,
              'sorcerer': {
                'features': {'canSee': true, 'speechMiles': 3},
              },
            },
          },
        ),
      );
      await press(tester, '建立连接 · 附赠动作');
      commands.check('telepathic-speech', {'atTable': true});
      expect(find.byType(TextFormField), findsNothing);
    },
  );

  Future<void> open(
    WidgetTester tester,
    Commands commands,
    Json cast, {
    Json checks = const {},
    Future<Json> Function(Json)? checkPreview,
    bool compact = false,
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
        compact: compact,
      ),
    );
  }

  testWidgets(
    'Ravenous Void rolls an escape check independently of its pull save',
    (tester) async {
      final commands = Commands();
      const cast = {
        'id': 'void',
        'name': '饕餮虚空',
        'spellId': 'ravenous-void',
        'saves': {
          'profile': {
            'ability': 'str',
            'abilities': ['str'],
            'dc': 16,
          },
          'targets': [
            {
              'name': '敌人',
              'nextNumber': 1,
              'voidEscapeAvailable': true,
              'voidEscape': {
                'attempt': 1,
                'helper': '敌人',
                'total': 4,
                'passed': false,
              },
              'triggers': [
                {
                  'id': 'void-pull',
                  'ability': 'str',
                  'label': ['抵抗拉拽', 'Resist the pull'],
                },
              ],
            },
          ],
        },
      };
      await open(tester, commands, cast);
      expect(find.textContaining('仍受束缚'), findsOneWidget);
      await press(tester, '挣脱束缚 · 力量检定');
      expect(
        tester
            .widget<FilledButton>(
              find.widgetWithText(FilledButton, '掷力量检定 · DC 16'),
            )
            .onPressed,
        isNotNull,
      );
      await enter(tester, '协助者（目标自行挣脱时留空）', '盟友');
      await enter(tester, '力量检定加值', '3');
      await pick<String>(tester, '掷骰方式', '优势');
      await press(tester, '掷力量检定 · DC 16');
      commands.check('spell-void-escape', {
        'castId': 'void',
        'index': 0,
        'attempt': 2,
        'helper': '盟友',
        'mode': 'advantage',
        'bonus': 3,
        'actionConfirmed': true,
      });
    },
  );

  testWidgets(
    'Wither and Bloom spends chosen Hit Dice and keeps damage separate',
    (tester) async {
      final commands = Commands();
      const cast = {
        'id': 'bloom',
        'name': '凋零绽放',
        'spellId': 'wither-and-bloom',
        'saves': {
          'profile': {
            'ability': 'con',
            'abilities': ['con'],
            'dc': 15,
          },
          'targets': [
            {'name': '敌人', 'nextNumber': 1},
          ],
        },
        'healing': {
          'count': 2,
          'sides': null,
          'bonus': 4,
          'maxTargets': 1,
          'targets': [
            {'name': '', 'roll': null},
          ],
        },
        'healingHitDicePools': [
          {'id': 'sorcerer', 'die': 6, 'name': '术士', 'remaining': 4},
          {'id': 'fighter', 'die': 10, 'name': '战士', 'remaining': 2},
        ],
      };
      await open(tester, commands, cast);
      expect(find.textContaining('敌人'), findsWidgets);
      await pick<bool>(tester, '治疗对象', '自己');
      await press(tester, '术士 · d6 · 4');
      await press(tester, '战士 · d10 · 2');
      expect(
        tester
            .widget<OutlinedButton>(
              find.widgetWithText(OutlinedButton, '战士 · d10 · 1'),
            )
            .onPressed,
        isNull,
      );
      await press(tester, '掷生命骰治疗');
      commands.check('roll-wither-and-bloom-healing', {
        'castId': 'bloom',
        'index': 0,
        'eligibleTarget': true,
        'target': {
          'kind': 'self',
          'pools': ['sorcerer', 'fighter'],
        },
      });
      await pick<bool>(tester, '治疗对象', '其他生物');
      await enter(tester, '治疗目标名称（选填）', '维尔');
      await press(tester, 'd12');
      await press(tester, '掷生命骰治疗');
      commands.check('roll-wither-and-bloom-healing', {
        'castId': 'bloom',
        'index': 0,
        'eligibleTarget': true,
        'target': {
          'kind': 'other',
          'name': '维尔',
          'sides': [12],
        },
      });

      const rolled = {
        'id': 'heal-bloom',
        'values': [2, 10],
        'total': 16,
        'hitDice': {
          'sides': [6, 10],
          'self': true,
        },
      };
      Json receipt(Json roll, [String name = '自己']) => {
        ...cast,
        'healing': {
          ...jsonMap(cast['healing']),
          'targets': [
            {'name': name, 'roll': roll},
          ],
        },
      };
      await open(tester, commands, receipt(rolled));
      expect(find.text('自己 · [d6 2, d10 10] + 4 = 16'), findsOneWidget);
      await press(tester, '恢复自己的生命');
      commands.check('apply-spell-healing', {
        'castId': 'bloom',
        'index': 0,
        'rollId': 'heal-bloom',
        'appliedOnTarget': true,
      });
      await open(
        tester,
        commands,
        receipt({
          ...rolled,
          'applied': true,
          'hitDice': {
            'sides': [6, 10],
            'self': true,
            'restored': 10,
          },
        }),
      );
      expect(find.text('已恢复 10 点生命。'), findsOneWidget);
      await open(tester, commands, {
        ...receipt({
          'id': 'heal-ally',
          'values': [12],
          'total': 16,
          'hitDice': {
            'sides': [12],
            'self': false,
          },
        }, '维尔'),
        'healingEmpower': [true],
      });
      await press(tester, '第 1 骰 · d12 12');
      await press(tester, '掷骰的是 5 尺内的盟友，本次治疗还未应用');
      await press(tester, '消耗 1 术法点并重掷');
      commands.check('empower-spell-healing', {
        'castId': 'bloom',
        'index': 0,
        'rollId': 'heal-ally',
        'stillResolving': true,
        'dice': [0],
        'allyWithinFiveFeet': true,
      });
    },
  );

  testWidgets(
    'only a simple first save in the compact cast offers quick verdicts',
    (tester) async {
      final commands = Commands();
      const cast = {
        'id': 'fireball',
        'name': '火球术',
        'saves': {
          'profile': {
            'ability': 'dex',
            'abilities': ['dex'],
            'dc': 15,
          },
          'targets': [
            {'name': '斥候', 'nextNumber': 1},
          ],
        },
      };
      await open(tester, commands, cast, compact: true);
      expect(find.text('目标豁免调整'), findsNothing);
      await press(tester, '判失败');
      commands.check('spell-target-save', {
        'castId': 'fireball',
        'index': 0,
        'number': 1,
        'saveAbility': 'dex',
        'result': 'failed',
      });
      await press(tester, '掷骰或更多选项');
      await enter(tester, '目标豁免调整', '-3');
      await press(tester, '结算目标豁免');
      expect(find.byType(AlertDialog), findsNothing);
      commands.check('spell-target-save', {
        'castId': 'fireball',
        'index': 0,
        'number': 1,
        'saveAbility': 'dex',
        'result': 'roll',
        'bonus': -3,
        'advantage': false,
        'disadvantage': false,
      });
      await open(tester, commands, cast);
      expect(find.text('判失败'), findsNothing);
      expect(find.text('目标豁免调整'), findsOneWidget);
    },
  );

  testWidgets(
    'required disadvantage and independent mode flags control a reported save',
    (tester) async {
      final commands = Commands();
      await open(tester, commands, const {
        'id': 'heightened',
        'name': '定身术',
        'saves': {
          'profile': {
            'ability': 'wis',
            'abilities': ['wis'],
            'dc': 15,
          },
          'targets': [
            {
              'name': '食人魔',
              'saveModes': {
                'normal': {'mode': 'disadvantage', 'metamagic': 'heightened'},
                'advantage': {'mode': 'normal', 'metamagic': 'heightened'},
                'disadvantage': {
                  'mode': 'disadvantage',
                  'metamagic': 'heightened',
                },
              },
            },
          ],
        },
      }, compact: true);
      expect(find.text('判失败'), findsNothing);
      expect(find.text('升阶法术 · 首次豁免具有劣势。'), findsOneWidget);
      final submit = find.widgetWithText(FilledButton, '结算目标豁免');
      await pick<String>(tester, '结算方式', '桌上已判定失败');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '桌上已按本次豁免要求处理优势或劣势');
      await press(tester, '目标另有劣势');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '目标另有优势');
      expect(find.text('本次掷 1d20。'), findsOneWidget);
      await press(tester, '结算目标豁免');
      commands.check('spell-target-save', {
        'castId': 'heightened',
        'index': 0,
        'number': 1,
        'saveAbility': 'wis',
        'result': 'failed',
        'resolvedWithRequiredMode': false,
        'advantage': true,
        'disadvantage': true,
      });
    },
  );

  testWidgets('Careful Spell records a success without rolling', (
    tester,
  ) async {
    final commands = Commands();
    await open(tester, commands, const {
      'id': 'careful',
      'name': '雷鸣波',
      'saves': {
        'profile': {
          'ability': 'con',
          'abilities': ['con'],
          'dc': 16,
        },
        'targets': [
          {
            'name': '守卫',
            'saveModes': {
              'normal': {'mode': 'normal', 'metamagic': 'careful'},
            },
          },
        ],
      },
    }, compact: true);
    expect(find.text('判失败'), findsNothing);
    expect(find.text('谨慎法术 · 本次豁免自动成功。'), findsOneWidget);
    expect(find.text('目标豁免调整'), findsNothing);
    await press(tester, '结算目标豁免');
    commands.check('spell-target-save', {
      'castId': 'careful',
      'index': 0,
      'number': 1,
      'saveAbility': 'con',
      'result': 'passed',
    });
  });

  testWidgets(
    'save damage groups types and requires a fresh confirmation after a reroll',
    (tester) async {
      final commands = Commands();
      Future<void> show(int revision, {Json? result, bool applied = false}) =>
          open(tester, commands, {
            'id': 'fireball',
            'name': '火球术',
            'rolls': {
              'profile': {'kind': 'save'},
              'instances': [
                {
                  'damage': {
                    'id': 'roll',
                    'revision': revision,
                    'total': revision == 1 ? 20 : 22,
                    'parts': [
                      {'type': 'fire', 'total': revision == 1 ? 7 : 9},
                      {'type': 'fire', 'total': 4},
                      {'type': 'cold', 'total': 9},
                    ],
                  },
                },
              ],
            },
            'saves': {
              'profile': {'ability': 'dex', 'dc': 15},
              'targets': [
                {
                  'name': '守卫',
                  'issue': 'previous-pending',
                  'saves': [
                    {
                      'id': 'save',
                      'number': 1,
                      'ability': 'dex',
                      'result': 'passed',
                      'damageRule': {'success': 'half'},
                      'damageSources': ['roll'],
                      if (result != null) 'damage': result,
                      if (applied) ...{'applied': true, 'note': '掩体后一侧'},
                    },
                  ],
                },
              ],
            },
          });
      await show(1);
      await press(tester, '记录对应伤害');
      expect(find.text('火焰 · 11 → 5'), findsOneWidget);
      final resistance = find.widgetWithText(FilterChip, '抗性').first;
      await tester.ensureVisible(resistance);
      await tester.tap(resistance);
      await tester.pumpAndSettle();
      expect(find.text('火焰 · 11 → 2'), findsOneWidget);
      await show(2);
      expect(find.text('伤害来源已更新，请重新选择当前结果。'), findsOneWidget);
      expect(find.text('保存目标伤害'), findsNothing);
      expect(commands.calls, isEmpty);
      await press(tester, '载入最新伤害');
      final record = find.widgetWithText(FilledButton, '保存目标伤害');
      expect(tester.widget<FilledButton>(record).onPressed, isNotNull);
      expect(find.text('火焰 · 13 → 6'), findsOneWidget);
      await tester.ensureVisible(resistance);
      await tester.tap(resistance);
      await tester.pumpAndSettle();
      await press(tester, '保存目标伤害');
      expect(find.byType(AlertDialog), findsNothing);
      commands.check('spell-save-damage', {
        'castId': 'fireball',
        'index': 0,
        'saveId': 'save',
        'mode': 'base',
        'sourceRoll': {'id': 'roll', 'revision': 2},
        'groups': [
          {'type': 'fire', 'amount': 13, 'resistant': true},
          {'type': 'cold', 'amount': 9},
        ],
        'damageUsesThisSave': true,
      });
      const result = {
        'total': 7,
        'groups': [
          {'type': 'fire', 'amount': 13, 'total': 3},
          {'type': 'cold', 'amount': 9, 'total': 4},
        ],
      };
      await show(2, result: result);
      expect(find.text('火焰 · 13 → 3'), findsOneWidget);
      await press(tester, '目标效果与备注');
      await enter(tester, '目标效果备注', '掩体后一侧');
      await press(tester, '效果已应用');
      commands.check('spell-save-applied', {
        'castId': 'fireball',
        'index': 0,
        'saveId': 'save',
        'note': '掩体后一侧',
      });
      await show(2, result: result, applied: true);
      expect(find.text('掩体后一侧'), findsOneWidget);
      expect(find.text('已在目标卡处理。'), findsOneWidget);
    },
  );

  testWidgets('save damage records final damage for a special adjudication', (
    tester,
  ) async {
    final commands = Commands();
    await open(tester, commands, const {
      'id': 'special',
      'name': '特殊豁免',
      'damageConversion': {'from': 'cold', 'to': 'fire'},
      'saves': {
        'profile': {'ability': 'dex', 'dc': 15},
        'targets': [
          {
            'name': '守卫',
            'issue': 'previous-pending',
            'saves': [
              {
                'id': 'save',
                'number': 1,
                'ability': 'dex',
                'result': 'passed',
                'damageRule': {'success': 'other'},
              },
            ],
          },
        ],
      },
    });
    await press(tester, '记录对应伤害');
    final mode = find.widgetWithText(DropdownButtonFormField<String>, '伤害输入方式');
    expect(
      tester.widget<DropdownButtonFormField<String>>(mode).initialValue,
      'final',
    );
    expect(find.byType(FilterChip), findsNothing);
    await pick<String>(tester, '伤害类型 1', '火焰');
    await enter(tester, '伤害数值 1', '2');
    await press(tester, '添加伤害类型');
    await pick<String>(tester, '伤害类型 2', '火焰');
    await enter(tester, '伤害数值 2', '1');
    final submit = find.widgetWithText(FilledButton, '保存目标伤害');
    expect(tester.widget<FilledButton>(submit).onPressed, isNull);
    await tester.ensureVisible(find.byTooltip('移除伤害 2'));
    await tester.tap(find.byTooltip('移除伤害 2'));
    await tester.pumpAndSettle();
    await press(tester, '保存目标伤害');
    commands.check('spell-save-damage', {
      'castId': 'special',
      'index': 0,
      'saveId': 'save',
      'mode': 'final',
      'groups': [
        {'type': 'fire', 'amount': 2},
      ],
      'damageUsesThisSave': true,
    });
  });

  testWidgets(
    'prismatic damage reduces same-type rays individually before adding them',
    (tester) async {
      final commands = Commands();
      await open(tester, commands, const {
        'id': 'prismatic',
        'name': '虹光喷射',
        'prismaticSpray': true,
        'rolls': {
          'profile': {'kind': 'save'},
          'instances': [
            {
              'damage': {
                'id': 'rays',
                'revision': 1,
                'total': 6,
                'stage': {
                  'name': '红光',
                  'prismatic': true,
                  'save': {'success': 'half'},
                },
                'parts': [
                  {'type': 'fire', 'total': 3},
                  {'type': 'fire', 'total': 3},
                ],
              },
            },
          ],
        },
        'saves': {
          'profile': {'ability': 'dex', 'dc': 16},
          'targets': [
            {
              'name': '守卫',
              'issue': 'previous-pending',
              'saves': [
                {
                  'id': 'save',
                  'number': 1,
                  'ability': 'dex',
                  'result': 'passed',
                  'damageRule': {'success': 'half'},
                  'damageSources': ['rays'],
                  'damageSourceRequired': true,
                  'triggerReceipt': {
                    'rays': {'hasDamage': true},
                  },
                },
              ],
            },
          ],
        },
      });
      final applied = find.widgetWithText(OutlinedButton, '效果已应用');
      expect(tester.widget<OutlinedButton>(applied).onPressed, isNull);
      await press(tester, '记录对应伤害');
      expect(find.text('火焰 · 6 → 2'), findsOneWidget);
      await press(tester, '抗性');
      expect(find.text('火焰 · 6 → 0'), findsOneWidget);
      expect(find.text('添加伤害类型'), findsNothing);
      await press(tester, '保存目标伤害');
      commands.check('spell-save-damage', {
        'castId': 'prismatic',
        'index': 0,
        'saveId': 'save',
        'mode': 'base',
        'sourceRoll': {'id': 'rays', 'revision': 1},
        'groups': [
          {'type': 'fire', 'amount': 6, 'resistant': true},
        ],
        'damageUsesThisSave': true,
      });
    },
  );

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
      await pick<String>(tester, '屠灭众敌的目标资格', '已选宿敌');
      await pick<String>(tester, '目标所属宿敌', '豺狼人');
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
        'target': '桌上目标',
        'mode': 'normal',
        'foeSlayer': {
          'source': 'enemy',
          'beforeEffects': true,
          'enemy': {
            'type': 'humanoid',
            'race': '豺狼人',
            'target': '桌上目标',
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
      await enter(tester, '治疗目标 1 名称（选填）', '前卫');
      await press(tester, '添加共享治疗目标');
      await enter(tester, '治疗目标 2 名称（选填）', '斥候');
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
    'target marks can be attached, transferred and ended inside the cast record',
    (tester) async {
      final commands = Commands();
      const cast = {'id': 'mark-cast', 'spellId': 'hex', 'name': '脆弱诅咒'};
      const active = {
        'target': '守卫',
        'state': 'active',
        'hexAbility': 'wis',
        'remainingSeconds': 3540,
      };
      final bind = find.widgetWithText(OutlinedButton, '补填本次目标');
      final transfer = find.widgetWithText(FilledButton, '转移标记');
      final end = find.widgetWithText(OutlinedButton, '结束标记');

      await open(tester, commands, {
        ...cast,
        'canBindMark': true,
        'charmed': true,
      });
      expect(find.text('本次施法已支付，补填目标不再扣位。'), findsOneWidget);
      await enter(tester, '标记目标名称（选填）', '守卫');
      expect(tester.widget<OutlinedButton>(bind).onPressed, isNotNull);
      await pick<String>(tester, '诅咒属性检定', '感知');
      await press(tester, '补填本次目标');
      commands.check('bind-target-mark', {
        'castId': 'mark-cast',
        'choice': {
          'target': '守卫',
          'eligibleCreature': true,
          'respectsCharmed': true,
          'hexAbility': 'wis',
        },
      });

      await open(tester, commands, {
        ...cast,
        'markActive': true,
        'mark': active,
      });
      final zero = find.widgetWithText(OutlinedButton, '记录目标归零');
      expect(tester.widget<OutlinedButton>(zero).onPressed, isNotNull);
      expect(find.text('专注剩余 59 分钟'), findsOneWidget);
      await press(tester, '记录目标归零');
      commands.check('mark-target-down', {
        'castId': 'mark-cast',
        'target': '守卫',
        'actualZeroHp': true,
      });

      final down = {
        ...cast,
        'markActive': true,
        'mark': {...active, 'state': 'down'},
      };
      await open(tester, commands, {...down, 'canTransferMark': false});
      await enter(tester, '新标记目标名称（选填）', '哨兵');
      expect(tester.widget<FilledButton>(transfer).onPressed, isNull);
      await open(tester, commands, {...down, 'canTransferMark': true});
      expect(find.text('哨兵'), findsOneWidget);
      expect(find.text('诅咒属性检定'), findsNothing);
      await press(tester, '转移标记');
      commands.check('transfer-target-mark', {
        'castId': 'mark-cast',
        'choice': {
          'target': '哨兵',
          'eligibleCreature': true,
          'respectsCharmed': false,
          'hexAbility': 'wis',
        },
      });

      await open(tester, commands, {
        ...cast,
        'markActive': true,
        'mark': {...active, 'target': '哨兵'},
      });
      await pick<String>(tester, '标记结束原因', '效果被解除');
      await press(tester, '结束标记');
      commands.check('end-target-mark', {
        'castId': 'mark-cast',
        'reason': 'dispelled',
      });
      await open(tester, commands, {
        ...cast,
        'markActive': false,
        'mark': {...active, 'state': 'ended'},
      });
      expect(end, findsNothing);
      expect(find.text('此标记已结束。'), findsOneWidget);
      expect(find.byType(AlertDialog), findsNothing);
      expect(commands.calls, hasLength(4));
    },
  );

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
      expect(find.byType(AlertDialog), findsNothing);
      await enter(tester, '目标检定总加值', '-2');
      expect(find.text('本次投掷 · 2d20 取低 -2'), findsOneWidget);
      await pick<String>(tester, '其他优势／劣势', '另有优势');
      expect(find.text('本次投掷 · 1d20 -2'), findsOneWidget);
      await enter(tester, '目标检定 DC（选填）', '12');
      await press(tester, '确认目标能进行这次属性检定');
      await press(tester, '记录目标检定');
      expect(find.byType(AlertDialog), findsNothing);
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
      expect(find.text('记录目标检定'), findsNothing);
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
      expect(find.byType(AlertDialog), findsNothing);
      await pick<String>(tester, '检定项目', '求生（感知）');
      await pick<String>(tester, '检定方式', '劣势');
      await press(tester, '本次正在寻找猎人印记的目标 · 维尔');
      await tester.pump(const Duration(milliseconds: 150));
      await tester.pumpAndSettle();
      await press(tester, '掷检定骰');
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
    'Empowered Spell selects only original dice and shares the paid allowance',
    (tester) async {
      final commands = Commands();
      const damage = {
        'id': 'ray-first',
        'revision': 1,
        'total': 6,
        'parts': [
          {
            'id': 'spell-base',
            'type': 'fire',
            'sides': 6,
            'total': 3,
            'dice': [
              {'value': 1, 'original': 1},
              {'value': 2, 'original': 2},
            ],
          },
          {
            'id': 'hex',
            'type': 'necrotic',
            'sides': 6,
            'total': 3,
            'dice': [
              {'value': 3},
            ],
          },
        ],
      };
      await open(tester, commands, const {
        'id': 'ray',
        'name': '灼热射线',
        'empowerLimit': 2,
        'rolls': {
          'profile': {'kind': 'attack'},
          'instances': [
            {'outcome': 'hit', 'target': '守卫', 'damage': damage},
          ],
        },
      });
      final pay = find.widgetWithText(FilledButton, '强效重掷 · 1 术法点');
      expect(tester.widget<FilledButton>(pay).onPressed, isNull);
      expect(find.widgetWithText(FilterChip, '3'), findsNothing);
      await press(tester, '1');
      await press(tester, '强效重掷 · 1 术法点');
      commands.check('spell-empower', {
        'castId': 'ray',
        'index': 0,
        'damageId': 'ray-first',
        'expectedDamageRevision': 1,
        'dice': [
          {'part': 0, 'die': 0},
        ],
      });

      final rerolled = {
        ...damage,
        'revision': 2,
        'empowered': true,
        'total': 11,
        'parts': [
          {
            'id': 'spell-base',
            'type': 'fire',
            'sides': 6,
            'total': 8,
            'dice': [
              {'value': 6, 'original': 1, 'rerolled': true},
              {'value': 2, 'original': 2},
            ],
          },
        ],
      };
      await open(tester, commands, {
        'id': 'ray',
        'name': '灼热射线',
        'empowerLimit': 1,
        'rolls': {
          'empowered': {'limit': 2, 'used': 1},
          'profile': {'kind': 'attack'},
          'instances': [
            {'outcome': 'hit', 'target': '守卫', 'damage': rerolled},
            {
              'outcome': 'hit',
              'target': '斥候',
              'damage': {...damage, 'id': 'ray-second', 'revision': 3},
            },
          ],
        },
      });
      expect(find.text('1 → 6'), findsOneWidget);
      expect(pay, findsNothing);
      await tester.ensureVisible(find.widgetWithText(FilterChip, '1'));
      await tester.tap(find.widgetWithText(FilterChip, '1'));
      await tester.pumpAndSettle();
      expect(
        tester
            .widget<FilterChip>(find.widgetWithText(FilterChip, '2'))
            .onSelected,
        isNull,
      );
      await press(tester, '使用本次剩余强效骰');
      expect(find.byType(AlertDialog), findsNothing);
      commands.check('spell-empower', {
        'castId': 'ray',
        'index': 1,
        'damageId': 'ray-second',
        'expectedDamageRevision': 3,
        'dice': [
          {'part': 0, 'die': 0},
        ],
      });
    },
  );

  testWidgets(
    'Group healing rejects duplicate targets and can number unnamed targets',
    (tester) async {
      final commands = Commands();
      await open(tester, commands, const {
        'id': 'healing-group',
        'name': '群体疗伤术',
        'healing': {
          'count': 3,
          'sides': 8,
          'bonus': 4,
          'maxTargets': 6,
          'targets': [],
        },
      });
      const field = '治疗目标名称（选填）';
      final submit = find.widgetWithText(FilledButton, '确认治疗目标');
      expect(tester.widget<FilledButton>(submit).onPressed, isNotNull);
      expect(
        tester
            .widget<CheckboxListTile>(
              find.widgetWithText(CheckboxListTile, '多个目标共用同一组治疗骰'),
            )
            .value,
        isTrue,
      );
      await enter(tester, field, 'Ally，ally');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await enter(tester, field, '');
      await pick<int>(tester, '治疗目标数量', '3');
      expect(tester.widget<FilledButton>(submit).onPressed, isNotNull);
      await press(tester, '确认治疗目标');
      expect(find.byType(AlertDialog), findsNothing);
      commands.check('choose-healing-targets', {
        'castId': 'healing-group',
        'targets': ['桌上目标 1', '桌上目标 2', '桌上目标 3'],
        'sharedDice': true,
        'eligibleTargets': true,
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
      final reroll = find.widgetWithText(FilledButton, '消耗 1 术法点并重掷');
      expect(tester.widget<FilledButton>(reroll).onPressed, isNull);
      await press(tester, '第 2 骰 · 2');
      await press(tester, '第 1 骰 · 1');
      expect(tester.widget<FilledButton>(reroll).onPressed, isNull);
      await press(tester, '治疗仍在结算，尚未应用到目标卡');
      await press(tester, '消耗 1 术法点并重掷');
      expect(find.byType(AlertDialog), findsNothing);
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
    'Fire Bolt can roll immediately without target eligibility inputs',
    (tester) async {
      final commands = Commands();
      await open(tester, commands, const {
        'id': 'fire-bolt',
        'name': '火焰箭',
        'rolls': {
          'profile': {'kind': 'attack', 'attackBonus': 6},
          'instances': [
            {'target': ''},
          ],
        },
        'attackOptions': {},
      });
      await press(tester, '掷攻击骰');
      final dialog = find.byType(AlertDialog);
      expect(
        find.descendant(of: dialog, matching: find.byType(CheckboxListTile)),
        findsNothing,
      );
      final submit = find.descendant(
        of: dialog,
        matching: find.widgetWithText(FilledButton, '掷攻击骰'),
      );
      await tester.tap(submit);
      await tester.pumpAndSettle();
      commands.check('spell-roll-attack', {
        'castId': 'fire-bolt',
        'index': 0,
        'target': '桌上目标',
        'mode': 'normal',
      });
    },
  );

  testWidgets(
    'Spell attacks skip eligibility confirmations and keep dice and damage choices',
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
      expect(find.text('攻击目标是生物'), findsNothing);
      expect(find.text('此物件符合本法术的攻击目标条件'), findsNothing);
      await pick<String>(tester, '目标种类', '物件 · 攻城伤害');
      final submit = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.widgetWithText(FilledButton, '掷攻击骰'),
      );
      expect(tester.widget<FilledButton>(submit).onPressed, isNotNull);
      await press(tester, '恐惧来源在视线内');
      await press(tester, '本次攻击无法获得隐形优势');
      await tester.ensureVisible(submit);
      await tester.tap(submit);
      await tester.pumpAndSettle();
      commands.check('spell-roll-attack', {
        'castId': 'paid',
        'index': 0,
        'target': '桌上目标',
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
    expect(find.text('按目标记录豁免与伤害'), findsOneWidget);
    expect(find.byType(AlertDialog), findsNothing);
    expect(find.textContaining('DC 18'), findsOneWidget);
    await enter(tester, '目标 1 名称（选填）', 'Guard');
    await press(tester, '再加一个豁免目标');
    await enter(tester, '目标 2 名称（选填）', 'guard');
    final submit = find.widgetWithText(FilledButton, '记录目标豁免');
    expect(tester.widget<FilledButton>(submit).onPressed, isNull);
    await enter(tester, '目标 2 名称（选填）', '');
    await press(tester, '记录目标豁免');
    commands.check('spell-roll-targets', {
      'castId': 'paid',
      'targets': ['Guard', '桌上目标 2'],
      'eligibleTargets': true,
      'targetNotCharmer': true,
    });
  });

  testWidgets('compact casts keep additional targets within the cast record', (
    tester,
  ) async {
    final commands = Commands();
    await open(tester, commands, const {
      'id': 'paid',
      'name': '火球术',
      'lateSaveProfile': {'ability': 'dex', 'dc': 18},
    }, compact: true);
    expect(find.text('按目标记录豁免与伤害'), findsNothing);
    await press(tester, '记录目标豁免');
    expect(find.text('按目标记录豁免与伤害'), findsOneWidget);
    expect(find.byType(AlertDialog), findsNothing);
    await enter(tester, '目标 1 名称（选填）', 'Guard');
    final submit = find.widgetWithText(FilledButton, '记录目标豁免');
    await tester.tap(submit);
    await tester.pumpAndSettle();
    commands.check('spell-roll-targets', {
      'castId': 'paid',
      'targets': ['Guard'],
      'eligibleTargets': true,
      'targetNotCharmer': false,
    });
  });

  testWidgets('additional affected targets expand inline and reject repeats', (
    tester,
  ) async {
    final commands = Commands();
    await open(tester, commands, const {
      'id': 'paid',
      'name': '火球术',
      'saves': {
        'profile': {'ability': 'dex', 'dc': 18},
        'canAddTarget': true,
        'targets': [
          {'name': 'Guard'},
        ],
      },
    });
    await press(tester, '添加其他受影响目标');
    expect(find.byType(AlertDialog), findsNothing);
    await enter(tester, '新目标姓名（选填）', 'guard');
    final submit = find.widgetWithText(OutlinedButton, '添加目标记录');
    expect(tester.widget<OutlinedButton>(submit).onPressed, isNull);
    expect(find.text('这个目标已在本次法术中。'), findsOneWidget);
    await enter(tester, '新目标姓名（选填）', 'Scout');
    expect(tester.widget<OutlinedButton>(submit).onPressed, isNotNull);
    await press(tester, '添加目标记录');
    commands.check('spell-save-add-target', {
      'castId': 'paid',
      'name': 'Scout',
      'eligibleTarget': true,
    });
    expect(tester.widget<OutlinedButton>(submit).onPressed, isNotNull);
    expect(find.text('Scout'), findsNothing);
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
      expect(tester.widget<FilledButton>(submit).onPressed, isNotNull);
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
      expect(tester.widget<FilledButton>(submit).onPressed, isNotNull);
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
      final reroll = find.widgetWithText(FilledButton, '花费 1 点术法点并重掷');
      expect(tester.widget<FilledButton>(reroll).onPressed, isNull);
      await press(tester, '辅助治疗 · 第 1 颗 · 3');
      expect(tester.widget<FilledButton>(reroll).onPressed, isNull);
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
      await enter(tester, '受治疗的生物名称（选填）', '斥候');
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
