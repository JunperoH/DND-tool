import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'theme.dart';

const _filters = {
  'suggested': ('推荐', 'Suggested'),
  'spell': ('法术', 'Spells'),
  'favorite': ('收藏', 'Favorites'),
  'action': ('动作', 'Action'),
  'bonus': ('附赠', 'Bonus'),
  'reaction': ('反应', 'Reaction'),
  'other': ('特性', 'Features'),
  'all': ('全部', 'All'),
};

bool combatSpell(Json row) => jsonMap(row['spell']).isNotEmpty;

String? combatSlotId(Json row, String? chosen) {
  if (chosen != null) return chosen;
  final slots = records(row['slots']);
  return row['defaultSlotId'] as String? ??
      (slots.length == 1 ? slots.single['id'] as String : null);
}

Widget combatSlotPicker(
  BuildContext context,
  Json row,
  String? chosen,
  ValueChanged<String?>? change, {
  List<Json>? quickSlots,
}) {
  final language = context.language;
  final slots = {
    for (final slot in quickSlots ?? records(row['slots']))
      slot['id'] as String: slot,
  };
  final selected = combatSlotId(row, chosen);
  return selector<String>(
    language.text('法术位', 'Spell slot'),
    selected,
    {
      if (selected != null && !slots.containsKey(selected))
        selected: quickSlots == null
            ? language.text('所选法术位已不可用', 'Selected slot is unavailable')
            : language.text('查看施放选项', 'See cast options'),
      for (final entry in slots.entries)
        entry.key: spellSlotLabel(entry.value, language),
    },
    change,
    disabled: {
      if (selected != null && !slots.containsKey(selected)) selected,
      for (final entry in slots.entries)
        if (integer(entry.value['remaining']) <= 0) entry.key,
    },
  );
}

Json combatSummary(Json row, DesktopLanguage language) =>
    jsonMap(jsonMap(row['summary'])[language.isEnglish ? 'en' : 'zh']);

bool canOpenCombatAction(Json row) =>
    row['usable'] == true ||
    combatSpell(row) ||
    row['weapon'] != null ||
    row['classAbility'] != null ||
    jsonMap(row['preset']).isNotEmpty;

typedef CombatActionTool = ({
  String label,
  IconData icon,
  VoidCallback? onPressed,
});

class NativeCombatActions extends StatefulWidget {
  const NativeCombatActions({
    super.key,
    required this.view,
    required this.selected,
    required this.slots,
    required this.setSlot,
    required this.inspect,
    required this.use,
    required this.favorite,
    required this.busy,
    this.mobile = false,
    this.tools = const [],
  });

  final Json view;
  final String? selected;
  final Map<String, String> slots;
  final void Function(String, String) setSlot;
  final ValueChanged<Json> inspect, use, favorite;
  final bool busy, mobile;
  final List<CombatActionTool> tools;

  @override
  State<NativeCombatActions> createState() => _NativeCombatActionsState();
}

class _NativeCombatActionsState extends State<NativeCombatActions> {
  String query = '';
  static const defaultFilter = 'suggested';
  String filter = defaultFilter;
  String searchFilter = 'all';
  final search = TextEditingController();
  final searchFocus = FocusNode();
  bool searchOpen = false;

  @override
  void dispose() {
    searchFocus.dispose();
    search.dispose();
    super.dispose();
  }

  void _search(String value) => setState(() {
    if (query.isEmpty && value.trim().isNotEmpty) searchFilter = 'all';
    query = value.trim().toLowerCase();
  });

  void _clearSearch() {
    search.clear();
    _search('');
  }

