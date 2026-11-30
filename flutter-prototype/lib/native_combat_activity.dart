import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_features.dart' show NativeRuleBlocks;
import 'native_ui.dart';
import 'theme.dart';

enum _ActivityKind {
  all('全部记录', 'All activity'),
  roll('掷骰', 'Rolls'),
  save('豁免', 'Saves'),
  cast('施法', 'Casts'),
  event('结算', 'Results'),
  note('备注', 'Notes');

  const _ActivityKind(this.zh, this.en);
  final String zh, en;
}

class NativeCombatActivity extends StatefulWidget {
  const NativeCombatActivity({
    super.key,
    required this.view,
    required this.features,
    required this.openCast,
    required this.saveNote,
    required this.busy,
    this.loadFeatureRules,
  });

  final Json view;
  final List<Json> features;
  final ValueChanged<String> openCast;
  final Future<bool> Function(String) saveNote;
  final bool busy;
  final Future<List<Json>> Function()? loadFeatureRules;

  @override
  State<NativeCombatActivity> createState() => _NativeCombatActivityState();
}

class _NativeCombatActivityState extends State<NativeCombatActivity> {
  bool expanded = false;
  _ActivityKind filter = _ActivityKind.all;
  int? feature;
  Future<List<Json>>? featureRules;
  String noteDraft = '';
  final _scroll = ScrollController();

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  bool _matches(Json row) => switch (filter) {
    _ActivityKind.all => true,
    _ActivityKind.save => row['savingThrow'] == true,
    _ => row['kind'] == filter.name,
  };

  void _resetListScroll() {
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.language.text;
    final entries = records(widget.view['activity']);
    final visible =
        (expanded
                ? entries.where(_matches)
                : entries
                      .where(
                        (row) => row['kind'] == 'roll' || row['kind'] == 'cast',
                      )
                      .take(3))
            .toList();
    return Column(
      children: [
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 7,
            children: [
              Row(
                spacing: 4,
                children: [
                  Expanded(
                    child: PanelTitle(
                      Icons.history,
                      l('近期掷骰与施法', 'Recent rolls & casts'),
                    ),
                  ),
                  Semantics(
                    expanded: expanded,
                    child: TextButton.icon(
                      onPressed: () {
                        _resetListScroll();
                        setState(() => expanded = !expanded);
                      },
                      label: Text(
                        expanded
                            ? l('收起记录', 'Hide activity')
                            : l('查看记录', 'View activity'),
                      ),
                      icon: Icon(
                        expanded ? Icons.expand_less : Icons.expand_more,
                        size: 16,
                      ),
                      iconAlignment: IconAlignment.end,
                    ),
                  ),
                ],
              ),
              if (expanded) ...[
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final kind in _ActivityKind.values)
                      ChoiceChip(
                        label: Text(l(kind.zh, kind.en)),
                        showCheckmark: false,
                        selected: filter == kind,
                        onSelected: (_) {
                          _resetListScroll();
                          setState(() => filter = kind);
                        },
                      ),
                  ],
                ),
                Align(
                  alignment: Alignment.centerLeft,
                  child: OutlinedButton.icon(
                    icon: const Icon(Icons.add, size: 16),
                    label: Text(l('写备注', 'Add a note')),
                    onPressed: widget.busy ? null : _addNote,
                  ),
                ),
              ],
              if (visible.isEmpty)
                note(
                  expanded
                      ? l('暂无这类记录。', 'No activity in this filter.')
                      : l(
                          '掷骰或施法后显示结果。',
                          'Results appear after a roll or cast.',
                        ),
                ),
              if (visible.isNotEmpty)
                ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 352),
                  child: Scrollbar(
                    controller: _scroll,
                    child: SingleChildScrollView(
                      key: const ValueKey('combat-timeline-entries'),
                      controller: _scroll,
                      child: Column(
                        children: [
                          for (final row in visible) _row(context, row),
                        ],
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
        if (widget.features.isNotEmpty) ...[
          const SizedBox(height: 10),
          _featureReference(context),
        ],
      ],
    );
  }

