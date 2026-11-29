import 'package:flutter/material.dart';

import 'character.dart';
import 'native_ranger_widgets.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';

const formActionSources = {
  'normal': '本回合动作',
  'surge': '动作如潮',
  'haste': '加速术额外动作 · 一击',
  'other': '其他额外动作',
  'reaction': '反应 · 借机攻击',
  'rampage': '狂暴冲杀 · 已支付附赠动作',
};

Future<void> settleNaturalAttackDamage(
  BuildContext context,
  SettleSpell command,
  Json controls,
  Json strike,
  Json binding,
  bool critical, {
  Json ranger = const {},
}) async {
  final hit = jsonMap(strike['hitOptions']);
  if (controls['charmed'] == true && hit['targetNotCharmer'] != true) {
    var confirmed = false;
    final choice = await settlementDialog(
      context,
      title: '${strike['target']} · 命中结算',
      submit: '掷伤害',
      fields: (refresh) => [
        settlementCheck('目标并未魅惑我', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () => confirmed ? {} : null,
    );
    if (choice == null || !context.mounted) return;
  }
  final choices = await chooseRangerDamage(
    context,
    ranger,
    attackId: strike['attackId'],
    target: '${strike['target']}',
    natural: true,
  );
  if (choices == null || !context.mounted) return;
  await command('wild-shape-roll', {
    ...binding,
    'target': strike['target'],
    'kind': 'damage',
    'hit': true,
    'critical': critical,
    if (choices['favoredFoe'] != null)
      'classOptions': {'favoredFoe': choices['favoredFoe']},
    if (controls['charmed'] == true || hit['targetNotCharmer'] == true)
      'targetNotCharmer': true,
    if (hit['fearSourceVisible'] == true) 'fearSourceVisible': true,
  });
}

Future<Json?> naturalAttackChoice(
  BuildContext context, {
  required String name,
  required Json controls,
  required Json profile,
  required Map<String, String> sources,
  String? paidSource,
  String? fixedTarget,
}) {
  final hit = jsonMap(profile['hit']);
  final charge = jsonMap(hit['charge']);
  final grapple = jsonMap(hit['grapple']);
  final isBonus = fixedTarget != null;
  final draft = <String, bool>{
    'creature': true,
    'targetProne': hit['requiresProne'] == true && !isBonus,
    'within5': true,
  };
  var target = fixedTarget ?? '', mode = 'normal', reason = '';
  var source = paidSource ?? sources.keys.firstOrNull;
  bool marked(String key) => draft[key] == true;
  return settlementDialog(
    context,
    title: isBonus ? '$name · 附赠攻击' : '荒野形态攻击 · $name',
    submit: '掷命中',
    fields: (refresh) {
      Widget check(String key, String label) =>
          settlementCheck(label, marked(key), (value) {
            draft[key] = value;
            refresh();
          });
      final requiresCreature =
          isBonus ||
          profile['creatureOnly'] == true ||
          hit['creatureOnly'] == true ||
          source == 'reaction';
      final creature = requiresCreature || marked('creature');
      return [
        if (fixedTarget == null)
          settlementInput('攻击目标', (value) {
            target = value;
            refresh();
          })
        else
          note('同一目标 · $fixedTarget'),
        if (sources.length > 1)
          selector('攻击动作来源', source, sources, (value) {
            source = value;
            refresh();
          })
        else if (sources.isNotEmpty)
          note(sources.values.single),
        if (source == 'other' && paidSource == null) ...[
          settlementInput('额外动作来源说明', (value) {
            reason = value;
            refresh();
          }),
          check('actionAvailable', '已确认该额外动作可用于这次攻击'),
        ],
        if (source == 'reaction')
          check('opportunityConfirmed', '已确认目标触发借机攻击，且这次近战攻击可及'),
        if (!requiresCreature) check('creature', '目标是生物'),
        if (creature) ...[
          if (isBonus)
            check('targetProne', '确认同一目标当前仍倒地')
          else if (hit['requiresProne'] == true)
            note('需要目标当前仍倒地')
          else
            check('targetProne', '目标已倒地'),
          if (marked('targetProne')) check('within5', '目标在 5 尺内'),
          if (controls['packTactics'] == true)
            check('packTactics', '集群战术 · 有未失能盟友在目标 5 尺内'),
          if (controls['bloodFrenzy'] == true && profile['melee'] == true)
            check('bloodFrenzy', '血腥狂热 · 目标已损失生命值'),
          if (grapple.isNotEmpty) check('grappleImmune', '目标免疫抓抱'),
          if (grapple['restrained'] == true && !marked('grappleImmune'))
            check('restrainedImmune', '目标免疫束缚'),
        ] else if (profile['ignites'] == true)
          check('flammable', '目标为尚未被穿戴或携带的易燃物件'),
        if (charge.isNotEmpty &&
            !isBonus &&
            (creature || charge['bonusAction'] == null))
          check(
            'charge',
            charge['bonusAction'] == null
                ? '本次命中前已完成规则要求的直线冲锋'
                : '本次命中前已完成规则要求的直线扑击或践踏冲锋',
          ),
        if (controls['charmed'] == true) check('targetNotCharmer', '目标并未魅惑我'),
        if (controls['frightened'] == true)
          check('fearSourceVisible', '恐惧来源在视线内'),
        selector('命中投掷方式', mode, settlementModes, (value) {
          mode = value ?? 'normal';
          refresh();
        }),
      ];
    },
    selection: () {
      if (target.trim().isEmpty ||
          (isBonus && !marked('targetProne')) ||
          (source == 'other' &&
              paidSource == null &&
              (reason.trim().isEmpty || !marked('actionAvailable'))) ||
          (source == 'reaction' && !marked('opportunityConfirmed')) ||
          (controls['charmed'] == true && !marked('targetNotCharmer'))) {
        return null;
      }
      final creature =
          isBonus ||
          profile['creatureOnly'] == true ||
          hit['creatureOnly'] == true ||
          source == 'reaction' ||
          marked('creature');
      return {
        'target': target.trim(),
        'mode': mode,
        'creature': creature,
        'targetProne': creature && marked('targetProne'),
        'within5': marked('within5'),
        'charge':
            charge.isNotEmpty &&
            !isBonus &&
            (creature || charge['bonusAction'] == null) &&
            marked('charge'),
        for (final key in ['packTactics', 'bloodFrenzy', 'grappleImmune'])
          if (creature && marked(key)) key: true,
        if (creature && !marked('grappleImmune') && marked('restrainedImmune'))
          'restrainedImmune': true,
        if (!creature && marked('flammable')) 'flammable': true,
        for (final key in ['targetNotCharmer', 'fearSourceVisible'])
          if (marked(key)) key: true,
        if (source != null) 'source': source,
        if (source == 'haste' || source == 'other') 'actionAvailable': true,
        if (source == 'other' && paidSource == null) 'reason': reason.trim(),
        if (source == 'reaction') 'opportunityConfirmed': true,
      };
    },
  );
}
