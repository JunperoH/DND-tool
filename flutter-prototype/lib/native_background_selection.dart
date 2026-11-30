import 'dart:math';

import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeBackgroundCards extends StatelessWidget {
  const NativeBackgroundCards({
    super.key,
    required this.backgrounds,
    required this.skills,
    required this.selectedId,
    required this.onSelect,
  });

  final List<Json> backgrounds, skills;
  final Object? selectedId;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    final skillNames = {for (final row in skills) row['id']: row};
    final rows = [
      {'id': 'custom', 'name_zh': '自设背景', 'name_en': 'Custom background'},
      ...backgrounds,
    ];
    return LayoutBuilder(
      builder: (context, size) {
        final columns = size.maxWidth >= 990
            ? 3
            : (size.maxWidth >= 610 ? 2 : 1);
        final width = (size.maxWidth - (columns - 1) * 8) / columns;
        return Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final row in rows)
              SizedBox(
                width: width,
                child: _BackgroundCard(
                  key: ValueKey('wizard-background-${row['id']}'),
                  rule: row,
                  selected: row['id'] == selectedId,
                  skills: [
                    for (final id in jsonList(row['skill_prof_json']))
                      ruleName(
                        skillNames[id] ?? {'id': id},
                        language: context.language,
                      ),
                  ],
                  onSelect: () => onSelect(row['id'] as String),
                ),
              ),
          ],
        );
      },
    );
  }
}

class _BackgroundCard extends StatelessWidget {
  const _BackgroundCard({
    super.key,
    required this.rule,
    required this.selected,
    required this.skills,
    required this.onSelect,
  });

