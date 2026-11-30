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
    required this.classRule,
    required this.background,
    required this.catalogue,
    required this.categories,
    required this.onChange,
  });

  final Json choices, classRule, background;
  final List<Json> inventory, catalogue, categories;
  final void Function(Json choices, List<Json> inventory) onChange;

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final l = context.l;
    final gear = {for (final row in catalogue) row['id']: row};
    final categoryRules = {for (final row in categories) row['id']: row};
    final starting = jsonMap(classRule['starting_equipment_json']);
    final classFixed = records(starting['fixed']);
    final backgroundFixed = records(background['equipment_json']);
    final groups = [
      ...records(starting['options']),
      ...records(background['equipment_options_json']),
    ];
    String groupKey(int index, Json group) => '${group['id'] ?? index}';
    final equipmentState = {
      for (final row in inventory) row['equipmentId']: row['isEquipped'],
    };

    List<Json> current(Json next) {
      final counts = <String, int>{};
      void add(Json row) {
        if (row['equipment'] case final String id when id.isNotEmpty) {
          counts.update(
            id,
            (count) => count + integer(row['quantity'], 1),
            ifAbsent: () => integer(row['quantity'], 1),
          );
        }
      }

      for (final item in [...classFixed, ...backgroundFixed]) {
        add(item);
      }
      for (final (i, group) in groups.indexed) {
        final choice = jsonMap(next[groupKey(i, group)]);
        final options = _options(group);
        final index = integer(choice['option'], -1);
        if (index < 0 || index >= options.length) continue;
        final parts = _parts(options[index]);
        for (final item in parts) {
          add(item);
        }
        final picked = jsonList(choice['category']);
        for (final (slot, type) in _slots(parts).indexed) {
          if (slot >= picked.length) break;
          final id = jsonMap(picked[slot])['equipment'];
          if (jsonList(categoryRules[type]?['itemIds']).contains(id)) {
            add({'equipment': id, 'quantity': 1});
          }
        }
      }
      return [
        for (final entry in counts.entries)
          {
            'equipmentId': entry.key,
            'quantity': entry.value,
            'isEquipped':
                equipmentState[entry.key] ??
                (gear[entry.key]?['category'] == 'armor'),
          },
      ];
    }

    void select(int index, Json value) {
      final next = {...choices, groupKey(index, groups[index]): value};
      onChange(next, current(next));
    }

    String categoryName(String id) =>
        ruleName(categoryRules[id] ?? {'id': id}, language: language);
    String label(Json part) {
      final type = part['category'];
      final id = part['equipment'];
      final title = type is String
          ? l('自选 ${categoryName(type)}', 'Choose ${categoryName(type)}')
          : ruleName(gear[id] ?? {'id': id}, language: language);
      final qty = integer(part['quantity'], 1);
      return qty > 1 ? '$title ×$qty' : title;
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 9,
            children: [
              PanelTitle(
                Icons.inventory_2_outlined,
                l('起始装备包', 'Starting equipment package'),
              ),
              if (starting.isEmpty)
                note(
                  l(
                    '该职业没有起始装备数据',
                    'No starting equipment is listed for this class.',
                  ),
                ),
              for (final (title, fixed) in [
                (l('职业固定装备', 'Fixed class equipment'), classFixed),
                (l('背景固定装备', 'Fixed background equipment'), backgroundFixed),
              ])
                if (fixed.isNotEmpty) ...[
                  Text(title),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [for (final item in fixed) Tag(label(item))],
                  ),
                ],
              for (final (index, group) in groups.indexed) ...[
                const Divider(height: 8),
                Text(
                  '${(language.isEnglish ? group['desc_en'] : group['desc_zh']) ?? group['desc'] ?? l('职业装备选择', 'Class equipment choice')}',
                ),
                Builder(
                  builder: (context) {
                    final options = _options(group);
                    final chosen = jsonMap(choices[groupKey(index, group)]);
                    final active = integer(chosen['option'], -1);
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      spacing: 5,
                      children: [
                        for (final (option, item) in options.indexed)
                          ListTile(
                            selected: active == option,
                            selectedTileColor: context
                                .v4Color(gold)
                                .withValues(alpha: .1),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(7),
                            ),
                            leading: Icon(
                              active == option
                                  ? Icons.radio_button_checked
                                  : Icons.radio_button_off,
                            ),
                            title: Text(_parts(item).map(label).join(' + ')),
                            onTap: () {
                              if (active != option)
                                select(index, {'option': option});
                            },
                          ),
                        if (active >= 0 && active < options.length)
                          for (final entry in _categorySlots(
                            options[active],
                          ).entries)
                            Builder(
                              builder: (context) {
                                final type = entry.key;
                                final positions = entry.value;
                                final allowed = jsonList(
                                  categoryRules[type]?['itemIds'],
                                ).toSet();
                                final saved = jsonList(chosen['category']);
                                final picked = [
                                  for (final slot in positions)
                                    if (slot < saved.length &&
                                        jsonMap(saved[slot])['equipment']
                                            is String)
                                      jsonMap(saved[slot])['equipment']
                                          as String,
                                ];
                                final names = picked
                                    .map(
                                      (id) => ruleName(
                                        gear[id] ?? {'id': id},
                                        language: language,
                                      ),
                                    )
                                    .join(l('、', ', '));
                                final title = categoryName(type);
                                final count =
                                    '${picked.length}/${positions.length}';
                                return ListTile(
                                  title: Text('$title · $count'),
                                  subtitle: names.isEmpty ? null : Text(names),
                                  trailing: actionButton(
                                    picked.isEmpty
                                        ? l('选择', 'Choose')
                                        : l('修改', 'Change'),
                                    () async {
                                      final replacement = await _choose(
                                        context,
                                        title,
                                        catalogue
                                            .where(
                                              (row) =>
                                                  allowed.contains(row['id']),
                                            )
                                            .toList(),
                                        picked,
                                        positions.length,
                                      );
                                      if (replacement == null ||
                                          !context.mounted)
                                        return;
                                      final slots = _slots(
                                        _parts(options[active]),
                                      );
                                      final next = List<Json>.generate(
                                        slots.length,
                                        (i) => i < saved.length
                                            ? jsonMap(saved[i])
                                            : {},
                                      );
                                      for (final (i, slot)
                                          in positions.indexed) {
                                        next[slot] = {
                                          'equipment': replacement[i],
                                          'quantity': 1,
                                        };
                                      }
                                      select(index, {
                                        ...chosen,
                                        'category': next,
                                      });
                                    },
                                  ),
                                );
                              },
                            ),
                      ],
                    );
                  },
                ),
              ],
            ],
          ),
        ),
        StartingInventory(
          inventory: current(choices),
          gear: gear,
          onChange: (items) => onChange(choices, items),
        ),
      ],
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

  List<Json> _parts(Json item) =>
      item['group'] == null ? [item] : records(item['group']);

  List<String> _slots(List<Json> parts) => [
    for (final part in parts)
      if (part['category'] case final String category)
        for (var count = 0; count < integer(part['quantity'], 1); count++)
          category,
  ];

  Map<String, List<int>> _categorySlots(Json item) {
    final positions = <String, List<int>>{};
    for (final (index, type) in _slots(_parts(item)).indexed) {
      (positions[type] ??= []).add(index);
    }
    return positions;
  }

  Future<List<String>?> _choose(
    BuildContext context,
    String title,
    List<Json> items,
    List<String> current,
    int count,
  ) {
    final available = items.map((row) => row['id']).toSet();
    final selected = current.where(available.contains).toSet();
    var search = '';
    final l = context.l;
    final language = context.language;
    return showDialog<List<String>>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setState) {
          final found = items
              .where(
                (row) => '${row['name_en']} ${row['name_zh']} ${row['id']}'
                    .toLowerCase()
                    .contains(search),
              )
              .toList();
          return AlertDialog(
            title: Text(
              l('从「$title」中选择 $count 项', 'Choose $count from $title'),
            ),
            content: SizedBox(
              width: 520,
              height: (MediaQuery.sizeOf(context).height * .52).clamp(
                180.0,
                440.0,
              ),
              child: Column(
                spacing: 8,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextField(
                    decoration: InputDecoration(
                      labelText: l('搜索装备', 'Search equipment'),
                      prefixIcon: const Icon(Icons.search),
                    ),
                    onChanged: (text) =>
                        setState(() => search = text.trim().toLowerCase()),
                  ),
                  if (found.isEmpty)
                    note(
                      items.isEmpty
                          ? l('此分类没有可用装备', 'No equipment in this category.')
                          : l('没有匹配的装备', 'No matching equipment.'),
                    )
                  else
                    Expanded(
                      child: ListView.builder(
                        itemCount: found.length,
                        itemBuilder: (context, index) {
                          final row = found[index];
                          final id = row['id'] as String;
                          final picked = selected.contains(id);
                          return CheckboxListTile(
                            title: Text(ruleName(row, language: language)),
                            subtitle: Text(
                              [
                                _coins(integer(row['cost_cp'])),
                                if (row['weight'] case final num weight)
                                  '$weight lb',
                              ].join(' · '),
                            ),
                            value: picked,
                            onChanged: !picked && selected.length >= count
                                ? null
                                : (value) => setState(() {
                                    if (value == true) {
                                      selected.add(id);
                                    } else {
                                      selected.remove(id);
                                    }
                                  }),
                          );
                        },
                      ),
                    ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(context).pop(),
                child: Text(l('取消', 'Cancel')),
              ),
              actionButton(
                l(
                  '确认选择（${selected.length}/$count）',
                  'Confirm (${selected.length}/$count)',
                ),
                selected.length != count
                    ? null
                    : () => Navigator.of(context).pop(selected.toList()),
                primary: true,
              ),
            ],
          );
        },
      ),
    );
  }
}

