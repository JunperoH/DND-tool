import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'theme.dart';

List<Json> records(Object? value) => jsonList(value).map(jsonMap).toList();

Map<String, String> attackTargetOptions(
  Iterable<Object?> targets,
  DesktopLanguage language,
) {
  final recorded = <String, String>{};
  for (final target in targets.whereType<String>()) {
    final name = target.trim();
    if (name.isNotEmpty && name.length <= 100) {
      recorded.putIfAbsent(name.toLowerCase(), () => name);
    }
  }
  if (recorded.isEmpty) return const {};
  return {
    '': language.text('桌上新目标', 'New tabletop target'),
    for (final name in recorded.values) name: name,
  };
}

Iterable<Object?> markedAttackTargets(Json view) sync* {
  yield* jsonList(view['attackTargets']);
  for (final cast in records(view['casts'])) {
    final mark = jsonMap(cast['mark']);
    if (cast['markActive'] == true && mark['state'] == 'active') {
      yield mark['target'];
    }
  }
  final ranger = jsonMap(jsonMap(view['classActions'])['ranger']);
  yield jsonMap(ranger['attack'])['markTarget'];
}

String tableTargetName(
  String name,
  DesktopLanguage language, {
  int? number,
  Iterable<String> existing = const [],
}) {
  final trimmed = name.trim();
  if (trimmed.isNotEmpty) return trimmed;
  final label = language.text('桌上目标', 'Table target');
  if (number == null && existing.isEmpty) return label;
  var index = number ?? 1;
  final used = existing.map((value) => value.trim().toLowerCase()).toSet();
  while (used.contains('$label $index'.toLowerCase())) {
    index++;
  }
  return '$label $index';
}

List<String> tableTargetNames(
  Iterable<String> drafts,
  DesktopLanguage language,
) {
  final taken = drafts.where((name) => name.trim().isNotEmpty).toList();
  return [
    for (final (index, draft) in drafts.indexed)
      if (draft.trim().isNotEmpty)
        draft.trim()
      else
        _reserveTableTarget(language, index + 1, taken),
  ];
}

String _reserveTableTarget(
  DesktopLanguage language,
  int number,
  List<String> taken,
) {
  final name = tableTargetName('', language, number: number, existing: taken);
  taken.add(name);
  return name;
}

String? _firstText(Iterable<Object?> candidates) => candidates
    .whereType<String>()
    .where((value) => value.trim().isNotEmpty)
    .firstOrNull;

String? pairedRuleText(Object? value, DesktopLanguage language) {
  final labels = jsonList(value);
  return _firstText([
    if (language.isEnglish && labels.length > 1) labels[1],
    labels.firstOrNull,
  ]);
}

String ruleName(
  Json rule, {
  DesktopLanguage language = DesktopLanguage.chinese,
}) =>
    _firstText([
      if (language.isEnglish) ...[rule['name_en'], rule['nameEn']],
      rule['name_zh'],
      rule['name_en'],
      rule['name'],
      rule['nameEn'],
    ]) ??
    rule['id']?.toString() ??
    '—';

String description(
  Json rule, {
  DesktopLanguage language = DesktopLanguage.chinese,
}) =>
    _firstText([
      if (language.isEnglish) ...[
        rule['description_en'],
        rule['desc_en'],
        rule['descriptionEn'],
      ],
      rule['description_zh'],
      rule['desc_zh'],
      rule['description_en'],
      rule['desc_en'],
      rule['description'],
      rule['descriptionEn'],
    ]) ??
    '';

String circle(
  Object? level, {
  DesktopLanguage language = DesktopLanguage.chinese,
}) => level == 0
    ? language.text('戏法', 'Cantrip')
    : language.text('$level环', 'Level $level');
int integer(Object? value, [int fallback = 0]) =>
    value is num ? value.toInt() : fallback;
const damageNames = {
  'acid': '强酸',
  'bludgeoning': '钝击',
  'cold': '寒冷',
  'fire': '火焰',
  'force': '力场',
  'lightning': '闪电',
  'necrotic': '黯蚀',
  'piercing': '穿刺',
  'poison': '毒素',
  'psychic': '心灵',
  'radiant': '光耀',
  'slashing': '挥砍',
  'thunder': '雷鸣',
  'healing': '治疗',
};

