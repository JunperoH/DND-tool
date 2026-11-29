import 'dart:async';

import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_inventory_item.dart';
import 'native_shape_equipment.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'native_wallet.dart';
import 'rules_client.dart';
import 'theme.dart';

class NativeInventory extends StatefulWidget {
  const NativeInventory({
    super.key,
    required this.character,
    required this.engine,
    required this.action,
    required this.command,
    required this.busy,
  });

  final Json character;
  final RulesClient engine;
  final Future<bool> Function(Json) action;
  final SettleSpell command;
  final bool busy;

  @override
  State<NativeInventory> createState() => _NativeInventoryState();
}

class _NativeInventoryState extends State<NativeInventory> {
  late Future<Json> projection = _projection();
  Future<dynamic>? catalog;
  String filter = 'all', query = '';
  int? removing;
  String? removalLabel;
  Timer? removalTimer;
  bool committingRemoval = false;

  Future<Json> _projection() async => jsonMap(
    await widget.engine.call('/desktop/inventory/${widget.character['id']}'),
  );

  @override
  void didUpdateWidget(NativeInventory oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.character['id'] != widget.character['id'] ||
        oldWidget.character['revision'] != widget.character['revision']) {
      projection = _projection();
    }
    if (oldWidget.busy &&
        !widget.busy &&
        removing != null &&
        removalTimer == null) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _commitRemoval());
    }
  }

  @override
  void dispose() {
    removalTimer?.cancel();
    super.dispose();
  }

  Future<List<Json>> _catalog(Json view) async {
    final expansions = jsonList(view['expansions']).toSet();
    final enabled = jsonList(
      jsonMap(widget.character['input_json'])['enabledExpansionSources'],
    ).toSet();
    try {
      final items = records(
        await (catalog ??= widget.engine.call('/equipment?includeMagic=true')),
      );
      return items
          .where(
            (row) =>
                !expansions.contains(row['source']) ||
                enabled.contains(row['source']),
          )
          .toList();
    } catch (_) {
      catalog = null;
      rethrow;
    }
  }

  Future<void> _editor(Json view, [Json? item]) async {
    if (widget.busy) return;
    final character = widget.character;
    final revision = character['revision'];
    final availableEquipment = _catalog(view);
    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (_) => NativeInventoryItemEditor(
        catalog: availableEquipment,
        item: item,
        canChangeBase: item == null || _available(item, view),
        maxSpellDc: integer(view['maxSpellSaveDcBonus'], 10),
        action: widget.action,
        preview: item == null
            ? null
            : (equipmentId) async {
                final id = Uri.encodeQueryComponent(equipmentId);
                final result = jsonMap(
                  await widget.engine.call(
                    '/characters/${character['id']}/inventory/${item['id']}/preview?equipmentId=$id',
                  ),
                );
                if (result['revision'] != revision)
                  throw StateError('Character revision changed');
                return result;
              },
      ),
    );
  }

  bool _available(Json item, Json view) =>
      view['polymorph'] != true &&
      (jsonMap(view['formModes'])['${item['id']}'] ?? 'retained') == 'retained';

  String _name(Json item) =>
      item['custom_name'] as String? ??
      ruleName({
        ...item,
        'id': item['equipment_id'],
      }, language: context.language);

  bool _matches(Json item) {
    if ('${item['id']}' == '$removing') return false;
    final details = jsonMap(item['item_details_json']);
    final special =
        (item['custom_name'] as String?)?.isNotEmpty == true ||
        (item['notes'] as String?)?.isNotEmpty == true ||
        details['magical'] == true ||
        details['rarity'] != null ||
        details['charges'] != null ||
        details['requiresAttunement'] == true ||
        details['spellSaveDcBonus'] != null ||
        equipmentBonus('${item['equipment_id']}') > 0;
    if (filter == 'equipped' && item['is_equipped'] != 1 ||
        filter == 'special' && !special)
      return false;
    return query.isEmpty ||
        inventorySearch(item, query) ||
        '${item['notes'] ?? ''}'.toLowerCase().contains(query.toLowerCase());
  }

  Future<bool> _update(Json item, Json values) => widget.action({
    'type': 'updateInventory',
    'itemId': integer(item['id']),
    ...values,
  });

  void _remove(Json item) {
    if (removing != null || widget.busy) return;
    setState(() {
      removing = integer(item['id']);
      removalLabel = _name(item);
      removalTimer = Timer(const Duration(seconds: 5), () {
        removalTimer = null;
        unawaited(_commitRemoval());
      });
    });
  }

  void _undoRemoval() {
    if (committingRemoval) return;
    removalTimer?.cancel();
    setState(() {
      removing = null;
      removalLabel = null;
      removalTimer = null;
    });
  }

  Future<void> _commitRemoval() async {
    final itemId = removing;
    if (!mounted || widget.busy || committingRemoval || itemId == null) return;
    removalTimer?.cancel();
    removalTimer = null;
    setState(() => committingRemoval = true);
    await widget.action({'type': 'removeInventory', 'itemId': itemId});
    if (mounted)
      setState(() {
        committingRemoval = false;
        removing = null;
        removalLabel = null;
      });
  }

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: projection,
    builder: (context, snapshot) {
      final l = context.l;
      final view = snapshot.data ?? const <String, dynamic>{};
      final current =
          !snapshot.hasError &&
          view['revision'] == widget.character['revision'];
      final locked = widget.busy || !current;
      final items = records(widget.character['inventory']);
      final visible = items.where(_matches).toList();
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TwoColumns(
            left: _capacity(
              view,
              current,
              snapshot.connectionState == ConnectionState.done && !current,
            ),
            right: NativeWallet(
              character: widget.character,
              action: widget.action,
              busy: widget.busy,
            ),
            narrowRatio: 1,
            wideRatio: 1,
          ),
          const SizedBox(height: 12),
          if (current) ...[
            _armor(view),
            NativeShapeEquipment(
              controls: jsonMap(view['shapeEquipment']),
              shapeId: view['shapeId'],
              busy: widget.busy,
              command: widget.command,
            ),
          ],
          const SizedBox(height: 12),
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                PanelTitle(Icons.backpack_outlined, l('背包', 'Inventory')),
                const SizedBox(height: 8),
                TextField(
                  decoration: InputDecoration(
                    prefixIcon: const Icon(Icons.search),
                    labelText: l(
                      '搜索背包物品、基础装备或效果',
                      'Search inventory items, base equipment or effects',
                    ),
                  ),
                  onChanged: (value) => setState(() => query = value.trim()),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    for (final entry in {
                      'all': l('全部', 'All'),
                      'equipped': l('已装备', 'Equipped'),
                      'special': l('特殊物品', 'Special items'),
                    }.entries)
                      ChoiceChip(
                        label: Text(entry.value),
                        selected: filter == entry.key,
                        onSelected: (_) => setState(() => filter = entry.key),
                      ),
                    actionButton(
                      l('添加物品', 'Add item'),
                      locked ? null : () => _editor(view),
                      primary: true,
                    ),
                  ],
                ),
                if (removalLabel != null)
                  Wrap(
                    spacing: 8,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      Semantics(
                        liveRegion: true,
                        child: note(
                          '${l('即将移除', 'Removal pending')} · $removalLabel',
                          color: danger,
                        ),
                      ),
                      actionButton(
                        l('撤销', 'Undo'),
                        committingRemoval ? null : _undoRemoval,
                      ),
                      actionButton(
                        l('立即移除', 'Remove now'),
                        locked || committingRemoval ? null : _commitRemoval,
                      ),
                    ],
                  ),
              ],
            ),
          ),
          for (final item in visible) ...[
            const SizedBox(height: 8),
            _item(item, view, locked),
          ],
          if (visible.isEmpty)
            note(
              items.isEmpty
                  ? l('背包为空。', 'Inventory is empty.')
                  : l('没有匹配的物品。', 'No matching items.'),
            ),
        ],
      );
    },
  );

  Widget _capacity(Json view, bool current, bool failed) {
    final l = context.l;
    final total = view['totalWeight'] as num?;
    final capacity = view['capacity'] as num?;
    final weighed = current && total != null && capacity != null;
    final overloaded = weighed && total > capacity;
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          PanelTitle(Icons.monitor_weight_outlined, l('负重', 'Carrying weight')),
          const SizedBox(height: 8),
          if (weighed) ...[
            Wrap(
              spacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                V4Text(
                  '${_mass(total)} / ${_mass(capacity)} lb',
                  style: const TextStyle(fontSize: 20),
                  color: overloaded ? danger : ink,
                ),
                if (overloaded) Tag(l('超过负重', 'Over capacity'), color: danger),
              ],
            ),
            const SizedBox(height: 10),
            LinearProgressIndicator(
              value: capacity == 0
                  ? (total == 0 ? 0 : 1)
                  : (total / capacity).clamp(0, 1).toDouble(),
              color: context.v4Color(overloaded ? danger : gold),
            ),
          ] else if (failed)
            actionButton(l('刷新负重', 'Refresh capacity'), () {
              final request = _projection();
              setState(() {
                projection = request;
              });
            })
          else
            const LinearProgressIndicator(),
        ],
      ),
    );
  }

  String _mass(num value) =>
      value.toStringAsFixed(2).replaceFirst(RegExp(r'\.?0+$'), '');

  Widget _armor(Json view) {
    final l = context.l;
    final derived = jsonMap(widget.character['derived']);
    final fixed = jsonMap(
      widget.character['custom_overrides_json'],
    )['armorClass'];
    final armor = jsonMap(view['armor']);
    final untrained = records(armor['untrained']);
    final stealth = records(armor['stealth']);
    String names(List<Json> items) => items
        .map((row) => context.language.isEnglish ? row['nameEn'] : row['name'])
        .join(l('、', ', '));
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Tag(
                '${l('当前 AC', 'Current AC')} ${jsonMap(derived['snapshot'])['armorClass'] ?? '—'}',
              ),
              if (fixed != null) ...[
                note(
                  '${l('自动计算 AC', 'Automatic AC')} ${jsonMap(derived['defaults'])['armorClass'] ?? '—'}',
                ),
                actionButton(
                  l('恢复自动 AC', 'Restore automatic AC'),
                  widget.busy
                      ? null
                      : () => widget.action({
                          'type': 'resetOverride',
                          'key': 'armorClass',
                        }),
                ),
              ],
            ],
          ),
          if (view['conflictingArmor'] == true)
            note(
              l(
                '同一护甲位置装备了多件物品。请选择并重新装备要保留的一件。',
                'Multiple items occupy one armor slot. Equip the item you intend to keep.',
              ),
              color: danger,
            ),
          if (untrained.isNotEmpty)
            note(
              l(
                '未熟练穿戴：${names(untrained)}。暂时不能施法，力量和敏捷相关的攻击、检定及豁免具有劣势。',
                'Worn without proficiency: ${names(untrained)}. Spells are unavailable. STR and DEX attacks, checks and saves have disadvantage.',
              ),
              color: danger,
            ),
          if (stealth.isNotEmpty)
            note(
              l(
                '敏捷（隐匿）劣势：${names(stealth)}',
                'Dexterity (Stealth) disadvantage: ${names(stealth)}',
              ),
              color: danger,
            ),
        ],
      ),
    );
  }

  Widget _item(Json item, Json view, bool locked) {
    final l = context.l;
    final name = _name(item);
    final equipped = item['is_equipped'] == 1;
    final available = _available(item, view);
    final details = jsonMap(item['item_details_json']);
    final charges = jsonMap(details['charges']);
    final dc = jsonMap(jsonMap(view['spellDc'])['${item['id']}']);
    final mode = jsonMap(view['formModes'])['${item['id']}'];
    final rarity = inventoryRarities['${details['rarity']}'];
    final unitWeight = item['custom_weight'] ?? item['weight'];
    final bonus = equipmentBonus('${item['equipment_id']}');
    final attacks = records(view['weaponAttacks']).where(
      (row) =>
          available &&
          equipped &&
          row['equipmentId'] == item['equipment_id'] &&
          row['isEquipped'] == true,
    );
    final rule = description(item, language: context.language);
    final notes = '${item['notes'] ?? ''}';
    final status = switch (mode) {
      'dropped' => l('在地上', 'Dropped'),
      'unconfirmed' => l('形态待确认', 'Fit unconfirmed'),
      'merged' => l('融入形态', 'Merged into form'),
      _ when view['polymorph'] == true => l('融入形态', 'Merged into form'),
      _ => equipped ? l('已装备', 'Equipped') : l('随身携带', 'Carried'),
    };
    return V4Panel(
      key: ValueKey(item['id']),
      child: ExpansionTile(
        tilePadding: EdgeInsets.zero,
        childrenPadding: const EdgeInsets.only(top: 4, bottom: 6),
        expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
        title: Text('$name ×${item['quantity']}'),
        subtitle: Wrap(
          spacing: 6,
          runSpacing: 4,
          children: [
            Tag(status, color: available && equipped ? gold : muted),
            if (unitWeight is num) Tag('${_mass(unitWeight)} lb'),
            if (rarity != null) Tag(l(rarity.$1, rarity.$2), color: gold),
            if (charges.isNotEmpty)
              Tag(
                '${l('充能', 'Charges')} ${charges['current']} / ${charges['max']}',
              ),
          ],
        ),
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              if (item['armor_class'] != null) Tag('AC ${item['armor_class']}'),
              if (item['damage_dice'] != null) Tag('${item['damage_dice']}'),
              if (bonus > 0)
                Tag('${l('魔法加值', 'Enhancement')} +$bonus', color: gold),
              if (details['requiresAttunement'] == true)
                Tag(
                  details['attuned'] == true
                      ? l('已同调', 'Attuned')
                      : l('未同调', 'Unattuned'),
                ),
              if (dc.isNotEmpty)
                Tag(
                  '${l('法术豁免 DC', 'Spell save DC')} +${dc['bonus']} · ${switch (dc['status']) {
                    'active' => l('已生效', 'Active'),
                    'unattuned' => l('待同调', 'Requires attunement'),
                    'unequipped' => l('待装备', 'Requires equipping'),
                    _ => l('当前不可用', 'Unavailable'),
                  }}',
                  color: dc['status'] == 'active' ? gold : muted,
                ),
            ],
          ),
          for (final row in attacks)
            note(
              '${l('命中', 'Attack')} ${signed(integer(row['attackBonus']))} · '
              '${l('伤害', 'Damage')} ${row['damageDice']}${signed(integer(row['damageBonus']))}',
            ),
          if (rule.isNotEmpty) SelectableText(rule),
          if (notes.isNotEmpty) ...[
            const SizedBox(height: 6),
            note(l('特殊效果 / DM 说明', 'Special effects / DM notes'), color: gold),
            SelectableText(notes),
          ],
          if ('${charges['recharge'] ?? ''}'.isNotEmpty)
            note('${l('充能恢复', 'Recharge')} · ${charges['recharge']}'),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              actionButton(
                equipped ? l('卸下', 'Unequip') : l('装备', 'Equip'),
                locked || !available
                    ? null
                    : () => _update(item, {'isEquipped': !equipped}),
              ),
              actionButton(
                l('修改物品', 'Edit item'),
                locked ? null : () => _editor(view, item),
              ),
              if (charges.isNotEmpty) ...[
                for (final (delta, label) in [
                  (-1, l('消耗 1 次充能', 'Spend 1 charge')),
                  (1, l('恢复 1 次充能', 'Restore 1 charge')),
                ])
                  actionButton(
                    label,
                    locked ||
                            !available ||
                            (integer(charges['current']) + delta).clamp(
                                  0,
                                  integer(charges['max']),
                                ) !=
                                integer(charges['current']) + delta
                        ? null
                        : () => _update(item, {
                            'itemDetails': {
                              ...details,
                              'charges': {
                                ...charges,
                                'current': integer(charges['current']) + delta,
                              },
                            },
                          }),
                  ),
              ],
              actionButton(
                l('移除', 'Remove'),
                locked || removing != null ? null : () => _remove(item),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
