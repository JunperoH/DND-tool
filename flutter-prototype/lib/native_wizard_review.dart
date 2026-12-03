import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeWizardReview extends StatelessWidget {
  const NativeWizardReview({
    super.key,
    required this.draft,
    required this.options,
    required this.catalogue,
    required this.level,
    required this.featIds,
    required this.problems,
    required this.loading,
    required this.onCharacterNameChanged,
    required this.onPlayerNameChanged,
    required this.onOpenStep,
    required this.onRetry,
  });

  final Json draft, options, catalogue;
  final int level;
  final Set<String> featIds;
  final List<({int step, String label, String message})> problems;
  final bool loading;
  final ValueChanged<String> onCharacterNameChanged, onPlayerNameChanged;
  final ValueChanged<int> onOpenStep;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    String l(String zh, String en) => context.l(zh, en);
    String name(Json row) => ruleName(row, language: context.language);
    String label(String table, Object? id) => name(
      records(
        catalogue[table],
      ).firstWhere((row) => row['id'] == id, orElse: () => {'id': id}),
    );

    final review = jsonMap(options['review']);
    final computed = jsonMap(review['computed']);
    final race = jsonMap(options['race']);
    final subrace = records(race['subraces']).firstWhere(
      (row) => row['id'] == draft['subraceId'],
      orElse: () => {'id': draft['subraceId']},
    );
    final classes = records(draft['classes']);
    final background = draft['backgroundId'] == 'custom'
        ? jsonMap(draft['customBackground'])['name'] as String?
        : label('backgrounds', draft['backgroundId']);
    final baseScores = jsonMap(draft['baseAbilityScores']);
    final finalScores = jsonMap(
      computed['abilityScores'] ??
          jsonMap(options['featPrerequisites'])['scores'],
    );
    final modifiers = jsonMap(computed['abilityModifiers']);
    final inventory = records(draft['inventory']);
    final equipmentCount = integer(review['equipmentCount'], inventory.length);
    final equipmentQuantity = integer(
      review['equipmentQuantity'],
      inventory.fold(0, (sum, row) => sum + integer(row['quantity'])),
    );
    final currency = jsonMap(review['currency']);
    final featurePicks = jsonMap(
      draft['featureChoices'],
    ).values.expand(records);
    final companions = featurePicks
        .where((row) => row['optionType'] == 'companion')
        .map(name);
    final spellCount = integer(
      review['spellCount'],
      {
        ...jsonList(draft['selectedSpells']),
        for (final row in featurePicks)
          if (row['optionType'] == 'spell') row['id'],
      }.length,
    );
    List<String> proficiencies(String key, String table, [String? fallback]) =>
        (computed[key] == null && fallback != null
                ? records(options[fallback]).map((row) => row['id'])
                : jsonList(computed[key]))
            .map((id) => label(table, id))
            .toList();

    final summary = [
      _section(
        l('种族', 'Ancestry'),
        note(
          [
            if (race.isEmpty) label('races', draft['raceId']) else name(race),
            if ('${draft['subraceId'] ?? ''}'.isNotEmpty) name(subrace),
          ].join(' · '),
          color: ink,
        ),
      ),
      _section(
        l('职业', 'Classes'),
        _tags([
          for (final row in classes)
            "${label('classes', row['classId'])} Lv.${row['level']}",
          if (classes.isNotEmpty) l('总等级 $level', 'Total level $level'),
        ], l('未选择职业', 'No classes selected')),
      ),
      _section(l('背景', 'Background'), note(background ?? '—', color: ink)),
      const Divider(),
      _section(
        l('属性值', 'Ability scores'),
        _grid(
          columns: 2,
          tileWidth: 204,
          children: [
            for (final key in abilities.keys)
              Wrap(
                spacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  note(abilityName(key, context.language)),
                  if (finalScores[key] case final num score) ...[
                    Text('$score', key: ValueKey('review-ability-$key')),
                    if (baseScores[key] case final num base when base != score)
                      note(
                        '($base${signed(score.toInt() - base.toInt())})',
                        color: brass,
                      ),
                    note(
                      '(${signed(integer(modifiers[key], abilityModifier(score.toInt())))})',
                    ),
                  ] else
                    Text('${baseScores[key] ?? '—'}'),
                ],
              ),
          ],
        ),
      ),
      const Divider(),
      _section(
        l('自动战斗数据', 'Automatic combat calculations'),
        _combat(context, computed, jsonMap(review['problem'])),
      ),
      _section(
        l('技能熟练', 'Skill proficiencies'),
        _tags(
          proficiencies('skillProficiencies', 'skills', 'proficientSkills'),
          l('未选择技能', 'No skills selected'),
        ),
      ),
      _section(
        l('语言', 'Languages'),
        _tags(
          proficiencies('languages', 'languages'),
          l('无语言记录', 'No languages recorded'),
        ),
      ),
      _section(
        l('工具熟练', 'Tool proficiencies'),
        _tags(
          proficiencies('toolProficiencies', 'tools', 'proficientTools'),
          l('无工具熟练', 'No tool proficiencies'),
        ),
      ),
      if (companions.isNotEmpty)
        _section(l('伙伴', 'Companions'), _tags(companions, '')),
      _section(
        l('专长', 'Feats'),
        _tags(
          featIds.map((id) => label('feats', id)),
          l('未选择专长', 'No feats selected'),
        ),
      ),
      _section(
        l('法术', 'Spells'),
        note(
          spellCount == 0
              ? l('无法术', 'No spells')
              : l('已选择 $spellCount 个法术', '$spellCount spells selected'),
          color: ink,
        ),
      ),
      _section(
        l('装备', 'Equipment'),
        note(
          equipmentCount == 0
              ? l('无装备', 'No equipment')
              : equipmentQuantity != equipmentCount
              ? l(
                  '$equipmentCount 项装备，共 $equipmentQuantity 件',
                  '$equipmentCount equipment entries, $equipmentQuantity items',
                )
              : l('$equipmentCount 项装备', '$equipmentCount equipment entries'),
          color: ink,
        ),
      ),
      _section(
        l('货币', 'Currency'),
        _tags([
          '${currency['gold'] ?? draft['gold'] ?? 0} gp',
          '${currency['silver'] ?? draft['silver'] ?? 0} sp',
          '${currency['copper'] ?? draft['copper'] ?? 0} cp',
        ], ''),
      ),
    ];

    return V4Panel(
      child: Column(
        spacing: 12,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          heading(l('确认角色', 'Review character'), subtitle: 'Lv.$level'),
          _grid(
            columns: 2,
            tileWidth: 255,
            children: [
              TextFormField(
                initialValue: '${draft['characterName'] ?? ''}',
                maxLength: 200,
                decoration: InputDecoration(
                  labelText: l('角色姓名', 'Character name'),
                ),
                onChanged: onCharacterNameChanged,
              ),
              TextFormField(
                initialValue: '${draft['playerName'] ?? ''}',
                maxLength: 200,
                decoration: InputDecoration(
                  labelText: l('玩家姓名', 'Player name'),
                ),
                onChanged: onPlayerNameChanged,
              ),
            ],
          ),
          const Divider(),
          SizedBox(
            height: 420,
            child: SingleChildScrollView(
              key: const ValueKey('wizard-review-summary'),
              primary: false,
              padding: const EdgeInsets.only(right: 12),
              child: Column(
                spacing: 15,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: summary,
              ),
            ),
          ),
          if (problems.isNotEmpty)
            V4Panel(
              borderColor: brass,
              child: Column(
                spacing: 5,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  heading(l('保存前需要完成', 'Before saving')),
                  for (final problem in problems)
                    TextButton(
                      key: ValueKey('wizard-review-step-${problem.step}'),
                      onPressed: loading
                          ? null
                          : () => onOpenStep(problem.step),
                      style: TextButton.styleFrom(
                        alignment: Alignment.centerLeft,
                      ),
                      child: Text('${problem.label} · ${problem.message}'),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _combat(BuildContext context, Json computed, Json problem) {
    String l(String zh, String en) => context.l(zh, en);
    if (loading)
      return note(
        l(
          '正在根据属性、熟练项和装备计算…',
          'Calculating from abilities, proficiencies and equipment…',
        ),
      );
    if (problem.isNotEmpty)
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(l('${problem['zh']}', '${problem['en']}'), color: danger),
          TextButton(
            onPressed: onRetry,
            child: Text(l('重新计算', 'Retry calculation')),
          ),
        ],
      );
    if (computed.isEmpty)
      return note(
        l(
          '完成规则选择后会在这里显示自动计算结果。',
          'Combat calculations appear when enough build information is available.',
        ),
      );

    final stats = [
      ('maxHp', l('生命上限 HP', 'Maximum HP'), '${computed['maxHp']}'),
      ('armorClass', l('护甲等级 AC', 'Armor Class'), '${computed['armorClass']}'),
      (
        'initiative',
        l('先攻', 'Initiative'),
        signed(integer(computed['initiative'])),
      ),
      (
        'proficiencyBonus',
        l('熟练加值', 'Proficiency bonus'),
        signed(integer(computed['proficiencyBonus'])),
      ),
      ('speed', l('速度', 'Speed'), '${computed['speed']} ft'),
    ];
    final attacks = records(computed['weaponAttacks']);
    return Column(
      spacing: 8,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _grid(
          columns: 5,
          tileWidth: 122,
          children: [
            for (final (key, label, value) in stats)
              V4Panel(
                padding: const EdgeInsets.all(9),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    note(label),
                    Text(
                      value,
                      key: ValueKey('review-combat-$key'),
                      style: const TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
        if (attacks.isEmpty)
          note(
            l(
              '当前装备中没有可计算的武器。',
              'No weapons in this loadout have a calculated attack.',
            ),
          )
        else
          _grid(
            columns: 2,
            tileWidth: 264,
            children: [for (final weapon in attacks) _weapon(context, weapon)],
          ),
      ],
    );
  }

  Widget _weapon(BuildContext context, Json weapon) {
    String l(String zh, String en) => context.l(zh, en);
    final attack = signed(integer(weapon['attackBonus']));
    final damageBonus = integer(weapon['damageBonus']);
    final damage =
        '${weapon['damageDice']}${damageBonus == 0 ? '' : ' ${signed(damageBonus)}'} ${damageName(weapon['damageType'], context.language)}'
            .trim();
    return V4Panel(
      key: ValueKey('review-weapon-${weapon['equipmentId']}'),
      padding: const EdgeInsets.all(10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 3,
        children: [
          Wrap(
            spacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                ruleName(weapon, language: context.language),
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
              if (weapon['isEquipped'] == true) Tag(l('已装备', 'Equipped')),
            ],
          ),
          note(
            l(
              '命中 d20 $attack · 伤害 $damage',
              'Attack d20 $attack · Damage $damage',
            ),
            color: ink,
          ),
          note(
            "${abilityName('${weapon['ability']}', context.language)} · ${weapon['proficient'] == true ? l('拥有熟练', 'Proficient') : l('未熟练', 'Not proficient')}",
          ),
        ],
      ),
    );
  }

  Widget _section(String label, Widget body) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 6,
    children: [
      V4Text(
        label,
        color: brass,
        style: const TextStyle(fontWeight: FontWeight.w700),
      ),
      body,
    ],
  );

  Widget _tags(Iterable<String> values, String empty) => values.isEmpty
      ? note(empty)
      : Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [for (final value in values) Tag(value)],
        );

  Widget _grid({
    required int columns,
    required double tileWidth,
    required List<Widget> children,
  }) => LayoutBuilder(
    builder: (context, constraints) {
      const gap = 8.0;
      final count = ((constraints.maxWidth + gap) / (tileWidth + gap))
          .floor()
          .clamp(1, columns);
      final width = (constraints.maxWidth - gap * (count - 1)) / count;
      return Wrap(
        spacing: gap,
        runSpacing: gap,
        children: [
          for (final child in children) SizedBox(width: width, child: child),
        ],
      );
    },
  );
}
