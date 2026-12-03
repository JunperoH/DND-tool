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
            for (final entry in _damageByType().entries)
              note(
                l(
                  "${damageName(entry.key, language)} · ${entry.value} × 2 = ${entry.value * 2} 点减免前伤害",
                  "${damageName(entry.key, language)} · ${entry.value} × 2 = ${entry.value * 2} damage before reductions",
                ),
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
          ],
        ],
      ],
    );
  }

  Map<String, int> _damageByType() {
    final totals = <String, int>{};
    for (final part in records(damage['parts'])) {
      final type = '${part['type']}';
      final amount = integer(part['total']);
      totals.update(type, (total) => total + amount, ifAbsent: () => amount);
    }
    return totals;
  }
}
