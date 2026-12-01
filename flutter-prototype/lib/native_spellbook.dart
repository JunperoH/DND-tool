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
    this.notice,
    this.openCasting,
    this.openPreparation,
    this.mobile = false,
  });

  final List<Json> spells, resources;
  final bool busy;
  final bool mobile;
  final void Function(Json, bool) adjust;
  final Widget Function(Json) detail;
  final Widget? management;
  final Json overview;
  final String? notice;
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
    final visible = matches.where((row) => accepts(row, active)).toList();
    final narrow = MediaQuery.sizeOf(context).width < 640;
    final title = Row(
      mainAxisSize: MainAxisSize.min,
      spacing: 8,
      children: [
        const V4Icon(Icons.auto_awesome_outlined, color: arcane, size: 18),
        Text(
          l('法术 (${widget.spells.length})', 'Spells (${widget.spells.length})'),
          style: v4HeadingStyle(16),
        ),
      ],
    );
    final castingStats = records(widget.overview['stats']);
    final searchField = TextField(
      controller: search,
      decoration: InputDecoration(
        labelText: l('搜索法术', 'Search spells'),
        hintText: l('搜索法术名称或效果说明…', 'Search spells by name or effect…'),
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
    );
    final chips = Wrap(
      spacing: 6,
      runSpacing: 5,
      children: [
        for (final entry in filters.entries)
          if (matches.where((row) => accepts(row, entry.key)).length
              case final count when count > 0 || active == entry.key)
            ChoiceChip(
              key: ValueKey('spellbook-filter-${entry.key}'),
              label: Text('${entry.value} $count'),
              shape: const StadiumBorder(),
              showCheckmark: false,
              selected: active == entry.key,
              onSelected: (_) => setState(() => filter = entry.key),
            ),
      ],
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        V4Panel(
          padding: EdgeInsets.all(narrow ? 16 : 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                runSpacing: 8,
                spacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  title,
                  if (castingStats.isNotEmpty)
                    Wrap(
                      spacing: 6,
                      runSpacing: 5,
                      children: [
                        for (final stat in castingStats)
                          Tag(
                            '${abilityName('${stat['castingAbility']}', language)} · '
                            '${l('攻', 'Atk')} ${signed(integer(stat['attackBonus']))} · '
                            'DC ${stat['dc']}${integer(stat['equipmentBonus']) <= 0 ? '' : " (+${stat['equipmentBonus']})"}',
                            color: arcane,
                            numeric: true,
                          ),
                      ],
                    ),
                ],
              ),
              if (widget.resources.isNotEmpty) ...[
                const Divider(height: 26),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final slot in widget.resources) _pool(context, slot),
                  ],
                ),
              ],
              if (widget.notice case final notice?) ...[
                const SizedBox(height: 10),
                note(notice, color: brass),
              ],
              const SizedBox(height: 12),
              if (narrow) ...[
                searchField,
                const SizedBox(height: 8),
                chips,
              ] else
                LayoutBuilder(
                  builder: (context, size) => Row(
                    spacing: 10,
                    children: [
                      Expanded(child: searchField),
                      ConstrainedBox(
                        constraints: BoxConstraints(
                          maxWidth: size.maxWidth * .65,
                        ),
                        child: chips,
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ),
        if (widget.resources.any((slot) => slot['pact'] == true) ||
            records(widget.overview['notices']).isNotEmpty) ...[
          const SizedBox(height: 16),
          _castingMethods(context),
        ],
        if (widget.management case final management?) ...[
          const SizedBox(height: 16),
          management,
        ],
        const SizedBox(height: 12),
        if (visible.isEmpty)
          V4Panel(
            child: note(
              widget.spells.isEmpty
                  ? l('暂无已知法术。', 'No spells yet.')
                  : l('没有匹配的法术。', 'No matching spells.'),
            ),
          ),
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
          child: Row(
            spacing: 8,
            children: [
              const V4Icon(Icons.circle, color: arcane, size: 10),
              Text(
                circle(level, language: context.language),
                style: v4HeadingStyle(14),
              ),
              V4Text(
                '(${spells.length})',
                color: muted,
                style: v4NumericStyle(12),
              ),
              const Spacer(),
              if (regular != null)
                V4Text(
                  l('剩余环位', 'Slots') +
                      ' ${regular['remaining']} / ${regular['total']}',
                  color: arcane,
                  style: v4NumericStyle(12),
                ),
            ],
          ),
        ),
        const Divider(height: 10),
        LayoutBuilder(
          builder: (context, size) {
            final width = MediaQuery.sizeOf(context).width >= 768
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
        const SizedBox(height: 10),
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
    final book = jsonMap(row['book']);
    final fields = jsonMap(book[context.language.isEnglish ? 'en' : 'zh']);
    final methods = _methodLabels(context, book, slots);
    return V4Panel(
      padding: const EdgeInsets.fromLTRB(12, 4, 12, 9),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
            title: Wrap(
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 6,
              runSpacing: 4,
              children: [
                Text(
                  ruleName(row, language: context.language),
                  key: ValueKey('spellbook-title-$spellId'),
                ),
                if (spell['concentration'] == 1)
                  Tag(l('专注', 'Conc'), color: success),
                if (spell['ritual'] == 1) Tag(l('仪式', 'Ritual'), color: arcane),
                if (prepared && level > 0)
                  Tag(l('已准备', 'Prepared'), color: brass),
                if (row['unavailable'] == true)
                  Tag(l('未掌握', 'Unprepared'), color: danger),
              ],
            ),
            subtitle: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 4,
              children: [
                if (fields.isNotEmpty)
                  Wrap(
                    spacing: 9,
                    runSpacing: 4,
                    children: [
                      for (final key in ['castingTime', 'range', 'duration'])
                        if (fields[key] case final String text
                            when text.isNotEmpty)
                          V4Text(
                            text,
                            color: muted,
                            style: const TextStyle(fontSize: 12),
                          ),
                    ],
                  )
                else if (summary is String && summary.isNotEmpty)
                  Text(summary),
                if (book.isNotEmpty)
                  V4Text(
                    methods,
                    color: muted,
                    style: const TextStyle(fontSize: 11),
                  )
                else if (level > 0 && slots.isNotEmpty)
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
            children: [
              if (fields.isNotEmpty) ...[
                const Divider(height: 10),
                Wrap(
                  spacing: 12,
                  runSpacing: 7,
                  children: [
                    for (final entry in {
                      'castingTime': l('施法时间', 'Casting time'),
                      'range': l('距离', 'Range'),
                      'components': l('成分', 'Components'),
                      'duration': l('持续时间', 'Duration'),
                    }.entries)
                      if (fields[entry.key] case final String value
                          when value.isNotEmpty)
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            V4Text(
                              entry.value,
                              color: muted,
                              style: const TextStyle(fontSize: 11),
                            ),
                            Text(
                              value,
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                  ],
                ),
                const SizedBox(height: 10),
              ],
              widget.detail(row),
            ],
          ),
          if (widget.openCasting != null || widget.openPreparation != null) ...[
            const Divider(height: 10),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              spacing: 8,
              runSpacing: 5,
              children: [
                if (widget.openCasting != null && row['unavailable'] != true)
                  FilledButton.icon(
                    key: ValueKey('spellbook-use-$spellId'),
                    icon: const Icon(Icons.bolt_outlined, size: 14),
                    label: Text(
                      prepared || level == 0
                          ? l('立即施放', 'Cast')
                          : l('施放选项', 'Cast options'),
                    ),
                    onPressed: widget.busy || row['castUnavailable'] == true
                        ? null
                        : () => widget.openCasting!(row),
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
                if (spell['name_en'] case final String english
                    when !context.language.isEnglish && english.isNotEmpty)
                  V4Text(
                    english,
                    color: muted,
                    style: const TextStyle(fontSize: 11),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  String _methodLabels(BuildContext context, Json book, List<Json> slots) {
    final l = context.l;
    final options = records(book['methods']);
    final regular = options.any((row) => row['kind'] == 'regular');
    final labels = [
      for (final row in options)
        switch (row['kind']) {
          'cantrip' => l('戏法，不消耗法术位', 'Cantrip; no spell slot'),
          'feature' => l(
            '特性施放（次数和恢复方式见特性）',
            'Feature casting (see uses and recovery)',
          ),
          'regular' => l(
            '普通法术位 ${row['remaining']}/${row['total']}',
            'Regular slots ${row['remaining']}/${row['total']}',
          ),
          'pact' => l(
            '契约位（${row['slotLevel']}环）${row['remaining']}/${row['total']}',
            'Pact slot (level ${row['slotLevel']}) ${row['remaining']}/${row['total']}',
          ),
          'ritual' => l(
            '仪式（不耗法术位，施法时间 +10 分钟）',
            'Ritual (no slot; +10 minutes)',
          ),
          _ => '',
        },
      if (book['specialMethods'] case final List<dynamic> special) ...[
        for (final method in special)
          if (pairedRuleText(method, context.language) case final label?) label,
      ] else ...[
        for (final slot in slots)
          if (slot['psionicSorcery'] == true ||
              slot['shadowDarkness'] == true ||
              (slot['created'] == true && regular))
            '${context.language.isEnglish ? slot['labelEn'] : slot['label']} ${context.language.isEnglish ? slot['availabilityEn'] : slot['availability']}',
      ],
      for (final mode in jsonList(book['wizardMethods']))
        mode == 'mastery' ? l('法术精通', 'Spell Mastery') : l('招牌法术', 'Signature'),
    ].where((label) => label.isNotEmpty).toList();
    return labels.isEmpty
        ? l(
            '当前没有足够环位的法术位。特性施放见法术特性。',
            'No slot of a sufficient level. See casting methods for feature-based casting.',
          )
        : labels.join(' · ');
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
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      child: ExpansionTile(
        minTileHeight: 40,
        tilePadding: EdgeInsets.zero,
        expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
        title: V4Text(l('法术特性', 'Casting Features'), color: brass),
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
    final color = context.v4Color(pact ? violet : arcane);
    final adjustmentStyle = widget.mobile
        ? IconButton.styleFrom(minimumSize: const Size.square(48))
        : null;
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
          if (!widget.mobile && total <= 20)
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
                  style: IconButton.styleFrom(
                    fixedSize: const Size.square(18),
                    minimumSize: const Size.square(18),
                    padding: EdgeInsets.zero,
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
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
              style: adjustmentStyle,
              icon: const Icon(Icons.remove),
              onPressed: widget.busy || remaining == 0
                  ? null
                  : () => widget.adjust(slot, true),
            ),
            IconButton(
              tooltip: l('返还 1 个法术位', 'Restore one slot'),
              style: adjustmentStyle,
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
