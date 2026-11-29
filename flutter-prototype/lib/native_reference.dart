import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'rules_client.dart';
import 'theme.dart';

class NativeReference extends StatefulWidget {
  const NativeReference({super.key, required this.engine, this.quick = false});
  final RulesClient engine;
  final bool quick;
  @override
  State<NativeReference> createState() => _NativeReferenceState();
}

class _NativeReferenceState extends State<NativeReference> {
  late final index = widget.engine.call('/rules/reference?directory=1');
  static const kinds = {
    'spell': ('法术', 'Spells'),
    'feature': ('职业特性', 'Class features'),
    'feat': ('专长', 'Feats'),
    'equipment': ('装备', 'Equipment'),
    'condition': ('状态', 'Conditions'),
    'basic': ('基础规则', 'Basic rules'),
    'monster': ('怪物', 'Monsters'),
  };
  late String kind = widget.quick ? 'all' : 'spell';
  String search = '';
  String? group, subgroup;
  final details = <String, Future<dynamic>>{};

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: index,
    builder: (context, snapshot) {
      final language = context.language;
      final l = language.text;
      if (snapshot.hasError)
        return V4Panel(
          child: note(
            l(
              '规则速查加载失败：${snapshot.error}',
              'Unable to load rules: ${snapshot.error}',
            ),
            color: danger,
          ),
        );
      if (!snapshot.hasData)
        return const Center(child: CircularProgressIndicator());
      final terms = search.trim().toLowerCase().split(RegExp(r'\s+'));
      final options = [
        for (final entry in records(snapshot.data))
          if (kind == 'all' || entry['kind'] == kind)
            {
              ...entry,
              'referenceId': entry['id'],
              if (kind == 'all') 'id': '${entry['kind']}:${entry['id']}',
            },
      ];
      final categories = {
        if (widget.quick) 'all': l('全部', 'All'),
        for (final entry in kinds.entries)
          entry.key: l(entry.value.$1, entry.value.$2),
      };
      String folderName(Json folder) =>
          (folder[language.locale.languageCode] ??
                  folder['en'] ??
                  folder['zh'] ??
                  folder['id'])
              .toString();
      String name(Json row) => ruleName(row, language: language);
      final groups = <String, Json>{}, subgroups = <String, Json>{};
      for (final item in options) {
        final path = records(item['directory']);
        if (kind != 'all' && path.isNotEmpty)
          groups[path.first['id'] as String] = path.first;
        if (path.length > 1 && path.first['id'] == group)
          subgroups[path[1]['id'] as String] = path[1];
      }
      final term = search.trim().toLowerCase();
      int relevance(Json row) {
        if (term.isEmpty) return 0;
        final names = [
          row['name_zh'],
          name(row),
          row['name_en'],
          row['referenceId'],
        ].map((name) => '${name ?? ''}'.toLowerCase());
        if (names.contains(term)) return 0;
        return names.any((name) => name.startsWith(term)) ? 1 : 2;
      }

      options.sort((a, b) {
        if (kind == 'spell') {
          final level = integer(
            a['level'],
            99,
          ).compareTo(integer(b['level'], 99));
          if (level != 0) return level;
        }
        final match = relevance(a).compareTo(relevance(b));
        return match == 0 ? name(a).compareTo(name(b)) : match;
      });
      Map<String, String> labels(Map<String, Json> data) {
        final entries = data.entries.toList()
          ..sort((a, b) {
            final order = integer(
              a.value['order'],
            ).compareTo(integer(b.value['order']));
            return order == 0
                ? folderName(a.value).compareTo(folderName(b.value))
                : order;
          });
        return {
          '': l('全部', 'All'),
          for (final entry in entries) entry.key: folderName(entry.value),
        };
      }

      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (!widget.quick) ...[
                  heading(l('规则速查', 'Rules lookup')),
                  const SizedBox(height: 10),
                ],
                TextField(
                  autofocus: widget.quick,
                  decoration: InputDecoration(
                    prefixIcon: const Icon(Icons.search),
                    labelText: l(
                      '搜索规则名称、来源或目录',
                      'Search rule names, sources, or groups',
                    ),
                  ),
                  onChanged: (value) => setState(() => search = value),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 7,
                  children: [
                    for (final entry in categories.entries)
                      ChoiceChip(
                        label: Text(entry.value),
                        selected: kind == entry.key,
                        onSelected: (_) => setState(() {
                          kind = entry.key;
                          group = null;
                          subgroup = null;
                        }),
                      ),
                  ],
                ),
                if (groups.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 9,
                    runSpacing: 8,
                    children: [
                      SizedBox(
                        width: 220,
                        child: selector(
                          kind == 'spell'
                              ? l('环位', 'Spell level')
                              : kind == 'feature'
                              ? l('职业', 'Class')
                              : l('装备类型', 'Equipment type'),
                          group ?? '',
                          labels(groups),
                          (value) => setState(() {
                            group = value == '' ? null : value;
                            subgroup = null;
                          }),
                        ),
                      ),
                      if (subgroups.isNotEmpty)
                        SizedBox(
                          width: 220,
                          child: selector(
                            kind == 'feature'
                                ? l('子职 / 基础特性', 'Subclass / Base features')
                                : l('装备子类', 'Equipment subtype'),
                            subgroup ?? '',
                            labels(subgroups),
                            (value) => setState(
                              () => subgroup = value == '' ? null : value,
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 12),
          NativeList(
            key: ValueKey((kind, group, subgroup)),
            title: categories[kind]!,
            items: options,
            searchable: false,
            itemBuilder: (row) => kind == 'spell'
                ? '${circle(row['level'], language: language)} · ${name(row)}'
                : kind == 'all'
                ? '${name(row)} · ${categories[row['kind']]}'
                : name(row),
            filter: (row) {
              final path = records(row['directory']);
              if (term.isNotEmpty) {
                final haystack = [
                  name(row),
                  row['name_zh'],
                  row['name_en'],
                  row['referenceId'],
                  row['source'],
                  row['sourceNameZh'],
                  row['sourceNameEn'],
                  row['keywords'],
                  row['group_id'],
                  if (row['cr'] != null) 'CR ${row['cr']}',
                  for (final folder in path) ...[
                    folder['zh'],
                    folder['en'],
                    folder['id'],
                  ],
                ].join(' ').toLowerCase();
                if (!terms.every(haystack.contains)) return false;
              }
              return (group == null || path.firstOrNull?['id'] == group) &&
                  (subgroup == null || path.lastOrNull?['id'] == subgroup);
            },
            detail: (row) => FutureBuilder(
              future: details.putIfAbsent(
                '${row['kind']}:${row['referenceId']}',
                () => widget.engine.call(
                  '/rules/reference/${row['kind']}/${Uri.encodeComponent(row['referenceId'] as String)}',
                ),
              ),
              builder: (context, data) => ruleDetail(
                data.hasData ? jsonMap(data.data) : row,
                tags: [
                  if (row['source'] case final String source)
                    Tag(
                      (language.isEnglish
                                  ? row['sourceNameEn']
                                  : row['sourceNameZh'])
                              as String? ??
                          (language.isEnglish ? source.toUpperCase() : source),
                    ),
                  for (final folder in records(row['directory']))
                    Tag(folderName(folder)),
                ],
                footer: data.hasError
                    ? note('${data.error}', color: danger)
                    : !data.hasData
                    ? const LinearProgressIndicator()
                    : _ruleMetadata(jsonMap(data.data), language),
              ),
            ),
          ),
        ],
      );
    },
  );
}

Widget? _ruleMetadata(Json row, DesktopLanguage language) {
  const fields = {
    'casting_time': ('施法时间', 'Casting time'),
    'range': ('距离', 'Range'),
    'components': ('成分', 'Components'),
    'duration': ('持续时间', 'Duration'),
    'material': ('材料', 'Materials'),
    'damage_dice': ('伤害', 'Damage'),
    'armor_class': ('护甲等级', 'Armor Class'),
    'weight': ('重量', 'Weight'),
    'rarity': ('稀有度', 'Rarity'),
    'attunement': ('同调', 'Attunement'),
    'max_charges': ('充能上限', 'Maximum charges'),
    'recharge': ('充能恢复', 'Recharge'),
    'cr': ('挑战等级', 'Challenge Rating'),
  };
  final values = [
    for (final entry in fields.entries)
      if (row[entry.key] case final value?)
        Tag('${language.text(entry.value.$1, entry.value.$2)} · $value'),
  ];
  final block = row['stat_block_json'];
  return values.isEmpty && block == null
      ? null
      : Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(spacing: 7, runSpacing: 7, children: values),
            if (block != null) ...[
              const SizedBox(height: 12),
              SelectableText('$block'),
            ],
          ],
        );
}
