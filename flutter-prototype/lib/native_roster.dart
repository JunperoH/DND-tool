import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'theme.dart';

enum _RosterSort { recent, level, name }

class NativeRoster extends StatefulWidget {
  const NativeRoster({
    super.key,
    required this.rows,
    required this.busy,
    required this.open,
    required this.edit,
    required this.copy,
    required this.export,
    required this.remove,
  });

  final List<Json> rows;
  final bool busy;
  final ValueChanged<Json> open, edit, copy, export, remove;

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
    if (labels.isEmpty) return {if (mainClass != null) mainClass: mainClass};
    final locale = language.locale.languageCode;
    return {
      for (final (index, entry) in labels.indexed)
        if (entry['en'] case final String english)
          (index == 0
                  ? mainClass ?? english.toLowerCase()
                  : english.toLowerCase()):
              '${entry[locale] ?? english}',
    };
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final language = context.language;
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
        ...jsonMap(row['raceName']).values,
        for (final label in records(row['classNames'])) ...label.values,
      ].whereType<String>().join(' ').toLowerCase();
      return terms.every(names.contains) &&
          (filter == null || _classes(row, language).containsKey(filter));
    }).toList();
    if (sort != _RosterSort.recent) {
      visible.sort((a, b) {
        final nameOrder = '${a['name']}'.toLowerCase().compareTo(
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
              PanelTitle(Icons.people_outline, l('角色列表', 'Characters')),
              const SizedBox(height: 10),
              Wrap(
                spacing: 10,
                runSpacing: 8,
                children: [
                  SizedBox(
                    width: 400,
                    child: TextField(
                      controller: search,
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(
                        labelText: l('搜索角色', 'Search characters'),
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
                    width: 220,
                    child: selector(
                      l('角色排序方式', 'Sort characters'),
                      sort,
                      {
                        _RosterSort.recent: l('最近更新', 'Recently updated'),
                        _RosterSort.level: l('等级从高到低', 'Level (high to low)'),
                        _RosterSort.name: l('按姓名排序', 'Name (A to Z)'),
                      },
                      (value) =>
                          setState(() => sort = value ?? _RosterSort.recent),
                    ),
                  ),
                ],
              ),
              if (classOptions.length > 1) ...[
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 4,
                  children: [
                    ChoiceChip(
                      label: Text(l('全部职业', 'All classes')),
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
            child: note(l('没有符合条件的角色。', 'No characters match your filters.')),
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
    final ancestry = race[language.locale.languageCode] ?? row['race_id'];
    final summary = [
      if (ancestry != null) '$ancestry',
      ..._classes(row, language).values,
    ].where((value) => value.isNotEmpty).join(' · ');
    final status = jsonMap(row['status']);
    final hp = integer(status['hp']), maximum = integer(status['maxHp']);
    final temp = integer(status['tempHp']);
    final ratio = maximum > 0 ? (hp / maximum).clamp(0.0, 1.0) : 0.0;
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
    return V4Panel(
      padding: const EdgeInsets.all(13),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            onTap: run(widget.open),
            borderRadius: BorderRadius.circular(7),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Column(
                  children: [
                    const V4Icon(Icons.shield_outlined, color: brass, size: 24),
                    V4Text('Lv.${row['level']}', color: gold),
                  ],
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
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      if (summary.isNotEmpty)
                        Text(
                          summary,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      if (row['player_name'] case final String player
                          when player.isNotEmpty)
                        note(l('玩家 · $player', 'Player · $player')),
                    ],
                  ),
                ),
                const V4Icon(Icons.arrow_right_alt, color: brass),
              ],
            ),
          ),
          if (status.isNotEmpty) ...[
            const SizedBox(height: 9),
            Wrap(
              spacing: 6,
              runSpacing: 5,
              children: [
                Tag(
                  l(
                    '生命 $hp / ${status['maxHp'] ?? '—'}',
                    'HP $hp / ${status['maxHp'] ?? '—'}',
                  ),
                  color: hpColor,
                ),
                if (temp > 0) Tag('+$temp', color: arcane),
                if (life.isNotEmpty) Tag(life, color: danger),
                if (status['concentrationDc'] case final num dc)
                  Tag(l('专注 DC $dc', 'Concentration DC $dc'), color: brass),
              ],
            ),
            const SizedBox(height: 7),
            LinearProgressIndicator(
              value: ratio,
              minHeight: 5,
              borderRadius: BorderRadius.circular(3),
              color: context.v4Color(hpColor),
              backgroundColor: context.v4Color(recess),
            ),
          ],
          const SizedBox(height: 10),
          const Divider(height: 1),
          Wrap(
            spacing: 3,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              actionButton(
                l('打开角色', 'Open character'),
                run(widget.open),
                primary: true,
              ),
              IconButton(
                tooltip: l('编辑 $title', 'Edit $title'),
                icon: const Icon(Icons.edit_outlined, size: 18),
                onPressed: run(widget.edit),
              ),
              IconButton(
                tooltip: l('复制 $title', 'Copy $title'),
                icon: const Icon(Icons.copy_outlined, size: 18),
                onPressed: run(widget.copy),
              ),
              IconButton(
                tooltip: l('导出 $title', 'Export $title'),
                icon: const Icon(Icons.download_outlined, size: 18),
                onPressed: run(widget.export),
              ),
              PopupMenuButton<String>(
                enabled: !widget.busy,
                tooltip: l('角色操作', 'Character actions'),
                onSelected: (_) => widget.remove(row),
                itemBuilder: (_) => [
                  PopupMenuItem(
                    value: 'delete',
                    child: Text(l('删除角色', 'Delete character')),
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }
}
