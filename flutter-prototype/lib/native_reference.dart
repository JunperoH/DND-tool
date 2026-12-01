import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_features.dart' show NativeRuleBlocks;
import 'native_ui.dart';
import 'rules_client.dart';
import 'theme.dart';

class NativeReference extends StatefulWidget {
  const NativeReference({
    super.key,
    required this.engine,
    this.quick = false,
    this.autofocus = true,
  });
  final RulesClient engine;
  final bool quick;
  final bool autofocus;
  @override
  State<NativeReference> createState() => _NativeReferenceState();
}

class _NativeReferenceState extends State<NativeReference> {
  late Future<dynamic> index = _loadIndex();
  static const kinds = {
    'all': ('全部', 'All'),
    'basic': ('基础规则', 'Basic rules'),
    'spell': ('法术', 'Spells'),
    'feature': ('职业特性', 'Class features'),
    'feat': ('专长', 'Feats'),
    'equipment': ('装备', 'Equipment'),
    'condition': ('状态', 'Conditions'),
    'monster': ('怪物', 'Monsters'),
  };
  static const directoryKinds = {'spell', 'feature', 'equipment'};
  String kind = 'all';
  final search = TextEditingController();
  String? expanded;
  final details = <String, Future<dynamic>>{};

  Future<dynamic> _loadIndex() =>
      widget.engine.call('/rules/reference?directory=1');

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  String category(String kind, DesktopLanguage language) {
    final labels = kinds[kind];
    return labels == null ? kind : language.text(labels.$1, labels.$2);
  }

  String _folderName(Json folder, DesktopLanguage language) =>
      (folder[language.locale.languageCode] ??
              folder['en'] ??
              folder['zh'] ??
              folder['id'])
          .toString();

  String? _source(Json row, DesktopLanguage language) {
    final source = row['source'] as String?;
    if (source == null) return null;
    return (language.isEnglish ? row['sourceNameEn'] : row['sourceNameZh'])
            as String? ??
        (language.isEnglish ? source.toUpperCase() : source);
  }

