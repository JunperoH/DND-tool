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

class InventoryRemoval extends ChangeNotifier {
  InventoryRemoval(this.remove);

  final Future<bool> Function(int) remove;
  int? itemId;
  String? label;
  bool committing = false;
  Timer? _timer;
  bool _disposed = false;

  void stage(int id, String name) {
    if (itemId != null) return;
    itemId = id;
    label = name;
    _timer = Timer(const Duration(seconds: 5), commit);
    notifyListeners();
  }

  void undo() {
    if (committing) return;
    _timer?.cancel();
    itemId = null;
    label = null;
    notifyListeners();
  }

  Future<void> commit() async {
    final id = itemId;
    if (id == null || committing) return;
    _timer?.cancel();
    committing = true;
    notifyListeners();
    try {
      await remove(id);
    } finally {
      committing = false;
      itemId = null;
      label = null;
      if (!_disposed) notifyListeners();
    }
  }

  @override
  void dispose() {
    _disposed = true;
    _timer?.cancel();
    super.dispose();
  }
}

class NativeInventory extends StatefulWidget {
  const NativeInventory({
    super.key,
    required this.character,
    required this.engine,
    required this.action,
    required this.command,
    required this.busy,
    this.removal,
  });

  final Json character;
  final RulesClient engine;
  final Future<bool> Function(Json) action;
  final SettleSpell command;
  final bool busy;
  final InventoryRemoval? removal;

  @override
  State<NativeInventory> createState() => _NativeInventoryState();
}

class _NativeInventoryState extends State<NativeInventory> {
  late Future<Json> projection = _projection();
  Future<dynamic>? catalog;
  String filter = 'all';
  final search = TextEditingController();
  final edits = <int, Future<List<Json>>>{};
  final savedEdits = <int>{};
  final expandedDetails = <int>{};
  Future<List<Json>>? adding;
  bool showAddEditor = false;
  ({int afterId, String? equipmentId, String? name})? itemAdded;
  InventoryRemoval? _localRemoval;
  InventoryRemoval get _removal =>
      widget.removal ??
      (_localRemoval ??= InventoryRemoval(
        (id) => widget.action({'type': 'removeInventory', 'itemId': id}),
      ));
  int? get removing => _removal.itemId;

  @override
  void initState() {
    super.initState();
    _removal.addListener(_onRemoval);
  }

  void _onRemoval() => setState(() {});

  Future<Json> _projection() async => jsonMap(
    await widget.engine.call('/desktop/inventory/${widget.character['id']}'),
  );

