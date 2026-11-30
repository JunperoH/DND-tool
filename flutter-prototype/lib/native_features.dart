import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'rules_client.dart';
import 'theme.dart';

class NativeRuleBlocks extends StatelessWidget {
  const NativeRuleBlocks(this.blocks, {super.key});

  final Json blocks;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      for (final block in records(
        blocks[context.language.isEnglish ? 'en' : 'zh'],
      ))
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: block['kind'] == 'table'
              ? _table(context, block)
              : SelectableText('${block['text'] ?? ''}'),
        ),
    ],
  );

  Widget _table(BuildContext context, Json block) {
    final headers = jsonList(block['headers']);
    if (headers.isEmpty) return const SizedBox.shrink();
    final rows = jsonList(block['rows']).map(jsonList);
    TableRow row(List<dynamic> cells, {bool heading = false}) => TableRow(
      decoration: heading
          ? BoxDecoration(color: context.v4Color(raised))
          : null,
      children: [
        for (var column = 0; column < headers.length; column++)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 7),
            child: SelectableText(
              column < cells.length ? '${cells[column]}' : '',
              style: heading
                  ? const TextStyle(fontWeight: FontWeight.w700)
                  : null,
            ),
          ),
      ],
    );
    return LayoutBuilder(
      builder: (context, size) {
        final width = size.maxWidth;
        final minimum = headers.length > 3 ? 640.0 : 0.0;
        final table = Table(
          border: TableBorder.all(color: context.v4Color(hairline)),
          columnWidths: const {0: FlexColumnWidth(.6)},
          children: [
            row(headers, heading: true),
            for (final cells in rows) row(cells),
          ],
        );
        if (width >= minimum) return table;
        return SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: SizedBox(width: minimum, child: table),
        );
      },
    );
  }
}

class NativeFeatures extends StatefulWidget {
  const NativeFeatures({
    super.key,
    required this.character,
    required this.engine,
  });

  final Json character;
  final RulesClient engine;

  @override
  State<NativeFeatures> createState() => _NativeFeaturesState();
}

class _NativeFeaturesState extends State<NativeFeatures> {
  final search = TextEditingController();
  final expanded = <Object>{};
  late Future<List<Json>> features = _load();
  String filter = 'all';

  Future<List<Json>> _load() async => records(
    await widget.engine.call('/desktop/features/${widget.character['id']}'),
  );

