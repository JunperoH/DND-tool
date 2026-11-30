import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_spell_result_actions.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeSpellDamageExtras extends StatelessWidget {
  const NativeSpellDamageExtras({
    super.key,
    required this.cast,
    required this.damage,
    required this.index,
    required this.busy,
    required this.damageTypePending,
    required this.command,
  });

  final Json cast, damage;
  final int index;
  final bool busy, damageTypePending;
  final SettleSpell command;

  Json get reference => {
    'castId': cast['id'],
    'index': index,
    'damageId': damage['id'],
  };

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final l = language.text;
    final healing = records(damage['healing']);
    final objects = records(damage['objects']);
    final isArea =
        jsonMap(jsonMap(cast['rolls'])['profile'])['kind'] != 'attack';
    final canDamageObject =
        damage['siegeSource'] == true &&
        isArea &&
        !damageTypePending &&
        jsonMap(damage['stage'])['result'] == null &&
        damage['applied'] != true &&
        objects.length < 40 &&
        records(damage['parts']).isNotEmpty;
    if (healing.isEmpty && objects.isEmpty && !canDamageObject)
      return const SizedBox.shrink();
    final healingOptions = jsonList(cast['presetHealingEmpower']);
    final canEmpower =
        index < healingOptions.length && healingOptions[index] == true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (healing.isNotEmpty) ...[
          const Divider(),
          PanelTitle(
            Icons.healing_outlined,
            l(
              '预设治疗 · ${healing.fold<int>(0, (sum, part) => sum + integer(part['total']))} 点',
              'Preset healing · ${healing.fold<int>(0, (sum, part) => sum + integer(part['total']))} HP',
            ),
            color: success,
          ),
          for (final part in healing)
            note(
              l(
                '${ruleName(part)} · ${records(part['dice']).map((die) => '${die['value']}').join(' + ')} · ${part['total']} 点',
                '${ruleName(part, language: language)} · ${records(part['dice']).map((die) => '${die['value']}').join(' + ')} · ${part['total']} HP',
              ),
            ),
          if (damage['healingEmpowered'] == true)
            note(
              l(
                '已使用强效治疗。原骰 ${healing.expand((part) => records(part['dice'])).map((die) => die['original']).join('、')}。',
                'Empowered Healing used. Original dice: ${healing.expand((part) => records(part['dice'])).map((die) => die['original']).join(', ')}.',
              ),
            ),
          if (damage['healingApplied'] == true)
            note(
              l(
                '治疗已在 ${damage['healingTarget']} 的角色卡落实。',
                'Healing was applied to ${damage['healingTarget']}’s sheet.',
              ),
            )
          else ...[
            if (canEmpower && damage['healingEmpowered'] != true)
              NativeHealingReroll<(int, int)>(
                key: ValueKey((
                  cast['id'],
                  index,
                  damage['id'],
                  damage['healingRevision'],
                )),
                dice: {
                  for (final (partIndex, part) in healing.indexed)
                    for (final (dieIndex, die) in records(part['dice']).indexed)
                      if (die['rerolled'] != true)
                        (partIndex, dieIndex): l(
                          '${ruleName(part, language: language)} · 第 ${dieIndex + 1} 颗 · ${die['value']}',
                          '${ruleName(part, language: language)} · Die ${dieIndex + 1} · ${die['value']}',
                        ),
                },
                description: l(
                  '强效治疗 · 消耗 1 术法点重掷这里选定的治疗骰。',
                  'Empowered Healing · Spend 1 sorcery point to reroll the selected healing dice.',
                ),
                confirmation: l(
                  '所选是这次法术的原始治疗骰，治疗尚未应用',
                  'These are the just-rolled healing dice for this spell. Healing has not been applied.',
                ),
                action: l('花费 1 点术法点并重掷', 'Use Empowered Healing'),
                busy: busy,
                language: language,
                onReroll: (dice) => command('empower-preset-healing', {
                  ...reference,
                  'expectedHealingRevision': damage['healingRevision'],
                  'spellHealingDice': true,
                  'stillResolving': true,
                  'dice': [
                    for (final (part, die) in dice) {'part': part, 'die': die},
                  ],
                }),
              ),
            actionButton(
              l('确认预设治疗已落实', 'Confirm preset healing applied'),
              busy ? null : () => _applyHealing(context),
            ),
          ],
        ],
        if (objects.isNotEmpty || canDamageObject) ...[
          const Divider(),
          PanelTitle(
            Icons.gite_outlined,
            l('攻城 · 物件伤害', 'Siege Monster · Object damage'),
            color: arcane,
          ),
          if (canDamageObject)
            actionButton(
              l('结算物件伤害', 'Resolve object damage'),
              busy ? null : () => _objectDamage(context, objects),
              primary: true,
            ),
          for (final object in objects) ...[
            note(
              l(
                '${object['target']} · 最终 ${object['total']} 点伤害',
                '${object['target']} · ${object['total']} final damage',
              ),
              color: danger,
            ),
            for (final group in records(object['groups']))
              note(
                '${damageNames[group['type']] ?? group['type']} · ${group['base']} → ${group['total']}',
              ),
            if (object['applied'] == true)
              note(l('该物件的伤害已落实。', 'Damage to this object was applied.'))
            else
              actionButton(
                l(
                  '确认已扣除 ${object['target']} 的生命',
                  'Confirm damage applied to ${object['target']}',
                ),
                busy
                    ? null
                    : () => command('spell-object-applied', {
                        'castId': cast['id'],
                        'index': index,
                        'objectId': object['id'],
                      }),
              ),
          ],
        ],
      ],
    );
  }

  Future<void> _applyHealing(BuildContext context) async {
    final l = context.l;
    var target = '';
    var applied = false;
    final result = await settlementDialog(
      context,
      title: l('预设治疗 · 应用到目标', 'Preset healing · Apply to target'),
      submit: l('登记治疗已应用', 'Mark healing applied'),
      fields: (refresh) => [
        settlementInput(l('受治疗的生物', 'Healed creature'), (value) {
          target = value.trim();
          applied = false;
          refresh();
        }),
        settlementCheck(
          l(
            '治疗结果已应用到该目标的角色卡',
            'The healing was applied to this target’s sheet',
          ),
          applied,
          (value) {
            applied = value;
            refresh();
          },
        ),
      ],
      selection: () => applied && target.isNotEmpty
          ? {'target': target, 'appliedOnTarget': true}
          : null,
    );
    if (context.mounted && result != null)
      await command('spell-preset-healing-applied', {
        ...reference,
        'expectedHealingRevision': damage['healingRevision'],
        ...result,
      });
  }

  Future<void> _objectDamage(BuildContext context, List<Json> objects) async {
    final language = context.language;
    final l = language.text;
    final bases = <String, int>{};
    for (final part in records(damage['parts'])) {
      final type = '${part['type']}';
      bases.update(
        type,
        (amount) => amount + integer(part['total']),
        ifAbsent: () => integer(part['total']),
      );
    }
    final modifiers = <String, Set<String>>{
      for (final type in bases.keys) type: {},
    };
    var target = '';
    var eligible = false;
    final taken = objects
        .map((object) => '${object['target']}'.toLowerCase())
        .toSet();
    final result = await settlementDialog(
      context,
      title: l('攻城 · 结算物件伤害', 'Siege Monster · Resolve object damage'),
      submit: l('记录物件伤害', 'Record object damage'),
      fields: (refresh) => [
        if (cast['spellId'] == 'shatter')
          note(
            l(
              '粉碎音波影响范围内未被穿戴或携带的非魔法物件。',
              'Shatter affects nonmagical objects in the area that are not worn or carried.',
            ),
          ),
        settlementInput(l('物件或建筑名称', 'Object or structure'), (value) {
          target = value.trim();
          eligible = false;
          refresh();
        }),
        for (final entry in bases.entries) ...[
          note(
            l(
              '${damageNames[entry.key] ?? entry.key} · ${entry.value} × 2 = ${entry.value * 2} 点减免前伤害',
              '${damageName(entry.key, language)} · ${entry.value} × 2 = ${entry.value * 2} damage before reductions',
            ),
            color: arcane,
          ),
          Wrap(
            spacing: 8,
            children: [
              for (final flag in {
                'resistant': l('抗性', 'Resistant'),
                'vulnerable': l('易伤', 'Vulnerable'),
                'immune': l('免疫', 'Immune'),
              }.entries)
                FilterChip(
                  label: Text(flag.value),
                  selected: modifiers[entry.key]!.contains(flag.key),
                  onSelected: (value) {
                    if (value) {
                      modifiers[entry.key]!.add(flag.key);
                    } else {
                      modifiers[entry.key]!.remove(flag.key);
                    }
                    refresh();
                  },
                ),
            ],
          ),
        ],
        settlementCheck(
          l(
            '这个物件符合该法术的条件，并被本次效果波及',
            'This object meets the spell’s requirements and was affected',
          ),
          eligible,
          (value) {
            eligible = value;
            refresh();
          },
        ),
      ],
      selection: () =>
          eligible && target.isNotEmpty && !taken.contains(target.toLowerCase())
          ? {
              'target': target,
              'eligibleObject': true,
              'modifiers': [
                for (final entry in modifiers.entries)
                  if (entry.value.isNotEmpty)
                    {
                      'type': entry.key,
                      for (final flag in entry.value) flag: true,
                    },
              ],
            }
          : null,
    );
    if (context.mounted && result != null)
      await command('spell-object-damage', {
        ...reference,
        'expectedDamageRevision': damage['revision'],
        ...result,
      });
  }
}
