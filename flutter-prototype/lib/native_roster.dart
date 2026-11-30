import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'theme.dart';

enum _RosterSort { recent, level, name }

String? _readableId(Object? id) => id is String
    ? id
          .replaceAll('-', ' ')
          .replaceAllMapped(RegExp(r'\b\w'), (match) => match[0]!.toUpperCase())
    : null;

class NativeRoster extends StatefulWidget {
  const NativeRoster({
    super.key,
    required this.rows,
    required this.busy,
    required this.open,
    required this.edit,
    required this.copy,
    required this.export,
  });

  final List<Json> rows;
  final bool busy;
  final ValueChanged<Json> open, edit, copy, export;

  @override
  State<NativeRoster> createState() => _NativeRosterState();
}

class _NativeRosterState extends State<NativeRoster> {
  final search = TextEditingController();
  _RosterSort sort = _RosterSort.recent;
  String? classFilter;

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  Map<String, String> _classes(Json row, DesktopLanguage language) {
    final labels = records(row['classNames']);
    final mainClass = row['class_id'] as String?;
    if (labels.isEmpty) {
      return {if (mainClass != null) mainClass: _readableId(mainClass)!};
    }
    final locale = language.locale.languageCode;
    return {
      for (final (index, entry) in labels.indexed)
        if (entry['en'] case final String english)
          (entry['id'] as String? ??
                  (index == 0
                      ? mainClass ?? english.toLowerCase()
                      : english.toLowerCase())):
              '${entry[locale] ?? english}',
    };
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final language = context.language;
    final locale = language.locale.languageCode;
    final classOptions = {
      for (final row in widget.rows) ..._classes(row, language),
    };
    final filter = classOptions.containsKey(classFilter) ? classFilter : null;
    final terms = search.text.trim().toLowerCase().split(RegExp(r'\s+'));
    final visible = widget.rows.where((row) {
      final names = [
        row['name'],
        row['player_name'],
        row['race_id'],
        row['class_id'],
        _readableId(row['race_id']),
        _readableId(row['class_id']),
        ...jsonMap(row['raceName']).values,
        for (final label in records(row['classNames'])) ...[
          label['id'],
          _readableId(label['id']),
          label['zh'],
          label['en'],
        ],
      ].whereType<String>().join(' ').toLowerCase();
      return terms.every(names.contains) &&
          (filter == null || _classes(row, language).containsKey(filter));
    }).toList();
    if (sort != _RosterSort.recent) {
      int? nameRank(Json row) => jsonMap(row['nameOrder'])[locale] as int?;
      final localizedOrder = visible.every((row) => nameRank(row) != null);
      visible.sort((a, b) {
        final nameOrder = localizedOrder
            ? nameRank(a)!.compareTo(nameRank(b)!)
            : '${a['name']}'.toLowerCase().compareTo(
                '${b['name']}'.toLowerCase(),
              );
        if (sort == _RosterSort.name) return nameOrder;
        final levelOrder = integer(b['level']).compareTo(integer(a['level']));
        return levelOrder == 0 ? nameOrder : levelOrder;
      });
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        V4Panel(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              LayoutBuilder(
                builder: (context, bounds) {
                  final inline =
                      MediaQuery.sizeOf(context).width >= 640 &&
                      bounds.maxWidth >= 530;
                  return Wrap(
                    spacing: 10,
                    runSpacing: 8,
                    children: [
                      SizedBox(
                        width: inline ? bounds.maxWidth - 230 : bounds.maxWidth,
                        child: TextField(
                          controller: search,
                          onChanged: (_) => setState(() {}),
                          decoration: InputDecoration(
                            labelText: l(
                              '搜索角色、玩家或职业',
                              'Search names, players, or classes',
                            ),
                            prefixIcon: const Icon(Icons.search, size: 18),
                            suffixIcon: search.text.isEmpty
                                ? null
                                : IconButton(
                                    icon: const Icon(Icons.close, size: 18),
                                    tooltip: l('清除搜索', 'Clear search'),
                                    onPressed: () => setState(search.clear),
                                  ),
                          ),
                        ),
                      ),
                      SizedBox(
                        width: bounds.maxWidth.clamp(0.0, 220.0),
                        child: selector(
                          l('角色排序方式', 'Sort characters'),
                          sort,
                          {
                            _RosterSort.recent: l('最近更新', 'Recently updated'),
                            _RosterSort.level: l(
                              '等级从高到低',
                              'Level (high to low)',
                            ),
                            _RosterSort.name: l('按姓名排序', 'Name (A to Z)'),
                          },
                          (value) => setState(
                            () => sort = value ?? _RosterSort.recent,
                          ),
                        ),
                      ),
                    ],
                  );
                },
              ),
              if (classOptions.length > 1) ...[
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 4,
                  children: [
                    ChoiceChip(
                      label: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(l('全部职业', 'All classes')),
                          const SizedBox(width: 5),
                          V4Text(
                            '${widget.rows.length}',
                            color: brass,
                            style: const TextStyle(fontSize: 11),
                          ),
                        ],
                      ),
                      selected: filter == null,
                      onSelected: (_) => setState(() => classFilter = null),
                    ),
                    for (final entry in classOptions.entries)
                      ChoiceChip(
                        label: Text(entry.value),
                        selected: filter == entry.key,
                        onSelected: (_) =>
                            setState(() => classFilter = entry.key),
                      ),
                  ],
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 12),
        if (visible.isEmpty)
          V4Panel(
            child: Center(
              child: note(l('没有匹配的角色。', 'No matching characters.')),
            ),
          )
        else
          LayoutBuilder(
            builder: (context, bounds) {
              const gap = 12.0;
              final count = bounds.maxWidth >= 1000
                  ? 3
                  : bounds.maxWidth >= 620
                  ? 2
                  : 1;
              final width = (bounds.maxWidth - gap * (count - 1)) / count;
              return Wrap(
                spacing: gap,
                runSpacing: gap,
                children: [
                  for (final row in visible)
                    SizedBox(
                      key: ValueKey('roster-card-${row['id']}'),
                      width: width,
                      child: _card(context, row),
                    ),
                ],
              );
            },
          ),
      ],
    );
  }

  Widget _card(BuildContext context, Json row) {
    final l = context.l;
    final language = context.language;
    final title = '${row['name']}';
    final race = jsonMap(row['raceName']);
    final ancestry =
        race[language.locale.languageCode] ?? _readableId(row['race_id']);
    final classes = _classes(row, language).values.join(' / ');
    final summary = [
      if (ancestry != null) '$ancestry',
      classes,
    ].where((value) => value.isNotEmpty).join(' · ');
    final status = jsonMap(row['status']);
    final hp = integer(status['hp']), maximum = integer(status['maxHp']);
    final temp = integer(status['tempHp']);
    final ratio = maximum != 0 ? (hp / maximum).clamp(0.0, 1.0) : 1.0;
    final hpColor = ratio <= .25
        ? danger
        : ratio <= .5
        ? brass
        : success;
    final life = switch (status['life']) {
      'dead' => l('死亡', 'Dead'),
      'dying' => l('濒死', 'Dying'),
      'stable' => l('稳定', 'Stable'),
      _ => '',
    };
    VoidCallback? run(ValueChanged<Json> action) =>
        widget.busy ? null : () => action(row);
    final compactAction = IconButton.styleFrom(
      minimumSize: const Size(32, 32),
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
    );
    return V4Panel(
      padding: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Material(
            type: MaterialType.transparency,
            child: InkWell(
              onTap: run(widget.open),
              borderRadius: const BorderRadius.vertical(
                top: Radius.circular(10),
              ),
              child: Padding(
                padding: const EdgeInsets.all(15),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Container(
                          width: 44,
                          height: 44,
                          decoration: BoxDecoration(
                            color: context.v4Color(recess),
                            border: Border.all(color: context.v4Color(frame)),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Stack(
                            alignment: Alignment.center,
                            children: [
                              const V4Icon(
                                Icons.shield_outlined,
                                color: brass,
                                size: 28,
                              ),
                              V4Text(
                                '${row['level']}',
                                color: gold,
                                style: v4NumericStyle(
                                  11,
                                  weight: FontWeight.w700,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                title,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: v4HeadingStyle(18),
                              ),
                              Text(
                                summary.isEmpty
                                    ? 'Lv.${row['level']}'
                                    : summary,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 12,
                                  color: context.v4Color(muted),
                                ),
                              ),
                              if (row['player_name'] case final String player
                                  when player.isNotEmpty)
                                Text(
                                  l('玩家 · $player', 'Player · $player'),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 11,
                                    color: context.v4Color(muted),
                                  ),
                                ),
                            ],
                          ),
                        ),
                        const V4Icon(
                          Icons.arrow_forward,
                          color: brass,
                          size: 16,
                        ),
                      ],
                    ),
                    if (status.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          V4Icon(
                            Icons.favorite_border,
                            color: hpColor,
                            size: 13,
                          ),
                          Text(
                            '$hp / ${status['maxHp'] ?? '—'}',
                            style: v4NumericStyle(12, weight: FontWeight.w700),
                          ),
                          if (temp > 0)
                            V4Text(
                              '+$temp',
                              color: arcane,
                              style: const TextStyle(fontSize: 12),
                            ),
                          if (life.isNotEmpty) Tag(life, color: danger),
                          if (status['concentrationDc'] case final num dc)
                            Tag('DC $dc', color: brass),
                        ],
                      ),
                      const SizedBox(height: 6),
                      LinearProgressIndicator(
                        value: ratio,
                        minHeight: 4,
                        borderRadius: BorderRadius.circular(4),
                        color: context.v4Color(hpColor),
                        backgroundColor: context.v4Color(recess),
                        semanticsLabel: l('生命值', 'Hit points'),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
          const Divider(height: 1),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 6,
              runSpacing: 5,
              children: [
                FilledButton(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(0, 32),
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    padding: const EdgeInsets.symmetric(horizontal: 10),
                    textStyle: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  onPressed: run(widget.open),
                  child: Text(l('打开角色', 'Open character')),
                ),
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      style: compactAction,
                      tooltip: l('编辑 $title', 'Edit $title'),
                      icon: const Icon(Icons.edit_outlined, size: 15),
                      onPressed: run(widget.edit),
                    ),
                    IconButton(
                      style: compactAction,
                      tooltip: l('复制 $title', 'Copy $title'),
                      icon: const Icon(Icons.copy_outlined, size: 15),
                      onPressed: run(widget.copy),
                    ),
                    IconButton(
                      style: compactAction,
                      tooltip: l('导出 $title', 'Export $title'),
                      icon: const Icon(Icons.download_outlined, size: 15),
                      onPressed: run(widget.export),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