  Widget _row(BuildContext context, Json row) {
    final language = context.language;
    final kind = row['kind'];
    final cast = kind == 'cast';
    final roll = kind == 'roll';
    final name = ruleName(row, language: language);
    final at = DateTime.tryParse('${row['at']}')?.toLocal();
    final time = at == null
        ? null
        : MaterialLocalizations.of(context).formatTimeOfDay(
            TimeOfDay.fromDateTime(at),
            alwaysUse24HourFormat: true,
          );
    final detail =
        (language.isEnglish ? row['detailEn'] : null) ?? row['detail'];
    final extended =
        (language.isEnglish ? row['extendedEn'] : null) ?? row['extended'];
    final accent = row['savingThrow'] == true
        ? violet
        : cast
        ? arcane
        : roll
        ? brass
        : null;
    return DecoratedBox(
      decoration: BoxDecoration(
        border: Border(
          top: BorderSide(color: context.v4Color(hairline)),
          left: accent == null
              ? BorderSide.none
              : BorderSide(color: context.v4Color(accent), width: 2),
        ),
      ),
      child: ListTile(
        key: ValueKey((kind, row['id'])),
        dense: true,
        minVerticalPadding: 5,
        visualDensity: const VisualDensity(vertical: -2),
        horizontalTitleGap: 6,
        contentPadding: const EdgeInsets.symmetric(horizontal: 6),
        leading: time == null
            ? null
            : V4Text(time, color: muted, style: const TextStyle(fontSize: 11)),
        minLeadingWidth: 34,
        title: Text(kind == 'note' ? '${row['text']}' : name),
        subtitle: detail == null
            ? null
            : Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  note('$detail'),
                  if (expanded && extended is String && extended.isNotEmpty)
                    note(extended),
                ],
              ),
        trailing: cast
            ? const Icon(Icons.chevron_right, size: 16)
            : row['total'] == null
            ? null
            : Tag('${row['total']}', color: brass),
        onTap: cast && row['id'] is String
            ? () => widget.openCast(row['id'] as String)
            : null,
      ),
    );
  }

  Widget _featureReference(BuildContext context) {
    final language = context.language;
    final l = language.text;
    final entries = widget.features;
    Widget row(int index) {
      final entry = entries[index];
      final open = feature == index;
      return SizedBox(
        width: open ? double.infinity : null,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 4,
          children: [
            Semantics(
              expanded: open,
              child: actionButton(ruleName(entry, language: language), () {
                setState(() {
                  feature = open ? null : index;
                  if (!open) featureRules ??= widget.loadFeatureRules?.call();
                });
              }),
            ),
            if (open)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.fromLTRB(10, 8, 9, 8),
                decoration: BoxDecoration(
                  border: Border(
                    left: BorderSide(color: context.v4Color(brass), width: 3),
                  ),
                  color: context.v4Color(recess),
                ),
                child: _featureBody(entry, index),
              ),
          ],
        ),
      );
    }

    Widget links(int from, int to) => Wrap(
      spacing: 6,
      runSpacing: 6,
      children: [for (var i = from; i < to; i++) row(i)],
    );

    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 8,
        children: [
          PanelTitle(Icons.menu_book_outlined, l('特性速查', 'Feature reference')),
          links(0, entries.length.clamp(0, 4)),
          if (entries.length > 4)
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              expandedCrossAxisAlignment: CrossAxisAlignment.start,
              title: Text(
                l(
                  '更多特性 · ${entries.length - 4}',
                  'More features · ${entries.length - 4}',
                ),
              ),
              children: [links(4, entries.length)],
            ),
        ],
      ),
    );
  }

  Widget _featureBody(Json entry, int index) => FutureBuilder<List<Json>>(
    future: featureRules,
    builder: (context, snapshot) {
      final l = context.language.text;
      if (snapshot.connectionState == ConnectionState.waiting) {
        return note(l('正在读取特性规则…', 'Loading feature rules…'));
      }
      final rules = snapshot.data;
      if (rules != null && index < rules.length) {
        final blocks = jsonMap(rules[index]['blocks']);
        if (records(blocks[context.language.locale.languageCode]).isNotEmpty) {
          return NativeRuleBlocks(blocks);
        }
      }
      final text = description(entry, language: context.language);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 6,
        children: [
          SelectableText(
            text.isEmpty
                ? l(
                    '这项特性没有附带规则说明。',
                    'No rules text is available for this feature.',
                  )
                : text,
          ),
          if (snapshot.hasError)
            actionButton(l('重试加载规则', 'Retry loading rules'), () {
              setState(() => featureRules = widget.loadFeatureRules?.call());
            }),
        ],
      );
    },
  );

  Future<void> _addNote() async {
    final l = context.language.text;
    var saving = false;
    var failed = false;
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, redraw) => PopScope(
          canPop: !saving,
          child: AlertDialog(
            scrollable: true,
            title: Row(
              children: [
                Expanded(child: Text(l('战斗备注', 'Combat note'))),
                IconButton(
                  tooltip: l('关闭备注', 'Close note'),
                  onPressed: saving ? null : () => Navigator.pop(context),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            content: SizedBox(
              width: 420,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextFormField(
                    initialValue: noteDraft,
                    autofocus: true,
                    minLines: 3,
                    maxLines: 5,
                    maxLength: 300,
                    enabled: !saving,
                    decoration: InputDecoration(labelText: l('备注', 'Note')),
                    onChanged: (value) => redraw(() => noteDraft = value),
                  ),
                  if (failed)
                    note(
                      l(
                        '备注未保存，草稿已保留。',
                        'Could not save the note. Your draft is still here.',
                      ),
                      color: danger,
                    ),
                ],
              ),
            ),
            actions: [
              FilledButton(
                onPressed: saving || widget.busy || noteDraft.trim().isEmpty
                    ? null
                    : () async {
                        redraw(() {
                          saving = true;
                          failed = false;
                        });
                        final ok = await widget.saveNote(noteDraft.trim());
                        if (!context.mounted) return;
                        if (ok) {
                          noteDraft = '';
                          Navigator.pop(context, true);
                        } else {
                          redraw(() {
                            saving = false;
                            failed = true;
                          });
                        }
                      },
                child: Text(l('保存备注', 'Save note')),
              ),
            ],
          ),
        ),
      ),
    );
    if (saved == true && mounted) {
      _resetListScroll();
      setState(() => filter = _ActivityKind.all);
    }
  }
}
