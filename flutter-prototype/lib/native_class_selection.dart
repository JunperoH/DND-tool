import 'dart:math';

import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'native_dice_overlay.dart';
import 'theme.dart';

class NativeClassCard extends StatelessWidget {
  const NativeClassCard({
    super.key,
    required this.rule,
    required this.spellcasting,
    required this.level,
    required this.maxLevel,
    required this.skillNames,
    required this.source,
    required this.onToggle,
    required this.onLevel,
  });

  final Json rule, spellcasting;
  final int? level;
  final int maxLevel;
  final Map<Object?, Json> skillNames;
  final String? source;
  final VoidCallback? onToggle;
  final ValueChanged<int?> onLevel;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final language = context.language;
    final selected = level != null;
    final name = ruleName(rule, language: language);
    final type = spellcasting['type'] ?? rule['spellcasting_type'];
    final casting = switch (type) {
      'full' => l('完整施法者', 'Full caster'),
      'half' => l('半施法者', 'Half caster'),
      'artificer' => l('奇械师施法（向上取半）', 'Artificer casting (rounded up)'),
      'tertiary' => l('三分之一施法者', 'One-third caster'),
      'pact' => l('契约魔法', 'Pact Magic'),
      _ => l('无施法', 'No spellcasting'),
    };
    final cantrips = integer(spellcasting['cantrips']);
    final slot = integer(spellcasting['highestSlot']);
    final skills = jsonList(rule['skill_options_json']);
    final skillCount = integer(rule['skill_count']);
    return V4Panel(
      padding: EdgeInsets.zero,
      borderColor: selected ? brass : hairline,
      child: Material(
        type: MaterialType.transparency,
        child: Semantics(
          button: true,
          selected: selected,
          child: InkWell(
            onTap: onToggle,
            borderRadius: BorderRadius.circular(10),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 8,
                children: [
                  heading(
                    name,
                    subtitle: language.isEnglish
                        ? null
                        : rule['name_en'] as String?,
                    trailing: selected
                        ? Tag(l('已选', 'Selected'), color: success)
                        : null,
                  ),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      Tag('d${rule['hit_die']}'),
                      if (source != null) Tag(source!),
                      Tag(casting),
                    ],
                  ),
                  if (selected && spellcasting.isNotEmpty)
                    note(
                      [
                        if (cantrips > 0)
                          l('戏法 $cantrips', '$cantrips cantrips'),
                        if (slot > 0)
                          l(
                            '最高环位 ${circle(slot, language: language)}',
                            'Highest slot ${circle(slot, language: language)}',
                          )
                        else
                          l('无法术位', 'No spell slots'),
                      ].join(' · '),
                    ),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Text(l('豁免熟练', 'Saving throws')),
                      for (final id in jsonList(
                        rule['saving_throws_json'],
                      ).whereType<String>())
                        Tag(abilityName(id, language)),
                    ],
                  ),
                  note(
                    '${l('可选技能', 'Skill choices')} ($skillCount) · ${skills.isEmpty ? '—' : skills.map((id) => ruleName(skillNames[id] ?? {'id': id}, language: language)).join(l('、', ', '))}',
                  ),
                  if (selected) ...[
                    const Divider(height: 8),
                    selector<int>(l('职业等级', 'Class level'), level, {
                      for (var n = 1; n <= maxLevel; n++) n: 'Lv.$n',
                    }, onLevel),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

String _hitPointMethod(Json row, int index, int roll) {
  final methods = jsonList(row['hitPointMethods']);
  final method = index < methods.length ? methods[index] : null;
  if (method == 'roll' || method == 'manual') return method as String;
  return roll > 0 ? 'manual' : 'fixed';
}

class NativeHitPointEditor extends StatelessWidget {
  const NativeHitPointEditor({
    super.key,
    required this.classes,
    required this.rules,
    required this.onUpdate,
  });

  final List<Json> classes;
  final Map<Object?, Json> rules;
  final void Function(int index, Json draft) onUpdate;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 8,
        children: [
          heading(
            l('升级生命值', 'Hit points per level'),
            subtitle: l(
              '选择固定值或掷生命骰。系统另加每级体质修正，每级至少增加 1 HP。角色首级取最大值。',
              'Choose a fixed value or roll a Hit Die. Constitution is added per level, with a minimum gain of 1 HP. The first character level uses the maximum die value.',
            ),
          ),
          for (final (index, row) in classes.indexed)
            if (rules[row['classId']] case final Json rule)
              ExpansionTile(
                key: ValueKey('wizard-hp-${row['classId']}'),
                title: Text(
                  '${ruleName(rule, language: context.language)} · d${rule['hit_die']} · ${l('${row['level']} 级', '${row['level']} levels')}',
                ),
                initiallyExpanded: true,
                children: [
                  for (var n = 1; n <= integer(row['level']); n++)
                    _level(context, index, row, n, integer(rule['hit_die'])),
                ],
              ),
        ],
      ),
    );
  }

  Widget _level(BuildContext context, int index, Json row, int level, int die) {
    final l = context.l;
    final title = l('$level 级', 'Level $level');
    if (index == 0 && level == 1) {
      return ListTile(
        title: Text(title),
        subtitle: Text(l('首级最大值 · $die', 'First level maximum · $die')),
      );
    }
    final rolls = jsonList(row['hitDieRolls']);
    final selected = level <= rolls.length ? integer(rolls[level - 1]) : 0;
    final method = _hitPointMethod(row, level - 1, selected);
    final fixed = method == 'fixed';
    final rolled = selected >= 1 && selected <= die;
    final fixedValue = die ~/ 2 + 1;
    return Padding(
      key: ValueKey('wizard-hp-level-${row['classId']}-$level'),
      padding: const EdgeInsets.symmetric(vertical: 7, horizontal: 16),
      child: Wrap(
        spacing: 9,
        runSpacing: 6,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          SizedBox(width: 67, child: Text(title)),
          SizedBox(
            width: 180,
            child: selector<String>(
              l('生命值方式', 'HP method'),
              fixed ? 'fixed' : 'roll',
              {
                'fixed': l('固定值 $fixedValue', 'Fixed $fixedValue'),
                'roll': l('自动掷骰', 'Roll dice'),
              },
              (value) {
                if (value != null)
                  _update(
                    index,
                    row,
                    level,
                    value,
                    value == 'fixed' ? 0 : selected,
                  );
              },
            ),
          ),
          if (!fixed) ...[
            actionButton(
              rolled
                  ? l('重掷 d$die', 'Reroll d$die')
                  : l('掷 d$die', 'Roll d$die'),
              () {
                final result = Random.secure().nextInt(die) + 1;
                _update(index, row, level, 'roll', result);
                showNativeDice(context, die, [result]);
              },
            ),
            Semantics(
              liveRegion: true,
              child: note(
                rolled ? 'd$die = $selected' : l('尚未掷骰', 'Not rolled'),
              ),
            ),
          ],
        ],
      ),
    );
  }

  void _update(int index, Json row, int level, String method, int value) {
    final rolls = jsonList(row['hitDieRolls']);
    final methods = jsonList(row['hitPointMethods']);
    final length = max(level, max(rolls.length, methods.length));
    final results = List.generate(
      length,
      (i) => i < rolls.length ? integer(rolls[i]) : 0,
    );
    final nextMethods = List.generate(
      length,
      (i) => _hitPointMethod(row, i, results[i]),
    );
    results[level - 1] = value;
    nextMethods[level - 1] = method;
    onUpdate(index, {
      ...row,
      'hitDieRolls': results,
      'hitPointMethods': nextMethods,
    });
  }
}
