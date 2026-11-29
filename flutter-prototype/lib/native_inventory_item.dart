import 'dart:async';

import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const inventoryRarities = {
  'common': ('普通', 'Common'),
  'uncommon': ('非普通', 'Uncommon'),
  'rare': ('珍稀', 'Rare'),
  'very-rare': ('极珍稀', 'Very rare'),
  'legendary': ('传说', 'Legendary'),
  'artifact': ('神器', 'Artifact'),
  'custom': ('DM 自定', 'DM defined'),
};

final _enhancement = RegExp(r'^enhanced:([^:]+):([1-9]|10)$');
String equipmentBase(String id) => _enhancement.firstMatch(id)?.group(1) ?? id;
int equipmentBonus(String id) =>
    int.tryParse(_enhancement.firstMatch(id)?.group(2) ?? '') ?? 0;

bool inventorySearch(Json row, String raw) {
  final query = raw.toLowerCase().replaceAll(RegExp(r'\s+'), '');
  final bonus = RegExp(r'\+(\d+)').firstMatch(query);
  if (bonus != null &&
      equipmentBonus('${row['equipment_id'] ?? row['id']}') !=
          int.tryParse(bonus.group(1)!)) {
    return false;
  }
  final name = bonus == null ? query : query.replaceFirst(bonus[0]!, '');
  return [
    row['custom_name'],
    row['name_zh'],
    row['name_en'],
    row['equipment_id'],
    row['id'],
  ].whereType<String>().any(
    (value) =>
        value.toLowerCase().replaceAll(RegExp(r'\s+'), '').contains(name),
  );
}

class NativeInventoryItemEditor extends StatefulWidget {
  const NativeInventoryItemEditor({
    super.key,
    required this.catalog,
    required this.maxSpellDc,
    required this.action,
    this.item,
    this.canChangeBase = true,
    this.preview,
  });

  final Future<List<Json>> catalog;
  final int maxSpellDc;
  final Json? item;
  final bool canChangeBase;
  final Future<bool> Function(Json) action;
  final Future<Json> Function(String)? preview;

  @override
  State<NativeInventoryItemEditor> createState() =>
      _NativeInventoryItemEditorState();
}

class _NativeInventoryItemEditorState extends State<NativeInventoryItemEditor> {
  late final original = widget.item ?? const <String, dynamic>{};
  late final details = jsonMap(original['item_details_json']);
  late final charges = jsonMap(details['charges']);
  late final originalId = original['equipment_id'] as String? ?? '';
  late String selected = originalId;
  late String mode = originalId.isEmpty ? 'custom' : 'rules';
  late String name = '${original['custom_name'] ?? ''}';
  late String quantity = '${original['quantity'] ?? 1}';
  late String weight = '${original['custom_weight'] ?? ''}';
  late String notes = '${original['notes'] ?? ''}';
  late String enhancement = '${equipmentBonus(originalId)}';
  late String spellDc = '${details['spellSaveDcBonus'] ?? ''}';
  late String rarity = '${details['rarity'] ?? ''}';
  late bool magical =
      details['magical'] == true || equipmentBonus(originalId) > 0;
  late bool requiresAttunement = details['requiresAttunement'] == true;
  late bool attuned = details['attuned'] == true;
  late String maxCharges = '${charges['max'] ?? ''}';
  late String currentCharges = '${charges['current'] ?? ''}';
  late String recharge = '${charges['recharge'] ?? ''}';
  String query = '';
  String? previewId;
  Future<Json>? preview;
  Timer? previewDelay;
  int choiceRevision = 0;
  bool pending = false;

  String get equipmentId {
    final bonus = int.tryParse(enhancement);
    final base = equipmentBase(selected);
    return base.isNotEmpty && bonus != null && bonus > 0 && bonus <= 10
        ? 'enhanced:$base:$bonus'
        : base;
  }

  @override
  void initState() {
    super.initState();
    _refreshPreview();
  }

  @override
  void dispose() {
    previewDelay?.cancel();
    super.dispose();
  }

  void _refreshPreview() {
    if (widget.preview == null || previewId == equipmentId) return;
    previewId = equipmentId;
    preview = null;
    previewDelay?.cancel();
    previewDelay = Timer(const Duration(milliseconds: 250), () {
      final result = widget.preview!(equipmentId);
      setState(() {
        preview = result;
      });
    });
  }

