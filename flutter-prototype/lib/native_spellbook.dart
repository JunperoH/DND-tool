import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_features.dart';
import 'native_ui.dart';
import 'theme.dart';

Json spellSlotAdjustment(Json slot, bool spend) => {
  'type': spend ? 'spendSpellSlot' : 'returnSpellSlot',
  'pool': slot['pact'] == true
      ? 'pact'
      : slot['created'] == true
      ? 'created'
      : 'regular',
  if (slot['pact'] != true) 'level': slot['level'],
};

class NativeSpellbook extends StatefulWidget {
  const NativeSpellbook({
    super.key,
    required this.spells,
    required this.resources,
    required this.busy,
    required this.adjust,
    required this.detail,
    this.management,
    this.overview = const {},
    this.openCasting,
    this.openPreparation,
  });

  final List<Json> spells, resources;
  final bool busy;
  final void Function(Json, bool) adjust;
  final Widget Function(Json) detail;
  final Widget? management;
  final Json overview;
  final ValueChanged<Json>? openCasting;
  final void Function(String, String)? openPreparation;

  @override
  State<NativeSpellbook> createState() => _NativeSpellbookState();
}

class _NativeSpellbookState extends State<NativeSpellbook> {
  final search = TextEditingController();
  String filter = 'all';

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  int _tier(Json row) => integer(jsonMap(row['spell'])['level']);

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final language = context.language;
    final levels = widget.spells.map(_tier).toSet().toList()..sort();
    final filters = {
      'all': l('全部', 'All'),
      'prepared': l('已准备', 'Prepared'),
      for (final level in levels) '$level': circle(level, language: language),
    };
    final active = filters.containsKey(filter) ? filter : 'all';
    final terms = search.text.trim().toLowerCase().split(RegExp(r'\s+'));
    final matches = widget.spells.where((row) {
      final spell = jsonMap(row['spell']);
      final haystack = [
        row['name'],
        row['nameEn'],
        row['description'],
        row['descriptionEn'],
        spell['name_zh'],
        spell['name_en'],
        spell['desc_zh'],
        spell['desc_en'],
        row['spellId'],
      ].whereType<String>().join(' ').toLowerCase();
      return terms.every(haystack.contains);
    }).toList();
    bool accepts(Json row, String filter) => switch (filter) {
      'all' => true,
      'prepared' => row['prepared'] == true,
      _ => '${_tier(row)}' == filter,
    };
    final visible = matches.where((row) => accepts(row, active)).toList()
      ..sort((a, b) {
        final rank = _tier(a).compareTo(_tier(b));
        return rank != 0
            ? rank
            : ruleName(
                a,
                language: language,
              ).compareTo(ruleName(b, language: language));
      });
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                runSpacing: 6,
                spacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  PanelTitle(
                    Icons.auto_awesome_outlined,
                    l('法术簿', 'Spellbook'),
                    color: arcane,
                  ),
                  if (widget.overview['count'] case final num count)
                    Tag(l('$count 项法术', '$count spells')),
                  for (final stat in records(widget.overview['stats']))
                    Tag(
                      '${abilityName('${stat['castingAbility']}', language)} · '
                      '${l('攻', 'Atk')} ${signed(integer(stat['attackBonus']))} · '
                      'DC ${stat['dc']}${integer(stat['equipmentBonus']) <= 0 ? '' : " (+${stat['equipmentBonus']})"}',
                      color: arcane,
                    ),
                ],
              ),
              if (widget.resources.isNotEmpty) ...[
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final slot in widget.resources) _pool(context, slot),
                  ],
                ),
              ],
              const SizedBox(height: 12),
              TextField(
                controller: search,
                decoration: InputDecoration(
                  labelText: l('搜索法术', 'Search spells'),
                  prefixIcon: const Icon(Icons.search, size: 17),
                  suffixIcon: search.text.isEmpty
                      ? null
                      : IconButton(
                          tooltip: l('清除搜索', 'Clear search'),
                          icon: const Icon(Icons.close, size: 17),
                          onPressed: () => setState(search.clear),
                        ),
                ),
                onChanged: (_) => setState(() {}),
              ),
              const SizedBox(height: 9),
              Wrap(
                spacing: 6,
                runSpacing: 5,
                children: [
                  for (final entry in filters.entries)
                    if (matches.where((row) => accepts(row, entry.key)).length
                        case final count when count > 0 || active == entry.key)
                      ChoiceChip(
                        key: ValueKey('spellbook-filter-${entry.key}'),
                        label: Text('${entry.value} $count'),
                        selected: active == entry.key,
                        onSelected: (_) => setState(() => filter = entry.key),
                      ),
                ],
              ),
            ],
          ),
        ),
        if (widget.resources.any((slot) => slot['pact'] == true) ||
            records(widget.overview['notices']).isNotEmpty) ...[
          const SizedBox(height: 10),
          _castingMethods(context),
        ],
        if (widget.management case final management?) ...[
          const SizedBox(height: 10),
          management,
        ],
        const SizedBox(height: 10),
        if (visible.isEmpty)
          V4Panel(child: note(l('没有匹配的法术。', 'No matching spells.'))),
        for (final level in levels)
          if (visible.where((row) => _tier(row) == level).toList()
              case final group when group.isNotEmpty)
            _spellGroup(context, level, group),
      ],
    );
  }

  Widget _spellGroup(BuildContext context, int level, List<Json> spells) {
    final l = context.l;
    final regular = widget.resources
        .where(
          (slot) =>
              slot['level'] == level &&
              slot['created'] != true &&
              slot['pact'] != true,
        )
        .firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 9),
          child: Wrap(
            spacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              PanelTitle(
                Icons.circle,
                circle(level, language: context.language),
                color: arcane,
              ),
              Tag('${spells.length}'),
              if (regular != null)
                Tag(
                  l('普通法术位', 'Regular slots') +
                      ' ${regular['remaining']}/${regular['total']}',
                ),
            ],
          ),
        ),
        LayoutBuilder(
          builder: (context, size) {
            final width = size.maxWidth > 750
                ? (size.maxWidth - 10) / 2
                : size.maxWidth;
            return Wrap(
              spacing: 10,
              runSpacing: 8,
              children: [
                for (final row in spells)
                  SizedBox(
                    key: ValueKey(row['id']),
                    width: width,
                    child: _spellCard(context, row),
                  ),
              ],
            );
          },
        ),
      ],
    );
  }

  Widget _spellCard(BuildContext context, Json row) {
    final l = context.l;
    final spell = jsonMap(row['spell']);
    final spellId = '${row['spellId']}';
    final slots = records(row['slots']);
    final level = _tier(row);
    final prepared = row['prepared'] == true;
    final summaries = jsonMap(row['summary']);
    final summary = summaries[context.language.isEnglish ? 'en' : 'zh'];
    return V4Panel(
      padding: const EdgeInsets.fromLTRB(12, 4, 12, 9),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
            title: Text(ruleName(row, language: context.language)),
            subtitle: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 6,
                  runSpacing: 4,
                  children: [
                    if (spell['concentration'] == 1)
                      Tag(l('专注', 'Concentration'), color: success),
                    if (spell['ritual'] == 1)
                      Tag(l('仪式', 'Ritual'), color: arcane),
                    if (prepared && level > 0)
                      Tag(l('已准备', 'Prepared'), color: brass),
                  ],
                ),
                if (summary is String && summary.isNotEmpty) Text(summary),
                if (level > 0 && slots.isNotEmpty)
                  Text(
                    slots
                        .map(
                          (slot) =>
                              '${context.language.isEnglish ? slot['labelEn'] : slot['label']} ${slot['remaining']}/${slot['total']}',
                        )
                        .join(' · '),
                    style: TextStyle(color: context.v4Color(muted)),
                  ),
              ],
            ),
            children: [widget.detail(row)],
          ),
          if (widget.openCasting != null || widget.openPreparation != null)
            Wrap(
              spacing: 8,
              runSpacing: 5,
              children: [
                if (widget.openCasting != null && row['unavailable'] != true)
                  actionButton(
                    prepared || level == 0
                        ? l('立即施放', 'Cast')
                        : l('施放选项', 'Cast options'),
                    widget.busy ? null : () => widget.openCasting!(row),
                    primary: true,
                  ),
                if (widget.openPreparation != null)
                  for (final source in jsonList(
                    row['prepSources'],
                  ).whereType<String>())
                    actionButton(
                      source == 'wizard'
                          ? l('调整法师准备', 'Wizard prep')
                          : l('调整奇械师准备', 'Artificer prep'),
                      widget.busy
                          ? null
                          : () => widget.openPreparation!(source, spellId),
                    ),
              ],
            ),
        ],
      ),
    );
  }

  Widget _castingMethods(BuildContext context) {
    final l = context.l;
    final languageKey = context.language.isEnglish ? 'en' : 'zh';
    final pact = widget.resources
        .where((slot) => slot['pact'] == true)
        .firstOrNull;
    final notices = records(widget.overview['notices']);
    if (context.language.isEnglish) {
      notices.sort((a, b) => '${a['nameEn']}'.compareTo('${b['nameEn']}'));
    }
    return V4Panel(
      child: ExpansionTile(
        tilePadding: EdgeInsets.zero,
        expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
        title: Text(l('施法方式', 'Casting methods')),
        children: [
          if (pact != null) ...[
            Wrap(
              spacing: 8,
              children: [
                Tag(l('契约魔法', 'Pact Magic'), color: violet),
                Tag(
                  '${circle(pact['level'], language: context.language)} · ${pact['remaining']}/${pact['total']}',
                ),
              ],
            ),
            NativeRuleBlocks(jsonMap(widget.overview['pact'])),
          ],
          for (final notice in notices) ...[
            const Divider(),
            Wrap(
              spacing: 6,
              children: [
                Tag(
                  l('${notice['nameZh']}', '${notice['nameEn']}'),
                  color: arcane,
                ),
                if (jsonMap(notice['sourceLabels'])[languageKey]
                    case final String label)
                  Tag(label),
              ],
            ),
            NativeRuleBlocks(jsonMap(notice['blocks'])),
          ],
        ],
      ),
    );
  }

  Widget _pool(BuildContext context, Json slot) {
    final l = context.l;
    final level = integer(slot['level']);
    final total = integer(slot['total']);
    final remaining = integer(slot['remaining']).clamp(0, total);
    final pact = slot['pact'] == true;
    final prefix = pact
        ? l('契约', 'Pact ')
        : slot['created'] == true
        ? l('临时', 'Temp ')
        : '';
    final title = l('$prefix$level 环', '${prefix}L$level');
    final color = context.v4Color(pact ? brass : arcane);
    return Container(
      key: ValueKey('spellbook-pool-${slot['id']}'),
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: context.v4Color(recess),
        border: Border.all(color: context.v4Color(hairline)),
        borderRadius: BorderRadius.circular(7),
      ),
      child: Wrap(
        spacing: 5,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Text(title),
          if (total <= 20)
            for (var index = 0; index < total; index++)
              Tooltip(
                message: index < remaining
                    ? l('消耗 1 个法术位', 'Spend one slot')
                    : l('返还 1 个法术位', 'Restore one slot'),
                child: IconButton(
                  key: ValueKey('spellbook-pip-${slot['id']}-$index'),
                  onPressed: widget.busy
                      ? null
                      : () => widget.adjust(slot, index < remaining),
                  constraints: const BoxConstraints.tightFor(
                    width: 28,
                    height: 32,
                  ),
                  padding: EdgeInsets.zero,
                  icon: Semantics(
                    label: '$title ${index + 1}/$total',
                    child: Container(
                      width: 13,
                      height: 10,
                      decoration: BoxDecoration(
                        color: index < remaining ? color : null,
                        border: Border.all(color: color),
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                ),
              )
          else ...[
            IconButton(
              tooltip: l('消耗 1 个法术位', 'Spend one slot'),
              icon: const Icon(Icons.remove),
              onPressed: widget.busy || remaining == 0
                  ? null
                  : () => widget.adjust(slot, true),
            ),
            IconButton(
              tooltip: l('返还 1 个法术位', 'Restore one slot'),
              icon: const Icon(Icons.add),
              onPressed: widget.busy || remaining == total
                  ? null
                  : () => widget.adjust(slot, false),
            ),
          ],
          V4Text('$remaining/$total', color: remaining == 0 ? danger : muted),
        ],
      ),
    );
  }
}