String _coins(int copper) {
  final amount = copper.abs();
  final parts = [
    if (amount >= 100) '${amount ~/ 100} gp',
    if (amount % 100 >= 10) '${amount % 100 ~/ 10} sp',
    if (amount % 10 != 0) '${amount % 10} cp',
  ];
  return '${copper < 0 ? '−' : ''}${parts.isEmpty ? '0 gp' : parts.join(' ')}';
}

class StartingInventory extends StatelessWidget {
  const StartingInventory({
    super.key,
    required this.inventory,
    required this.gear,
    this.onChange,
    this.removable = false,
    this.currency,
  });

  final List<Json> inventory;
  final Map<Object?, Json> gear;
  final ValueChanged<List<Json>>? onChange;
  final bool removable;
  final Json? currency;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final weight = inventory.fold<double>(0, (sum, item) {
      final rule = gear[item['equipmentId']];
      final unit = item['customWeight'] ?? rule?['weight'];
      return sum +
          (unit is num ? unit.toDouble() : 0) * integer(item['quantity'], 1);
    });
    final kept = currency;
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          PanelTitle(
            Icons.backpack_outlined,
            kept == null
                ? l(
                    '已选装备（${inventory.length} 件）',
                    'Selected equipment (${inventory.length} items)',
                  )
                : l('保留当前装备与货币', 'Current inventory and currency'),
          ),
          if (kept != null) ...[
            const SizedBox(height: 6),
            note(
              l(
                '已有物品、穿戴状态和货币随角色保留。可在角色卡的装备页管理。',
                'Your items, equipped gear and currency stay with the character. Manage them on the character sheet Equipment tab.',
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final (field, unit) in [
                  ('gold', 'gp'),
                  ('silver', 'sp'),
                  ('copper', 'cp'),
                ])
                  Tag('${integer(kept[field])} $unit'),
              ],
            ),
          ] else if (weight > 0) ...[
            const SizedBox(height: 6),
            note(
              l(
                '总重量 ${weight.toStringAsFixed(1)} lb',
                'Total weight ${weight.toStringAsFixed(1)} lb',
              ),
            ),
          ],
          if (inventory.isEmpty) ...[
            const SizedBox(height: 7),
            note(l('暂无装备', 'No equipment yet.')),
          ],
          for (final (index, item) in inventory.indexed) ...[
            const Divider(height: 14),
            Builder(
              builder: (context) {
                final id = item['equipmentId'];
                final rule = gear[id];
                final name = item['customName'] as String?;
                final label = name != null && name.isNotEmpty
                    ? name
                    : ruleName(rule ?? {'id': id}, language: context.language);
                final equipped = item['isEquipped'] == true;
                final canEquip =
                    ['weapon', 'armor'].contains(rule?['category']) &&
                    onChange != null;
                return Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('$label ×${integer(item['quantity'], 1)}'),
                          if (item['notes'] case final String notes
                              when notes.isNotEmpty)
                            note(notes),
                        ],
                      ),
                    ),
                    if (canEquip)
                      actionButton(
                        equipped ? l('已装备', 'Equipped') : l('装备', 'Equip'),
                        () => onChange!([
                          for (final (i, row) in inventory.indexed)
                            i == index
                                ? {...row, 'isEquipped': !equipped}
                                : row,
                        ]),
                        primary: equipped,
                      )
                    else if (equipped)
                      Tag(l('已装备', 'Equipped')),
                    if (removable)
                      IconButton(
                        tooltip: l('移除 $label', 'Remove $label'),
                        icon: const Icon(Icons.close),
                        onPressed: () => onChange!([
                          for (final (i, row) in inventory.indexed)
                            if (i != index) row,
                        ]),
                      ),
                  ],
                );
              },
            ),
          ],
        ],
      ),
    );
  }
}

