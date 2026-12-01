import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'native_dice_overlay.dart';
import 'theme.dart';

const _pointCosts = {8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9};
const _standardScores = {
  'str': 15,
  'dex': 14,
  'con': 13,
  'int': 12,
  'wis': 10,
  'cha': 8,
};

List<dynamic> _selectedDice(Json state) {
  final sets = jsonList(state['sets']);
  final selected = integer(state['selected'], -1);
  return selected >= 0 && selected < sets.length
      ? jsonList(sets[selected])
      : const [];
}

Json diceAbilityScores(Json state) {
  final values = _selectedDice(state);
  final assignments = jsonMap(state['assignments']);
  return {
    for (final id in abilities.keys)
      id: switch (assignments[id]) {
        final int index when index >= 0 && index < values.length => integer(
          values[index],
          8,
        ),
        _ => 8,
      },
  };
}

class NativeAbilityScores extends StatelessWidget {
  const NativeAbilityScores({
    super.key,
    required this.mode,
    required this.scores,
    required this.dice,
    required this.onMode,
    required this.onScores,
    required this.onDice,
  });

  final String mode;
  final Json scores;
  final Json? dice;
  final ValueChanged<String> onMode;
  final ValueChanged<Json> onScores, onDice;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 10,
        children: [
          PanelTitle(Icons.tune, l('属性分配', 'Ability scores')),
          Wrap(
            spacing: 7,
            runSpacing: 6,
            children: [
              for (final (id, title) in [
                ('pointbuy', l('购点法', 'Point buy')),
                ('dice', l('掷骰法', 'Roll dice')),
                ('manual', l('自由输入', 'Manual entry')),
              ])
                ChoiceChip(
                  label: Text(title),
                  selected: mode == id,
                  onSelected: (_) => onMode(id),
                ),
            ],
          ),
          switch (mode) {
            'dice' => _dice(context),
            'manual' => _manual(context),
            _ => _pointBuy(context),
          },
        ],
      ),
    );
  }

  Widget _pointBuy(BuildContext context) {
    final l = context.l;
    final spent = abilities.keys.fold(
      0,
      (sum, key) => sum + (_pointCosts[scores[key]] ?? 0),
    );
    final remaining = 27 - spent;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 6,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Tag(
              remaining < 0
                  ? l('超出 ${-remaining} 点', '${-remaining} points over budget')
                  : l('已用 $spent/27 点', '$spent/27 points spent'),
              color: remaining < 0
                  ? danger
                  : remaining == 0
                  ? success
                  : brass,
            ),
            if (remaining > 0)
              note(l('剩余 $remaining 点', '$remaining points remaining')),
            actionButton(
              l('标准数组', 'Standard array'),
              () => onScores({..._standardScores}),
            ),
          ],
        ),
        for (final id in abilities.keys)
          Builder(
            builder: (context) {
              final value = integer(scores[id], 8);
              final cost = _pointCosts[value];
              final name = abilityName(id, context.language);
              return _AbilityLine(
                id: id,
                trailing: [
                  IconButton(
                    tooltip: l('减少$name', 'Decrease $name'),
                    onPressed: value <= 8
                        ? null
                        : () => onScores({...scores, id: value - 1}),
                    icon: const Icon(Icons.remove),
                  ),
                  Tag('$value'),
                  IconButton(
                    tooltip: l('增加$name', 'Increase $name'),
                    onPressed: value >= 15
                        ? null
                        : () => onScores({...scores, id: value + 1}),
                    icon: const Icon(Icons.add),
                  ),
                  Tag(signed(abilityModifier(value))),
                  if (cost == null)
                    Tag(l('范围 8–15', 'Range 8–15'), color: danger)
                  else
                    Tag(l('花费 $cost 点', '$cost points')),
                ],
              );
            },
          ),
        const Divider(height: 8),
        note(l('购点费用参考', 'Point buy costs')),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            for (final entry in _pointCosts.entries)
              Tag('${entry.key} → ${entry.value}'),
          ],
        ),
      ],
    );
  }

  Widget _manual(BuildContext context) {
    final l = context.l;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        note(
          l(
            '自由输入属性值，范围 1–30。适用于 DM 自定义或特殊规则。',
            'Enter a score from 1 to 30 for DM-defined characters or special rules.',
          ),
        ),
        for (final id in abilities.keys)
          _AbilityLine(
            id: id,
            trailing: [
              SizedBox(
                width: 98,
                child: TextFormField(
                  key: ValueKey('wizard-manual-score-$id'),
                  initialValue: '${scores[id] ?? 8}',
                  decoration: InputDecoration(
                    labelText: abilityName(id, context.language),
                  ),
                  keyboardType: TextInputType.number,
                  inputFormatters: [
                    FilteringTextInputFormatter.digitsOnly,
                    LengthLimitingTextInputFormatter(2),
                  ],
                  onChanged: (text) {
                    final value = int.tryParse(text);
                    onScores({...scores, id: value ?? 0});
                  },
                  autovalidateMode: AutovalidateMode.onUserInteraction,
                  validator: (text) {
                    final value = int.tryParse(text ?? '');
                    return value != null && value >= 1 && value <= 30
                        ? null
                        : l('填写 1–30', 'Enter 1–30');
                  },
                ),
              ),
              Tag(signed(abilityModifier(integer(scores[id], 8)))),
            ],
          ),
      ],
    );
  }

  Widget _dice(BuildContext context) {
    final l = context.l;
    final state = dice ?? {};
    final sets = jsonList(state['sets']).map(jsonList).toList();
    final selected = integer(state['selected'], -1);
    final assignments = jsonMap(state['assignments']);
    final values = _selectedDice(state);
    final owners = {
      for (final entry in assignments.entries) entry.value: entry.key,
    };
    void assign(String id, int? index) {
      final next = {...assignments};
      if (index == null) {
        next.remove(id);
      } else {
        next[id] = index;
      }
      onDice({...state, 'assignments': next});
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 9,
      children: [
        heading(
          l('掷骰法（4d6 去最低）', 'Roll 4d6, drop the lowest'),
          subtitle: l(
            '生成五组数值，选一组分配给六项属性。',
            'Roll five sets, then assign one set to the six abilities.',
          ),
          trailing: actionButton(
            sets.isEmpty ? l('掷骰', 'Roll dice') : l('重新掷骰', 'Reroll'),
            () {
              final random = Random.secure();
              final dice = <int>[];
              onDice({
                'sets': List.generate(
                  5,
                  (_) => List.generate(6, (_) {
                    final rolls = List.generate(
                      4,
                      (_) => random.nextInt(6) + 1,
                    );
                    dice.addAll(rolls);
                    rolls.sort();
                    return rolls.skip(1).fold(0, (sum, roll) => sum + roll);
                  }),
                ),
                'selected': -1,
                'assignments': <String, int>{},
              });
              showNativeDice(context, 6, dice);
            },
            primary: true,
          ),
        ),
        if (sets.isEmpty)
          note(
            dice == null
                ? l(
                    '这份存档已保存属性值。重新掷骰可生成新的五组数值。',
                    'This save already has ability scores. Roll again to create five new sets.',
                  )
                : l('点击掷骰生成五组属性值。', 'Roll dice to generate five sets.'),
          )
        else ...[
          note(l('选择一组数值', 'Choose a set')),
          Wrap(
            spacing: 8,
            runSpacing: 7,
            children: [
              for (final (index, set) in sets.indexed)
                ChoiceChip(
                  key: ValueKey('wizard-dice-set-$index'),
                  selected: index == selected,
                  onSelected: (_) {
                    if (index != selected)
                      onDice({
                        ...state,
                        'selected': index,
                        'assignments': <String, int>{},
                      });
                  },
                  label: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(l('第 ${index + 1} 组', 'Set ${index + 1}')),
                      Text(set.join(' · ')),
                      Text(
                        l(
                          '总 ${set.fold(0, (int total, value) => total + integer(value))} · 修 ${signed(set.fold(0, (int total, value) => total + abilityModifier(integer(value))))}',
                          'Total ${set.fold(0, (int total, value) => total + integer(value))} · Mods ${signed(set.fold(0, (int total, value) => total + abilityModifier(integer(value))))}',
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ],
        if (values.isNotEmpty) ...[
          const Divider(height: 8),
          Text(l('已选第 ${selected + 1} 组', 'Selected set ${selected + 1}')),
          Wrap(
            spacing: 6,
            runSpacing: 5,
            children: [
              for (final (index, value) in values.indexed)
                Tag(
                  owners.containsKey(index)
                      ? '$value · ${owners[index]!.toUpperCase()}'
                      : '$value',
                  color: owners.containsKey(index) ? muted : brass,
                ),
            ],
          ),
          for (final id in abilities.keys)
            _AbilityLine(
              id: id,
              trailing: [
                SizedBox(
                  key: ValueKey('wizard-dice-assignment-$id'),
                  width: 148,
                  child: selector<int>(
                    abilityName(id, context.language),
                    assignments[id] as int?,
                    {
                      for (final (index, value) in values.indexed)
                        if (!owners.containsKey(index) || owners[index] == id)
                          index:
                              '$value (${signed(abilityModifier(integer(value)))})',
                    },
                    (index) => assign(id, index),
                  ),
                ),
                if (assignments[id] != null)
                  IconButton(
                    tooltip: l(
                      '清除${abilityName(id, context.language)}',
                      'Clear ${abilityName(id, context.language)}',
                    ),
                    onPressed: () => assign(id, null),
                    icon: const Icon(Icons.close),
                  ),
              ],
            ),
          Tag(
            l(
              '已分配 ${assignments.length}/6',
              '${assignments.length}/6 assigned',
            ),
            color: assignments.length == 6 ? success : brass,
          ),
        ],
      ],
    );
  }
}

class NativeRacialBonuses extends StatelessWidget {
  const NativeRacialBonuses({
    super.key,
    required this.race,
    required this.mode,
    required this.canCustomize,
    required this.scoresAreFinal,
    required this.scores,
    required this.amounts,
    required this.defaults,
    required this.custom,
    required this.onMode,
    required this.onCustom,
  });

  final Json race, scores;
  final String mode;
  final bool canCustomize, scoresAreFinal;
  final List<int> amounts;
  final List<Json> defaults, custom;
  final void Function(String, List<Json>) onMode;
  final ValueChanged<List<Json>> onCustom;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final language = context.language;
    final tasha = mode == 'tasha';
    final fromSource = race['is_customizable'] == 1;
    final remaining = [...custom];
    final assignments = [
      for (final amount in amounts) _takeBonus(remaining, amount),
    ];
    final bonuses = <Object?, int>{};
    if (!scoresAreFinal) {
      for (final row in tasha ? custom : defaults) {
        bonuses.update(
          row['ability'],
          (old) => old + integer(row['bonus']),
          ifAbsent: () => integer(row['bonus']),
        );
      }
    }
    final raceName = ruleName(race, language: language);
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 10,
        children: [
          PanelTitle(Icons.spa_outlined, l('种族加值', 'Racial bonuses')),
          if (scoresAreFinal)
            note(
              l(
                '这份存档的属性已包含加值。',
                'The saved scores already include their bonuses.',
              ),
            )
          else ...[
            Wrap(
              spacing: 7,
              runSpacing: 6,
              children: [
                if (!fromSource)
                  ChoiceChip(
                    label: Text(l('$raceName 默认加值', '$raceName default')),
                    selected: !tasha,
                    onSelected: (_) {
                      if (tasha) onMode('default', custom);
                    },
                  ),
                if (canCustomize || fromSource)
                  ChoiceChip(
                    label: Text(
                      fromSource
                          ? l('来源规则自定义分配', 'Allocate source bonuses')
                          : l('自定义分配（塔莎规则）', 'Customize with Tasha’s rules'),
                    ),
                    selected: tasha,
                    onSelected: (_) {
                      if (!tasha) onMode('tasha', defaults);
                    },
                  ),
              ],
            ),
            if (tasha) ...[
              note(
                l(
                  '每笔加值必须分配给不同属性，加值后不能超过 20。',
                  'Assign each bonus to a different ability. Scores cannot exceed 20 after bonuses.',
                ),
              ),
              if (amounts.isNotEmpty)
                Wrap(
                  spacing: 6,
                  runSpacing: 5,
                  children: [
                    Tag(
                      l(
                        '原始加值 ${amounts.map(signed).join(' / ')}',
                        'Original bonuses ${amounts.map(signed).join(' / ')}',
                      ),
                    ),
                    Tag(
                      '${assignments.whereType<String>().length}/${amounts.length}',
                    ),
                  ],
                ),
              for (final (i, amount) in amounts.indexed)
                Builder(
                  builder: (context) {
                    final selected = assignments[i];
                    final used = [
                      for (final (index, key) in assignments.indexed)
                        if (index != i) key,
                    ];
                    return selector<String>(
                      l(
                        '种族加值 ${signed(amount)} 的目标属性',
                        'Target ability for racial bonus ${signed(amount)}',
                      ),
                      selected ?? '',
                      {
                        '': l('请选择属性', 'Choose an ability'),
                        for (final id in abilities.keys)
                          id: '${abilityName(id, language)} · ${id.toUpperCase()}',
                      },
                      (value) {
                        final next = [...assignments]
                          ..[i] = value == '' ? null : value;
                        onCustom([
                          for (final (index, key) in next.indexed)
                            if (key != null)
                              {'ability': key, 'bonus': amounts[index]},
                        ]);
                      },
                      disabled: {
                        for (final id in abilities.keys)
                          if (used.contains(id) ||
                              integer(scores[id], 8) + amount > 20)
                            id,
                      },
                    );
                  },
                ),
            ] else if (defaults.isEmpty)
              note(
                l('该种族无固定属性加值', 'This ancestry has no fixed ability bonuses.'),
              )
            else
              Wrap(
                spacing: 6,
                runSpacing: 5,
                children: [
                  for (final row in defaults)
                    Tag(
                      '${abilityName('${row['ability']}', language)} ${signed(integer(row['bonus']))}',
                    ),
                ],
              ),
          ],
          const Divider(height: 8),
          Text(l('属性总览', 'Ability overview')),
          Table(
            columnWidths: const {0: FlexColumnWidth(1.45)},
            defaultVerticalAlignment: TableCellVerticalAlignment.middle,
            children: [
              TableRow(
                children: [
                  for (final label in [
                    l('属性', 'Ability'),
                    l('基础值', 'Base'),
                    l('种族加值', 'Bonus'),
                    l('最终值', 'Total'),
                    l('修正', 'Modifier'),
                  ])
                    _cell(label, color: muted),
                ],
              ),
              for (final id in abilities.keys)
                TableRow(
                  children: [
                    _cell(abilityName(id, language)),
                    _cell('${integer(scores[id], 8)}'),
                    _cell(
                      bonuses[id] == null ? '—' : signed(bonuses[id]!),
                      color: success,
                    ),
                    _cell(
                      '${integer(scores[id], 8) + (bonuses[id] ?? 0)}',
                      color: gold,
                    ),
                    _cell(
                      signed(
                        abilityModifier(
                          integer(scores[id], 8) + (bonuses[id] ?? 0),
                        ),
                      ),
                    ),
                  ],
                ),
            ],
          ),
        ],
      ),
    );
  }

  String? _takeBonus(List<Json> rows, int amount) {
    final index = rows.indexWhere((row) => row['bonus'] == amount);
    return index < 0 ? null : rows.removeAt(index)['ability'] as String?;
  }

  Widget _cell(String text, {Color color = ink}) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 5, horizontal: 4),
    child: V4Text(text, color: color),
  );
}

class _AbilityLine extends StatelessWidget {
  const _AbilityLine({required this.id, required this.trailing});
  final String id;
  final List<Widget> trailing;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      border: Border.all(color: context.v4Color(frame)),
      borderRadius: BorderRadius.circular(8),
    ),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
      child: Wrap(
        spacing: 8,
        runSpacing: 6,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          SizedBox(
            width: 116,
            child: Text(
              '${abilityName(id, context.language)} · ${id.toUpperCase()}',
            ),
          ),
          ...trailing,
        ],
      ),
    ),
  );
}