String damageName(Object? value, DesktopLanguage language) {
  final id = value?.toString() ?? '';
  if (!language.isEnglish) return damageNames[id] ?? id;
  if (!damageNames.containsKey(id)) return id;
  return '${id[0].toUpperCase()}${id.substring(1)}';
}

String spellSlotLabel(Json slot, DesktopLanguage language) {
  final suffix = language.isEnglish ? 'En' : '';
  final label = slot['label$suffix'] ?? slot['label'];
  final availability = slot['availability$suffix'] ?? slot['availability'];
  return '$label · ${circle(slot['level'], language: language)} · $availability';
}

Widget heading(String title, {String? subtitle, Widget? trailing}) => Row(
  crossAxisAlignment: CrossAxisAlignment.start,
  children: [
    Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: v4HeadingStyle(25)),
          if (subtitle != null) V4Text(subtitle, color: muted),
        ],
      ),
    ),
    if (trailing != null) trailing,
  ],
);

Widget actionButton(
  String label,
  VoidCallback? onPressed, {
  bool primary = false,
}) => primary
    ? FilledButton(onPressed: onPressed, child: Text(label))
    : OutlinedButton(onPressed: onPressed, child: Text(label));

Widget note(String value, {Color color = muted}) =>
    V4Text(value, color: color, style: const TextStyle(height: 1.55));

Widget selector<T>(
  String title,
  T? value,
  Map<T, String> options,
  ValueChanged<T?>? change, {
  Set<T> disabled = const {},
}) => DropdownButtonFormField<T>(
  key: ValueKey((title, value, options.length)),
  initialValue: options.containsKey(value) ? value : null,
  isExpanded: true,
  decoration: InputDecoration(labelText: title),
  items: [
    for (final entry in options.entries)
      DropdownMenuItem(
        value: entry.key,
        enabled: !disabled.contains(entry.key),
        child: Text(entry.value, overflow: TextOverflow.ellipsis),
      ),
  ],
  onChanged: options.keys.every(disabled.contains) ? null : change,
);

class NativeList extends StatefulWidget {
  const NativeList({
    super.key,
    required this.title,
    required this.items,
    required this.itemBuilder,
    required this.detail,
    this.selectedOnly,
    this.filter,
    this.onPick,
    this.itemMeta,
    this.itemGroup,
    this.toggleChoice,
    this.detailAction,
    this.searchable = true,
    this.showSelectionFilter = true,
    this.scrollableDetail = false,
    this.detailInDialog = false,
  });
  final String title;
  final List<Json> items;
  final String Function(Json) itemBuilder;
  final Widget Function(Json) detail;
  final bool Function(Json)? selectedOnly;
  final bool Function(Json)? filter;
  final ValueChanged<Json>? onPick;
  final String? Function(Json)? itemMeta, itemGroup;
  final VoidCallback? Function(Json)? toggleChoice;
  final Widget Function(Json)? detailAction;
  final bool searchable, showSelectionFilter, scrollableDetail, detailInDialog;
  @override
  State<NativeList> createState() => _NativeListState();
}

class _NativeListState extends State<NativeList> {
  String? active;
  String search = '';
  bool onlySelected = false;

