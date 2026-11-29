import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'theme.dart';

class StartingEquipment extends StatelessWidget {
  const StartingEquipment({
    super.key,
    required this.choices,
    required this.inventory,
    required this.classes,
    required this.background,
    required this.catalogue,
    required this.categories,
    required this.onChange,
  });
  final Json choices;
  final List<Json> inventory, classes, catalogue, categories;
  final Json background;
  final void Function(Json choices, List<Json> inventory) onChange;

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final l = language.text;
    final gear = {for (final row in catalogue) row['id']: row};
    final groups = <Json>[];
    final fixed = <Json>[...records(background['equipment_json'])];
    if (classes.isNotEmpty) {
      final starting = jsonMap(classes.first['starting_equipment_json']);
      fixed.addAll(records(starting['fixed']));
      groups.addAll(records(starting['options']));
    }
    final counts = <String, int>{};
    void add(List<Json> items) {
      for (final row in items) {
        if (row['equipment'] case final String id when id.isNotEmpty) {
          counts[id] = (counts[id] ?? 0) + integer(row['quantity'], 1);
        }
      }
    }

    List<Json> current(Json next) {
      counts.clear();
      add(fixed);
      for (final (i, group) in groups.indexed) {
        final picked = jsonMap(next['$i']);
        final options = _options(group);
        final index = integer(picked['option'], -1);
        if (index < 0 || index >= options.length) continue;
        final option = options[index];
        add(option['group'] != null ? records(option['group']) : [option]);
        for (final item in records(picked['category'])) {
          if (item['equipment'] != null) add([item]);
        }
      }
      return [
        for (final entry in counts.entries)
          {
            'equipmentId': entry.key,
            'quantity': entry.value,
            'isEquipped':
                gear[entry.key]?['category'] == 'armor' ||
                inventory.any(
                  (item) =>
                      item['equipmentId'] == entry.key &&
                      item['isEquipped'] == true,
                ),
          },
      ];
    }

    final preview = current(choices);
    void select(int group, Json value) {
      final next = {...choices, '$group': value};
      onChange(next, current(next));
    }

    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          heading(l('起始装备包', 'Starting equipment package')),
          for (final (i, group) in groups.indexed) ...[
            const Divider(),
            Text(
              '${group[language.isEnglish ? 'desc_en' : 'desc_zh'] ?? group['desc'] ?? l('职业装备选择', 'Class equipment choice')}',
            ),
            const SizedBox(height: 6),
            Builder(
              builder: (context) {
                final list = _options(group);
                final value = jsonMap(choices['$i']);
                final index = integer(value['option'], -1);
                final picked = index >= 0 && index < list.length
                    ? list[index]
                    : <String, dynamic>{};
                final groupParts = records(picked['group']);
                final categoryPart = picked['category'] != null
                    ? picked
                    : groupParts
                          .where((row) => row['category'] != null)
                          .firstOrNull;
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    selector<int>(
                      l('选择装备', 'Choose equipment'),
                      index,
                      {
                        for (final (j, row) in list.indexed)
                          j: _optionLabel(row, gear, language),
                      },
                      (option) => select(i, {'option': option}),
                    ),
                    if (categoryPart != null) ...[
                      const SizedBox(height: 7),
                      for (
                        var slot = 0;
                        slot < integer(categoryPart['quantity'], 1);
                        slot++
                      )
                        Padding(
                          padding: const EdgeInsets.only(bottom: 6),
                          child: _pickCategory(
                            categoryPart,
                            value,
                            slot,
                            (next) => select(i, next),
                            language,
                          ),
                        ),
                    ],
                  ],
                );
              },
            ),
          ],
          const Divider(),
          PanelTitle(Icons.backpack_outlined, l('装备包内容', 'Package contents')),
          const SizedBox(height: 8),
          Wrap(
            spacing: 7,
            runSpacing: 6,
            children: [
              for (final item in preview)
                Tag(
                  '${ruleName(gear[item['equipmentId']] ?? {'id': item['equipmentId']}, language: language)} ×${item['quantity']}',
                ),
            ],
          ),
          const SizedBox(height: 9),
          actionButton(
            l('应用装备包', 'Apply package'),
            () => onChange(choices, current(choices)),
            primary: true,
          ),
        ],
      ),
    );
  }

  List<Json> _options(Json group) {
    final items = records(group['items']);
    return items.isEmpty && group['category'] != null
        ? [
            {'category': group['category'], 'quantity': group['choose'] ?? 1},
          ]
        : items;
  }

  String _optionLabel(
    Json row,
    Map<Object?, Json> gear,
    DesktopLanguage language,
  ) {
    if (row['group'] != null)
      return records(
        row['group'],
      ).map((item) => _optionLabel(item, gear, language)).join(' + ');
    if (row['category'] case final String id) {
      final category = categories.where((it) => it['id'] == id).firstOrNull;
      final label = ruleName(category ?? {'id': id}, language: language);
      return language.text('自选 $label', 'Choose $label');
    }
    return ruleName(
      gear[row['equipment']] ?? {'id': row['equipment']},
      language: language,
    );
  }

  Widget _pickCategory(
    Json group,
    Json value,
    int index,
    ValueChanged<Json> change,
    DesktopLanguage language,
  ) {
    final id = group['category'];
    final category = categories.where((row) => row['id'] == id).firstOrNull;
    final parsed = jsonList(category?['equipment_json']);
    final allowed = parsed
        .map((row) => row is String ? row : jsonMap(row)['id'])
        .toSet();
    final options = {
      for (final item in catalogue.where(
        (row) =>
            allowed.contains(row['id']) ||
            row['category'] == id ||
            row['subcategory'] == id,
      ))
        item['id'] as String: ruleName(item, language: language),
    };
    final existing = records(value['category']);
    return selector<String>(
      language.text('自选装备 ${index + 1}', 'Equipment choice ${index + 1}'),
      index < existing.length ? existing[index]['equipment'] as String? : null,
      options,
      (id) {
        if (id == null) return;
        final next = List.generate(
          index + 1 > existing.length ? index + 1 : existing.length,
          (i) => i < existing.length ? existing[i] : <String, dynamic>{},
        );
        next[index] = {'equipment': id, 'quantity': 1};
        change({...value, 'category': next});
      },
    );
  }
}
