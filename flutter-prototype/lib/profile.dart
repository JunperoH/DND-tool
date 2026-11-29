import 'dart:convert';

import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'theme.dart';

class Profile extends StatelessWidget {
  const Profile({
    super.key,
    required this.character,
    required this.catalog,
    this.onRollSkill,
    this.portraitControls,
  });
  final Character character;
  final RulesCatalog catalog;
  final ValueChanged<String>? onRollSkill;
  final Widget? portraitControls;

  Widget scoreCard(BuildContext context, MapEntry<String, String> ability) =>
      OutlinedButton(
        onPressed: () => _showAbility(context, ability),
        style: OutlinedButton.styleFrom(
          padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 10),
        ),
        child: Column(
          children: [
            V4Text(abilityName(ability.key, context.language), color: muted),
            const SizedBox(height: 4),
            V4Text(
              '${character.score(ability.key)}',
              color: ink,
              style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800),
            ),
            Text(signed(character.modifier(ability.key))),
          ],
        ),
      );

  void _showAbility(BuildContext context, MapEntry<String, String> ability) {
    final language = context.language;
    final l = language.text;
    final key = ability.key;
    final base = character.base[key] as int?;
    var subtotal = base ?? 0;
    final changes = <Widget>[];
    for (final choice in character.levelChoices) {
      final amount = jsonMap(choice['ability_scores_json'])[key];
      if (amount is! int || amount == 0) continue;
      subtotal += amount;
      final className = catalog.label(
        'classes',
        choice['class_id'],
        language: language,
      );
      final level = choice['level'];
      changes.add(
        _line(
          l('$className Lv.$level 提升', '$className level $level increase'),
          signed(amount),
        ),
      );
    }
    final score = character.score(key);
    final original =
        (jsonMap(character.snapshot['abilityScores'])[key] ??
                character.storedScores[key] ??
                score)
            as int;
    showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('${abilityName(key, language)} · $score'),
        content: SizedBox(
          width: 315,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              _line(
                l('初始属性', 'Base score'),
                base == null ? l('存档未记录', 'Not recorded') : '$base',
              ),
              ...changes,
              if (base != null && subtotal != original)
                _line(
                  l('其他来源合计', 'Other sources'),
                  signed(original - subtotal),
                ),
              if (character.overrides.containsKey(key))
                _line(l('手动覆盖', 'Manual override'), '$score'),
              const Divider(),
              _line(
                l('属性调整值', 'Ability modifier'),
                signed(character.modifier(key)),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(l('关闭', 'Close')),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final language = context.language;
    String label(String category, Object? id) =>
        catalog.label(category, id, language: language);
    return TwoColumns(
      narrowRatio: 5,
      wideRatio: 3,
      left: Column(
        children: [
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                PanelTitle(Icons.grid_view_rounded, l('属性值', 'Ability scores')),
                const SizedBox(height: 13),
                LayoutBuilder(
                  builder: (context, constraints) {
                    final columns = constraints.maxWidth >= 550 ? 6 : 3;
                    return Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        for (final ability in abilities.entries)
                          SizedBox(
                            width:
                                (constraints.maxWidth - 8 * (columns - 1)) /
                                columns,
                            child: scoreCard(context, ability),
                          ),
                      ],
                    );
                  },
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                PanelTitle(
                  Icons.shield_outlined,
                  l('豁免熟练', 'Saving throw proficiencies'),
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 7,
                  runSpacing: 7,
                  children: [
                    for (final ability in abilities.entries)
                      if (character.saves.contains(ability.key))
                        Tag(
                          '${abilityName(ability.key, language)}  ${signed(character.modifier(ability.key) + character.proficiency)}',
                        ),
                    if (character.saves.isEmpty)
                      const V4Text('—', color: muted),
                  ],
                ),
                const Divider(),
                _skills(context),
              ],
            ),
          ),
        ],
      ),
      right: Column(
        children: [
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                PanelTitle(
                  Icons.person_outline,
                  l('角色资料', 'Character details'),
                ),
                const SizedBox(height: 12),
                if (portraitControls case final Widget controls) ...[
                  controls,
                  const SizedBox(height: 8),
                ],
                _line(
                  l('种族', 'Race'),
                  label('races', character.data['race_id']),
                ),
                _line(
                  l('背景', 'Background'),
                  label('backgrounds', character.data['background_id']),
                ),
                if (character.data['player_name'] case final String name
                    when name.isNotEmpty)
                  _line(l('玩家', 'Player'), name),
                for (final entry in character.classes)
                  _line(
                    label('classes', entry['class_id']),
                    'Lv.${entry['level']}',
                  ),
                if (character.classes.isEmpty)
                  _line(
                    l('职业', 'Class'),
                    label('classes', character.data['class_id']),
                  ),
                const Divider(),
                _line(l('护甲等级', 'Armor Class'), '${character.armor}'),
                _line(l('先攻', 'Initiative'), signed(character.initiative)),
                _line(
                  l('移动', 'Speed'),
                  l('${character.speed} 尺', '${character.speed} ft.'),
                ),
                _line(
                  l('熟练加值', 'Proficiency bonus'),
                  signed(character.proficiency),
                ),
              ],
            ),
          ),
          if (character.data['notes'] case final String notes
              when notes.trim().isNotEmpty) ...[
            const SizedBox(height: 14),
            V4Panel(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  PanelTitle(Icons.notes, l('笔记', 'Notes')),
                  const SizedBox(height: 11),
                  Text(notes),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _skills(BuildContext context) {
    final l = context.l;
    final bonuses = jsonMap(character.snapshot['skillBonuses']);
    final expertise = jsonList(character.snapshot['skillExpertise']);
    final half = jsonMap(character.snapshot['skillHalfProficiency']);
    final ids = <String>{
      ...bonuses.keys,
      ...character.skills.whereType<String>(),
    };
    final passive = {
      'perception': (l('被动察觉', 'Passive Perception'), 'wis'),
      'investigation': (l('被动调查', 'Passive Investigation'), 'int'),
      'insight': (l('被动洞悉', 'Passive Insight'), 'wis'),
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(
          Icons.auto_stories_outlined,
          l('技能与熟练', 'Skills and proficiencies'),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 7,
          runSpacing: 7,
          children: [
            for (final row in passive.entries)
              OutlinedButton(
                onPressed: onRollSkill == null
                    ? null
                    : () => onRollSkill!(row.key),
                child: Text(
                  '${row.value.$1} ${10 + (bonuses[row.key] as int? ?? character.modifier(row.value.$2))}',
                ),
              ),
          ],
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 7,
          runSpacing: 7,
          children: [
            for (final id in ids)
              _skill(
                context,
                id,
                bonuses[id] as int?,
                isExpert: expertise.contains(id),
                isHalf: half.containsKey(id),
                isProficient: character.skills.contains(id),
              ),
            if (ids.isEmpty) const V4Text('—', color: muted),
          ],
        ),
      ],
    );
  }

  Widget _skill(
    BuildContext context,
    String id,
    int? bonus, {
    required bool isExpert,
    required bool isHalf,
    required bool isProficient,
  }) {
    final l = context.l;
    final (glyph, color, proficiency) = isExpert
        ? ('◆', success, l('专精', 'Expertise'))
        : isProficient
        ? ('●', brass, l('熟练', 'Proficient'))
        : isHalf
        ? ('◐', arcane, l('半熟练', 'Half proficiency'))
        : ('○', muted, l('未熟练', 'Not proficient'));
    return Tooltip(
      message: proficiency,
      child: OutlinedButton(
        key: ValueKey('profile-skill-$id'),
        onPressed: onRollSkill == null ? null : () => onRollSkill!(id),
        child: Text.rich(
          TextSpan(
            children: [
              TextSpan(
                text: '$glyph ',
                style: TextStyle(color: context.v4Color(color)),
              ),
              TextSpan(
                text: catalog.label('skills', id, language: context.language),
              ),
              if (bonus != null) TextSpan(text: ' ${signed(bonus)}'),
            ],
          ),
        ),
      ),
    );
  }
}