  final Json rule;
  final bool selected;
  final List<String> skills;
  final VoidCallback onSelect;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final language = context.language;
    final custom = rule['id'] == 'custom';
    final tools = description({
      'desc_zh': rule['tool_prof_desc_zh'],
      'desc_en': rule['tool_prof_desc_en'],
    }, language: language);
    return V4Panel(
      padding: EdgeInsets.zero,
      borderColor: selected ? brass : hairline,
      child: Material(
        type: MaterialType.transparency,
        child: Semantics(
          button: true,
          selected: selected,
          child: InkWell(
            onTap: onSelect,
            borderRadius: BorderRadius.circular(10),
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 8,
                children: [
                  heading(
                    ruleName(rule, language: language),
                    subtitle: language.isEnglish
                        ? null
                        : rule['name_en'] as String?,
                    trailing: selected
                        ? Tag(l('已选择', 'Selected'), color: success)
                        : null,
                  ),
                  if (custom) ...[
                    note(
                      l(
                        '任选两项技能熟练，工具熟练与额外语言合计任选两项。',
                        'Choose two skill proficiencies and two tool proficiencies or extra languages in total.',
                      ),
                    ),
                    note(
                      l(
                        '特性和初始装备分别借用一个既有背景。',
                        'Borrow a feature and starting gear from existing backgrounds.',
                      ),
                    ),
                  ] else ...[
                    if (skills.isNotEmpty)
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: [for (final skill in skills) Tag(skill)],
                      ),
                    if (tools.isNotEmpty)
                      note('${l('工具熟练', 'Tool proficiencies')} · $tools'),
                    if (backgroundFeature(rule, language).isNotEmpty) ...[
                      const Divider(height: 6),
                      _BackgroundFeature(rule),
                    ],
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

String backgroundFeature(Json row, DesktopLanguage language) {
  final name = ruleName({
    'name_zh': row['feature_name_zh'],
    'name_en': row['feature_name_en'],
  }, language: language);
  return name == '—' ? '' : name;
}

class _BackgroundFeature extends StatelessWidget {
  const _BackgroundFeature(this.rule);

  final Json rule;

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final name = backgroundFeature(rule, language);
    final details = description({
      'desc_zh': rule['feature_desc_zh'],
      'desc_en': rule['feature_desc_en'],
    }, language: language);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 4,
      children: [
        if (name.isNotEmpty) V4Text(name, color: brass),
        if (details.isNotEmpty) note(details),
      ],
    );
  }
}

class NativeSelectedBackground extends StatelessWidget {
  const NativeSelectedBackground({super.key, required this.rule});

  final Json rule;

  @override
  Widget build(BuildContext context) {
    final name = ruleName(rule, language: context.language);
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 8,
        children: [
          PanelTitle(
            Icons.auto_stories_outlined,
            context.l('已选背景 · $name', 'Selected background · $name'),
          ),
          _BackgroundFeature(rule),
        ],
      ),
    );
  }
}

class NativeCustomBackground extends StatelessWidget {
  const NativeCustomBackground({
    super.key,
    required this.value,
    required this.backgrounds,
    required this.skills,
    required this.tools,
    required this.languages,
    required this.onChange,
  });

  final Json value;
  final List<Json> backgrounds, skills, tools, languages;
  final ValueChanged<Json> onChange;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final language = context.language;
    String name(Json row) => ruleName(row, language: language);
    final toolCount = jsonList(value['toolProficiencies']).length;
    final languageCount = jsonList(value['languages']).length;
    void save(String field, Object? next) => onChange({...value, field: next});
    Widget picks(String title, String field, List<Json> rows, int limit) {
      final chosen = jsonList(value[field]);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 6,
        children: [
          Wrap(
            spacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(title),
              Tag('${chosen.length}/${max(limit, chosen.length)}'),
            ],
          ),
          DecoratedBox(
            decoration: BoxDecoration(
              border: Border.all(color: context.v4Color(frame)),
              borderRadius: BorderRadius.circular(6),
            ),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 164),
              child: SingleChildScrollView(
                primary: false,
                padding: const EdgeInsets.all(7),
                child: Wrap(
                  spacing: 6,
                  runSpacing: 5,
                  children: [
                    for (final row in rows)
                      FilterChip(
                        key: ValueKey('custom-background-$field-${row['id']}'),
                        label: Text(name(row)),
                        selected: chosen.contains(row['id']),
                        onSelected:
                            !chosen.contains(row['id']) &&
                                chosen.length >= limit
                            ? null
                            : (selected) => save(field, [
                                ...chosen.where((id) => id != row['id']),
                                if (selected) row['id'],
                              ]),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ],
      );
    }

    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
          PanelTitle(
            Icons.edit_note,
            l('配置自设背景', 'Configure custom background'),
          ),
          TextFormField(
            key: const ValueKey('custom-background-name'),
            initialValue: value['name'] as String?,
            decoration: InputDecoration(
              labelText: l('背景名称', 'Background name'),
              hintText: l('例如：边境抄写员', 'For example, borderland scribe'),
            ),
            onChanged: (text) => save('name', text),
          ),
          picks(
            l('技能熟练（选 2 项）', 'Skill proficiencies (choose 2)'),
            'skillProficiencies',
            skills,
            2,
          ),
          const Divider(),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 7,
            runSpacing: 5,
            children: [
              Text(
                l(
                  '工具与额外语言（合计选 2 项）',
                  'Tools and extra languages (choose 2 total)',
                ),
              ),
              Tag(
                '${toolCount + languageCount}/2',
                color: toolCount + languageCount == 2 ? success : brass,
              ),
            ],
          ),
          picks(
            l('工具熟练', 'Tool proficiencies'),
            'toolProficiencies',
            tools,
            max(0, 2 - languageCount),
          ),
          picks(
            l('额外语言', 'Extra languages'),
            'languages',
            languages,
            max(0, 2 - toolCount),
          ),
          LayoutBuilder(
            builder: (context, size) {
              final feature = selector<String>(
                l('借用背景特性', 'Borrow a background feature'),
                value['featureBackgroundId'] as String?,
                {
                  for (final row in backgrounds)
                    row['id'] as String: [
                      name(row),
                      if (backgroundFeature(row, language).isNotEmpty)
                        backgroundFeature(row, language),
                    ].join(' · '),
                },
                (id) => save('featureBackgroundId', id ?? ''),
              );
              final equipment = selector<String>(
                l('借用背景装备包', 'Borrow a background equipment package'),
                value['equipmentBackgroundId'] as String?,
                {for (final row in backgrounds) row['id'] as String: name(row)},
                (id) => save('equipmentBackgroundId', id ?? ''),
              );
              return size.maxWidth < 620
                  ? Column(spacing: 8, children: [feature, equipment])
                  : Row(
                      spacing: 8,
                      children: [
                        Expanded(child: feature),
                        Expanded(child: equipment),
                      ],
                    );
            },
          ),
        ],
      ),
    );
  }
}
