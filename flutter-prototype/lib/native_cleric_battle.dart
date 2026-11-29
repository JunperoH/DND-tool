import 'package:flutter/material.dart';

import 'character.dart';
import 'native_cleric_domains.dart' show clericAttackDamage;
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _battleNames = {
  'war-priest': '战争祭司',
  'wrath-of-the-storm': '风暴狂怒',
  'sentinel-death-door': '死之门的哨卫',
  'keeper-of-souls': '守魂者',
};
const _damageFlags = {'resistant': '抗性', 'vulnerable': '易伤', 'immune': '免疫'};

class NativeClericBattle extends StatelessWidget {
  const NativeClericBattle({
    super.key,
    required this.ability,
    required this.view,
    required this.character,
    required this.command,
    required this.busy,
    this.receiptsOnly = false,
  });
  static bool supports(Object? id) => _battleNames.containsKey(id);
  final String ability;
  final Json view, character;
  final bool busy, receiptsOnly;
  final SettleSpell command;
  Json get combat => jsonMap(view['classActions']);
  Json get features => jsonMap(combat['clericFeatures']);
  Json get battle => jsonMap(jsonMap(combat['cleric'])['battle']);
  bool get charmed => jsonMap(view['spellCasting'])['charmed'] == true;
  bool get canAct => !busy && combat['cannotAct'] != true;
  int get uses {
    final row = jsonMap(
      jsonMap(character['feature_resources_json'])['rule:cleric:$ability'],
    );
    return (integer(row['max']) - integer(row['used'])).clamp(0, 1000);
  }