Widget _line(String label, String value) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 5),
  child: Row(
    children: [
      Expanded(child: V4Text(label, color: muted)),
      Flexible(
        child: Text(
          value,
          textAlign: TextAlign.end,
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
      ),
    ],
  ),
);

class CharacterBanner extends StatelessWidget {
  const CharacterBanner({
    super.key,
    required this.character,
    required this.catalog,
  });
  final Character character;
  final RulesCatalog catalog;

  Widget portrait() {
    final url = character.data['portrait_data_url'];
    if (url is String && url.startsWith('data:image/')) {
      try {
        final bytes = base64Decode(url.substring(url.indexOf(',') + 1));
        return Image.memory(
          bytes,
          width: 66,
          height: 66,
          fit: BoxFit.cover,
          errorBuilder: (_, _, _) => initials(),
        );
      } on FormatException {
        return initials();
      }
    }
    return initials();
  }

  Widget initials() => Center(
    child: V4Text(
      String.fromCharCodes(character.name.runes.take(2)),
      color: gold,
      style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800),
    ),
  );

  @override
  Widget build(BuildContext context) => V4ArtworkPanel(
    padding: const EdgeInsets.symmetric(vertical: 22, horizontal: 22),
    child: Row(
      children: [
        Container(
          width: 66,
          height: 66,
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(
            color: panel,
            borderRadius: BorderRadius.circular(9),
            border: Border.all(color: frame),
          ),
          child: portrait(),
        ),
        const SizedBox(width: 15),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 10,
                runSpacing: 7,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text(
                    character.name,
                    style: const TextStyle(
                      fontSize: 30,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  Tag('Lv.${character.level}'),
                ],
              ),
              const SizedBox(height: 5),
              V4Text(
                [
                  catalog.label(
                    'races',
                    character.data['race_id'],
                    language: context.language,
                  ),
                  if (character.classes.isEmpty)
                    catalog.label(
                      'classes',
                      character.data['class_id'],
                      language: context.language,
                    ),
                  for (final row in character.classes)
                    '${catalog.label('classes', row['class_id'], language: context.language)} ${row['level']}',
                  if (character.data['background_id'] != null)
                    catalog.label(
                      'backgrounds',
                      character.data['background_id'],
                      language: context.language,
                    ),
                ].join(' · '),
                color: muted,
              ),
            ],
          ),
        ),
      ],
    ),
  );
}
