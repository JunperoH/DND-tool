import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_cleric_domains.dart';
import 'native_favored_use.dart';
import 'native_ranger_widgets.dart';
import 'native_return_missile.dart';
import 'native_saving_throws.dart';
import 'native_spell_settlement.dart';
import 'native_stunning_save.dart';
import 'native_weapon_hit_features.dart';
import 'native_ui.dart';
import 'theme.dart';

const _directActions = {
  'second-wind': ('回气并治疗', 'Use Second Wind'),
  'action-surge': ('获得额外动作', 'Gain an extra action'),
  'patient-defense': ('使用坚韧防御', 'Use Patient Defense'),
};

class NativeClassAction extends StatelessWidget {
  const NativeClassAction({
    super.key,
    required this.action,
    required this.character,
    required this.view,
    required this.command,
    required this.busy,
  });
  final Json action, character, view;
  final SettleSpell command;
  final bool busy;

  String get ability => '${action['classAbility']}';
  String get classId => '${action['classId']}';
  Json get combat => jsonMap(view['classActions']);
  Json get resources => jsonMap(character['feature_resources_json']);
  int level(String id) => integer(
    records(
      character['classes'],
    ).where((row) => row['class_id'] == id).firstOrNull?['level'],
  );
  int get hp => integer(character['current_hp']);
  bool get ownTurn => combat['ownTurn'] == true;
  bool get canAct => combat['cannotAct'] != true && hp > 0;
  bool get reaction => combat['reactionUsed'] != true;
  bool get used => jsonList(combat['usedThisTurn']).contains(ability);
  Json resource([String? key]) =>
      jsonMap(resources[key ?? 'rule:$classId:$ability']);
  int remaining(Json res) =>
      (integer(res['max']) - integer(res['used'])).clamp(0, 1000000);

  Future<void> _run(BuildContext context, Future<Json?> request) async {
    final choice = await request;
    if (choice != null && context.mounted) await command(ability, choice);
  }