  @override
  Widget build(BuildContext context) {
    final reaction = combat['reactionUsed'] != true;
    final title = _battleNames[ability]!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(Icons.shield_outlined, title, color: arcane),
        if (!receiptsOnly && ability != 'keeper-of-souls') note('剩余 $uses 次'),
        if (ability == 'war-priest') _warPriest(context),
        if (ability == 'wrath-of-the-storm') ...[
          if (!receiptsOnly) ...[
            note('反应 · 2d8 雷鸣或闪电 · 敏捷豁免 DC ${features['dc']}'),
            actionButton(
              '选择命中自己的近处生物',
              canAct && reaction && uses > 0 ? () => _storm(context) : null,
              primary: true,
            ),
          ],
          for (final row in records(battle['storms']))
            _stormReceipt(context, row),
        ],
        if (ability == 'sentinel-death-door') ...[
          if (!receiptsOnly)
            actionButton(
              '把一次重击改为普通命中',
              canAct && reaction && uses > 0 ? () => _sentinel(context) : null,
              primary: true,
            ),
          for (final row in records(battle['sentinels'])) ...[
            note(
              '${row['target']} · 已改为普通命中${row['self'] == true ? ' · 失去 ${row['hpLost']} 生命、${row['tempHpLost']} 临时生命' : ''}',
            ),
            _receiptActions(context, 'sentinel', row),
          ],
        ],
        if (ability == 'keeper-of-souls') ...[
          if (!receiptsOnly) ...[
            if (battle['keeperUsed'] == true) note('已使用，自己的下一回合开始时恢复。'),
            actionButton(
              '登记敌人死亡并结算治疗',
              canAct && battle['keeperUsed'] != true
                  ? () => _soul(context)
                  : null,
              primary: true,
            ),
          ],
          for (final row in records(battle['souls'])) ...[
            note(
              '${row['enemy']} 死亡 · ${row['target']} 恢复 ${row['healing']} 点生命',
            ),
            _receiptActions(context, 'soul', row),
          ],
        ],
      ],
    );
  }

  Widget _warPriest(BuildContext context) {
    final priest = jsonMap(features['priest']);
    final strike = jsonMap(priest['strike']);
    final weapons = records(features['priestWeapons']);
    final available =
        canAct &&
        !receiptsOnly &&
        combat['ownTurn'] == true &&
        combat['bonusUsed'] != true &&
        uses > 0 &&
        priest.isEmpty &&
        weapons.isNotEmpty;
    final resolved = priest['expired'] == true || strike['damageId'] != null;
    final opened = strike['attackId'] != null && !resolved;
    final attack =
        records(
          view['history'],
        ).where((row) => row['id'] == strike['attackId']).firstOrNull ??
        {};
    final adjustments =
        records(
          jsonMap(jsonMap(combat['cleric'])['domains'])['war'],
        ).where((row) => row['sourceId'] == strike['attackId']).length *
        10;
    final weapon = weapons
        .where(
          (row) =>
              row['weaponId'] == strike['weaponId'] &&
              row['presetId'] == strike['presetId'],
        )
        .firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (!receiptsOnly) note('用过攻击动作后，可以用附赠动作进行一次武器攻击。'),
        if (!opened)
          actionButton(
            '战争祭司 · 掷攻击',
            available ? () => _priestAttack(context, weapons) : null,
            primary: true,
          )
        else ...[
          note(
            '${ruleName(weapon ?? {'id': strike['weaponId']})} · ${attack['target'] ?? ''} · 攻击 ${attack.isEmpty ? '—' : integer(attack['total']) + adjustments}${adjustments > 0 ? '（领域加值 +$adjustments）' : ''}',
          ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              if (strike['natural'] != 20)
                actionButton(
                  '登记未命中',
                  canAct
                      ? () => _priestOutcome(
                          context,
                          priest,
                          strike,
                          attack,
                          weapon,
                          'miss',
                        )
                      : null,
                ),
              if (strike['natural'] != 1 && strike['natural'] != 20)
                actionButton(
                  '命中并掷伤害',
                  canAct
                      ? () => _priestOutcome(
                          context,
                          priest,
                          strike,
                          attack,
                          weapon,
                          'hit',
                        )
                      : null,
                  primary: true,
                ),
              if (strike['natural'] != 1)
                actionButton(
                  '重击并掷伤害',
                  canAct
                      ? () => _priestOutcome(
                          context,
                          priest,
                          strike,
                          attack,
                          weapon,
                          'critical',
                        )
                      : null,
                  primary: strike['natural'] == 20,
                ),
            ],
          ),
        ],
      ],
    );
  }

  Future<void> _priestAttack(BuildContext context, List<Json> weapons) async {
    String? weapon = weapons.first['id'] as String?;
    String target = '', mode = 'normal';
    bool after = features['trackedAttack'] == true,
        available = false,
        notCharmer = false;
    final value = await settlementDialog(
      context,
      title: '使用战争祭司追加攻击',
      submit: '消耗附赠动作并掷攻击',
      fields: (refresh) => [
        selector(
          '武器或预设',
          weapon,
          {for (final row in weapons) '${row['id']}': ruleName(row)},
          (next) {
            weapon = next;
            refresh();
          },
        ),
        settlementInput('攻击目标', (next) {
          target = next.trim();
          notCharmer = false;
          refresh();
        }),
        selector('掷骰方式', mode, settlementModes, (next) {
          mode = next ?? 'normal';
          refresh();
        }),
        if (features['trackedAttack'] == true)
          note('已记录本回合的攻击动作。')
        else
          settlementCheck('本回合已经执行攻击动作', after, (next) {
            after = next;
            refresh();
          }),
        settlementCheck('本次可以使用附赠动作', available, (next) {
          available = next;
          refresh();
        }),
        if (charmed)
          settlementCheck('此目标不是魅惑我的生物', notCharmer, (next) {
            notCharmer = next;
            refresh();
          }),
      ],
      selection: () {
        final selected = weapons
            .where((row) => row['id'] == weapon)
            .firstOrNull;
        if (!after ||
            !available ||
            target.isEmpty ||
            selected == null ||
            (charmed && !notCharmer))
          return null;
        return {
          'weaponId': selected['weaponId'],
          'kind': 'attack',
          'afterAttack': true,
          'bonusAvailable': true,
          'options': {...jsonMap(selected['options']), 'mode': mode},
          if (selected['presetId'] != null) 'presetId': selected['presetId'],
          if (selected['enabled'] != null) 'enabledParts': selected['enabled'],
          'context': {
            'attackTarget': {'target': target, 'creature': true},
            'targetNotCharmer': notCharmer,
          },
        };
      },
    );
    if (value != null && context.mounted) await command('war-priest', value);
  }

  Future<void> _priestOutcome(
    BuildContext context,
    Json priest,
    Json strike,
    Json attack,
    Json? weapon,
    String outcome,
  ) async {
    if (outcome == 'miss' &&
        !await confirm(context, '结束本次攻击', '确认本次攻击未命中。', action: '登记未命中'))
      return;
    if (!context.mounted) return;
    if (charmed &&
        !await confirm(context, '核对攻击目标', '确认本次攻击的目标不是魅惑你的来源。', action: '确认目标'))
      return;
    if (!context.mounted) return;
    final riders = outcome == 'miss'
        ? const <String, dynamic>{}
        : await clericAttackDamage(context, view, {
            ...?weapon,
            'preset': {'weaponOptions': weapon?['options']},
          }, attack);
    if (!context.mounted || riders == null) return;
    final options = {...jsonMap(weapon?['options'])}..remove('divineStrike');
    await command('sequence-strike', {
      'sequenceId': priest['id'],
      'source': 'priest',
      'index': 0,
      'kind': outcome == 'miss' ? 'miss' : 'damage',
      'hit': outcome != 'miss',
      'weaponId': strike['weaponId'],
      if (strike['presetId'] != null) 'presetId': strike['presetId'],
      if (weapon?['enabled'] != null) 'enabledParts': weapon?['enabled'],
      if (riders['cleric'] != null) 'cleric': riders['cleric'],
      if (riders['divineStrikeCreature'] == true) 'divineStrikeCreature': true,
      'options': {
        ...options,
        if (strike['attackAbility'] != null) 'ability': strike['attackAbility'],
        if (strike['grip'] != null) 'grip': strike['grip'],
        if (strike['delivery'] != null) 'delivery': strike['delivery'],
        if (riders['divineStrike'] != null)
          'divineStrike': riders['divineStrike'],
        'critical': outcome == 'critical',
      },
      'context': {
        if (attack['target'] case final String name when name.isNotEmpty)
          'attackTarget': {'target': name, 'creature': true},
        'targetNotCharmer': charmed,
      },
    });
  }

  Future<void> _storm(BuildContext context) async {
    String target = '', type = 'lightning', save = 'pending';
    bool hit = false, maximize = false, notCharmer = false;
    final modifiers = <String, bool>{};
    final value = await settlementDialog(
      context,
      title: '风暴狂怒反击',
      submit: '消耗反应和次数',
      fields: (refresh) => [
        settlementInput('攻击者名称', (next) {
          target = next.trim();
          hit = false;
          notCharmer = false;
          refresh();
        }),
        selector('伤害类型', type, const {'lightning': '闪电', 'thunder': '雷鸣'}, (
          next,
        ) {
          type = next ?? 'lightning';
          modifiers.clear();
          refresh();
        }),
        note('敏捷豁免 DC ${features['dc']}'),
        selector(
          '目标豁免',
          save,
          const {
            'pending': '留待下一步登记',
            'passed': '已成功 · 半伤',
            'failed': '已失败 · 全伤',
          },
          (next) {
            save = next ?? 'pending';
            refresh();
          },
        ),
        ..._flags(modifiers, refresh),
        if (features['destructiveWrath'] == true &&
            integer(features['channel']) > 0)
          settlementCheck('同时消耗引导神力，由毁灭狂怒取 16 点基础伤害', maximize, (next) {
            maximize = next;
            refresh();
          }),
        settlementCheck('5 尺内可见生物用攻击命中我，此时反应可用', hit, (next) {
          hit = next;
          refresh();
        }),
        if (charmed)
          settlementCheck('此目标不是魅惑我的生物', notCharmer, (next) {
            notCharmer = next;
            refresh();
          }),
      ],
      selection: () => hit && target.isNotEmpty && (!charmed || notCharmer)
          ? {
              'target': target,
              'damageType': type,
              'save': save,
              'maximize': maximize,
              'visibleAttackerHitWithin5': true,
              'reactionAvailable': true,
              'targetNotCharmer': notCharmer,
              ...modifiers,
            }
          : null,
    );
    if (value != null && context.mounted)
      await command('wrath-of-the-storm', value);
  }

  Widget _stormReceipt(BuildContext context, Json row) {
    final waiting = row['save'] == 'pending';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note(
          '${row['target']} · 2d8 ${damageNames[row['type']]} = ${row['rolled']} · 敏捷 DC ${row['dc']}',
        ),
        if (waiting)
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final (result, label) in [
                ('passed', '豁免成功 · 半伤'),
                ('failed', '豁免失败 · 全伤'),
              ])
                actionButton(
                  label,
                  busy
                      ? null
                      : () => command('storm-save', {
                          'id': row['id'],
                          'save': result,
                        }),
                ),
            ],
          )
        else
          note('目标承受 ${row['damage']} 点伤害'),
        _receiptActions(context, 'storm', row, canApply: !waiting),
      ],
    );
  }

  Future<void> _sentinel(BuildContext context) async {
    String who = 'self', target = '', type = '';
    int? damage;
    bool critical = false, relentless = false;
    final modifiers = <String, bool>{};
    final value = await settlementDialog(
      context,
      title: '死之门的哨卫 · 保护受击者',
      submit: '消耗反应并取消重击',
      fields: (refresh) => [
        selector('保护对象', who, const {'self': '自身', 'other': '30 尺内可见生物'}, (
          next,
        ) {
          who = next ?? 'self';
          critical = false;
          refresh();
        }),
        if (who == 'other')
          settlementInput('受击者名称', (next) {
            target = next.trim();
            critical = false;
            refresh();
          })
        else ...[
          note('填写普通命中的伤害，包括固定加值。'),
          settlementInput(
            '普通命中伤害',
            (next) {
              damage = int.tryParse(next);
              critical = false;
              refresh();
            },
            numeric: true,
            limit: 6,
          ),
          selector(
            '伤害类型',
            type,
            {
              '': '最终伤害',
              for (final row in damageNames.entries)
                if (row.key != 'healing') row.key: row.value,
            },
            (next) {
              type = next ?? '';
              modifiers.clear();
              refresh();
            },
          ),
          if (type.isNotEmpty) ..._flags(modifiers, refresh),
          if (jsonMap(view['damageOptions'])['relentless'] == true)
            settlementCheck('生命降至 0 时尝试坚韧狂暴', relentless, (next) {
              relentless = next;
              refresh();
            }),
        ],
        settlementCheck(
          who == 'self' ? '刚被重击，尚未扣血，且反应可用' : '目标在 30 尺内可见，刚被重击，且反应可用',
          critical,
          (next) {
            critical = next;
            refresh();
          },
        ),
      ],
      selection: () =>
          critical &&
              (who == 'self'
                  ? damage != null && damage! >= 0 && damage! <= 100000
                  : target.isNotEmpty)
          ? {
              'self': who == 'self',
              'criticalHit': true,
              'reactionAvailable': true,
              if (who == 'other') ...{
                'target': target,
                'visibleWithin30': true,
              } else ...{
                'normalDamage': damage,
                'relentless': relentless,
                if (type.isNotEmpty) ...{'damageType': type, ...modifiers},
              },
            }
          : null,
    );
    if (value != null && context.mounted)
      await command('sentinel-death-door', value);
  }

  Future<void> _soul(BuildContext context) async {
    String enemy = '', who = 'self', target = '';
    int? dice;
    bool inRange = false;
    final value = await settlementDialog(
      context,
      title: '守魂者 · 分配回复',
      submit: '结算回复',
      fields: (refresh) => [
        settlementInput('死亡敌人', (next) {
          enemy = next.trim();
          inRange = false;
          refresh();
        }),
        settlementInput(
          '敌人的生命骰颗数',
          (next) {
            dice = int.tryParse(next);
            refresh();
          },
          numeric: true,
          limit: 4,
        ),
        if (dice != null) note('可恢复 ${dice!} 点生命。'),
        selector('治疗对象', who, const {'self': '自身', 'other': '60 尺内其他生物'}, (
          next,
        ) {
          who = next ?? 'self';
          inRange = false;
          refresh();
        }),
        if (who == 'other')
          settlementInput('受治疗生物名称', (next) {
            target = next.trim();
            inRange = false;
            refresh();
          }),
        settlementCheck(
          who == 'other' ? '可见敌人在 60 尺内死亡，受治疗者也在 60 尺内' : '可见敌人刚在 60 尺内死亡',
          inRange,
          (next) {
            inRange = next;
            refresh();
          },
        ),
      ],
      selection: () =>
          inRange &&
              enemy.isNotEmpty &&
              dice != null &&
              dice! >= 1 &&
              dice! <= 1000 &&
              (who == 'self' || target.isNotEmpty)
          ? {
              'enemy': enemy,
              'enemyDiedVisibleWithin60': true,
              'hitDice': dice,
              'self': who == 'self',
              if (who == 'other') ...{
                'target': target,
                'recipientWithin60': true,
              },
            }
          : null,
    );
    if (value != null && context.mounted)
      await command('keeper-of-souls', value);
  }

  List<Widget> _flags(Map<String, bool> modifiers, VoidCallback refresh) => [
    for (final flag in _damageFlags.entries)
      settlementCheck('目标具有该伤害的${flag.value}', modifiers[flag.key] == true, (
        next,
      ) {
        modifiers[flag.key] = next;
        refresh();
      }),
  ];

  Widget _receiptActions(
    BuildContext context,
    String kind,
    Json row, {
    bool canApply = true,
  }) => Wrap(
    spacing: 8,
    runSpacing: 8,
    children: [
      if (row['applied'] != true && canApply)
        actionButton(
          '已经在目标卡落实',
          busy ? null : () => _receipt(context, row, kind, applied: true),
        ),
      actionButton(
        '关闭这条记录',
        busy ? null : () => _receipt(context, row, kind, applied: false),
      ),
    ],
  );

  Future<void> _receipt(
    BuildContext context,
    Json row,
    String kind, {
    required bool applied,
  }) async {
    final label = applied ? '确认已落实' : '关闭记录';
    if (await confirm(
          context,
          label,
          applied
              ? '确认 ${row['target']} 的角色卡已经处理本次效果。'
              : '关闭 ${row['target']} 的这条记录，已经消耗的次数保留。',
          action: label,
        ) &&
        context.mounted) {
      await command('cleric-battle-receipt', {
        'kind': kind,
        'id': row['id'],
        'mode': applied ? 'applied' : 'dismiss',
      });
    }
  }
}
