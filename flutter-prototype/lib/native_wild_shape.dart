import 'package:flutter/material.dart';

import 'character.dart';
import 'native_shape_attack.dart';
import 'native_shape_equipment.dart';
import 'native_shape_special_actions.dart';
import 'native_shape_special_results.dart';
import 'native_shape_target_results.dart';
import 'native_shape_trait_results.dart';
import 'native_shape_traits.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeWildShape extends StatelessWidget {
  const NativeWildShape({
    super.key,
    required this.loadForms,
    required this.character,
    required this.view,
    required this.command,
    required this.busy,
  });
  final Future<Json> Function() loadForms;
  final Json character, view;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final combat = jsonMap(view['classActions']);
    final druid = jsonMap(combat['druid']);
    final shape = jsonMap(druid['shape']);
    final form = jsonMap(shape['form']);
    final controls = jsonMap(combat['druidControls']);
    final limits = jsonMap(controls['limits']);
    final traits = jsonMap(controls['traits']);
    final body = jsonMap(controls['body']);
    final movement = jsonMap(controls['movement']);
    final availableTiming = jsonList(controls['transform']);
    final resource = jsonMap(
      jsonMap(character['feature_resources_json'])['rule:druid:wild-shape'],
    );
    final uses = (integer(resource['max']) - integer(resource['used'])).clamp(
      0,
      integer(resource['max']),
    );
    final bonus = !busy && controls['bonusReady'] == true;
    final active = controls['active'] == true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (limits['unlimited'] == true)
          const Tag('荒野形态 ∞', color: arcane)
        else if (resource.isNotEmpty)
          Tag('荒野形态 $uses / ${resource['max']}', color: arcane),
        if (controls['suppressed'] == true && shape.isNotEmpty)
          note('变形术生效期间保留荒野形态记录。'),
        if (active) ...[
          note(
            '${ruleName(form)} · 形态生命 ${shape['currentHp']}/${form['maxHp']} · 本体生命 ${body['hp']}/${body['max']}',
            color: success,
          ),
          note(
            '剩余 ${integer(shape['remainingSeconds']) ~/ 60} 分 ${integer(shape['remainingSeconds']) % 60} 秒',
          ),
          Wrap(
            spacing: 7,
            runSpacing: 7,
            children: [
              for (final (mode, label) in const [
                ('walk', '步行'),
                ('climb', '攀爬'),
                ('swim', '游泳'),
                ('fly', '飞行'),
                ('burrow', '掘地'),
              ])
                if (integer(movement[mode]) > 0)
                  Tag('$label ${movement[mode]} 尺'),
            ],
          ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              actionButton(
                '恢复原形',
                bonus ? () => command('end-wild-shape', {}) : null,
              ),
              actionButton(
                '延长形态${limits['unlimited'] == true ? '' : ' · 1 次'}',
                !busy &&
                        controls['canExtend'] == true &&
                        (limits['unlimited'] == true || uses > 0)
                    ? () => command('extend-wild-shape', {})
                    : null,
              ),
              actionButton(
                '推进形态时间',
                busy
                    ? null
                    : () async {
                        final choice = await settleElapsedTime(
                          context,
                          '荒野形态 · 游戏时间',
                          initial: 600,
                          maximum: 86400,
                        );
                        if (context.mounted && choice != null)
                          await command('wild-shape-time', {
                            'seconds': choice['seconds'],
                          });
                      },
              ),
            ],
          ),
          if (controls['canHeal'] == true)
            _formHealing(context, controls, bonus),
          NativeShapeTraits(
            shapeId: shape['id'],
            controls: controls,
            busy: busy,
            command: command,
          ),
          _formActions(context, druid, shape, form, controls, combat),
          NativeShapeSpecialActions(
            controls: controls,
            druid: druid,
            turn: integer(combat['turn']),
            ownTurn: combat['ownTurn'] == true,
            busy: busy,
            command: command,
          ),
          const Divider(),
        ] else if (shape.isNotEmpty && controls['suppressed'] == true)
          _formActions(context, druid, shape, form, controls, combat),
        NativeShapeEquipment(
          controls: controls,
          shapeId: shape['id'],
          busy: busy,
          command: command,
        ),
        NativeShapeSpecialResults(
          effects: records(controls['specials']),
          busy: busy,
          command: command,
        ),
        NativeShapeTargetResults(
          druid: druid,
          controls: controls,
          combat: combat,
          busy: busy,
          command: command,
        ),
        NativeShapeTraitResults(traits: traits, busy: busy, command: command),
        if (limits['enabled'] == true)
          actionButton(
            shape.isEmpty ? '选择荒野形态' : '更换荒野形态',
            !busy &&
                    availableTiming.isNotEmpty &&
                    (limits['unlimited'] == true || uses > 0)
                ? () => _transform(context, uses, controls, availableTiming)
                : null,
            primary: true,
          ),
      ],
    );
  }

  Future<void> _transform(
    BuildContext context,
    int uses,
    Json controls,
    List<dynamic> availableTiming,
  ) async {
    final Json catalogue;
    try {
      catalogue = await loadForms();
    } catch (error) {
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('形态目录加载失败，重新打开可重试。$error')));
      }
      return;
    }
    if (!context.mounted) return;
    final limits = jsonMap(catalogue['limits']);
    final available = records(
      catalogue['forms'],
    ).where((row) => jsonList(row['issues']).isEmpty).toList();
    final inventory = records(
      controls['inventory'],
    ).where((row) => row['mode'] != 'dropped').toList();
    final timingLabels = {
      for (final type in availableTiming)
        '$type': type == 'bonus' ? '附赠动作' : '动作',
    };
    String? picked;
    var seen = false,
        individual = false,
        query = '',
        timing = availableTiming.contains('bonus') ? 'bonus' : 'action';
    final items = <String, String>{};
    final fitted = <String>{};
    Json? choice() => available
        .where((row) => jsonMap(row['form'])['id'] == picked)
        .firstOrNull;
    final result = await settlementDialog(
      context,
      title: '荒野形态',
      submit: '变形',
      fields: (refresh) {
        final selected = choice();
        final form = jsonMap(selected?['form']);
        return [
          note(
            '最高挑战等级 ${limits['maxCr']} · 持续 ${limits['durationMinutes']} 分钟',
          ),
          settlementInput('搜索野兽或元素', (value) {
            query = value.toLowerCase().trim();
            refresh();
          }),
          selector(
            '形态',
            picked,
            {
              for (final row in available)
                if ('${ruleName(jsonMap(row['form']))} ${jsonMap(row['form'])['nameEn']}'
                        .toLowerCase()
                        .contains(query) ||
                    jsonMap(row['form'])['id'] == picked)
                  '${jsonMap(row['form'])['id']}':
                      '${ruleName(jsonMap(row['form']))} · CR ${jsonMap(row['form'])['cr']} · ${row['uses']} 次',
            },
            (value) {
              picked = value;
              seen = false;
              fitted.clear();
              refresh();
            },
          ),
          if (selected != null) ...[
            note(
              '护甲等级 ${form['armorClass']} · 生命 ${form['maxHp']} · 速度 ${jsonMap(form['speeds'])['walk']} 尺',
              color: arcane,
            ),
            if (selected['seenConfirmationRequired'] == true)
              settlementCheck('我曾见过这种野兽', seen, (value) {
                seen = value;
                refresh();
              }),
            if (limits['category'] == 'bonus')
              selector('变形消耗的动作', timing, timingLabels, (value) {
                timing = value ?? 'bonus';
                refresh();
              }),
            settlementCheck('逐件处理装备', individual, (value) {
              individual = value;
              refresh();
            }),
            if (!individual) note('全部装备并入新形态。'),
            if (individual)
              for (final row in inventory) ...[
                selector(
                  '${ruleName(row)} × ${row['quantity']}',
                  items[row['itemKey']] ?? 'merged',
                  const {
                    'merged': '并入形态',
                    'retained': '留在身上',
                    'dropped': '放到地上',
                  },
                  (value) {
                    final id = '${row['itemKey']}';
                    items[id] = value ?? 'merged';
                    fitted.remove(id);
                    refresh();
                  },
                ),
                if (items[row['itemKey']] == 'retained')
                  settlementCheck(
                    '该形态能穿戴或使用 ${ruleName(row)}',
                    fitted.contains(row['itemKey']),
                    (value) {
                      final id = '${row['itemKey']}';
                      if (value) {
                        fitted.add(id);
                      } else {
                        fitted.remove(id);
                      }
                      refresh();
                    },
                  ),
              ],
          ],
        ];
      },
      selection: () {
        final selected = choice();
        if (selected == null ||
            integer(selected['uses']) > uses && limits['unlimited'] != true ||
            selected['seenConfirmationRequired'] == true && !seen ||
            individual &&
                items.entries.any(
                  (row) => row.value == 'retained' && !fitted.contains(row.key),
                ))
          return null;
        return {
          'formId': picked,
          'seen': seen,
          'timing': timing,
          if (individual)
            'equipmentChoices': [
              for (final row in items.entries)
                {
                  'itemKey': row.key,
                  'mode': row.value,
                  'fitConfirmed': fitted.contains(row.key),
                },
            ]
          else
            'mergeEquipment': true,
        };
      },
    );
    if (context.mounted && result != null) await command('wild-shape', result);
  }

  Widget _formHealing(BuildContext context, Json controls, bool ready) {
    final slots = records(
      view['resources'],
    ).where((row) => integer(row['remaining']) > 0).toList();
    final result = jsonMap(controls['heal']);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const PanelTitle(Icons.favorite_border, '战斗荒野形态治疗'),
            note('消耗附赠动作与一个法术位，每环掷 1d8 治疗当前形态。'),
            if (slots.isEmpty) note('法术位已用尽。', color: danger),
            actionButton(
              '选择法术位并治疗',
              ready && slots.isNotEmpty ? () => _heal(context, slots) : null,
            ),
            if (result.isNotEmpty)
              note(
                '最近治疗 · ${result['formula']} = ${result['total']} 点',
                color: success,
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _heal(BuildContext context, List<Json> slots) async {
    Json? selected = slots.length == 1 ? slots.single : null;
    final choice = await settlementDialog(
      context,
      title: '战斗荒野形态治疗',
      submit: '消耗法术位并掷治疗',
      fields: (refresh) => [
        selector(
          '形态治疗法术位',
          selected?['id'] as String?,
          {
            for (final slot in slots)
              '${slot['id']}':
                  '${slot['label']} · ${circle(slot['level'])} · ${slot['availability']}',
          },
          (value) {
            selected = slots.where((slot) => slot['id'] == value).firstOrNull;
            refresh();
          },
        ),
        if (selected != null)
          note('附赠动作 · 掷 ${selected!['level']}d8 治疗。', color: arcane),
      ],
      selection: () => selected == null
          ? null
          : {
              'pool': selected!['pact'] == true
                  ? 'pact'
                  : selected!['created'] == true
                  ? 'created'
                  : 'regular',
              'slotLevel': selected!['level'],
            },
    );
    if (context.mounted && choice != null)
      await command('combat-wild-shape-healing', choice);
  }

  Widget _formActions(
    BuildContext context,
    Json druid,
    Json shape,
    Json form,
    Json controls,
    Json combat,
  ) {
    final shapeId = shape['id'];
    final sequence = jsonMap(druid['sequence']);
    final attackControls = jsonMap(combat['attackActions']);
    final attacksState = jsonMap(attackControls['state']);
    final paidAction = jsonMap(attacksState['action']);
    final actionStrike = paidAction['expired'] == true
        ? null
        : records(
            paidAction['strikes'],
          ).where((row) => row['damageId'] == null).firstOrNull;
    final sharesAction = actionStrike != null;
    final formCanAttack =
        !sharesAction ||
        (paidAction['pactOnly'] == null && actionStrike['attackId'] == null);
    final attacks = records(form['actions']);
    final profiles = {
      for (final row in records(controls['formActions'])) row['id']: row,
    };
    final strikes = records(sequence['strikes']);
    final next =
        sequence['turn'] == combat['turn'] && sequence['shapeId'] == shapeId
        ? strikes.indexWhere((row) => row['damageId'] == null)
        : -1;
    final singles = records(druid['singleAttacks'])
        .where(
          (row) =>
              row['shapeId'] == shapeId &&
              row['damageId'] == null &&
              row['turn'] == combat['turn'],
        )
        .toList();
    final able = !busy && combat['cannotAct'] != true;
    final traits = jsonMap(controls['traits']);
    final rampage = jsonMap(traits['rampage']);
    final attached = traits['attached'] == true;
    final active = controls['active'] == true,
        ownTurn = combat['ownTurn'] == true;
    final actionSources = {
      if (able &&
          active &&
          ownTurn &&
          formCanAttack &&
          attackControls['canStart'] != false &&
          next < 0 &&
          singles.isEmpty)
        if (sharesAction && formActionSources.containsKey(paidAction['source']))
          paidAction['source'] as String:
              formActionSources[paidAction['source']]!
        else
          for (final row in records(attackControls['actionSources']))
            if (row['wildActionId'] == null &&
                formActionSources.containsKey(row['source']))
              row['source'] as String: formActionSources[row['source']]!,
    };
    final multiSources = {
      if (able && active && next < 0 && singles.isEmpty)
        for (final key in jsonList(controls['formActionSources']))
          if (formActionSources.containsKey(key))
            key as String: formActionSources[key]!,
    };
    final spent = jsonMap(shape['spentActions']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (next >= 0 && (active || strikes[next]['attackId'] != null))
          _strike(
            context,
            shapeId,
            strikes[next],
            {'sequenceId': sequence['id'], 'index': next},
            able && ownTurn,
            controls,
            profiles[strikes[next]['actionId']],
          ),
        for (final single in singles)
          _strike(
            context,
            shapeId,
            single,
            {'singleId': single['id']},
            able &&
                (ownTurn || jsonMap(single['payment'])['kind'] == 'reaction'),
            controls,
            profiles[single['actionId']],
          ),
        if (active)
          for (final row in attacks)
            if (row['nameEn'] != 'Swallow' &&
                (row['attackBonus'] != null ||
                    row['multiattackType'] == 'actions'))
              _action(
                context,
                row,
                profiles[row['id']] ?? {},
                shapeId,
                controls,
                spent: jsonMap(spent[row['id']]),
                turn: integer(combat['turn']),
                recharge: able && ownTurn,
                multiSources: multiSources,
                rampageId: jsonMap(rampage['paid'])['id'],
                sources: attached
                    ? const {}
                    : {
                        ...actionSources,
                        if (able &&
                            ownTurn &&
                            row['nameEn'] == 'Bite' &&
                            rampage['canBite'] == true &&
                            !singles.any(
                              (strike) => strike['actionId'] == row['id'],
                            ))
                          'rampage': formActionSources['rampage']!,
                        if (!busy &&
                            controls['canUseOpportunity'] == true &&
                            profiles[row['id']]?['melee'] == true &&
                            !singles.any(
                              (strike) => strike['actionId'] == row['id'],
                            ))
                          'reaction': formActionSources['reaction']!,
                      },
                paidAction: sharesAction && formCanAttack
                    ? paidAction
                    : const {},
              ),
      ],
    );
  }

  Widget _action(
    BuildContext context,
    Json action,
    Json profile,
    Object? shapeId,
    Json controls, {
    required Json spent,
    required int turn,
    required bool recharge,
    required Object? rampageId,
    required Map<String, String> multiSources,
    required Map<String, String> sources,
    required Json paidAction,
  }) {
    final name = '${profile['name'] ?? action['nameEn']}';
    final damage = records(action['damage'])
        .map(
          (part) =>
              '${part['formula']} ${damageNames[part['type']] ?? part['type']}',
        )
        .join(' + ');
    final venom = jsonMap(profile['venom']);
    final hit = jsonMap(profile['hit']), usage = jsonMap(action['usage']);
    final binding = {'shapeId': shapeId, 'actionId': action['id']};
    final multi = action['attackBonus'] == null;
    final supportedRecharge =
        usage['type'] == 'recharge on roll' &&
        usage['dice'] == '1d6' &&
        integer(usage['min_value']) > 0;
    final canRecharge =
        recharge &&
        supportedRecharge &&
        integer(spent['spentTurn']) < turn &&
        spent['rechargeTurn'] != turn;
    return ListTile(
      contentPadding: EdgeInsets.zero,
      title: Text(name),
      subtitle: Text(
        [
          if (!multi) '命中 ${signed(integer(action['attackBonus']))}',
          if (damage.isNotEmpty) damage,
          if (hit['web'] == true) '命中后结算蛛网束缚',
          if (venom.isNotEmpty) '命中后结算毒素 · 体质 DC ${venom['dc']}',
          if (spent.isNotEmpty) '待充能 ${usage['min_value']}–6',
        ].join(' · '),
      ),
      trailing: spent.isNotEmpty
          ? actionButton(
              '掷形态充能',
              canRecharge
                  ? () => command('wild-shape-recharge', binding)
                  : null,
            )
          : multi
          ? actionButton(
              '开始多重攻击',
              multiSources.isEmpty
                  ? null
                  : () => _multiattack(context, binding, multiSources),
            )
          : actionButton(
              '掷形态攻击',
              sources.isEmpty || (usage.isNotEmpty && !supportedRecharge)
                  ? null
                  : () => _attack(
                      context,
                      binding,
                      controls,
                      profile,
                      name,
                      sources,
                      paidAction,
                      rampageId: rampageId,
                    ),
            ),
    );
  }

  Future<void> _multiattack(
    BuildContext context,
    Json binding,
    Map<String, String> sources,
  ) async {
    var source = sources.keys.first;
    if (sources.length > 1) {
      final input = await settlementDialog(
        context,
        title: '多重攻击 · 动作来源',
        submit: '开始',
        fields: (refresh) => [
          selector('多重攻击动作来源', source, sources, (value) {
            source = value ?? source;
            refresh();
          }),
        ],
        selection: () => {'source': source},
      );
      if (!context.mounted || input == null) return;
    }
    await command('wild-shape-multiattack', {...binding, 'source': source});
  }

  Widget _strike(
    BuildContext context,
    Object? shapeId,
    Json strike,
    Json binding,
    bool ready,
    Json controls,
    Json? profile,
  ) {
    final attack = records(
      view['history'],
    ).where((row) => row['id'] == strike['attackId']).firstOrNull;
    final hit = attack?['total'] == null ? '' : ' · 命中 ${attack!['total']}';
    final title = '${profile?['name'] ?? '形态攻击'}';
    final payload = {
      'shapeId': shapeId,
      'actionId': strike['actionId'],
      ...binding,
    };
    return Wrap(
      spacing: 8,
      runSpacing: 7,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        Tag(
          '${strike['swallow'] != null ? '吞咽' : title}${strike['target'] is String && (strike['target'] as String).isNotEmpty ? " · ${strike['target']}" : ''} · ${strike['natural'] == null ? '待命中' : 'd20 ${strike['natural']}'}$hit',
          color: arcane,
        ),
        if (strike['attackId'] == null)
          actionButton(
            '掷下一击',
            ready
                ? () => _attack(
                    context,
                    payload,
                    controls,
                    profile ?? {},
                    title,
                    const {},
                    const {},
                  )
                : null,
          ),
        if (strike['attackId'] != null && strike['natural'] != 1)
          for (final critical in const [false, true])
            if (strike['natural'] != 20 || critical)
              actionButton(
                critical ? '形态重击伤害' : '形态命中伤害',
                ready
                    ? () => settleNaturalAttackDamage(
                        context,
                        command,
                        controls,
                        strike,
                        payload,
                        critical,
                        ranger: jsonMap(
                          jsonMap(view['classActions'])['ranger'],
                        ),
                      )
                    : null,
              ),
        actionButton(
          '未命中／跳过',
          ready
              ? () => command(
                  binding.containsKey('singleId')
                      ? 'wild-shape-single-miss'
                      : 'wild-shape-miss',
                  {
                    'shapeId': shapeId,
                    if (binding.containsKey('singleId'))
                      'id': binding['singleId']
                    else
                      ...binding,
                  },
                )
              : null,
        ),
      ],
    );
  }

  Future<void> _attack(
    BuildContext context,
    Json fields,
    Json controls,
    Json profile,
    String name,
    Map<String, String> sources,
    Json paidAction, {
    Object? rampageId,
  }) async {
    final selection = await naturalAttackChoice(
      context,
      name: name,
      controls: controls,
      profile: profile,
      sources: sources,
      paidSource: paidAction['source'] as String?,
    );
    if (selection == null || !context.mounted) return;
    await command('wild-shape-roll', {
      ...fields,
      ...selection,
      if (selection['source'] == 'rampage') 'rampageId': rampageId,
      if (paidAction.isNotEmpty && selection['source'] == paidAction['source'])
        'reason': paidAction['reason'] ?? '',
      'kind': 'attack',
    });
  }
}