  void _showDetail(Json item) {
    final picked = widget.selectedOnly?.call(item) == true;
    final toggle = widget.toggleChoice?.call(item);
    showDialog<void>(
      context: context,
      builder: (dialog) => AlertDialog(
        scrollable: true,
        insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
        title: Text(widget.itemBuilder(item)),
        content: SizedBox(width: 440, child: widget.detail(item)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog),
            child: Text(dialog.l('关闭', 'Close')),
          ),
          if (toggle != null)
            FilledButton(
              onPressed: () {
                Navigator.pop(dialog);
                toggle();
              },
              child: Text(
                picked
                    ? dialog.l('取消选择', 'Deselect')
                    : dialog.l('选择', 'Select'),
              ),
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final items = widget.items
        .where(
          (item) =>
              (widget.filter?.call(item) ?? true) &&
              (!onlySelected || widget.selectedOnly!.call(item)) &&
              '${widget.itemBuilder(item)} ${item['name_en'] ?? ''} ${item['name_zh'] ?? ''} ${item['id']}'
                  .toLowerCase()
                  .contains(search),
        )
        .toList();
    final headings = <int, String>{};
    final counts = <String, int>{};
    String? previous;
    for (final (index, item) in items.indexed) {
      final group = widget.itemGroup?.call(item);
      if (group != null) {
        counts.update(group, (count) => count + 1, ifAbsent: () => 1);
        if (group != previous) headings[index] = group;
      }
      previous = group;
    }
    final selected =
        items.where((item) => item['id'] == active).firstOrNull ??
        (widget.toggleChoice == null
            ? null
            : items
                  .where((item) => widget.selectedOnly?.call(item) == true)
                  .firstOrNull) ??
        items.firstOrNull;
    final list = V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          PanelTitle(Icons.list_alt, widget.title),
          const SizedBox(height: 12),
          if (widget.searchable)
            TextField(
              decoration: InputDecoration(
                prefixIcon: const Icon(Icons.search, size: 18),
                hintText: context.l('搜索', 'Search'),
              ),
              onChanged: (value) =>
                  setState(() => search = value.trim().toLowerCase()),
            ),
          if (widget.showSelectionFilter && widget.selectedOnly != null)
            FilterChip(
              label: Text(context.l('仅已选', 'Selected only')),
              selected: onlySelected,
              onSelected: (value) => setState(() => onlySelected = value),
            ),
          const SizedBox(height: 8),
          SizedBox(
            height:
                (items.length * (widget.detailInDialog ? 52.0 : 47.0) +
                        headings.length * 25)
                    .clamp(52, 400),
            child: items.isEmpty
                ? Center(
                    child: V4Text(
                      context.l('没有匹配的条目', 'No matching entries'),
                      color: muted,
                    ),
                  )
                : ListView.builder(
                    primary: false,
                    itemCount: items.length,
                    itemBuilder: (_, index) {
                      final item = items[index];
                      final selectedNow = widget.detailInDialog
                          ? widget.selectedOnly?.call(item) == true
                          : item['id'] == selected?['id'];
                      final tile = Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: ListTile(
                          dense: true,
                          minTileHeight: widget.detailInDialog ? 48 : null,
                          selected: selectedNow,
                          selectedColor: context.v4Color(gold),
                          selectedTileColor: context.v4Color(selection),
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 9,
                          ),
                          visualDensity: VisualDensity.compact,
                          tileColor: context.v4Color(recess),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(6),
                            side: BorderSide(
                              color: context.v4Color(
                                selectedNow ? frame : hairline,
                              ),
                            ),
                          ),
                          title: Text(
                            widget.itemBuilder(item),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          trailing: _itemTrailing(context, item),
                          onTap: () {
                            if (widget.detailInDialog) {
                              _showDetail(item);
                            } else {
                              setState(() => active = item['id'] as String);
                            }
                            widget.onPick?.call(item);
                          },
                        ),
                      );
                      final group = headings[index];
                      return group == null
                          ? tile
                          : Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                Padding(
                                  padding: const EdgeInsets.fromLTRB(
                                    9,
                                    3,
                                    9,
                                    5,
                                  ),
                                  child: V4Text(
                                    '$group (${counts[group]})',
                                    color: muted,
                                    style: const TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                                tile,
                              ],
                            );
                    },
                  ),
          ),
        ],
      ),
    );
    if (widget.detailInDialog) return list;
    return TwoColumns(
      wideDetailHeight: widget.scrollableDetail
          ? (MediaQuery.sizeOf(context).height * .62).clamp(304.0, 608.0)
          : null,
      detailHeader: selected == null || widget.detailAction == null
          ? null
          : LayoutBuilder(
              key: const ValueKey('wizard-choice-detail-header'),
              builder: (context, constraints) {
                final title = widget.itemBuilder(selected);
                final subtitle =
                    [
                          if (!context.language.isEnglish &&
                              selected['name_en'] != title)
                            selected['name_en'],
                          widget.itemMeta?.call(selected),
                        ]
                        .whereType<String>()
                        .where((part) => part.isNotEmpty)
                        .join(' · ');
                final label = heading(
                  title,
                  subtitle: subtitle.isEmpty ? null : subtitle,
                );
                final action = widget.detailAction!(selected);
                return constraints.maxWidth < 355
                    ? Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        spacing: 7,
                        children: [label, action],
                      )
                    : Row(
                        spacing: 10,
                        children: [
                          Expanded(child: label),
                          action,
                        ],
                      );
              },
            ),
      left: list,
      right: selected == null
          ? V4Panel(child: Text(context.l('请选择条目。', 'Select an entry.')))
          : widget.scrollableDetail
          ? KeyedSubtree(
              key: ValueKey(('rule-detail', selected['id'])),
              child: widget.detail(selected),
            )
          : widget.detail(selected),
    );
  }

  Widget _itemTrailing(BuildContext context, Json item) {
    final picked = widget.selectedOnly?.call(item) == true;
    final meta = widget.itemMeta?.call(item);
    final toggle = widget.toggleChoice?.call(item);
    final title = widget.itemBuilder(item);
    final label = toggle == null
        ? picked
              ? context.l('已获得', 'Granted')
              : context.l('不可选择', 'Unavailable')
        : picked
        ? context.l('取消选择', 'Deselect')
        : context.l('选择', 'Select');
    final icon = Icon(picked ? Icons.check : Icons.chevron_right, size: 17);
    if (meta == null && widget.toggleChoice == null) return icon;
    return Row(
      mainAxisSize: MainAxisSize.min,
      spacing: 5,
      children: [
        if (meta != null)
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 136),
            child: Tooltip(
              message: meta,
              child: Text(
                meta,
                style: TextStyle(fontSize: 11, color: context.v4Color(muted)),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ),
        if (widget.toggleChoice == null)
          icon
        else
          Semantics(
            selected: picked,
            child: IconButton(
              tooltip: '$label · $title',
              onPressed: toggle == null
                  ? null
                  : () {
                      if (!widget.detailInDialog) {
                        setState(() => active = item['id'] as String);
                      }
                      toggle();
                    },
              color: context.v4Color(picked ? gold : brass),
              icon: Icon(picked ? Icons.check : Icons.add, size: 18),
              style: IconButton.styleFrom(
                minimumSize: Size.square(widget.detailInDialog ? 48 : 36),
                padding: EdgeInsets.zero,
                tapTargetSize: widget.detailInDialog
                    ? MaterialTapTargetSize.padded
                    : MaterialTapTargetSize.shrinkWrap,
              ),
            ),
          ),
      ],
    );
  }
}

