import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const bardFlourishNames = {
  'defensive': '防御剑舞 · 提升 AC',
  'slashing': '挥砍剑舞 · 附近生物',
  'mobile': '机动剑舞 · 推离与移动',
};

Future<Json?> bardWeaponDamage(
  BuildContext context,
  Json view,
  Json row,
  Json attack, {
  required bool allowFlourish,
  required bool attackAction,
  String? preferred,
}) async {
  final combat = jsonMap(view['classActions']);
  final college = jsonMap(combat['bardColleges']);
  final bard = jsonMap(combat['bard']);
  final available = integer(college['inspiration']);
  final freeFlourish = college['masterFlourish'] == true;
  final unit = jsonMap(attack['markAttack']);
  if (combat['ownTurn'] != true || unit['creature'] == false) return const {};
  final flourishReady =
      allowFlourish &&
      college['flourish'] == true &&
      row['sourceId'] != 'unarmed-strike' &&
      !jsonList(combat['usedThisTurn']).contains('blade-flourish') &&
      (available > 0 || freeFlourish);
  final psychicReady =
      college['psychicBlades'] == true &&
      available > 0 &&
      bard['psychicUsed'] != true;
  if (!flourishReady && !psychicReady) return const {};
  final preset = jsonMap(jsonMap(row['preset'])['weaponOptions']);
  final savedFlourish = jsonMap(preset['flourish']);
  var flourish =
      flourishReady &&
      (savedFlourish.isNotEmpty || preferred == 'blade-flourish');
  var psychic =
      psychicReady &&
      (preset['psychic'] == true || preferred == 'psychic-blades');
  var master =
      freeFlourish && (available == 0 || savedFlourish['master'] == true);
  var kind = '${savedFlourish['kind'] ?? 'defensive'}';
  var startsFromAction = attackAction;
  final originalTarget = '${attack['target'] ?? unit['target'] ?? ''}';
  final name = tableTargetName(originalTarget, context.language);
  var nearby = 0;
  var move = false;
  int fees() => (psychic ? 1 : 0) + (flourish && !master ? 1 : 0);
  return settlementDialog(
    context,
    title: '${ruleName(row)} · 学院附伤',
    submit: '结算此击',
    fields: (refresh) => [
      if (flourishReady)
        settlementCheck('为此击使用剑舞', flourish, (value) {
          flourish = value;
          refresh();
        }),
      if (psychicReady)
        settlementCheck('追加心灵之刃 · ${college['psychicDice']}d6', psychic, (
          value,
        ) {
          psychic = value;
          refresh();
        }),
      if (flourish || psychic) ...[
        if (originalTarget.isNotEmpty) note('本击目标 · $originalTarget'),
        if (flourish) ...[
          selector('剑舞方式', kind, bardFlourishNames, (value) {
            kind = value ?? 'defensive';
            nearby = 0;
            move = false;
            refresh();
          }),
          if (freeFlourish)
            settlementCheck('大师剑舞 · 使用 d6，免激励消耗', master, (value) {
              master = value;
              refresh();
            }),
          if (!attackAction)
            settlementCheck('这一击属于自己回合的攻击动作', startsFromAction, (value) {
              startsFromAction = value;
              refresh();
            }),
          if (kind == 'slashing')
            selector(
              '5 尺内其他可见生物数量',
              nearby,
              {for (var index = 0; index <= 20; index++) index: '$index'},
              (value) {
                nearby = value ?? 0;
                refresh();
              },
            ),
          if (kind == 'mobile' &&
              combat['reactionUsed'] != true &&
              jsonMap(college['combatStats'])['speed'] != 0)
            settlementCheck('使用反应，移至目标 5 尺内的空位', move, (value) {
              move = value;
              refresh();
            }),
          note('重击的额外剑舞骰只用于主目标。AC、推离与其他目标的伤害取第一颗剑舞骰。'),
        ],
        note(
          '本击消耗 ${fees()} 次激励 · 剩余 $available 次',
          color: fees() <= available ? brass : danger,
        ),
      ],
    ],
    selection: () {
      if (!flourish && !psychic) return const {};
      if (fees() > available || flourish && !startsFromAction) return null;
      final targets = <String>[name];
      if (flourish && kind == 'slashing') {
        for (var index = 0; index < nearby; index++) {
          targets.add(
            tableTargetName(
              '',
              context.language,
              number: index + 1,
              existing: targets,
            ),
          );
        }
      }
      return {
        'options': {
          if (flourish) 'flourish': {'kind': kind, 'master': master},
          if (psychic) 'psychic': true,
        },
        'bard': {
          'target': name,
          'attackAction': startsFromAction,
          'slashingTargets': targets.skip(1).toList(),
          'move': flourish && kind == 'mobile' && move,
        },
      };
    },
  );
}
