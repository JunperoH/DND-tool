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
  ValueChanged<String?>? change,
) {
  final language = context.language;
  final slots = {
    for (final slot in records(row['slots'])) slot['id'] as String: slot,
  };
  final selected = combatSlotId(row, chosen);
  return selector<String>(
    language.text('法术位', 'Spell slot'),
    selected,
    {
      if (selected != null && !slots.containsKey(selected))
        selected: language.text('所选法术位已不可用', 'Selected slot is unavailable'),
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
    this.classOnly = false,
  });

  final Json view;
  final String? selected;
  final Map<String, String> slots;
  final void Function(String, String) setSlot;
  final ValueChanged<Json> inspect, use, favorite;
  final bool busy, classOnly;

  @override
  State<NativeCombatActions> createState() => _NativeCombatActionsState();
}

class _NativeCombatActionsState extends State<NativeCombatActions> {
  String query = '';
  late String filter = widget.classOnly ? 'all' : 'suggested';
  String searchFilter = 'all';
  final search = TextEditingController();

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  void _search(String value) => setState(() {
    if (query.isEmpty && value.trim().isNotEmpty) searchFilter = 'all';
    query = value.trim().toLowerCase();
  });

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final language = context.language;
    final view = widget.view;
    final favorites = jsonList(view['favorites']).toSet();
    final all = {
      for (final row in [
        ...records(view['actions']),
        if (!widget.classOnly) ...records(view['spells']),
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
    bool matchesSearch(Json row) {
      if (!searching) return true;
      final display = combatSummary(row, language);
      final text = [
        row['name'],
        row['nameEn'],
        row['description'],
        row['descriptionEn'],
        row['sourceId'],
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
      _ => row['category'] == value,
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
      for (final category in const ['action', 'bonus', 'reaction', 'other']) {
        groups[l(_filters[category]!.$1, _filters[category]!.$2)] = shown
            .where(
              (row) =>
                  !combatSpell(row) && (row['category'] ?? 'other') == category,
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
    return V4Panel(
      padding: const EdgeInsets.all(13),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          PanelTitle(
            Icons.bolt_outlined,
            widget.classOnly
                ? l('职业行动', 'Class action list')
                : l('行动与法术', 'Actions & spells'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: search,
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
                      onPressed: () {
                        search.clear();
                        _search('');
                      },
                    ),
            ),
            onChanged: _search,
          ),
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Wrap(
              spacing: 5,
              runSpacing: 5,
              children: [
                for (final entry in _filters.entries)
                  if (!widget.classOnly ||
                      entry.key != 'spell' && entry.key != 'suggested')
                    ChoiceChip(
                      key: ValueKey('combat-filter-${entry.key}'),
                      label: Text(
                        '${l(entry.value.$1, entry.value.$2)} ${entry.key == 'suggested' ? suggestions.length : results.where((row) => matchesFilter(row, entry.key)).length}',
                      ),
                      selected: entry.key == active,
                      onSelected: (_) => setState(() {
                        if (searching) {
                          searchFilter = entry.key;
                        } else {
                          filter = entry.key;
                        }
                      }),
                    ),
              ],
            ),
          ),
          if (shown.isEmpty) note(l('没有符合条件的行动。', 'No matching actions.')),
          for (final group in groups.entries)
            if (group.value.isNotEmpty) ...[
              if (group.key.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.fromLTRB(2, 6, 2, 4),
                  child: note(group.key),
                ),
              for (final row in group.value)
                _card(context, row, favorites.contains(row['id'])),
            ],
        ],
      ),
    );
  }

  Widget _card(BuildContext context, Json row, bool favorite) {
    final language = context.language;
    final l = language.text;
    final id = row['id'] as String;
    final name = ruleName(row, language: language);
    final spell = combatSpell(row);
    final weapon = jsonMap(row['weapon']).isNotEmpty;
    final summary = combatSummary(row, language);
    final selected = id == widget.selected;
    Widget tag(String key, {Color color = muted}) =>
        Tag('${summary[key]}', color: color);
    final has = (String key) => (summary[key] as String?)?.isNotEmpty ?? false;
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
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              button: true,
              selected: selected,
              child: InkWell(
                key: ValueKey('inspect-$id'),
                onTap: () => widget.inspect(row),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(10, 9, 10, 5),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          V4Icon(
                            spell
                                ? Icons.auto_awesome_outlined
                                : weapon
                                ? Icons.gpp_good_outlined
                                : Icons.bolt_outlined,
                            size: 17,
                            color: spell ? arcane : gold,
                          ),
                          const SizedBox(width: 7),
                          Expanded(
                            child: Text(
                              name,
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                          const Icon(Icons.chevron_right, size: 16),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Wrap(
                        spacing: 5,
                        runSpacing: 4,
                        children: [
                          if (has('timing')) tag('timing'),
                          if (summary['concentration'] == true)
                            Tag(l('专注', 'Conc'), color: success),
                          if (has('availability'))
                            tag('availability', color: danger),
                          if (has('roll')) tag('roll', color: brass),
                          if (has('damage')) tag('damage', color: danger),
                          if (has('range')) note('${summary['range']}'),
                          if (!spell && has('cost')) note('${summary['cost']}'),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(10, 4, 6, 6),
              child: Wrap(
                spacing: 7,
                runSpacing: 6,
                alignment: WrapAlignment.end,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  if (spell && records(row['slots']).isNotEmpty)
                    SizedBox(
                      width: 202,
                      child: combatSlotPicker(
                        context,
                        row,
                        widget.slots[id],
                        widget.busy
                            ? null
                            : (value) {
                                if (value != null) widget.setSlot(id, value);
                              },
                      ),
                    ),
                  if (canOpenCombatAction(row))
                    KeyedSubtree(
                      key: ValueKey('use-$id'),
                      child: actionButton(
                        spell
                            ? l('施放', 'Cast')
                            : weapon
                            ? l('攻击', 'Attack')
                            : l('使用', 'Use'),
                        widget.busy ? null : () => widget.use(row),
                        primary: spell,
                      ),
                    ),
                  IconButton(
                    tooltip: favorite
                        ? l('取消收藏 $name', 'Unfavorite $name')
                        : l('收藏 $name', 'Favorite $name'),
                    icon: Icon(
                      favorite ? Icons.star : Icons.star_border,
                      size: 18,
                    ),
                    color: favorite ? context.v4Color(gold) : null,
                    onPressed: widget.busy ? null : () => widget.favorite(row),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