Widget ruleDetail(
  Json entry, {
  Widget? footer,
  List<Widget> tags = const [],
  Widget? descriptionContent,
  bool embedded = false,
  bool showEmptyDescription = false,
}) => Builder(
  builder: (context) {
    final language = context.language;
    final name = ruleName(entry, language: language);
    final desc = description(entry, language: language);
    final more = _firstText([
      if (language.isEnglish) entry['higher_level_en'],
      entry['higher_level_zh'],
      entry['higher_level_en'],
    ]);
    final content = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (!embedded)
          heading(
            name,
            subtitle: !language.isEnglish && entry['name_en'] != name
                ? entry['name_en'] as String?
                : null,
          ),
        if (tags.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 9),
            child: Wrap(spacing: 7, runSpacing: 6, children: tags),
          ),
        if (!embedded) const Divider(),
        if (descriptionContent != null)
          descriptionContent
        else if (desc.isNotEmpty)
          note(desc, color: ink)
        else if (showEmptyDescription)
          note(context.l('暂无描述', 'No description available.')),
        if (more != null)
          Padding(padding: const EdgeInsets.only(top: 8), child: note(more)),
        if (footer != null) ...[const SizedBox(height: 12), footer],
      ],
    );
    return embedded ? content : V4Panel(child: content);
  },
);

Future<bool> confirm(
  BuildContext context,
  String title,
  String text, {
  String? action,
}) async =>
    await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Text(text),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(context.l('取消', 'Cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(action ?? context.l('确认', 'Confirm')),
          ),
        ],
      ),
    ) ??
    false;
