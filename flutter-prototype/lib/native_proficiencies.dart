import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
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
                  label: Text(
                    '${ruleName(entry.value, language: language)}${isExpertise && entry.value['optionType'] == 'tool_expertise' ? l(' · 工具', ' · Tool') : ''}',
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              heading(l('技能与熟练项', 'Skills and proficiencies')),
              if (groups.isEmpty)
                note(
                  l(
                    '当前职业没有额外的技能或工具选择。',
                    'These classes grant no additional skill or tool choices.',
                  ),
                ),
              if (groups.isNotEmpty)
                note(
                  l(
                    '从职业提供的名额中选择。重复获得的熟练可在下方选择同类替代项。',
                    'Choose from the options granted by your classes. Replace duplicate proficiencies below with another proficiency of the same type.',
                  ),
                ),
              if (busy) const LinearProgressIndicator(),
            ],
          ),
        ),
        for (final group in groups)
          Padding(
            padding: const EdgeInsets.only(top: 9),
            child: _picks(
              language: language,
              title: name(group),
              id: group['choiceId'] as String,
              limit: integer(group['maxPicks']),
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
        const SizedBox(height: 9),
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              heading(l('当前熟练', 'Current proficiencies')),
              for (final (label, key) in [
                (l('技能', 'Skills'), 'proficientSkills'),
                (l('工具', 'Tools'), 'proficientTools'),
              ]) ...[
                const SizedBox(height: 8),
                note(label),
                if (records(options[key]).isEmpty)
                  note(
                    key == 'proficientSkills'
                        ? l('尚无已获得的技能熟练。', 'No skill proficiencies yet.')
                        : l('尚无已获得的工具熟练。', 'No tool proficiencies yet.'),
                  )
                else
                  Wrap(
                    spacing: 8,
                    runSpacing: 5,
                    children: [
                      for (final proficiency in records(options[key]))
                        Tag(
                          '${name(proficiency)}${allExpertise.contains(proficiency['id']) ? l(' · 专精', ' · Expertise') : ''}',
                          color: allExpertise.contains(proficiency['id'])
                              ? arcane
                              : success,
                        ),
                    ],
                  ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}