  @override
  Widget build(BuildContext context) {
    final resource = this.resource();
    final available = remaining(resource);
    final direct = _directActions[ability];
    final usable = !busy && canAct && (resource.isEmpty || available > 0);
    final actionPanel = switch (ability) {
      'rage' => _rage(),
      'reckless-attack' => actionButton(
        '鲁莽攻击',
        usable &&
                ownTurn &&
                combat['attackedThisTurn'] != true &&
                jsonMap(combat['effects'])['reckless'] != true
            ? () => _run(context, _reckless(context))
            : null,
        primary: true,
      ),
      'dark-ones-blessing' => actionButton(
        '记录击倒并处理临时生命',
        !busy && character['life_status'] != 'dead'
            ? () => _run(context, _blessing(context))
            : null,
        primary: true,
      ),
      'uncanny-dodge' => actionButton(
        '直觉闪避 · 减半并扣血',
        usable && reaction ? () => _run(context, _uncannyDodge(context)) : null,
        primary: true,
      ),
      'lay-on-hands' => actionButton(
        '分配圣疗池',
        usable
            ? () => _run(context, _layOnHands(context, remaining(resource)))
            : null,
        primary: true,
      ),
      'stillness-of-mind' || 'cleansing-touch' => _restorative(context, usable),
      'sneak-attack' || 'divine-smite' || 'stunning-strike' => actionButton(
        '桌上命中 · ${ruleName(action)}',
        usable && (ability != 'sneak-attack' || !used)
            ? () => _run(context, _weaponHit(context))
            : null,
        primary: true,
      ),
      'indomitable' || 'diamond-soul' => _savingThrowReroll(context),
      'font-of-magic' ||
      'create-spell-slot' ||
      'convert-spell-slot' => _fontOfMagic(context),
      'cunning-action' => _maneuvers(usable && ownTurn, hide: true),
      'step-of-the-wind' => _maneuvers(
        usable && ownTurn && remaining(this.resource('rule:monk:ki')) > 0,
        hide: false,
      ),
      'martial-arts' || 'flurry-of-blows' => actionButton(
        '开始徒手连击',
        usable && ownTurn
            ? () => _run(context, _monkAfterAttack(context))
            : null,
        primary: true,
      ),
      'empty-body' => actionButton(
        '进入空灵体',
        usable && ownTurn ? () => _run(context, _emptyBody(context)) : null,
        primary: true,
      ),
      'perfect-self' => actionButton(
        '先攻时恢复气',
        usable && remaining(this.resource('rule:monk:ki')) == 0
            ? () => _run(context, _perfectSelf(context))
            : null,
        primary: true,
      ),
      'slow-fall' ||
      'deflect-missiles' ||
      'monk-evasion' ||
      'rogue-evasion' ||
      'superior-hunters-defense-evasion' => actionButton(
        '减伤并结算生命',
        !busy &&
                ((ability == 'slow-fall' || ability == 'deflect-missiles')
                    ? canAct && reaction
                    : character['life_status'] != 'dead')
            ? () => _run(context, _defend(context))
            : null,
        primary: true,
      ),
      final id when direct != null => actionButton(
        context.l(direct.$1, direct.$2),
        usable &&
                ownTurn &&
                !used &&
                (id != 'patient-defense' ||
                    remaining(this.resource('rule:monk:ki')) > 0)
            ? () => command(id, {})
            : null,
        primary: true,
      ),
      _ => null,
    };
    if (actionPanel == null) return const SizedBox.shrink();
    final missile = jsonMap(jsonMap(combat['monk'])['missile']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (resource.isNotEmpty)
          Tag(
            context.l(
              '剩余 $available / ${resource['max']}',
              'Remaining $available / ${resource['max']}',
            ),
          ),
        if (!ownTurn &&
            const [
              'rage',
              'reckless-attack',
              'second-wind',
              'action-surge',
              'cunning-action',
              'step-of-the-wind',
            ].contains(ability))
          note(
            context.l(
              '轮到你时，请先开始自己的回合。',
              'Start your own turn before using this action.',
            ),
          ),
        if (!reaction &&
            const [
              'uncanny-dodge',
              'slow-fall',
              'deflect-missiles',
            ].contains(ability))
          note(
            context.l(
              '反应已用，将在自己的回合开始时恢复。',
              'Your reaction is spent until the start of your turn.',
            ),
          ),
        const SizedBox(height: 7),
        actionPanel,
        if (ability == 'deflect-missiles' && missile.isNotEmpty)
          NativeReturnMissile(
            key: ValueKey(missile['id']),
            view: view,
            missile: missile,
            ki: remaining(this.resource('rule:monk:ki')),
            busy: busy,
            command: command,
          ),
        if (classId == 'monk') _monkSequence(context),
        for (final event in records(
          combat['events'],
        ).where((row) => row['ability'] == ability).take(1))
          note(
            '${(context.language.isEnglish ? event['summaryEn'] : null) ?? event['summary']}',
            color: success,
          ),
      ],
    );
  }

  Widget _restorative(BuildContext context, bool usable) {
    final stillness = ability == 'stillness-of-mind';
    final effects = records(jsonMap(combat['restorative'])[ability]);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note(stillness ? '用动作结束一个令自己魅惑或恐惧的效果。' : '用动作结束作用于你或自愿且可触及的生物的一道法术。'),
        if (effects.isEmpty) note('本卡没有符合条件的效果。'),
        actionButton(
          stillness ? '选择要结束的魅惑或恐惧' : '选择要解除的法术',
          usable && ownTurn && (!stillness || effects.isNotEmpty)
              ? () => _run(
                  context,
                  _restoreEffect(context, effects, stillness: stillness),
                )
              : null,
          primary: true,
        ),
      ],
    );
  }

  Future<Json?> _restoreEffect(
    BuildContext context,
    List<Json> effects, {
    required bool stillness,
  }) {
    String target = stillness || effects.isNotEmpty ? 'self' : 'other';
    String? effectId = effects.length == 1 ? '${effects.single['id']}' : null;
    String name = '', spell = '';
    bool touched = false;
    return settlementDialog(
      context,
      title: stillness ? '心如止水' : '净化之触',
      submit: '使用动作并结束效果',
      fields: (refresh) => [
        if (!stillness)
          selector(
            '法术作用对象',
            target,
            {if (effects.isNotEmpty) 'self': '自身', 'other': '自愿且接触到的生物'},
            (value) {
              target = value ?? target;
              touched = false;
              refresh();
            },
          ),
        if (target == 'self')
          selector(
            '要解除的效果',
            effectId,
            {for (final effect in effects) '${effect['id']}': ruleName(effect)},
            (value) {
              effectId = value;
              refresh();
            },
          )
        else ...[
          settlementInput('目标名称（选填）', (value) {
            name = value.trim();
            touched = false;
            refresh();
          }),
          settlementInput('要结束的法术', (value) {
            spell = value.trim();
            touched = false;
            refresh();
          }),
          settlementCheck('目标自愿且我已接触该生物', touched, (value) {
            touched = value;
            refresh();
          }),
        ],
      ],
      selection: () {
        if (target == 'self' && effectId == null) return null;
        if (target == 'other' && (!touched || spell.isEmpty)) return null;
        if (stillness) return {'effectId': effectId, 'actionAvailable': true};
        return {
          'target': target,
          'willingAndTouched': true,
          if (target == 'self')
            'effectId': effectId
          else ...{
            'targetName': tableTargetName(name, context.language),
            'spellName': spell,
          },
        };
      },
    );
  }

  Widget _rage() {
    final active = combat['raging'] == true;
    final ready =
        active || level('barbarian') >= 20 || remaining(resource()) > 0;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (active) const Tag('狂暴中', color: danger),
        note('狂暴期间力量近战附伤，力量检定和豁免具有优势，并获得物理伤害抗性。'),
        actionButton(
          active ? '结束狂暴' : '进入狂暴',
          !busy && canAct && ownTurn && ready
              ? () => command('rage', {'end': active})
              : null,
          primary: !active,
        ),
      ],
    );
  }

  Widget _maneuvers(bool ready, {required bool hide}) => Wrap(
    spacing: 8,
    runSpacing: 8,
    children: [
      for (final row in {
        'dash': '疾走',
        'disengage': '撤离',
        if (hide) 'hide': '躲藏',
      }.entries)
        actionButton(
          row.value,
          ready ? () => command(ability, {'maneuver': row.key}) : null,
        ),
    ],
  );

  Future<Json?> _reckless(BuildContext context) async =>
      await confirm(
        context,
        '鲁莽攻击',
        '确认在本回合第一次攻击前启用。你的力量近战武器攻击获得优势，攻击你也会获得优势，直到你的下个回合。',
        action: '启用',
      )
      ? {'firstAttack': true}
      : null;

  Future<Json?> _blessing(BuildContext context) {
    final grant = integer(combat['blessingAmount']);
    final temp = integer(character['temp_hp']);
    var target = '', choice = 'replace', confirmed = false;
    return settlementDialog(
      context,
      title: '黑暗祝福',
      submit: '处理临时生命',
      fields: (refresh) => [
        note('邪术师等级＋魅力调整值，获得 $grant 临时生命。'),
        settlementInput('被击倒的敌对生物名称（选填）', (value) {
          target = value.trim();
          confirmed = false;
          refresh();
        }),
        settlementCheck('我将该敌对生物的生命降至 0', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
        selector(
          '临时生命处理',
          choice,
          {'replace': '替换 · $temp → $grant', 'keep': '保留 $temp 点'},
          (value) {
            choice = value ?? 'replace';
            refresh();
          },
        ),
      ],
      selection: () => confirmed
          ? {
              'target': tableTargetName(target, context.language),
              'reducedHostileCreatureToZero': true,
              'temporaryHp': choice,
            }
          : null,
    );
  }

  Future<Json?> _uncannyDodge(BuildContext context) {
    var amount = '', confirmed = false;
    return settlementDialog(
      context,
      title: '直觉闪避',
      submit: '减半并扣血',
      fields: (refresh) => [
        settlementInput(
          '攻击伤害（扣血前）',
          (value) {
            amount = value;
            refresh();
          },
          numeric: true,
          limit: 6,
        ),
        if (int.tryParse(amount) case final int value)
          note('减半后 ${value ~/ 2}', color: danger),
        settlementCheck('我看得见命中我的攻击者，且可以使用反应', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () {
        final damage = int.tryParse(amount);
        return confirmed && damage != null && damage >= 1 && damage <= 100000
            ? {'damage': damage, 'visibleAttacker': true}
            : null;
      },
    );
  }

  Future<Json?> _layOnHands(BuildContext context, int available) {
    var mode = 'heal-self', amount = '1', name = '';
    final chosen = <Object?>{};
    final curable = records(combat['curable']);
    return settlementDialog(
      context,
      title: '圣疗',
      submit: '消耗圣疗池',
      fields: (refresh) => [
        note('剩余 $available 点。治疗每点消耗 1 点，去除一种疾病或毒素消耗 5 点。'),
        selector(
          '圣疗用途',
          mode,
          const {
            'heal-self': '治疗自身',
            'heal-other': '治疗他人',
            'cure-self': '解除自身疾病或毒素',
            'cure': '解除他人疾病或毒素',
          },
          (value) {
            mode = value ?? 'heal-self';
            amount = mode == 'cure' ? '5' : '1';
            refresh();
          },
        ),
        if (mode == 'heal-other' || mode == 'cure')
          settlementInput('受益生物名称（选填）', (value) {
            name = value.trim();
            refresh();
          }, initial: name),
        if (mode == 'cure-self') ...[
          if (curable.isEmpty) note('当前没有登记的疾病或毒素。'),
          for (final row in curable)
            settlementCheck(ruleName(row), chosen.contains(row['id']), (value) {
              if (value) {
                chosen.add(row['id']);
              } else {
                chosen.remove(row['id']);
              }
              refresh();
            }),
          note('将消耗 ${chosen.length * 5} 点。'),
        ] else
          settlementInput(
            mode == 'cure' ? '消耗点数（5 的倍数）' : '恢复的生命值',
            (value) {
              amount = value;
              refresh();
            },
            initial: amount,
            numeric: true,
            limit: 3,
          ),
      ],
      selection: () {
        final quantity = mode == 'cure-self'
            ? chosen.length * 5
            : int.tryParse(amount);
        final self = mode == 'heal-self' || mode == 'cure-self';
        if (quantity == null ||
            quantity <= 0 ||
            quantity > available ||
            quantity > 100 ||
            mode == 'cure' && quantity % 5 != 0)
          return null;
        return {
          'mode': mode,
          'amount': quantity,
          'target': self ? '自身' : tableTargetName(name, context.language),
          'eligibleTarget': true,
          if (mode == 'cure-self') 'effectIds': chosen.toList(),
        };
      },
    );
  }

  Future<Json?> _weaponHit(BuildContext context) {
    final sneak = ability == 'sneak-attack', smite = ability == 'divine-smite';
    final weapons = records(combat['weapons'])
        .where(
          (row) => sneak
              ? row['attackType'] == 'ranged' ||
                    jsonList(row['properties']).contains('finesse')
              : row['attackType'] == 'melee',
        )
        .toList();
    final slots = records(
      view['resources'],
    ).where((row) => integer(row['remaining']) > 0).toList();
    var weapon = weapons.firstOrNull?['equipmentId'] as String?,
        slot = slots.firstOrNull?['id'] as String?;
    var mode = 'normal',
        confirmed = false,
        ally = false,
        critical = false,
        extra = false;
    final label = sneak
        ? '偷袭'
        : smite
        ? '至圣斩'
        : '震慑拳';
    return settlementDialog(
      context,
      title: label,
      submit: sneak || smite ? '掷附加伤害' : '登记震慑拳命中',
      fields: (refresh) {
        final selected = slots.where((row) => row['id'] == slot).firstOrNull;
        final dice =
            (sneak
                ? (level('rogue') + 1) ~/ 2
                : (integer(selected?['level']) + 1).clamp(0, 5) +
                      (extra ? 1 : 0)) *
            (critical ? 2 : 1);
        return [
          if (weapons.isEmpty) note('没有符合特性要求的武器。', color: danger),
          selector(
            '本次命中的武器',
            weapon,
            {for (final row in weapons) '${row['equipmentId']}': ruleName(row)},
            (value) {
              weapon = value;
              confirmed = false;
              refresh();
            },
          ),
          if (sneak) ...[
            selector('偷袭命中方式', mode, settlementModes, (value) {
              mode = value ?? 'normal';
              refresh();
            }),
            settlementCheck('目标 5 尺内有一名未失能的敌对生物', ally, (value) {
              ally = value;
              refresh();
            }),
          ],
          if (smite) ...[
            selector(
              '消耗的法术位',
              slot,
              {for (final row in slots) '${row['id']}': _slotLabel(row)},
              (value) {
                slot = value;
                refresh();
              },
            ),
            settlementCheck('目标是不死生物或邪魔（额外 1d8）', extra, (value) {
              extra = value;
              refresh();
            }),
          ],
          if (sneak || smite) ...[
            settlementCheck('本次命中是重击', critical, (value) {
              critical = value;
              refresh();
            }),
            note(
              '附加伤害 ${dice}d${sneak ? 6 : 8}${smite ? ' 光耀' : ''}',
              color: arcane,
            ),
          ],
          settlementCheck(sneak ? '本次武器攻击已命中' : '本次近战武器攻击已命中', confirmed, (
            value,
          ) {
            confirmed = value;
            refresh();
          }),
        ];
      },
      selection: () {
        final selected = slots.where((row) => row['id'] == slot).firstOrNull;
        if (!confirmed ||
            weapon == null ||
            sneak && (mode == 'disadvantage' || mode != 'advantage' && !ally) ||
            smite && selected == null)
          return null;
        return {
          'target': tableTargetName('', context.language),
          'weaponId': weapon,
          'hit': true,
          if (sneak || smite) 'critical': critical,
          if (sneak) ...{
            'mode': mode,
            'allyNearby': ally,
          } else
            'meleeAttack': true,
          if (smite) ...{
            'pool': _pool(selected!),
            'slotLevel': selected['level'],
            'undeadOrFiend': extra,
          },
          if (!sneak && !smite) 'save': 'pending',
        };
      },
    );
  }

  Widget _savingThrowReroll(BuildContext context) {
    final monk = ability == 'diamond-soul';
    final remainingUses = remaining(
      monk ? resource('rule:monk:ki') : resource(),
    );
    final plan = jsonMap(view['savingThrows']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (monk) note('每次消耗 1 气 · 剩余 $remainingUses'),
        actionButton(
          '重掷失败的豁免',
          busy ||
                  hp <= 0 ||
                  remainingUses <= 0 ||
                  !savingThrowOptions(
                    plan,
                  ).keys.any((save) => canRollSavingThrow(plan, save))
              ? null
              : () => _run(
                  context,
                  openSavingThrowReroll(
                    context,
                    plan: plan,
                    title: ruleName(action),
                    spend: monk ? '消耗 1 气并重掷' : '消耗 1 次不屈并重掷',
                  ),
                ),
          primary: true,
        ),
      ],
    );
  }

  Widget _fontOfMagic(BuildContext context) {
    final l = context.language.text;
    final points = resource('rule:sorcerer:font-of-magic');
    final status = "${remaining(points)} / ${points['max'] ?? 0}";
    final canChoose =
        !busy &&
        canAct &&
        ownTurn &&
        combat['bonusUsed'] != true &&
        points.isNotEmpty;
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        Tag(l('术法点 $status', 'Sorcery points $status'), color: arcane),
        if (ability != 'convert-spell-slot')
          actionButton(
            l('创造法术位', 'Create spell slot'),
            canChoose && remaining(points) >= 2
                ? () => _tradeSlot(context, points, creating: true)
                : null,
          ),
        if (ability != 'create-spell-slot')
          actionButton(
            l('转换法术位', 'Convert spell slot'),
            canChoose && integer(points['used']) > 0
                ? () => _tradeSlot(context, points, creating: false)
                : null,
          ),
      ],
    );
  }

  Future<void> _tradeSlot(
    BuildContext context,
    Json points, {
    required bool creating,
  }) async {
    final language = context.language;
    final l = language.text;
    const costs = [2, 3, 5, 6, 7];
    final missing = integer(points['used']);
    final slots = records(
      view['resources'],
    ).where((row) => integer(row['remaining']) > 0).toList();
    var level = 1,
        slot = slots.firstOrNull?['id'] as String?,
        ready = false,
        overflow = false;
    final choice = await settlementDialog(
      context,
      title: creating
          ? l('灵活施法 · 创造法术位', 'Flexible Casting · Create spell slot')
          : l('灵活施法 · 转换法术位', 'Flexible Casting · Convert spell slot'),
      submit: creating
          ? l('创造法术位', 'Create spell slot')
          : l('转换为术法点', 'Convert to sorcery points'),
      fields: (refresh) {
        final selected = slots.where((row) => row['id'] == slot).firstOrNull;
        final excess = integer(selected?['level']) - missing;
        return [
          if (creating) ...[
            selector(
              l('创造的环位', 'Created slot level'),
              level,
              {
                for (final (index, cost) in costs.indexed)
                  if (cost <= remaining(points))
                    index + 1: l(
                      '${index + 1} 环 · $cost 术法点',
                      'Level ${index + 1} · $cost sorcery points',
                    ),
              },
              (value) {
                level = value ?? 1;
                refresh();
              },
            ),
            note(
              l('创造的法术位在长休时消失。', 'Created spell slots expire on a long rest.'),
            ),
          ] else ...[
            selector(
              l('用于转换的法术位', 'Spell slot to convert'),
              slot,
              {
                for (final row in slots)
                  '${row['id']}': spellSlotLabel(row, language),
              },
              (value) {
                slot = value;
                overflow = false;
                refresh();
              },
            ),
            if (excess > 0)
              settlementCheck(
                l(
                  '允许舍弃溢出的 $excess 个术法点',
                  'Allow discarding $excess excess sorcery points',
                ),
                overflow,
                (value) {
                  overflow = value;
                  refresh();
                },
              ),
          ],
          settlementCheck(
            l('本回合仍能使用附赠动作', 'My bonus action is available'),
            ready,
            (value) {
              ready = value;
              refresh();
            },
          ),
        ];
      },
      selection: () {
        if (!ready) return null;
        if (creating)
          return costs[level - 1] <= remaining(points)
              ? {'level': level, 'bonusAvailable': true}
              : null;
        final selected = slots.where((row) => row['id'] == slot).firstOrNull;
        if (selected == null ||
            integer(selected['level']) > missing && !overflow)
          return null;
        return {
          'pool': _pool(selected),
          'level': selected['level'],
          'bonusAvailable': true,
          'allowOverflow': overflow,
        };
      },
    );
    if (choice != null && context.mounted)
      await command(
        creating ? 'create-spell-slot' : 'convert-spell-slot',
        choice,
      );
  }

  Future<Json?> _monkAfterAttack(BuildContext context) async =>
      await confirm(
        context,
        ruleName(action),
        '确认已在本回合完成前置攻击，现在开始徒手连击。',
        action: '开始连击',
      )
      ? {'afterAttack': true}
      : null;

  Future<Json?> _perfectSelf(BuildContext context) async =>
      await confirm(context, '超凡入圣', '确认正在投掷先攻，且没有剩余的气。', action: '恢复 4 气')
      ? {'initiativeRolled': true}
      : null;

  Future<Json?> _emptyBody(BuildContext context) {
    final ki = remaining(resource('rule:monk:ki'));
    var mode = 'invisible', confirmed = false;
    return settlementDialog(
      context,
      title: '空灵体',
      submit: '消耗气',
      fields: (refresh) => [
        note('剩余 $ki 气。'),
        selector(
          '空灵体效果',
          mode,
          const {'invisible': '隐形 · 4 气', 'astral': '星界投射 · 8 气'},
          (value) {
            mode = value ?? 'invisible';
            confirmed = false;
            refresh();
          },
        ),
        if (mode == 'astral')
          settlementCheck('已完成星界投射要求的施法时间', confirmed, (value) {
            confirmed = value;
            refresh();
          }),
      ],
      selection: () =>
          ki >= (mode == 'astral' ? 8 : 4) && (mode != 'astral' || confirmed)
          ? {'mode': mode, 'castingTimeCompleted': confirmed}
          : null,
    );
  }

  Widget _monkSequence(BuildContext context) {
    final monk = jsonMap(combat['monk']);
    final sequence = jsonMap(monk['sequence']);
    final strikes = records(sequence['strikes']);
    final index = strikes.indexWhere((row) => row['damageId'] == null);
    final history = records(view['history']);
    if ((index < 0 || sequence['source'] != ability) &&
        ability != 'stunning-strike')
      return const SizedBox.shrink();
    final hit = index < 0
        ? null
        : history
              .where((roll) => roll['id'] == strikes[index]['attackId'])
              .firstOrNull;
    final fields = {'sequenceId': sequence['id'], 'index': index};
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (index >= 0 && sequence['source'] == ability) ...[
          note(
            '第 ${index + 1} / ${strikes.length} 击${hit == null ? '' : ' · 命中检定 ${hit['total']}'}',
            color: arcane,
          ),
          NativeGuidedStrike.attack(
            attackId: strikes[index]['attackId'],
            view: view,
            command: command,
            busy: busy,
          ),
          NativeFavoredUse(
            id: strikes[index]['attackId'],
            view: view,
            command: command,
            busy: busy,
          ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              if (strikes[index]['attackId'] == null)
                actionButton(
                  '掷徒手攻击',
                  busy
                      ? null
                      : () async {
                          final result = await spellAttackChoice(
                            context,
                            {},
                            {},
                            title: '徒手攻击',
                            existingTargets: markedAttackTargets(view),
                          );
                          if (result != null && context.mounted)
                            await command('monk-strike', {
                              ...fields,
                              'kind': 'attack',
                              'options': {'mode': result['mode']},
                              'context': {
                                'attackTarget': {
                                  'target': result['target'],
                                  'creature': true,
                                },
                              },
                            });
                        },
                  primary: true,
                )
              else if (strikes[index]['outcome'] != 'miss')
                for (final critical
                    in strikes[index]['outcome'] == 'critical'
                        ? const [true]
                        : const [false, true])
                  actionButton(
                    critical ? '掷徒手重击伤害' : '掷徒手命中伤害',
                    busy
                        ? null
                        : () async {
                            final marked = jsonMap(
                              strikes[index]['markAttack'],
                            );
                            final saved = {...?hit};
                            if (marked.isNotEmpty) saved['markAttack'] = marked;
                            final target =
                                saved['target'] ??
                                jsonMap(saved['markAttack'])['target'];
                            final ranger = await chooseRangerDamage(
                              context,
                              jsonMap(combat['ranger']),
                              attackId: strikes[index]['attackId'],
                              target: '${target ?? ''}',
                            );
                            if (!context.mounted || ranger == null) return;
                            final features = await weaponHitFeatures(
                              context,
                              view,
                              const {'sourceId': 'unarmed-strike'},
                              saved,
                              critical: critical,
                              delivery: 'melee',
                              returnedMissile: false,
                            );
                            if (!context.mounted || features == null) return;
                            await command('monk-strike', {
                              ...fields,
                              ...ranger,
                              'kind': 'damage',
                              'hit': true,
                              'options': {
                                'critical': critical,
                                ...jsonMap(features['options']),
                              },
                              if (features['stunTarget'] != null)
                                'stunTarget': features['stunTarget'],
                              if (target is String && target.isNotEmpty)
                                'context': {
                                  'attackTarget': {
                                    'target': target,
                                    'creature':
                                        jsonMap(
                                          saved['markAttack'],
                                        )['creature'] !=
                                        false,
                                  },
                                },
                            });
                          },
                    primary: true,
                  ),
              if (strikes[index]['outcome'] != 'critical')
                actionButton(
                  '未命中／跳过',
                  busy
                      ? null
                      : () => command('monk-strike', {
                          ...fields,
                          'kind': 'miss',
                          'options': {},
                        }),
                ),
            ],
          ),
        ],
        if (ability == 'stunning-strike')
          for (final stun in records(monk['stuns']))
            NativeStunningSave(stun: stun, command: command, busy: busy),
      ],
    );
  }

  Future<Json?> _defend(BuildContext context) {
    final deflect = ability == 'deflect-missiles',
        falling = ability == 'slow-fall';
    var type = deflect
        ? 'piercing'
        : falling
        ? 'bludgeoning'
        : 'fire';
    var amount = '',
        caught = false,
        critical = false,
        confirmed = false,
        saving = 'failed';
    final names = {...damageNames}..remove('healing');
    return settlementDialog(
      context,
      title: ruleName(action),
      submit: '减伤并应用',
      fields: (refresh) => [
        settlementInput(
          '减免前伤害（尚未扣血）',
          (value) {
            amount = value;
            refresh();
          },
          numeric: true,
          limit: 6,
        ),
        selector('伤害类型', type, names, (value) {
          type = value ?? type;
          refresh();
        }),
        if (deflect) ...[
          settlementCheck('飞弹可单手接住且我有空手', caught, (value) {
            caught = value;
            refresh();
          }),
          settlementCheck('本次来袭是重击', critical, (value) {
            critical = value;
            refresh();
          }),
        ],
        if (!deflect && !falling)
          selector(
            '敏捷豁免结果',
            saving,
            const {'failed': '失败 · 半伤', 'passed': '成功 · 免伤'},
            (value) {
              saving = value ?? 'failed';
              refresh();
            },
          ),
        settlementCheck(
          deflect
              ? '本次被远程武器攻击命中'
              : falling
              ? '本次为坠落伤害'
              : '本次是敏捷豁免成功时减半的伤害',
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      selection: () {
        final damage = int.tryParse(amount);
        if (!confirmed || damage == null || damage < 1 || damage > 100000)
          return null;
        return {
          'amount': damage,
          'damageType': type,
          'critical': critical,
          'relentless': true,
          if (deflect) ...{
            'rangedWeaponHit': true,
            'catchMissile': caught,
          } else if (falling)
            'falling': true
          else ...{
            'dexteritySaveForHalf': true,
            'save': saving,
          },
        };
      },
    );
  }
}

String _pool(Json slot) => slot['pact'] == true
    ? 'pact'
    : slot['created'] == true
    ? 'created'
    : 'regular';
String _slotLabel(Json slot) =>
    '${slot['label']} · ${circle(slot['level'])} · ${slot['remaining']} / ${slot['total']}';