  @override
  void didUpdateWidget(NativeFeatures oldWidget) {
    super.didUpdateWidget(oldWidget);
    final changedCharacter =
        oldWidget.character['id'] != widget.character['id'];
    if (changedCharacter) {
      expanded.clear();
      search.clear();
      filter = 'all';
    }
    if (changedCharacter ||
        oldWidget.character['build_revision'] !=
            widget.character['build_revision']) {
      features = _load();
    }
  }

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final languageKey = context.language.isEnglish ? 'en' : 'zh';
    return FutureBuilder(
      future: features,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return V4Panel(
            child: actionButton(l('重试加载特性', 'Retry loading features'), () {
              final request = _load();
              setState(() {
                features = request;
              });
            }),
          );
        }
        if (!snapshot.hasData) return const LinearProgressIndicator();
        final rows = snapshot.data!;
        final words = search.text.trim().toLowerCase().split(RegExp(r'\s+'));
        final matches = rows.where((row) {
          final terms = [
            row['name'],
            row['name_zh'],
            row['name_en'],
            row['feature_id'],
            row['description_zh'],
            row['description_en'],
            ...jsonMap(row['sourceLabels']).values,
          ].whereType<String>().join(' ').toLowerCase();
          return words.every(terms.contains);
        }).toList();
        final visible = matches
            .where((row) => filter == 'all' || row['group'] == filter)
            .toList();
        final openable = visible
            .where(
              (row) => records(jsonMap(row['blocks'])[languageKey]).isNotEmpty,
            )
            .toList();
        final allOpen =
            openable.isNotEmpty &&
            openable.every((row) => expanded.contains(row['id']));
        final groups = {
          'all': l('全部', 'All'),
          'class': l('职业', 'Class'),
          'subclass': l('子职业', 'Subclass'),
          'background': l('背景', 'Background'),
          'feat': l('专长', 'Feat'),
          'other': l('其他', 'Other'),
        };
        final searchInput = TextField(
          controller: search,
          decoration: InputDecoration(
            prefixIcon: const Icon(Icons.search, size: 17),
            labelText: l(
              '搜索特性名称、来源或规则说明',
              'Search feature names, sources or rules',
            ),
            suffixIcon: search.text.isEmpty
                ? null
                : IconButton(
                    tooltip: l('清除搜索', 'Clear search'),
                    icon: const Icon(Icons.close),
                    onPressed: () => setState(search.clear),
                  ),
          ),
          onChanged: (_) => setState(() {}),
        );
        final sourceFilters = Wrap(
          spacing: 6,
          runSpacing: 5,
          children: [
            for (final group in groups.entries)
              if (matches
                      .where(
                        (row) =>
                            group.key == 'all' || row['group'] == group.key,
                      )
                      .length
                  case final count when count > 0 || group.key == filter)
                ChoiceChip(
                  key: ValueKey('feature-source-${group.key}'),
                  label: Text('${group.value} $count'),
                  showCheckmark: false,
                  selected: filter == group.key,
                  onSelected: (_) => setState(() => filter = group.key),
                ),
          ],
        );
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            V4Panel(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      PanelTitle(
                        Icons.menu_book_outlined,
                        l(
                          '特性与专长 · ${rows.length}',
                          'Features and feats · ${rows.length}',
                        ),
                      ),
                      if (openable.isNotEmpty)
                        OutlinedButton.icon(
                          icon: Icon(
                            allOpen ? Icons.unfold_less : Icons.unfold_more,
                            size: 16,
                          ),
                          label: Text(
                            allOpen
                                ? l('全部收起', 'Collapse all')
                                : l('全部展开', 'Expand all'),
                          ),
                          onPressed: () => setState(() {
                            expanded.clear();
                            if (!allOpen)
                              expanded.addAll(
                                openable.map((row) => row['id'] as Object),
                              );
                          }),
                        ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  LayoutBuilder(
                    builder: (context, bounds) => bounds.maxWidth >= 720
                        ? Row(
                            spacing: 12,
                            children: [
                              Expanded(child: searchInput),
                              Flexible(child: sourceFilters),
                            ],
                          )
                        : Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            spacing: 8,
                            children: [searchInput, sourceFilters],
                          ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            if (visible.isEmpty)
              V4Panel(
                child: note(
                  rows.isEmpty
                      ? l('暂无特性。', 'No features yet.')
                      : l('没有匹配的特性。', 'No matching features.'),
                ),
              )
            else
              LayoutBuilder(
                builder: (context, size) {
                  final width = size.maxWidth > 680
                      ? (size.maxWidth - 12) / 2
                      : size.maxWidth;
                  return Wrap(
                    spacing: 12,
                    runSpacing: 10,
                    children: [
                      for (final row in visible)
                        SizedBox(
                          key: ValueKey(row['id']),
                          width: width,
                          child: _card(row, languageKey),
                        ),
                    ],
                  );
                },
              ),
          ],
        );
      },
    );
  }

  Widget _card(Json row, String languageKey) {
    final id = row['id'] as Object;
    final blocks = jsonMap(row['blocks']);
    final open =
        expanded.contains(id) && records(blocks[languageKey]).isNotEmpty;
    final canOpen = records(blocks[languageKey]).isNotEmpty;
    final accent = switch (row['group']) {
      'class' => brass,
      'subclass' => violet,
      'feat' => arcane,
      'background' => success,
      _ => muted,
    };
    return ClipRRect(
      borderRadius: BorderRadius.circular(10),
      child: Stack(
        children: [
          V4Panel(
            padding: const EdgeInsets.fromLTRB(15, 5, 12, 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Semantics(
                  expanded: canOpen ? open : null,
                  child: ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      ruleName({
                        ...row,
                        'id': row['feature_id'],
                      }, language: context.language),
                    ),
                    subtitle: Text(
                      '${jsonMap(row['sourceLabels'])[languageKey] ?? ''}',
                    ),
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (integer(row['level_gained']) > 0)
                          Tag('Lv.${row['level_gained']}', color: accent),
                        if (canOpen)
                          Icon(
                            open ? Icons.expand_less : Icons.expand_more,
                            size: 17,
                          ),
                      ],
                    ),
                    onTap: canOpen
                        ? () => setState(() {
                            if (!expanded.remove(id)) expanded.add(id);
                          })
                        : null,
                  ),
                ),
                if (open) ...[
                  const Divider(height: 9),
                  NativeRuleBlocks(blocks),
                ],
              ],
            ),
          ),
          Positioned(
            top: 1,
            bottom: 1,
            left: 0,
            width: 3,
            child: IgnorePointer(
              child: ColoredBox(
                key: ValueKey('feature-source-accent-$id'),
                color: context.v4Color(accent),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
