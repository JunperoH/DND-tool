import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'theme.dart';

List<Json> records(Object? value) => jsonList(value).map(jsonMap).toList();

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
          Text(
            title,
            style: const TextStyle(fontSize: 25, fontWeight: FontWeight.w800),
          ),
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
    this.searchable = true,
  });
  final String title;
  final List<Json> items;
  final String Function(Json) itemBuilder;
  final Widget Function(Json) detail;
  final bool Function(Json)? selectedOnly;
  final bool Function(Json)? filter;
  final ValueChanged<Json>? onPick;
  final bool searchable;
  @override
  State<NativeList> createState() => _NativeListState();
}

class _NativeListState extends State<NativeList> {
  String? active;
  String search = '';
  bool onlySelected = false;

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
    final selected =
        items.where((item) => item['id'] == active).firstOrNull ??
        items.firstOrNull;
    return TwoColumns(
      left: V4Panel(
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
            if (widget.selectedOnly != null)
              FilterChip(
                label: Text(context.l('仅已选', 'Selected only')),
                selected: onlySelected,
                onSelected: (value) => setState(() => onlySelected = value),
              ),
            const SizedBox(height: 8),
            SizedBox(
              height: (items.length * 47.0).clamp(52, 400),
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
                        final selectedNow = item['id'] == selected?['id'];
                        return Padding(
                          padding: const EdgeInsets.only(bottom: 4),
                          child: ListTile(
                            dense: true,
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
                            trailing: Icon(
                              widget.selectedOnly?.call(item) == true
                                  ? Icons.check
                                  : Icons.chevron_right,
                              size: 17,
                            ),
                            onTap: () {
                              setState(() => active = item['id'] as String);
                              widget.onPick?.call(item);
                            },
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
      right: selected == null
          ? V4Panel(child: Text(context.l('请选择条目。', 'Select an entry.')))
          : widget.detail(selected),
    );
  }
}

Widget ruleDetail(Json entry, {Widget? footer, List<Widget> tags = const []}) =>
    Builder(
      builder: (context) {
        final language = context.language;
        final name = ruleName(entry, language: language);
        final desc = description(entry, language: language);
        final more = _firstText([
          if (language.isEnglish) entry['higher_level_en'],
          entry['higher_level_zh'],
          entry['higher_level_en'],
        ]);
        return V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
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
              const Divider(),
              if (desc.isNotEmpty) note(desc, color: ink),
              if (more != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: note(more),
                ),
              if (footer != null) ...[const SizedBox(height: 12), footer],
            ],
          ),
        );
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