class BuyStartingEquipment extends StatefulWidget {
  const BuyStartingEquipment({
    super.key,
    required this.catalogue,
    required this.categories,
    required this.inventory,
    required this.budget,
    required this.onChange,
  });

  final List<Json> catalogue, categories, inventory;
  final int budget;
  final ValueChanged<List<Json>> onChange;

  @override
  State<BuyStartingEquipment> createState() => _BuyStartingEquipmentState();
}

class _BuyStartingEquipmentState extends State<BuyStartingEquipment> {
  String category = '';

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final language = context.language;
    final items = widget.catalogue;
    final inventory = widget.inventory;
    final gear = {for (final row in items) row['id']: row};
    final spent = inventory.fold<int>(
      0,
      (sum, item) =>
          sum +
          integer(gear[item['equipmentId']]?['cost_cp']) *
              integer(item['quantity'], 1),
    );
    final available = widget.budget - spent;
    final selected = inventory.map((row) => row['equipmentId']).toSet();
    final filters = {
      for (final row in widget.categories) row['id'] as String: row,
    };
    final allowed = jsonList(filters[category]?['itemIds']).toSet();
    VoidCallback? toggle(Json row) {
      final id = row['id'];
      if (selected.contains(id)) {
        return () => widget.onChange(
          inventory.where((item) => item['equipmentId'] != id).toList(),
        );
      }
      if (integer(row['cost_cp']) > available) return null;
      return () => widget.onChange([
        ...inventory,
        {'equipmentId': id, 'quantity': 1, 'isEquipped': false},
      ]);
    }

