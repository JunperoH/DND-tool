import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeRaceOverview extends StatelessWidget {
  const NativeRaceOverview({
    super.key,
    required this.race,
    required this.subrace,
    required this.source,
    required this.bonuses,
    required this.languageNames,
    required this.traitNames,
  });

  final Json race, subrace;
  final String source;
  final List<Json>? bonuses;
  final Map<Object?, Json> languageNames, traitNames;

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final l = context.l;
    String name(Json row) => ruleName(row, language: language);
    final selected = subrace.isEmpty ? race : subrace;
    final size = switch (race['size']?.toString().toLowerCase()) {
      'tiny' => l('超小型', 'Tiny'),
      'small' => l('小型', 'Small'),
      'medium' => l('中型', 'Medium'),
      'large' => l('大型', 'Large'),
      'huge' => l('超大型', 'Huge'),
      'gargantuan' => l('巨型', 'Gargantuan'),
      _ => '${race['size'] ?? '—'}',
    };
    final languages = {
      for (final id in jsonList(race['languages_json']).whereType<String>())
        name(languageNames[id] ?? {'name': _readableId(id)}),
    };
    final traits = {
      for (final entry in [
        ...jsonList(race['traits_json']),
        ...jsonList(subrace['traits_json']),
      ])
        if (entry is String)
          name(traitNames[entry] ?? {'name': _readableId(entry)})
        else if (entry is Json)
          name(traitNames[entry['id']] ?? entry),
    }..remove('—');
    final fixed = bonuses;
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 10,
        children: [
          heading(
            name(selected),
            subtitle: [
              if (subrace.isNotEmpty) name(race),
              if (!language.isEnglish && selected['name_en'] != null)
                selected['name_en'],
            ].join(' · '),
          ),
          Tag(source),
          const Divider(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              Tag(
                l(
                  '速度 ${race['speed'] ?? '—'} 尺',
                  'Speed ${race['speed'] ?? '—'} ft',
                ),
              ),
              Tag(l('体型 $size', 'Size $size')),
            ],
          ),
          Text(l('属性加值', 'Ability bonuses')),
          if (fixed == null)
            note(l('正在加载种族加值…', 'Loading racial bonuses…'))
          else if (fixed.isEmpty)
            note(l('无固定加值', 'No fixed bonuses'))
          else
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final row in fixed)
                  Tag(
                    '${abilityName('${row['ability']}', language)} ${signed(integer(row['bonus']))}',
                  ),
              ],
            ),
          if (languages.isNotEmpty) ...[
            Text(l('语言', 'Languages')),
            note(languages.join(l('、', ', '))),
          ],
          if (traits.isNotEmpty) ...[
            Text(l('种族特性', 'Racial traits')),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [for (final trait in traits) Tag(trait)],
            ),
          ],
        ],
      ),
    );
  }

  String _readableId(String id) => id
      .split('-')
      .where((part) => part.isNotEmpty)
      .map((part) => part[0].toUpperCase() + part.substring(1))
      .join(' ');
}