  @override
  void didUpdateWidget(NativeInventory oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.removal != widget.removal) {
      (oldWidget.removal ?? _localRemoval)?.removeListener(_onRemoval);
      _removal.addListener(_onRemoval);
    }
    if (oldWidget.character['id'] != widget.character['id'] ||
        oldWidget.character['revision'] != widget.character['revision']) {
      projection = _projection();
      final owned = records(
        widget.character['inventory'],
      ).map((row) => row['id']).toSet();
      edits.removeWhere((id, _) => !owned.contains(id));
      savedEdits.retainWhere(owned.contains);
      expandedDetails.retainWhere(owned.contains);
    }
  }

  @override
  void dispose() {
    _removal.removeListener(_onRemoval);
    _localRemoval?.dispose();
    search.dispose();
    super.dispose();
  }

  Future<List<Json>> _catalog(Json view) {
    final expansions = jsonList(view['expansions']).toSet();
    final enabled = jsonList(
      jsonMap(widget.character['input_json'])['enabledExpansionSources'],
    ).toSet();
    final request = catalog ??= widget.engine.call(
      '/equipment?includeMagic=true',
    );
    final available = request.then<List<Json>>(
      (value) => records(value)
          .where(
            (row) =>
                !expansions.contains(row['source']) ||
                enabled.contains(row['source']),
          )
          .toList(),
      onError: (Object error, StackTrace stack) {
        if (identical(catalog, request)) catalog = null;
        Error.throwWithStackTrace(error, stack);
      },
    );
    // The editor attaches its FutureBuilder on the next frame.
    available.ignore();
    return available;
  }

  void _openEditor(Json view, [Json? item]) {
    if (widget.busy) return;
    setState(() {
      if (item == null) {
        itemAdded = null;
        showAddEditor = !showAddEditor;
        if (showAddEditor) adding ??= _catalog(view);
      } else {
        final id = integer(item['id']);
        savedEdits.remove(id);
        edits.putIfAbsent(id, () => _catalog(view));
      }
    });
  }

  Widget _editor(
    Json view,
    Future<List<Json>> equipment,
    bool locked, {
    Json? item,
  }) {
    final id = item == null ? null : integer(item['id']);
    final characterId = widget.character['id'];
    final revision = widget.character['revision'];
    return NativeInventoryItemEditor(
      key: ValueKey('inventory-editor-${id ?? 'new'}'),
      catalog: equipment,
      item: item,
      busy: locked,
      canChangeBase: item == null || _available(item, view),
      maxSpellDc: integer(view['maxSpellSaveDcBonus'], 10),
      onRetryCatalog: () => setState(() {
        final next = _catalog(view);
        if (id == null) {
          adding = next;
        } else {
          edits[id] = next;
        }
      }),
      action: (action) async {
        final before = id == null
            ? records(widget.character['inventory']).fold(0, (highest, row) {
                final previous = integer(row['id']);
                return previous > highest ? previous : highest;
              })
            : 0;
        final saved = await widget.action(action);
        if (saved && mounted) {
          setState(() {
            if (id == null) {
              search.clear();
              filter = 'all';
              itemAdded = (
                afterId: before,
                equipmentId: action['equipmentId'] as String?,
                name: action['customName'] as String?,
              );
            } else {
              savedEdits.add(id);
            }
          });
        }
        return saved;
      },
      onClose: () => setState(() {
        if (id == null) {
          adding = null;
          showAddEditor = false;
        } else {
          edits.remove(id);
        }
      }),
      previewRevision: item == null ? null : revision,
      preview: item == null
          ? null
          : (equipmentId) async {
              final encoded = Uri.encodeQueryComponent(equipmentId);
              final result = jsonMap(
                await widget.engine.call(
                  '/characters/$characterId/inventory/$id/preview?equipmentId=$encoded',
                ),
              );
              if (result['revision'] != revision)
                throw StateError('Character revision changed');
              return result;
            },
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

  String? _addedItemReceipt(List<Json> items) {
    final added = itemAdded;
    if (added == null) return null;
    final item = items
        .where(
          (row) =>
              integer(row['id']) > added.afterId &&
              row['equipment_id'] == added.equipmentId &&
              row['custom_name'] == added.name,
        )
        .firstOrNull;
    return _receipt(
      context.l('物品已保存', 'Item saved'),
      item: item,
      name: added.name,
    );
  }

  String _receipt(String message, {Json? item, String? name}) {
    final l = context.l;
    final title = item == null ? name : _name(item);
    final bonus = equipmentBonus('${item?['equipment_id']}');
    return [
      if (title != null) title,
      message,
      if (item?['category'] == 'armor') l('额外 AC +$bonus', 'Extra AC +$bonus'),
      if (item?['category'] == 'weapon')
        l('魔法加值 +$bonus', 'Enhancement +$bonus'),
    ].join(' · ');
  }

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
    final query = search.text.trim();
    return query.isEmpty ||
        inventorySearch(item, query) ||
        '${item['notes'] ?? ''}'.toLowerCase().contains(query.toLowerCase());
  }

  Future<bool> _update(Json item, Json values) async {
    final saved = await widget.action({
      'type': 'updateInventory',
      'itemId': integer(item['id']),
      ...values,
    });
    if (saved && mounted && itemAdded != null) setState(() => itemAdded = null);
    return saved;
  }

  void _remove(Json item) {
    if (removing != null || widget.busy) return;
    itemAdded = null;
    _removal.stage(integer(item['id']), _name(item));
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
      final visible = items.where(_matches).toSet();
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          LayoutBuilder(
            builder: (context, constraints) {
              final capacity = _capacity(
                view,
                current,
                snapshot.connectionState == ConnectionState.done && !current,
                items.length,
              );
              final wallet = NativeWallet(
                character: widget.character,
                action: widget.action,
                busy: widget.busy,
              );
              return constraints.maxWidth < 950
                  ? Column(
                      children: [capacity, const SizedBox(height: 12), wallet],
                    )
                  : Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(flex: 20, child: capacity),
                        const SizedBox(width: 14),
                        Expanded(flex: 29, child: wallet),
                      ],
                    );
            },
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
                  controller: search,
                  decoration: InputDecoration(
                    prefixIcon: const Icon(Icons.search),
                    suffixIcon: search.text.isEmpty
                        ? null
                        : IconButton(
                            tooltip: l('清除搜索', 'Clear search'),
                            onPressed: () => setState(search.clear),
                            icon: const Icon(Icons.close, size: 17),
                          ),
                    labelText: l(
                      '搜索背包物品、基础装备或效果',
                      'Search inventory items, base equipment or effects',
                    ),
                  ),
                  onChanged: (_) => setState(() {}),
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
                      showAddEditor
                          ? l('收起添加', 'Hide add form')
                          : l('添加物品', 'Add item'),
                      locked ? null : () => _openEditor(view),
                      primary: true,
                    ),
                  ],
                ),
                if (_removal.label case final removalLabel?)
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
                        _removal.committing ? null : _removal.undo,
                      ),
                      actionButton(
                        l('立即移除', 'Remove now'),
                        locked || _removal.committing ? null : _removal.commit,
                      ),
                    ],
                  ),
              ],
            ),
          ),
          if (adding case final Future<List<Json>> equipment)
            Visibility(
              key: const ValueKey('inventory-add-draft'),
              visible: showAddEditor,
              maintainState: true,
              child: Padding(
                padding: const EdgeInsets.only(top: 10),
                child: _editor(view, equipment, locked),
              ),
            ),
          if (_addedItemReceipt(items) case final receipt?) ...[
            const SizedBox(height: 8),
            Semantics(liveRegion: true, child: note(receipt, color: success)),
          ],
          const SizedBox(height: 10),
          if (items.isNotEmpty) _itemGrid(items, visible, view, locked),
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

  Widget _itemGrid(
    List<Json> items,
    Set<Json> visible,
    Json view,
    bool locked,
  ) => LayoutBuilder(
    builder: (context, constraints) {
      const gap = 11.0;
      final columns = constraints.maxWidth >= 980
          ? 3
          : constraints.maxWidth >= 660
          ? 2
          : 1;
      final width = (constraints.maxWidth - (columns - 1) * gap) / columns;
      var visibleIndex = 0;
      Widget card(Json item) {
        final shown = visible.contains(item);
        // Hidden cards stay mounted so filtering and Undo keep their editors.
        // Only visible cards get a column and horizontal spacing.
        final lastColumn = visibleIndex % columns == columns - 1;
        if (shown) visibleIndex++;
        return Visibility(
          key: ValueKey(('inventory-card-visibility', item['id'])),
          visible: shown,
          maintainState: true,
          child: Padding(
            padding: EdgeInsets.only(right: shown && !lastColumn ? gap : 0),
            child: SizedBox(
              key: ValueKey('inventory-card-${item['id']}'),
              width: width,
              child: _item(item, view, locked),
            ),
          ),
        );
      }

      return Wrap(runSpacing: gap, children: items.map(card).toList());
    },
  );

  Widget _capacity(Json view, bool current, bool failed, int itemCount) {
    final l = context.l;
    final total = view['totalWeight'] as num?;
    final capacity = view['capacity'] as num?;
    final weighed = current && total != null && capacity != null;
    final overloaded = weighed && total > capacity;
    final ratio = !weighed
        ? 0.0
        : capacity == 0
        ? (total == 0 ? 0.0 : 1.0)
        : (total / capacity).clamp(0.0, 1.0).toDouble();
    return V4Panel(
      padding: const EdgeInsets.all(15),
      borderColor: overloaded ? danger : hairline,
      surfaceColor: overloaded ? dangerSurface : panel,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: PanelTitle(
                  overloaded
                      ? Icons.warning_amber_outlined
                      : Icons.backpack_outlined,
                  l('负重与承载', 'Encumbrance'),
                  color: overloaded ? danger : brass,
                ),
              ),
              if (weighed)
                V4Text(
                  '${_mass(total)} / ${_mass(capacity)} lb',
                  color: overloaded ? danger : ink,
                  style: v4NumericStyle(14, weight: FontWeight.w700),
                ),
            ],
          ),
          const SizedBox(height: 10),
          if (weighed) ...[
            LinearProgressIndicator(
              key: const ValueKey('inventory-weight-meter'),
              value: ratio,
              minHeight: 8,
              borderRadius: BorderRadius.circular(5),
              backgroundColor: context.v4Color(recess),
              color: context.v4Color(
                overloaded
                    ? danger
                    : ratio >= .75
                    ? gold
                    : success,
              ),
            ),
            const SizedBox(height: 9),
            note(
              overloaded
                  ? l(
                      '已超出承载能力，移动速度与行动可能受限。',
                      'Over carrying capacity. Movement may be impaired.',
                    )
                  : l(
                      '已携带 $itemCount 件物品，占承载上限 ${(ratio * 100).round()}%。',
                      '$itemCount items carried (${(ratio * 100).round()}% of capacity).',
                    ),
              color: overloaded ? danger : muted,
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

  Widget _itemStats(Json display, {bool summary = false}) {
    final fields = [
      for (final row in jsonList(display[summary ? 'summary' : 'full']))
        if (row case [String label, String value]) (label, value),
    ];
    return V4Panel(
      padding: const EdgeInsets.all(10),
      child: LayoutBuilder(
        builder: (context, box) {
          const gap = 10.0;
          final columns = box.maxWidth >= 670
              ? 3
              : box.maxWidth >= 210
              ? 2
              : 1;
          final width = (box.maxWidth - gap * (columns - 1)) / columns;
          return Wrap(
            spacing: gap,
            runSpacing: 8,
            children: [
              for (final (label, value) in fields)
                SizedBox(
                  width: width,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      V4Text(
                        label,
                        color: muted,
                        style: const TextStyle(fontSize: 11),
                      ),
                      Text(
                        value,
                        style: TextStyle(
                          fontWeight: FontWeight.w600,
                          fontSize: summary ? 14 : 13,
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          );
        },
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
    final derived = jsonMap(jsonMap(view['equipmentDisplay'])['${item['id']}']);
    final display = jsonMap(derived[context.language.isEnglish ? 'en' : 'zh']);
    final calculation = display['calculation'] as String?;
    final equipmentId = item['equipment_id'] as String?;
    final baseName = ruleName({
      ...item,
      'id': equipmentId,
    }, language: context.language).replaceFirst(RegExp(r'\s*\+\d+$'), '');
    final currentCharges = integer(charges['current']);
    final maxCharges = integer(charges['max']);
    final rule = description(item, language: context.language);
    final notes = '${item['notes'] ?? ''}';
    final status = switch (mode) {
      'dropped' => l('在地上', 'Dropped'),
      'unconfirmed' => l('形态待确认', 'Fit unconfirmed'),
      'merged' => l('融入形态', 'Merged into form'),
      _ when view['polymorph'] == true => l('融入形态', 'Merged into form'),
      _ => equipped ? l('已装备', 'Equipped') : l('随身携带', 'Carried'),
    };
    final id = integer(item['id']);
    final showDetails = expandedDetails.contains(id);
    return V4Panel(
      padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 7,
        children: [
          Text(
            '$name ×${item['quantity']}',
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
          ),
          Wrap(
            spacing: 6,
            runSpacing: 4,
            children: [
              Tag(status, color: available && equipped ? gold : muted),
              if (rarity != null) Tag(l(rarity.$1, rarity.$2), color: gold),
            ],
          ),
          V4Text(
            [
              equipmentId == null
                  ? l('自定义物品 · 无基础装备', 'Custom item · No base equipment')
                  : l('基础装备：$baseName', 'Base equipment: $baseName'),
              if (unitWeight is num)
                l('单件 ${_mass(unitWeight)} lb', '${_mass(unitWeight)} lb each'),
              if (item['custom_weight'] != null) l('自定重量', 'Custom weight'),
            ].join(' · '),
            color: muted,
            style: const TextStyle(fontSize: 12),
          ),
          Wrap(
            spacing: 6,
            runSpacing: 5,
            children: [
              actionButton(
                equipped ? l('卸下', 'Unequip') : l('装备', 'Equip'),
                locked || !available
                    ? null
                    : () => _update(item, {'isEquipped': !equipped}),
              ),
              actionButton(
                l('修改物品', 'Edit item'),
                locked || edits.containsKey(id)
                    ? null
                    : () => _openEditor(view, item),
              ),
              actionButton(
                l('移除', 'Remove'),
                locked || removing != null ? null : () => _remove(item),
              ),
            ],
          ),
          if (jsonList(display['summary']).isNotEmpty)
            _itemStats(display, summary: true),
          if (calculation != null &&
              (dc.isEmpty ||
                  item['category'] == 'armor' ||
                  item['category'] == 'weapon'))
            V4Text(
              calculation,
              color: muted,
              style: const TextStyle(fontSize: 12),
            ),
          if (details['requiresAttunement'] == true || dc.isNotEmpty)
            Wrap(
              spacing: 6,
              runSpacing: 4,
              children: [
                if (details['requiresAttunement'] == true)
                  Tag(
                    details['attuned'] == true
                        ? l('已同调', 'Attuned')
                        : l('待同调', 'Attunement pending'),
                  ),
                if (dc.isNotEmpty)
                  Tag(
                    '${l('法术豁免 DC', 'Spell save DC')} +${dc['bonus']} · ${switch (dc['status']) {
                      'active' => l('已计入', 'Applied'),
                      'unattuned' => l('待同调，未计入', 'Not attuned; not applied'),
                      'unequipped' => l('未装备，未计入', 'Unequipped; not applied'),
                      _ => l('当前不可用，未计入', 'Unavailable; not applied'),
                    }}',
                    color: dc['status'] == 'active' ? gold : muted,
                  ),
              ],
            ),
          if (notes.isNotEmpty)
            Container(
              padding: const EdgeInsets.only(left: 9),
              decoration: BoxDecoration(
                border: Border(
                  left: BorderSide(color: context.v4Color(frame), width: 2),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  V4Text(
                    l(
                      'DM 说明 · 已保存 · 按文字处理',
                      'DM notes · saved · reference text',
                    ),
                    color: muted,
                    style: const TextStyle(fontSize: 12),
                  ),
                  Text(notes, maxLines: 2, overflow: TextOverflow.ellipsis),
                ],
              ),
            ),
          if (charges.isNotEmpty)
            Wrap(
              spacing: 7,
              runSpacing: 5,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Tag('${l('充能', 'Charges')} $currentCharges / $maxCharges'),
                for (final (delta, label) in [
                  (-1, l('消耗 1 次充能', 'Spend 1 charge')),
                  (1, l('恢复 1 次充能', 'Restore 1 charge')),
                ])
                  actionButton(
                    label,
                    locked ||
                            (delta < 0 && !available) ||
                            currentCharges + delta < 0 ||
                            currentCharges + delta > maxCharges
                        ? null
                        : () => _update(item, {
                            'itemDetails': {
                              ...details,
                              'charges': {
                                ...charges,
                                'current': currentCharges + delta,
                              },
                            },
                          }),
                  ),
                if (currentCharges == 0)
                  note(l('充能已用完', 'No charges remaining')),
              ],
            ),
          Align(
            alignment: Alignment.centerLeft,
            child: Semantics(
              key: ValueKey('inventory-details-$id'),
              expanded: showDetails,
              child: actionButton(
                showDetails
                    ? l('收起完整数据与效果', 'Collapse full data and effects')
                    : l('展开完整数据与效果', 'Expand full data and effects'),
                () => setState(() {
                  if (showDetails) {
                    expandedDetails.remove(id);
                  } else {
                    expandedDetails.add(id);
                  }
                }),
              ),
            ),
          ),
          Visibility(
            visible: showDetails,
            maintainState: true,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Divider(height: 12),
                if (jsonList(display['full']).isNotEmpty) _itemStats(display),
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 5),
                  child: note(
                    [
                      details['magical'] == true || bonus > 0
                          ? l('魔法物品', 'Magical item')
                          : l('未标记为魔法物品', 'Not marked as magical'),
                      if (rarity != null) l(rarity.$1, rarity.$2),
                    ].join(' · '),
                  ),
                ),
                if (rule.isNotEmpty)
                  ExpansionTile(
                    tilePadding: EdgeInsets.zero,
                    title: Text(
                      l('基础装备完整说明', 'Full base equipment description'),
                    ),
                    children: [SelectableText(rule)],
                  ),
                note(l('完整 DM 说明（已保存）', 'Full DM notes (saved)'), color: gold),
                SelectableText(
                  notes.isNotEmpty
                      ? notes
                      : l('未填写额外效果', 'No extra effects recorded'),
                ),
                if ('${charges['recharge'] ?? ''}'.isNotEmpty)
                  note('${l('充能恢复', 'Recharge')} · ${charges['recharge']}'),
              ],
            ),
          ),
          if (savedEdits.contains(id))
            Semantics(
              liveRegion: true,
              child: note(
                _receipt(l('修改已保存', 'Changes saved'), item: item),
                color: success,
              ),
            ),
          if (edits[id] case final Future<List<Json>> equipment) ...[
            const SizedBox(height: 9),
            _editor(view, equipment, locked, item: item),
          ],
        ],
      ),
    );
  }
}