  void _toggleSearch() {
    if (searchOpen || query.isNotEmpty) {
      searchFocus.unfocus();
      _clearSearch();
      setState(() => searchOpen = false);
    } else {
      setState(() => searchOpen = true);
      searchFocus.requestFocus();
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final language = context.language;
    final view = widget.view;
    final favorites = jsonList(view['favorites']).toSet();
    final all = {
      for (final row in [
        ...records(view['actions']),
        ...records(view['spells']),
      ])
        row['id']: row,
    };
    final suggested = [
      for (final id in jsonList(view['suggestedActions']))
        if (all[id] case final row?) row,
    ];
    final searching = query.isNotEmpty;
    final active = searching ? searchFilter : filter;
    final terms = query.split(RegExp(r'\s+'));
    final classes = jsonMap(view['classActions']);
    final druid = jsonMap(classes['druid']);
    final form = jsonMap(jsonMap(druid['shape'])['form']);
    final naturalActions = records(form['actions']);
    final naturalPlans = records(
      jsonMap(classes['druidControls'])['formActions'],
    );
    final formTerms = [
      form['name'],
      form['nameEn'],
      for (final action in naturalActions) action['nameEn'],
      for (final action in naturalPlans) action['name'],
    ];
    final formCategories = {
      if (form.isNotEmpty) ...['bonus', 'other'],
      if (naturalActions.isNotEmpty) 'action',
      if (naturalPlans.any((action) => action['melee'] == true)) 'reaction',
    };
    bool matchesSearch(Json row) {
      if (!searching) return true;
      final display = combatSummary(row, language);
      final text = [
        row['name'],
        row['nameEn'],
        row['description'],
        row['descriptionEn'],
        row['sourceId'],
        row['range'],
        jsonMap(row['spell'])['duration'],
        if (row['classAbility'] == 'wild-shape') ...formTerms,
        display['timing'],
        display['range'],
        display['roll'],
        display['damage'],
        display['duration'],
        if (display['concentration'] == true) '专注 concentration',
      ].whereType<String>().join(' ').toLowerCase();
      return terms.every(text.contains);
    }

    bool matchesFilter(Json row, String value) => switch (value) {
      'all' || 'suggested' => true,
      'spell' => combatSpell(row),
      'favorite' => favorites.contains(row['id']),
      _ =>
        row['category'] == value ||
            (row['classAbility'] == 'wild-shape' &&
                formCategories.contains(value)),
    };
    final results = all.values.where(matchesSearch).toList();
    final suggestions = suggested.where(matchesSearch).toList();
    final shown = active == 'suggested'
        ? suggestions
        : results.where((row) => matchesFilter(row, active)).toList();
    final groups = <String, List<Json>>{};
    if (active == 'suggested') {
      groups[''] = shown;
    } else {
      final groupLabels = {
        'action': l('动作', 'Actions'),
        'bonus': l('附赠动作', 'Bonus Actions'),
        'reaction': l('反应', 'Reactions'),
        'other': l('其他 / 特性', 'Other / Features'),
      };
      for (final entry in groupLabels.entries) {
        groups[entry.value] = shown
            .where(
              (row) =>
                  !combatSpell(row) &&
                  (row['category'] ?? 'other') == entry.key,
            )
            .toList();
      }
      final spells = shown.where(combatSpell);
      final levels =
          spells
              .map((row) => integer(jsonMap(row['spell'])['level']))
              .toSet()
              .toList()
            ..sort();
      for (final level in levels) {
        groups[level == 0
            ? l('戏法', 'Cantrips')
            : l('$level 环法术', 'Level $level spells')] = spells
            .where((row) => integer(jsonMap(row['spell'])['level']) == level)
            .toList();
      }
    }
    final filters = {
      for (final entry in _filters.entries)
        entry.key:
            '${l(entry.value.$1, entry.value.$2)} ${entry.key == 'suggested' ? suggestions.length : results.where((row) => matchesFilter(row, entry.key)).length}',
    };
    void selectFilter(String value) => setState(() {
      if (searching) {
        searchFilter = value;
      } else {
        filter = value;
      }
    });
    return LayoutBuilder(
      builder: (context, bounds) {
        final compact =
            widget.mobile &&
            (bounds.maxWidth < 560 || MediaQuery.sizeOf(context).height < 480);
        return V4Panel(
          padding: compact
              ? const EdgeInsets.fromLTRB(10, 4, 10, 10)
              : const EdgeInsets.all(13),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _toolbar(
                context,
                compact: compact,
                filters: filters,
                active: active,
                selectFilter: selectFilter,
              ),
              Divider(height: compact ? 7 : 13),
              if (!compact)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: Wrap(
                    spacing: 5,
                    runSpacing: 5,
                    children: [
                      for (final entry in filters.entries)
                        ChoiceChip(
                          key: ValueKey('combat-filter-${entry.key}'),
                          label: Text(entry.value),
                          selected: entry.key == active,
                          onSelected: (_) => selectFilter(entry.key),
                        ),
                    ],
                  ),
                ),
              if (shown.isEmpty) _emptyState(context, searching, active),
              for (final group in groups.entries)
                if (group.value.isNotEmpty) ...[
                  if (group.key.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(2, 6, 2, 4),
                      child: Row(
                        children: [
                          V4Icon(
                            Icons.circle,
                            size: 6,
                            color: _actionAccent(group.value.first),
                          ),
                          const SizedBox(width: 7),
                          Flexible(
                            child: V4Text(
                              language.isEnglish
                                  ? group.key.toUpperCase()
                                  : group.key,
                              color: muted,
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                letterSpacing: .6,
                              ),
                            ),
                          ),
                          const SizedBox(width: 7),
                          V4Text(
                            '(${group.value.length})',
                            color: muted,
                            style: v4NumericStyle(11),
                          ),
                        ],
                      ),
                    ),
                  for (final row in group.value)
                    _card(context, row, favorites.contains(row['id'])),
                ],
            ],
          ),
        );
      },
    );
  }

  Widget _emptyState(BuildContext context, bool searching, String active) {
    final l = context.l;
    final message = searching
        ? l('没有找到匹配的行动或法术。', 'No matching actions or spells.')
        : active == 'favorite'
        ? l(
            '还没有收藏行动，点击卡片右侧星标即可加入常用栏。',
            'No favorites yet. Click the star on a card to add it.',
          )
        : l('此分类下暂无可用行动。', 'No actions in this category.');
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 18),
      child: Column(
        spacing: 8,
        children: [
          V4Text(message, color: muted),
          if (searching || active != defaultFilter)
            actionButton(
              searching
                  ? l('清除搜索', 'Clear search')
                  : l('回到推荐', 'Back to suggested'),
              searching
                  ? _clearSearch
                  : () => setState(() => filter = defaultFilter),
            ),
        ],
      ),
    );
  }

  Widget _toolbar(
    BuildContext context, {
    required bool compact,
    required Map<String, String> filters,
    required String active,
    required ValueChanged<String> selectFilter,
  }) {
    final l = context.l;
    final title = PanelTitle(
      Icons.bolt_outlined,
      l('行动与法术', 'Actions & spells'),
    );
    final input = TextField(
      controller: search,
      focusNode: searchFocus,
      decoration: InputDecoration(
        prefixIcon: const Icon(Icons.search, size: 17),
        hintText: l(
          '搜索武器、法术、特性或伤害类型',
          'Search weapons, spells, features or damage',
        ),
        suffixIcon: search.text.isEmpty
            ? null
            : IconButton(
                tooltip: l('清除搜索', 'Clear search'),
                icon: const Icon(Icons.close, size: 18),
                onPressed: _clearSearch,
              ),
      ),
      onChanged: _search,
    );
    if (compact) {
      final showSearch = searchOpen || query.isNotEmpty;
      final touchStyle = IconButton.styleFrom(
        minimumSize: const Size.square(48),
      );
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 4,
        children: [
          Row(
            children: [
              Expanded(child: title),
              IconButton(
                style: touchStyle,
                tooltip: showSearch
                    ? l('关闭搜索', 'Close search')
                    : l('搜索行动与法术', 'Search actions & spells'),
                icon: Icon(showSearch ? Icons.close : Icons.search),
                onPressed: _toggleSearch,
              ),
              PopupMenuButton<String>(
                style: touchStyle,
                tooltip: l(
                  '筛选行动 · ${filters[active]}',
                  'Filter actions · ${filters[active]}',
                ),
                icon: Icon(
                  Icons.filter_list,
                  color: active == defaultFilter ? null : context.v4Color(gold),
                ),
                initialValue: active,
                onSelected: selectFilter,
                itemBuilder: (context) => [
                  for (final entry in filters.entries)
                    CheckedPopupMenuItem(
                      key: ValueKey('combat-filter-${entry.key}'),
                      value: entry.key,
                      checked: entry.key == active,
                      child: Text(entry.value),
                    ),
                ],
              ),
              if (widget.tools.isNotEmpty)
                PopupMenuButton<int>(
                  style: touchStyle,
                  tooltip: l('行动预设', 'Action presets'),
                  onSelected: (index) => widget.tools[index].onPressed?.call(),
                  itemBuilder: (context) => [
                    for (final (index, tool) in widget.tools.indexed)
                      PopupMenuItem(
                        value: index,
                        enabled: tool.onPressed != null,
                        child: Text(tool.label),
                      ),
                  ],
                ),
            ],
          ),
          if (showSearch) input,
        ],
      );
    }
    final tools = Wrap(
      spacing: 6,
      runSpacing: 6,
      children: [
        for (final tool in widget.tools)
          OutlinedButton.icon(
            onPressed: tool.onPressed,
            icon: Icon(tool.icon, size: 15),
            label: Text(tool.label),
          ),
      ],
    );
    final english = context.language.isEnglish;
    final scaler = MediaQuery.textScalerOf(context);
    final titleWidth = scaler.scale(english ? 169 : 142);
    final toolWidth = scaler.scale(english ? 146 : 115);
    return LayoutBuilder(
      builder: (context, bounds) {
        if (bounds.maxWidth >=
            titleWidth + 204 + toolWidth * widget.tools.length) {
          return Row(
            children: [
              SizedBox(width: titleWidth, child: title),
              const SizedBox(width: 8),
              Expanded(child: input),
              if (widget.tools.isNotEmpty) ...[const SizedBox(width: 8), tools],
            ],
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 8,
          children: [title, input, if (widget.tools.isNotEmpty) tools],
        );
      },
    );
  }

  Color _actionAccent(Json row) => combatSpell(row)
      ? arcane
      : switch (row['category']) {
          'reaction' => violet,
          'bonus' => warning,
          _ => brass,
        };

  Widget _card(BuildContext context, Json row, bool favorite) {
    final language = context.language;
    final l = language.text;
    final id = row['id'] as String;
    final name = ruleName(row, language: language);
    final spell = combatSpell(row);
    final slots = {for (final slot in records(row['slots'])) slot['id']: slot};
    final quickSlotIds = row['quickSlotIds'] as List?;
    final quickSlots = quickSlotIds == null
        ? null
        : [
            for (final id in quickSlotIds)
              if (slots[id] case final slot?) slot,
          ];
    final showSlot =
        spell &&
        (row.containsKey('quickSlotIds')
            ? quickSlots != null && integer(jsonMap(row['spell'])['level']) > 0
            : slots.isNotEmpty);
    final weapon = jsonMap(row['weapon']).isNotEmpty;
    final summary = combatSummary(row, language);
    final selected = id == widget.selected;
    Widget tag(String key, {Color color = muted, bool numeric = false}) =>
        Tag('${summary[key]}', color: color, numeric: numeric);
    final has = (String key) => (summary[key] as String?)?.isNotEmpty ?? false;
    final accent = _actionAccent(row);
    final glyphColor = spell
        ? arcane
        : weapon
        ? brass
        : warning;
    final inspect = Semantics(
      button: true,
      selected: selected,
      label: l('查看 $name 的规则', 'Read $name rules'),
      child: InkWell(
        key: ValueKey('inspect-$id'),
        onTap: () => widget.inspect(row),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(11, 8, 7, 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 6,
                runSpacing: 4,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  DecoratedBox(
                    decoration: BoxDecoration(
                      color: context.v4Color(glyphColor).withValues(alpha: .10),
                      border: Border.all(
                        color: context
                            .v4Color(glyphColor)
                            .withValues(alpha: .42),
                      ),
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(3),
                      child: V4Icon(
                        spell
                            ? Icons.auto_awesome_outlined
                            : weapon
                            ? Icons.gpp_good_outlined
                            : Icons.bolt_outlined,
                        size: 13,
                        color: glyphColor,
                      ),
                    ),
                  ),
                  Text(
                    name,
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  if (has('timing')) tag('timing'),
                  if (summary['concentration'] == true)
                    Tag(l('专注', 'Conc'), color: success),
                  if (has('availability')) tag('availability', color: danger),
                ],
              ),
              const SizedBox(height: 4),
              Wrap(
                spacing: 5,
                runSpacing: 4,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  if (has('roll')) tag('roll', color: brass, numeric: true),
                  if (has('damage'))
                    tag('damage', color: danger, numeric: true),
                  if (has('range')) note('${summary['range']}'),
                  if (!has('roll') && !has('damage') && !has('range'))
                    note(l('点击查看规则与触发条件', 'Click to read rules & triggers')),
                  if (!spell && has('cost')) note('· ${summary['cost']}'),
                ],
              ),
            ],
          ),
        ),
      ),
    );
    final VoidCallback? use = widget.busy ? null : () => widget.use(row);
    final useLabel = spell
        ? l('施放', 'Cast')
        : weapon
        ? l('攻击', 'Attack')
        : l('使用', 'Use');
    final buttonLabel = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (spell) ...[
          const Icon(Icons.bolt, size: 14),
          const SizedBox(width: 4),
        ],
        Text(useLabel),
        if (!spell) ...[
          const SizedBox(width: 4),
          const Icon(Icons.chevron_right, size: 14),
        ],
      ],
    );
    final slot = !showSlot
        ? null
        : (quickSlots?.isEmpty ?? slots.isEmpty)
        ? note(l('无可用法术位', 'No slots available'))
        : SizedBox(
            width: 160,
            child: combatSlotPicker(
              context,
              row,
              widget.slots[id],
              widget.busy
                  ? null
                  : (value) {
                      if (value != null) widget.setSlot(id, value);
                    },
              quickSlots: quickSlots,
            ),
          );
    final buttons = <Widget>[
      if (canOpenCombatAction(row))
        KeyedSubtree(
          key: ValueKey('use-$id'),
          child: spell
              ? FilledButton(
                  onPressed: use,
                  style: FilledButton.styleFrom(
                    padding: const EdgeInsets.symmetric(horizontal: 10),
                  ),
                  child: buttonLabel,
                )
              : OutlinedButton(
                  onPressed: use,
                  style: OutlinedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(horizontal: 10),
                  ),
                  child: buttonLabel,
                ),
        ),
      IconButton(
        tooltip: favorite
            ? l('取消收藏 $name', 'Unfavorite $name')
            : l('收藏 $name', 'Favorite $name'),
        style: IconButton.styleFrom(
          fixedSize: Size.square(widget.mobile ? 48 : 34),
          minimumSize: Size.square(widget.mobile ? 48 : 34),
          padding: EdgeInsets.zero,
          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        ),
        isSelected: favorite,
        icon: const Icon(Icons.star_border, size: 16),
        selectedIcon: const Icon(Icons.star, size: 16),
        color: favorite ? context.v4Color(gold) : null,
        onPressed: widget.busy ? null : () => widget.favorite(row),
      ),
    ];
    Widget controlWrap(List<Widget> children) => Wrap(
      spacing: 6,
      runSpacing: 4,
      alignment: WrapAlignment.end,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: children,
    );
    final controls = Padding(
      padding: const EdgeInsets.fromLTRB(7, 5, 6, 5),
      child: controlWrap([?slot, ...buttons]),
    );
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Material(
        key: ValueKey('combat-card-$id'),
        color: context.v4Color(selected ? raised : recess),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(8),
          side: BorderSide(color: context.v4Color(selected ? gold : hairline)),
        ),
        clipBehavior: Clip.antiAlias,
        child: Stack(
          children: [
            Positioned(
              top: 6,
              bottom: 6,
              left: 0,
              width: 3,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: context.v4Color(accent),
                  borderRadius: const BorderRadius.horizontal(
                    right: Radius.circular(3),
                  ),
                ),
              ),
            ),
            LayoutBuilder(
              builder: (context, size) {
                if (size.maxWidth >= (showSlot ? 500 : 340)) {
                  return Row(
                    children: [
                      Expanded(child: inspect),
                      ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 310),
                        child: controls,
                      ),
                    ],
                  );
                }
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    inspect,
                    if (slot == null)
                      Align(alignment: Alignment.centerRight, child: controls)
                    else
                      Padding(
                        padding: const EdgeInsets.fromLTRB(11, 5, 6, 5),
                        child: Row(
                          spacing: 6,
                          children: [
                            Expanded(
                              child: Align(
                                alignment: Alignment.centerLeft,
                                child: slot,
                              ),
                            ),
                            controlWrap(buttons),
                          ],
                        ),
                      ),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}