    String price(Json row) => integer(row['cost_cp']) == 0
        ? l('免费', 'Free')
        : _coins(integer(row['cost_cp']));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 9,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  Tag(
                    l(
                      '初始资金 ${_coins(widget.budget)}',
                      'Starting funds ${_coins(widget.budget)}',
                    ),
                  ),
                  Tag(l('已花费 ${_coins(spent)}', 'Spent ${_coins(spent)}')),
                  Tag(
                    l(
                      '剩余 ${_coins(available)}',
                      'Remaining ${_coins(available)}',
                    ),
                    color: available < 0 ? danger : gold,
                  ),
                ],
              ),
              selector<String>(
                l('装备类型', 'Equipment type'),
                category,
                {
                  '': l('全部', 'All'),
                  for (final entry in filters.entries)
                    entry.key: ruleName(entry.value, language: language),
                },
                (value) => setState(() => category = value ?? ''),
              ),
            ],
          ),
        ),
        NativeList(
          title: l('装备', 'Equipment'),
          items: items,
          itemBuilder: (row) => ruleName(row, language: language),
          filter: (row) =>
              row['category'] != 'background-gear' &&
              (category.isEmpty || allowed.contains(row['id'])),
          selectedOnly: (row) => selected.contains(row['id']),
          itemMeta: (row) => toggle(row) == null
              ? l('资金不足', 'Insufficient funds')
              : price(row),
          toggleChoice: toggle,
          scrollableDetail: true,
          detail: (row) {
            final action = toggle(row);
            final picked = selected.contains(row['id']);
            final type = filters[row['category']];
            return ruleDetail(
              row,
              tags: [
                Tag(price(row)),
                if (row['weight'] case final num weight) Tag('$weight lb'),
                if (type != null) Tag(ruleName(type, language: language)),
                if (row['damage_dice'] case final String dice
                    when dice.isNotEmpty)
                  Tag('$dice ${damageName(row['damage_type_id'], language)}'),
                if (row['armor_class'] case final num ac) Tag('AC $ac'),
              ],
              footer: actionButton(
                picked
                    ? l('移除', 'Remove')
                    : action == null
                    ? l('资金不足', 'Insufficient funds')
                    : l('添加装备', 'Add equipment'),
                action,
                primary: !picked,
              ),
            );
          },
        ),
        StartingInventory(
          inventory: inventory,
          gear: gear,
          onChange: widget.onChange,
          removable: true,
        ),
      ],
    );
  }
}