  void _choose(Json? item, Json? previous) {
    setState(() {
      selected = item?['id'] as String? ?? '';
      enhancement = '${equipmentBonus(selected)}';
      final hasMagicRule = item?['magic_type'] != null;
      if (hasMagicRule || previous?['magic_type'] != null) {
        magical = hasMagicRule || equipmentBonus(selected) > 0;
        rarity = '${item?['magic_rarity'] ?? ''}';
        requiresAttunement =
            item?['magic_attunement'] == 1 || item?['magic_attunement'] == true;
        attuned = false;
        maxCharges = '${item?['magic_max_charges'] ?? ''}';
        currentCharges = maxCharges;
        final rule = '${item?['magic_recharge'] ?? ''}';
        recharge = rule.length > 300 ? rule.substring(0, 300) : rule;
      }
      choiceRevision++;
      _refreshPreview();
    });
  }

  Future<void> _save(
    int count,
    double? unitWeight,
    int dc,
    int? maximum,
    int? remaining,
  ) async {
    if (pending) return;
    setState(() => pending = true);
    final id = equipmentId;
    final label = name.trim();
    final saved = await widget.action({
      'type': widget.item == null ? 'addInventory' : 'updateInventory',
      if (widget.item != null) 'itemId': integer(original['id']),
      if (widget.item == null ? id.isNotEmpty : id != originalId)
        'equipmentId': id.isEmpty ? null : id,
      if (widget.item != null || label.isNotEmpty)
        'customName': label.isEmpty ? null : label,
      'quantity': count,
      'customWeight': unitWeight,
      'notes': notes,
      'itemDetails': {
        'magical': magical || equipmentBonus(id) > 0,
        if (inventoryRarities.containsKey(rarity)) 'rarity': rarity,
        'requiresAttunement': requiresAttunement,
        'attuned': requiresAttunement && attuned,
        if (dc != 0) 'spellSaveDcBonus': dc,
        if (maximum != null)
          'charges': {
            'max': maximum,
            'current': remaining,
            'recharge': recharge,
          },
      },
    });
    if (!mounted) return;
    if (saved) {
      Navigator.pop(context);
    } else {
      setState(() => pending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final qty = int.tryParse(quantity);
    final mass = double.tryParse(weight);
    final dc = spellDc.isEmpty ? 0 : int.tryParse(spellDc);
    final bonus = int.tryParse(enhancement);
    final maximum = int.tryParse(maxCharges);
    final remaining = int.tryParse(currentCharges);
    final valid =
        (selected.isNotEmpty || (mode == 'custom' && name.trim().isNotEmpty)) &&
        qty != null &&
        qty > 0 &&
        qty <= 9007199254740991 &&
        (weight.isEmpty || (mass != null && mass.isFinite && mass >= 0)) &&
        dc != null &&
        dc >= 0 &&
        dc <= widget.maxSpellDc &&
        bonus != null &&
        bonus >= 0 &&
        bonus <= 10 &&
        (maxCharges.isEmpty ||
            (maximum != null &&
                maximum > 0 &&
                maximum <= 10000 &&
                remaining != null &&
                remaining >= 0 &&
                remaining <= maximum));

    return PopScope(
      canPop: !pending,
      child: AlertDialog(
        title: Text(
          widget.item == null ? l('添加物品', 'Add item') : l('修改物品', 'Edit item'),
        ),
        content: SizedBox(
          width: 670,
          child: SingleChildScrollView(
            child: IgnorePointer(
              ignoring: pending,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  settlementInput(
                    l('名称（可使用装备库名称）', 'Name (can use the catalog name)'),
                    (value) => setState(() => name = value),
                    initial: name,
                    limit: 200,
                  ),
                  const SizedBox(height: 10),
                  TwoColumns(
                    left: settlementInput(
                      l('数量', 'Quantity'),
                      (value) => setState(() => quantity = value),
                      initial: quantity,
                      numeric: true,
                      limit: 16,
                    ),
                    right: settlementInput(
                      l('单件重量 lb（可留空）', 'Unit weight lb (optional)'),
                      (value) => setState(() => weight = value),
                      initial: weight,
                      numeric: true,
                      decimal: true,
                      limit: 20,
                    ),
                  ),
                  const SizedBox(height: 10),
                  _equipment(),
                  _armorPreview(),
                  const SizedBox(height: 10),
                  settlementInput(
                    l('特殊效果 / DM 说明', 'Special effects / DM notes'),
                    (value) => notes = value,
                    initial: notes,
                    lines: 3,
                    limit: 1000,
                  ),
                  const SizedBox(height: 10),
                  settlementInput(
                    l('法术豁免 DC 加值', 'Spell save DC bonus'),
                    (value) => setState(() => spellDc = value),
                    initial: spellDc,
                    numeric: true,
                    limit: 2,
                  ),
                  note(
                    l(
                      '装备后生效，若需要同调则须完成同调。',
                      'Applies while equipped and attuned when required.',
                    ),
                  ),
                  _magic(),
                  if (!valid &&
                      (name.isNotEmpty ||
                          selected.isNotEmpty ||
                          quantity != '1'))
                    note(
                      l(
                        '请检查物品来源、数量、重量、加值及充能。',
                        'Check source, quantity, weight, bonuses and charges.',
                      ),
                      color: danger,
                    ),
                  if (pending) const LinearProgressIndicator(),
                ],
              ),
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: pending ? null : () => Navigator.pop(context),
            child: Text(l('取消', 'Cancel')),
          ),
          FilledButton(
            onPressed: valid && !pending
                ? () => _save(qty, mass, dc, maximum, remaining)
                : null,
            child: Text(
              widget.item == null
                  ? l('添加到背包', 'Add to inventory')
                  : l('保存修改', 'Save changes'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _equipment() => FutureBuilder(
    future: widget.catalog,
    builder: (context, snapshot) {
      final l = context.l;
      final current =
          snapshot.data?.where((row) => row['id'] == selected).firstOrNull ??
          (selected.isNotEmpty && selected == originalId
              ? {...original, 'id': selected}
              : null);
      final items = snapshot.data ?? const <Json>[];
      final matches = [
        for (final row in items)
          if ((mode == 'rules' || equipmentBonus('${row['id']}') == 0) &&
              (query.isEmpty || inventorySearch(row, query)))
            row,
      ];
      final canEnhance = {'weapon', 'armor'}.contains(current?['category']);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          selector<String>(
            l('录入方式', 'Entry method'),
            mode,
            {
              'custom': l('DM / 自定义物品', 'DM / custom item'),
              'rules': l('从装备库选择', 'Choose from equipment'),
            },
            widget.canChangeBase
                ? (value) => setState(() => mode = value ?? 'custom')
                : null,
          ),
          if (snapshot.connectionState != ConnectionState.done)
            const LinearProgressIndicator(),
          if (snapshot.hasError)
            note(
              l('装备库暂不可用。', 'Equipment catalog unavailable.'),
              color: danger,
            ),
          if (widget.canChangeBase && items.isNotEmpty) ...[
            const SizedBox(height: 8),
            settlementInput(
              l(
                '检索装备（支持 +1 / +2 / +3）',
                'Search equipment (supports +1 / +2 / +3)',
              ),
              (value) => setState(() => query = value.trim()),
              initial: query,
            ),
            const SizedBox(height: 8),
            selector(
              l('基础装备', 'Base equipment'),
              selected,
              {
                '': l('无基础装备', 'No base equipment'),
                if (current != null &&
                    !matches.any((row) => row['id'] == selected))
                  selected: ruleName(current, language: context.language),
                for (final row in matches)
                  '${row['id']}': ruleName(row, language: context.language),
              },
              (id) => _choose(
                items.where((row) => row['id'] == id).firstOrNull,
                current,
              ),
            ),
            if (query.isNotEmpty && matches.isEmpty)
              note(l('没有匹配的装备。', 'No matching equipment.')),
          ],
          if (canEnhance && widget.canChangeBase) ...[
            const SizedBox(height: 8),
            settlementInput(
              current?['category'] == 'weapon'
                  ? l('魔法加值（命中与伤害）', 'Enhancement (attack and damage)')
                  : l('额外 AC（高于基础装备）', 'Extra AC (above base equipment)'),
              (value) => setState(() {
                enhancement = value;
                _refreshPreview();
              }),
              key: ValueKey('enhancement:$choiceRevision'),
              initial: enhancement,
              numeric: true,
              limit: 2,
            ),
          ],
          if (current != null) ...[
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 4,
              children: [
                Tag(ruleName(current, language: context.language)),
                if (current['weight'] != null) Tag('${current['weight']} lb'),
                if (current['armor_class'] is num)
                  Tag(
                    'AC ${(current['armor_class'] as num) - equipmentBonus(selected) + equipmentBonus(equipmentId)}',
                  ),
                if (current['damage_dice'] != null)
                  Tag('${current['damage_dice']}'),
                if (canEnhance && equipmentBonus(equipmentId) > 0)
                  Tag('+${equipmentBonus(equipmentId)}', color: gold),
              ],
            ),
          ],
        ],
      );
    },
  );

  Widget _armorPreview() {
    final l = context.l;
    if (widget.preview == null) return const SizedBox.shrink();
    return FutureBuilder(
      future: preview,
      builder: (context, snapshot) {
        if (snapshot.hasError)
          return note(
            l('当前装备预览不可用。', 'Equipment preview unavailable.'),
            color: muted,
          );
        if (snapshot.connectionState != ConnectionState.done) {
          return note(l('正在计算装备变化…', 'Calculating equipment changes…'));
        }
        final result = snapshot.data!;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            note(
              l('保存后角色 AC', 'Character AC after saving') +
                  '  ${result['armorClass'] ?? '—'}',
              color: gold,
            ),
            if (result['armorClass'] != result['automaticArmorClass'])
              note(
                l('自动计算 AC', 'Automatic AC') +
                    '  ${result['automaticArmorClass'] ?? '—'}',
              ),
            for (final row in records(result['unequipped']))
              note('${l('将卸下', 'Will unequip')} · ${row['name']}'),
          ],
        );
      },
    );
  }

  Widget _magic() {
    final l = context.l;
    return ExpansionTile(
      tilePadding: EdgeInsets.zero,
      initiallyExpanded:
          rarity.isNotEmpty || requiresAttunement || maxCharges.isNotEmpty,
      maintainState: true,
      expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
      title: Text(l('魔法属性、同调与充能', 'Magic, attunement and charges')),
      children: [
        settlementCheck(
          l('魔法物品', 'Magical item'),
          magical || equipmentBonus(equipmentId) > 0,
          (value) => setState(() => magical = value),
        ),
        selector(
          l('稀有度', 'Rarity'),
          inventoryRarities.containsKey(rarity) ? rarity : '',
          {
            '': l('未指定', 'Unspecified'),
            for (final row in inventoryRarities.entries)
              row.key: l(row.value.$1, row.value.$2),
          },
          (value) => setState(() => rarity = value ?? ''),
        ),
        settlementCheck(
          l('需要同调', 'Requires attunement'),
          requiresAttunement,
          (value) => setState(() {
            requiresAttunement = value;
            if (!value) attuned = false;
          }),
        ),
        if (requiresAttunement)
          settlementCheck(
            l('已完成同调', 'Attuned'),
            attuned,
            (value) => setState(() => attuned = value),
          ),
        settlementInput(
          l('最大充能（留空不追踪）', 'Maximum charges (optional)'),
          (value) => setState(() {
            maxCharges = value;
            if (value.isEmpty || currentCharges.isEmpty) currentCharges = value;
          }),
          key: ValueKey('max-charges:$choiceRevision'),
          initial: maxCharges,
          numeric: true,
          limit: 5,
        ),
        if (maxCharges.isNotEmpty) ...[
          const SizedBox(height: 8),
          TwoColumns(
            left: settlementInput(
              l('剩余充能', 'Remaining charges'),
              (value) => setState(() => currentCharges = value),
              key: ValueKey('charges:$choiceRevision'),
              initial: currentCharges,
              numeric: true,
              limit: 5,
            ),
            right: settlementInput(
              l('充能恢复规则', 'Recharge rule'),
              (value) => recharge = value,
              key: ValueKey('recharge:$choiceRevision'),
              initial: recharge,
              limit: 300,
            ),
          ),
        ],
      ],
    );
  }
}
