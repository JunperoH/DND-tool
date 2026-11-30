import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_skill_overview.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeWizardProficiencies extends StatelessWidget {
  const NativeWizardProficiencies({
    super.key,
    required this.options,
    required this.catalog,
    required this.choices,
    required this.onChange,
    this.busy = false,
  });
  final Json options;
  final Json catalog;
  final Json choices;
  final ValueChanged<Json> onChange;
  final bool busy;

  Set<String> _ids(String group) => records(
    choices[group],
  ).map((row) => row['id']).whereType<String>().toSet();

  String _source(Object? value, DesktopLanguage language) {
    final l = language.text;
    final segments = '$value'.split(':');
    if (segments.length < 2) return '$value';
    final id = segments[1];
    if (segments.first == 'replacement')
      return l('重复熟练替代', 'Duplicate proficiency replacement');
    if (segments.first == 'half') {
      return id == 'remarkable-athlete'
          ? l('杰出运动员', 'Remarkable Athlete')
          : l('万事通', 'Jack of All Trades');
    }
    if (segments.first == 'expertise') {
      final row = records(
        catalog['classes'],
      ).where((row) => row['id'] == id).firstOrNull;
      final name = ruleName(row ?? {'id': id}, language: language);
      final level = segments.last;
      return l('$name $level 级专精', '$name level $level expertise');
    }
    if (segments.first == 'class_feature') {
      final feature = records(options['sections'])
          .expand((row) => records(row['features']))
          .where((row) => row['id'] == id)
          .firstOrNull;
      return '${l('职业特性', 'Class feature')} · ${feature == null ? id : ruleName(feature, language: language)}';
    }
    final (table, title) = switch (segments.first) {
      'background' => ('backgrounds', l('背景', 'Background')),
      'class' => ('classes', l('职业', 'Class')),
      'race' => ('races', l('种族', 'Race')),
      'feat' => ('feats', l('专长', 'Feat')),
      'legacy' => ('', l('旧存档', 'Legacy save')),
      _ => ('', segments.first),
    };
    if (segments.first == 'legacy') return title;
    final row = records(
      catalog[table],
    ).where((row) => row['id'] == id).firstOrNull;
    return '$title · ${row == null ? (id == 'custom' ? l('自定义', 'Custom') : id) : ruleName(row, language: language)}';
  }

  Widget _picks({
    required DesktopLanguage language,
    required String title,
    required String id,
    required int limit,
    required List<Json> picks,
    Set<String> duplicateIds = const {},
    Set<String> unavailable = const {},
    Map<Object?, Json> skillNames = const {},
    List<Widget> description = const [],
    bool isExpertise = false,
  }) {
    final l = language.text;
    final byId = {for (final option in picks) option['id'] as String: option};
    final selected = _ids(id).where(byId.containsKey).take(limit).toSet();
    void apply(Set<String> ids) {
      final next = {...choices};
      if (ids.isEmpty) {
        next.remove(id);
      } else {
        next[id] = ids.map((id) => byId[id]!).toList();
      }
      onChange(next);
    }

    return V4Panel(
      key: ValueKey('wizard-proficiency-$id'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 10,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              heading(title),
              Tag(
                '${selected.length} / $limit',
                color: selected.length == limit ? success : brass,
              ),
              if (selected.isNotEmpty)
                actionButton(l('清除', 'Clear'), busy ? null : () => apply({})),
            ],
          ),
          ...description,
          const SizedBox(height: 8),
          if (picks.isEmpty)
            note(l('当前没有可选的熟练项。', 'No proficiency options are available.')),
          Wrap(
            spacing: 7,
            runSpacing: 7,
            children: [
              for (final entry in byId.entries)
                FilterChip(
                  label: Wrap(
                    spacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Text(
                        '${ruleName(entry.value, language: language)}${isExpertise && entry.value['optionType'] == 'tool_expertise' ? l(' · 工具', ' · Tool') : ''}',
                      ),
                      if (skillNames[entry.key]?['ability_id']
                          case final String ability)
                        V4Text(
                          abilityName(ability, language),
                          color: muted,
                          style: const TextStyle(fontSize: 11),
                        ),
                    ],
                  ),
                  tooltip: duplicateIds.contains(entry.key)
                      ? l(
                          '已从其他来源获得。选择后会增加同类替代名额。',
                          'Already granted by another source. Choosing it adds a replacement of the same type.',
                        )
                      : null,
                  avatar: duplicateIds.contains(entry.key)
                      ? const Icon(Icons.swap_horiz, size: 16)
                      : null,
                  selected: selected.contains(entry.key),
                  onSelected:
                      busy ||
                          !selected.contains(entry.key) &&
                              (unavailable.contains(entry.key) ||
                                  selected.length >= limit)
                      ? null
                      : (checked) {
                          final ids = {...selected};
                          if (checked) {
                            ids.add(entry.key);
                          } else {
                            ids.remove(entry.key);
                          }
                          apply(ids);
                        },
                ),
            ],
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final l = language.text;
    String name(Json row) => ruleName(row, language: language);
    String conflictLabel(Json conflict) {
      final sources = jsonList(
        conflict['sourceIds'],
      ).map((source) => _source(source, language)).join(l('、', ', '));
      final count = conflict['extraCount'];
      return '${name(conflict)} · $sources · ${l('可替换 $count 项', '$count replacement choices')}';
    }

    String expertiseTitle(Json group) {
      final classRow = records(
        catalog['classes'],
      ).where((row) => row['id'] == group['classId']).firstOrNull;
      final className = classRow == null
          ? '${group['className']}'
          : name(classRow);
      final level = group['level'];
      return l(
        '$className $level 级 · 专精',
        '$className level $level · Expertise',
      );
    }

    final groups = records(options['skillGroups']);
    final replacements = records(
      options['proficiencyReplacements'],
    ).where((group) => integer(group['requiredCount']) > 0);
    final expertise = records(options['expertiseGroups']);
    final ordinary = jsonMap(options['proficiencySources']);
    final allExpertise = expertise
        .expand((group) => _ids(group['choiceId'] as String))
        .toSet();
    final skillGroups = groups
        .where((row) => row['optionType'] == 'skill')
        .toList();
    final toolGroups = groups.where((row) => row['optionType'] != 'skill');
    final selectedSkills = skillGroups.fold(
      0,
      (count, group) => count + _ids(group['choiceId'] as String).length,
    );
    final skillLimit = skillGroups.fold(
      0,
      (count, group) => count + integer(group['maxPicks']),
    );
    final skillNames = {
      for (final row in records(catalog['skills'])) row['id']: row,
    };
    final tools = records(options['proficientTools']);
    Widget classGroup(Json group) => _picks(
      language: language,
      title: name(group),
      id: group['choiceId'] as String,
      limit: integer(group['maxPicks']),
      skillNames: group['optionType'] == 'skill' ? skillNames : const {},
      duplicateIds: {
        for (final source in records(
          ordinary[group['optionType'] == 'skill' ? 'skill' : 'tool'],
        ))
          if (source['sourceId'] !=
              'class:${group['classId']}:${group['choiceId']}')
            ...jsonList(source['proficiencyIds']).whereType<String>(),
      },
      picks: [
        for (final item in records(group['options']))
          {
            'id': item['option_id'],
            'choiceId': group['choiceId'],
            'ownerType': 'class',
            'ownerId': group['ownerId'],
            'classId': group['classId'],
            'optionType': item['option_type'],
            'level': 1,
            'name_en': item['name_en'] ?? item['option_id'],
            'name_zh': item['name_zh'],
            'metadata_json': item['metadata_json'],
          },
      ],
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 9,
      children: [
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 8,
            children: [
              heading(l('技能与熟练项', 'Skills and proficiencies')),
              if (busy) const LinearProgressIndicator(),
              for (final (type, title) in [
                ('background:', l('背景技能', 'Background skills')),
                ('race:', l('种族技能', 'Racial skills')),
              ])
                for (final source in records(
                  ordinary['skill'],
                ).where((row) => '${row['sourceId']}'.startsWith(type)))
                  Wrap(
                    spacing: 7,
                    runSpacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Text(title),
                      for (final id in jsonList(source['proficiencyIds']))
                        Tag(name(skillNames[id] ?? {'id': id}), color: success),
                    ],
                  ),
            ],
          ),
        ),
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 7,
            children: [
              heading(l('职业技能选择', 'Class skill choices')),
              if (skillGroups.isEmpty)
                note(
                  l(
                    '当前职业没有可选技能。',
                    'These classes grant no additional skill choices.',
                  ),
                )
              else
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Tag(
                      l(
                        '已选 $selectedSkills/$skillLimit',
                        '$selectedSkills/$skillLimit selected',
                      ),
                    ),
                    if (selectedSkills > 0)
                      actionButton(
                        l('清空职业技能', 'Clear class skills'),
                        busy
                            ? null
                            : () {
                                final next = {...choices};
                                for (final group in skillGroups) {
                                  next.remove(group['choiceId']);
                                }
                                onChange(next);
                              },
                      ),
                  ],
                ),
            ],
          ),
        ),
        for (final group in skillGroups) classGroup(group),
        if (toolGroups.isNotEmpty) ...[
          V4Panel(child: heading(l('职业工具与乐器', 'Class tools and instruments'))),
          for (final group in toolGroups) classGroup(group),
        ],
        if (tools.isNotEmpty)
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 8,
              children: [
                heading(l('当前工具熟练', 'Current tool proficiencies')),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    for (final tool in tools)
                      Tag(
                        '${name(tool)} · ${allExpertise.contains(tool['id']) ? l('双倍熟练', 'Expertise') : l('有熟练', 'Proficient')}',
                        color: allExpertise.contains(tool['id'])
                            ? arcane
                            : success,
                      ),
                  ],
                ),
              ],
            ),
          ),
        if (replacements.isNotEmpty)
          V4Panel(
            child: heading(
              l('重复熟练替代', 'Replace duplicate proficiencies'),
              subtitle: l(
                '同一种熟练来自多个来源时，每个重复项可换成一项尚未获得的同类熟练。',
                'When multiple sources grant the same proficiency, replace each duplicate with a proficiency of the same type you do not have.',
              ),
            ),
          ),
        for (final group in replacements)
          Padding(
            padding: const EdgeInsets.only(top: 9),
            child: _picks(
              language: language,
              title: group['kind'] == 'tool'
                  ? l('重复工具熟练替代', 'Replace duplicate tool proficiencies')
                  : l('重复技能熟练替代', 'Replace duplicate skill proficiencies'),
              id: group['choiceId'] as String,
              limit: integer(group['requiredCount']),
              picks: records(group['options']),
              description: [
                for (final conflict in records(group['conflicts']))
                  note(conflictLabel(conflict), color: brass),
              ],
            ),
          ),
        for (final group in expertise)
          Padding(
            padding: const EdgeInsets.only(top: 9),
            child: _picks(
              language: language,
              title: expertiseTitle(group),
              id: group['choiceId'] as String,
              limit: integer(group['maxPicks']),
              picks: records(group['options']),
              unavailable: allExpertise.difference(
                _ids(group['choiceId'] as String),
              ),
              isExpertise: true,
              description: [
                note(
                  l(
                    '可选择已熟练的项目，专精时加入两倍熟练加值。',
                    'Choose existing proficiencies. Expertise doubles the proficiency bonus.',
                  ),
                ),
              ],
            ),
          ),
        if (jsonMap(options['skillOverview']).isNotEmpty)
          NativeSkillOverview(
            overview: jsonMap(options['skillOverview']),
            sourceName: (value) => _source(value, language),
          ),
      ],
    );
  }
}