  List<Json> _search(List<Json> rows, String term, DesktopLanguage language) {
    final words = term.split(RegExp(r'\s+'));
    bool matches(Json row) {
      if (kind != 'all' && row['kind'] != kind) return false;
      if (term.isEmpty) return true;
      final searchable = [
        row['name_zh'],
        row['name_en'],
        row['id'],
        row['source'],
        row['sourceNameZh'],
        row['sourceNameEn'],
        row['group_id'],
        row['keywords'],
        if (row['cr'] case final num cr) '${_challengeRating(cr)} CR $cr',
        for (final folder in records(row['directory'])) ...[
          folder['id'],
          folder['zh'],
          folder['en'],
        ],
      ].whereType<Object>().join(' ').toLowerCase();
      return words.every(searchable.contains);
    }

    int relevance(Json row) {
      if (term.isEmpty) return 0;
      final names = [
        row['name_zh'],
        row['name_en'],
        row['id'],
      ].whereType<String>().map((name) => name.toLowerCase());
      if (names.contains(term)) return 0;
      return names.any((name) => name.startsWith(term)) ? 1 : 2;
    }

    return rows.where(matches).toList()..sort((a, b) {
      if (kind == 'spell') {
        final level = integer(
          a['level'],
          99,
        ).compareTo(integer(b['level'], 99));
        if (level != 0) return level;
      }
      final match = relevance(a).compareTo(relevance(b));
      return match == 0
          ? ruleName(
              a,
              language: language,
            ).compareTo(ruleName(b, language: language))
          : match;
    });
  }

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final l = language.text;
    final term = search.text.trim().toLowerCase();
    final toolbar = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!widget.quick) ...[
          heading(l('规则速查', 'Rules lookup')),
          const SizedBox(height: 10),
        ],
        TextField(
          autofocus: widget.quick && widget.autofocus,
          controller: search,
          decoration: InputDecoration(
            prefixIcon: const Icon(Icons.search, size: 18),
            labelText: l(
              '搜索规则名称、来源或目录',
              'Search rule names, sources, or groups',
            ),
            suffixIcon: term.isEmpty
                ? null
                : IconButton(
                    tooltip: l('清除搜索', 'Clear search'),
                    onPressed: () => setState(() {
                      search.clear();
                      expanded = null;
                    }),
                    icon: const Icon(Icons.close, size: 17),
                  ),
          ),
          onChanged: (_) => setState(() => expanded = null),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 5,
          runSpacing: 4,
          children: [
            for (final entry in kinds.keys)
              ChoiceChip(
                key: ValueKey('rule-category-$entry'),
                label: Text(category(entry, language)),
                showCheckmark: false,
                selected: kind == entry,
                onSelected: (_) => setState(() {
                  kind = entry;
                  expanded = null;
                }),
              ),
          ],
        ),
      ],
    );
    final results = FutureBuilder(
      future: index,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return V4Panel(
            child: Column(
              children: [
                note(
                  l('规则目录暂时无法加载。', 'The rule index could not be loaded.'),
                  color: danger,
                ),
                TextButton(
                  onPressed: () => setState(() => index = _loadIndex()),
                  child: Text(l('重试', 'Retry')),
                ),
              ],
            ),
          );
        }
        if (!snapshot.hasData) return const LinearProgressIndicator();
        final rows = _search(records(snapshot.data), term, language);
        return V4Panel(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
          child: Column(
            key: ValueKey((kind, term)),
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (rows.isEmpty)
                note(l('这个分类里没有匹配的规则。', 'No matching rules in this category.'))
              else ...[
                Semantics(
                  liveRegion: true,
                  child: note(l('${rows.length} 条规则', '${rows.length} rules')),
                ),
                const SizedBox(height: 5),
                if (directoryKinds.contains(kind))
                  ..._directory(rows, term.isNotEmpty, const [])
                else
                  _RulePage(rows: rows, item: _entry),
              ],
            ],
          ),
        );
      },
    );
    final paddedToolbar = Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      child: toolbar,
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.quick)
          ColoredBox(color: context.v4Color(recess), child: paddedToolbar)
        else
          V4Panel(padding: EdgeInsets.zero, child: paddedToolbar),
        const SizedBox(height: 8),
        if (widget.quick)
          Expanded(
            child: SingleChildScrollView(
              key: ValueKey((kind, term)),
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: results,
            ),
          )
        else
          results,
      ],
    );
  }

  Iterable<Widget> _directory(
    List<Json> rows,
    bool searching,
    List<String> path,
  ) sync* {
    final language = context.language;
    final depth = path.length;
    final groups = <String, (Json, List<Json>)>{};
    final ungrouped = <Json>[];
    for (final row in rows) {
      final folders = records(row['directory']);
      if (depth >= folders.length || folders[depth]['id'] is! String) {
        ungrouped.add(row);
        continue;
      }
      final folder = folders[depth];
      final id = folder['id'] as String;
      groups.putIfAbsent(id, () => (folder, <Json>[])).$2.add(row);
    }
    final ordered = groups.entries.toList()
      ..sort((a, b) {
        final fallback = kind == 'spell' ? 99 : 0;
        final order = integer(
          a.value.$1['order'],
          fallback,
        ).compareTo(integer(b.value.$1['order'], fallback));
        return order == 0
            ? _folderName(
                a.value.$1,
                language,
              ).compareTo(_folderName(b.value.$1, language))
            : order;
      });
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(7),
      side: BorderSide(color: context.v4Color(hairline)),
    );
    for (final group in ordered) {
      final (folder, entries) = group.value;
      final location = [...path, group.key];
      yield Padding(
        padding: const EdgeInsets.only(bottom: 5),
        child: ExpansionTile(
          key: ValueKey('rule-directory-$kind:${location.join(':')}'),
          initiallyExpanded: searching,
          controlAffinity: ListTileControlAffinity.leading,
          shape: shape,
          collapsedShape: shape,
          backgroundColor: context.v4Color(recess),
          collapsedBackgroundColor: context.v4Color(recess),
          tilePadding: const EdgeInsets.symmetric(horizontal: 10),
          childrenPadding: const EdgeInsets.fromLTRB(8, 0, 8, 5),
          dense: true,
          title: Text(
            _folderName(folder, language),
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
          trailing: V4Text(
            '${entries.length}',
            color: muted,
            style: const TextStyle(fontSize: 12),
          ),
          children: depth == 0 && kind != 'spell'
              ? _directory(entries, searching, location).toList()
              : [_RulePage(rows: entries, item: _entry)],
        ),
      );
    }
    if (ungrouped.isNotEmpty) yield _RulePage(rows: ungrouped, item: _entry);
  }

  Widget _entry(Json row) {
    final language = context.language;
    final key = "${row['kind']}:${row['id']}";
    final open = expanded == key;
    final hint = [
      if (kind == 'all') category('${row['kind']}', language),
      if (row['kind'] == 'spell' && row['level'] != null)
        circle(row['level'], language: language)
      else if (row['cr'] case final num cr when row['kind'] == 'monster')
        _challengeRating(cr)
      else if (row['level'] case final num level)
        language.text('${level}级', 'Level $level'),
      if (_source(row, language) case final String source) source,
    ].join(' · ');
    return Column(
      key: ValueKey('rule-entry-$key'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Divider(height: 1),
        ListTile(
          dense: true,
          contentPadding: const EdgeInsets.symmetric(horizontal: 8),
          selected: open,
          selectedTileColor: context.v4Color(selection),
          title: Text(
            ruleName(row, language: language),
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
          subtitle: hint.isEmpty ? null : note(hint),
          trailing: Icon(
            open ? Icons.expand_less : Icons.expand_more,
            size: 17,
          ),
          onTap: () => setState(() => expanded = open ? null : key),
        ),
        if (open)
          Padding(padding: const EdgeInsets.all(8), child: _detail(row, key)),
      ],
    );
  }

  Widget _detail(Json row, String key) => FutureBuilder(
    future: details.putIfAbsent(
      key,
      () => widget.engine.call(
        '/rules/reference/${row['kind']}/${Uri.encodeComponent(row['id'] as String)}?presentation=1',
      ),
    ),
    builder: (context, data) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: context.v4Color(recess),
        border: Border(
          left: BorderSide(color: context.v4Color(brass), width: 3),
        ),
      ),
      child: data.hasError
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 8,
              children: [
                Semantics(
                  liveRegion: true,
                  child: note(
                    context.l('这条规则暂时无法加载。', 'This rule could not be loaded.'),
                    color: danger,
                  ),
                ),
                actionButton(context.l('重试', 'Retry'), () {
                  setState(() => details.remove(key));
                }),
              ],
            )
          : data.hasData
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 9,
              children: [
                if (kind == 'all' && records(row['directory']).isNotEmpty)
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      if (_source(row, context.language) case final source?)
                        Tag(source),
                      for (final folder in records(row['directory']))
                        Tag(_folderName(folder, context.language)),
                    ],
                  ),
                _RuleReferenceContent(jsonMap(data.data)),
              ],
            )
          : Semantics(
              liveRegion: true,
              child: note(context.l('正在读取规则…', 'Loading rule…')),
            ),
    ),
  );
}

