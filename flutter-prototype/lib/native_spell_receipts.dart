import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class _SaveTargetDraft {
  String name = '';
}

Future<Json?> spellRollTargets(BuildContext context, Json cast, Json profile) {
  final language = context.language;
  final l = language.text;
  final twin = jsonList(cast['twinTargets']).whereType<String>().toList();
  final self = profile['selfOnly'] == true;
  final readOnly = self || twin.isNotEmpty;
  final drafts = [_SaveTargetDraft()];
  final charmed = cast['charmed'] == true;
  var eligible = false, notCharmer = false;
  return settlementDialog(
    context,
    title: l('补录本次施法的豁免目标', 'Add saving throw targets for this cast'),
    submit: l('记录目标豁免', 'Record saving throw targets'),
    fields: (refresh) => [
      note(
        l(
          '使用本次施法的 ${abilities[profile['ability']] ?? ''}豁免 DC ${profile['dc']}。',
          'Use this cast’s ${abilityName('${profile['ability']}', language)} saving throw DC of ${profile['dc']}.',
        ),
      ),
      if (self)
        note(
          l(
            '豁免目标 · ${cast['casterName']}',
            'Saving throw target · ${cast['casterName']}',
          ),
        )
      else if (twin.isNotEmpty)
        note(
          l(
            '原双生目标 · ${twin.join('、')}',
            'Original Twinned Spell targets · ${twin.join(', ')}',
          ),
        )
      else
        for (final (index, draft) in drafts.indexed) ...[
          settlementInput(
            l('目标 ${index + 1}', 'Target ${index + 1}'),
            (value) {
              draft.name = value.trim();
              eligible = false;
              notCharmer = false;
              refresh();
            },
            key: ObjectKey(draft),
            initial: draft.name,
          ),
          if (drafts.length > 1)
            actionButton(
              l('移除目标 ${index + 1}', 'Remove target ${index + 1}'),
              () {
                drafts.remove(draft);
                eligible = false;
                refresh();
              },
            ),
        ],
      if (!readOnly && drafts.length < 40)
        actionButton(l('再加一个豁免目标', 'Add another saving throw target'), () {
          drafts.add(_SaveTargetDraft());
          eligible = false;
          refresh();
        }),
      settlementCheck(
        l(
          '所列目标在效果范围内，需要进行本次豁免',
          'The listed targets are in the area and must make this save',
        ),
        eligible,
        (value) {
          eligible = value;
          refresh();
        },
      ),
      if (charmed)
        settlementCheck(
          l(
            '所列目标不违反我的魅惑限制',
            'None of these targets is the source of my Charmed condition',
          ),
          notCharmer,
          (value) {
            notCharmer = value;
            refresh();
          },
        ),
    ],
    selection: () {
      final targets = self
          ? ['${cast['casterName'] ?? ''}']
          : twin.isNotEmpty
          ? twin
          : drafts.map((draft) => draft.name).toList();
      if (!eligible ||
          charmed && !notCharmer ||
          targets.any((name) => name.isEmpty) ||
          targets.map((name) => name.toLowerCase()).toSet().length !=
              targets.length)
        return null;
      return {
        'targets': targets,
        'eligibleTargets': true,
        'targetNotCharmer': notCharmer,
      };
    },
  );
}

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
          else
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                if (canEmpower)
                  actionButton(
                    l(
                      '强效治疗 · 选择重掷骰',
                      'Empowered Healing · Choose dice to reroll',
                    ),
                    busy ? null : () => _empowerHealing(context, healing),
                  ),
                actionButton(
                  l('确认预设治疗已落实', 'Confirm preset healing applied'),
                  busy ? null : () => _applyHealing(context),
                ),
              ],
            ),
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

  Future<void> _empowerHealing(BuildContext context, List<Json> parts) async {
    final l = context.l;
    final selected = <(int, int)>{};
    var confirmed = false;
    final result = await settlementDialog(
      context,
      title: l('强效治疗 · 重掷治疗骰', 'Empowered Healing · Reroll healing dice'),
      submit: l('花费 1 点术法点并重掷', 'Spend 1 sorcery point and reroll'),
      fields: (refresh) => [
        for (final (partIndex, part) in parts.indexed) ...[
          note('${ruleName(part)} · d${part['sides']}'),
          Wrap(
            spacing: 8,
            children: [
              for (final (dieIndex, die) in records(part['dice']).indexed)
                FilterChip(
                  label: Text(
                    l(
                      '第 ${dieIndex + 1} 颗 · ${die['value']}',
                      'Die ${dieIndex + 1} · ${die['value']}',
                    ),
                  ),
                  selected: selected.contains((partIndex, dieIndex)),
                  onSelected: die['rerolled'] == true
                      ? null
                      : (value) {
                          if (value) {
                            selected.add((partIndex, dieIndex));
                          } else {
                            selected.remove((partIndex, dieIndex));
                          }
                          refresh();
                        },
                ),
            ],
          ),
        ],
        settlementCheck(
          l(
            '所选是这次法术的原始治疗骰，治疗尚未应用',
            'These are the original dice for this spell. The healing has not been applied',
          ),
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      selection: () =>
          confirmed && selected.isNotEmpty && selected.length <= 100
          ? {
              'spellHealingDice': true,
              'stillResolving': true,
              'dice': [
                for (final (part, die) in selected) {'part': part, 'die': die},
              ],
            }
          : null,
    );
    if (context.mounted && result != null)
      await command('empower-preset-healing', {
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