class _RulePage extends StatefulWidget {
  const _RulePage({required this.rows, required this.item});

  final List<Json> rows;
  final Widget Function(Json) item;

  @override
  State<_RulePage> createState() => _RulePageState();
}

class _RulePageState extends State<_RulePage> {
  static const pageSize = 32;
  int limit = pageSize;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      for (final row in widget.rows.take(limit)) widget.item(row),
      if (widget.rows.length > limit)
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton(
            onPressed: () => setState(() => limit += pageSize),
            child: Text(context.l('显示更多', 'Show more')),
          ),
        ),
    ],
  );
}

String _challengeRating(num cr) =>
    'CR ${switch (cr) {
      0.125 => '1/8',
      0.25 => '1/4',
      0.5 => '1/2',
      _ => cr,
    }}';

class _RuleReferenceContent extends StatelessWidget {
  const _RuleReferenceContent(this.rule);

  final Json rule;

  @override
  Widget build(BuildContext context) {
    final language = context.language.locale.languageCode;
    final content = jsonMap(jsonMap(rule['presentation'])[language]);
    final l = context.l;
    final noText = l(
      '规则库暂无此条目的正文。',
      'The rule library has no description for this entry.',
    );
    if (content.isEmpty) {
      final text = description(rule, language: context.language);
      return Text(text.isEmpty ? noText : text);
    }
    final blocks = records(content['blocks']);
    final facts = records(content['facts']);
    final qualifiers = jsonList(content['qualifiers']).whereType<String>();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 9,
      children: [
        for (final line in jsonList(content['summary']).whereType<String>())
          SelectableText(line),
        if (facts.isNotEmpty) ...[
          _ReferenceFacts(facts),
          const Divider(height: 1),
        ],
        if (qualifiers.isNotEmpty) note(qualifiers.join(' · '), color: brass),
        if (content['material'] case final String material
            when material.isNotEmpty)
          SelectableText('${l('材料', 'Materials')} · $material'),
        if (blocks.isNotEmpty)
          NativeRuleBlocks({language: blocks})
        else if (content['kind'] != 'monster')
          note(noText),
        if (content['upcast'] case final String upcast when upcast.isNotEmpty)
          _ReferenceSection(
            title: l('升环施法', 'At higher levels'),
            children: [SelectableText(upcast)],
          ),
        for (final section in records(content['sections']))
          _ReferenceSection(
            title: '${section['label']}',
            children: [
              for (final rule in records(section['entries']))
                SelectableText.rich(
                  TextSpan(
                    children: [
                      TextSpan(
                        text: '${rule['name']} ',
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      TextSpan(text: '${rule['desc']}'),
                    ],
                  ),
                ),
            ],
          ),
      ],
    );
  }
}

class _ReferenceFacts extends StatelessWidget {
  const _ReferenceFacts(this.facts);

  final List<Json> facts;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      const gap = 12.0;
      final columns = ((constraints.maxWidth + gap) / 140).floor().clamp(
        1,
        facts.length,
      );
      final width = (constraints.maxWidth - gap * (columns - 1)) / columns;
      return Wrap(
        spacing: gap,
        runSpacing: 8,
        children: [
          for (final fact in facts)
            SizedBox(
              width: width,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  note('${fact['label']}'),
                  SelectableText(
                    '${fact['value']}',
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                ],
              ),
            ),
        ],
      );
    },
  );
}

class _ReferenceSection extends StatelessWidget {
  const _ReferenceSection({required this.title, required this.children});

  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 4,
    children: [
      Semantics(
        header: true,
        child: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
      ),
      ...children,
    ],
  );
}
