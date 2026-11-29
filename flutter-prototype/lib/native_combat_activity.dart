import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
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
  });

  final Json view;
  final List<Json> features;
  final ValueChanged<String> openCast;
  final Future<bool> Function(String) saveNote;
  final bool busy;

  @override
  State<NativeCombatActivity> createState() => _NativeCombatActivityState();
}

class _NativeCombatActivityState extends State<NativeCombatActivity> {
  bool expanded = false;
  _ActivityKind filter = _ActivityKind.all;
  int? feature;

  List<(_ActivityKind, Json)> _entries() {
    final view = widget.view;
    final activity = jsonMap(view['activity']);
    final rolls = records(view['history']);
    final casts = records(view['casts']);
    final seen = {
      for (final row in [...rolls, ...casts]) row['id'],
    };
    return [
      for (final roll in rolls) (_ActivityKind.roll, roll),
      for (final cast in casts) (_ActivityKind.cast, cast),
      for (final event in records(activity['events']))
        if (!seen.contains(event['id'])) (_ActivityKind.event, event),
      for (final note in records(activity['notes'])) (_ActivityKind.note, note),
    ]..sort((a, b) => _time(b.$2).compareTo(_time(a.$2)));
  }

  int _time(Json row) =>
      DateTime.tryParse('${row['at']}')?.microsecondsSinceEpoch ?? 0;

  bool _matches((_ActivityKind, Json) entry) {
    final (kind, row) = entry;
    return switch (filter) {
      _ActivityKind.all => true,
      _ActivityKind.save =>
        kind == _ActivityKind.roll && row['purpose'] == 'save' ||
            kind == _ActivityKind.event && row['savingThrow'] == true,
      _ => kind == filter,
    };
  }

  @override
  Widget build(BuildContext context) {
    final l = context.language.text;
    final entries = _entries();
    final visible =
        (expanded
                ? entries.where(_matches)
                : entries
                      .where(
                        (entry) => const [
                          _ActivityKind.roll,
                          _ActivityKind.cast,
                        ].contains(entry.$1),
                      )
                      .take(3))
            .toList();
    return Column(
      children: [
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              PanelTitle(Icons.history, l('近期掷骰与施法', 'Recent rolls & casts')),
              TextButton(
                onPressed: () => setState(() => expanded = !expanded),
                child: Text(
                  expanded
                      ? l('收起记录', 'Hide activity')
                      : l('查看记录', 'View activity'),
                ),
              ),
              if (expanded) ...[
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final kind in _ActivityKind.values)
                      ChoiceChip(
                        label: Text(l(kind.zh, kind.en)),
                        selected: filter == kind,
                        onSelected: (_) => setState(() => filter = kind),
                      ),
                  ],
                ),
                actionButton(
                  l('写备注', 'Add a note'),
                  widget.busy ? null : _addNote,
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
              for (final (kind, row) in visible) _row(context, kind, row),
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

  Widget _row(BuildContext context, _ActivityKind kind, Json row) {
    final language = context.language;
    final name = ruleName(row, language: language);
    final at = DateTime.tryParse('${row['at']}')?.toLocal();
    final time = at == null
        ? null
        : MaterialLocalizations.of(context).formatTimeOfDay(
            TimeOfDay.fromDateTime(at),
            alwaysUse24HourFormat: true,
          );
    final detail = switch (kind) {
      _ActivityKind.cast =>
        (language.isEnglish ? row['costEn'] : row['cost']) ??
            language.text('已施放', 'Cast'),
      _ =>
        (language.isEnglish ? row['summaryEn'] : null) ??
            row['summary'] ??
            row['formula'],
    };
    return ListTile(
      key: ValueKey((kind, row['id'])),
      dense: true,
      contentPadding: EdgeInsets.zero,
      leading: time == null ? null : V4Text(time, color: muted),
      title: Text(kind == _ActivityKind.note ? '${row['text']}' : name),
      subtitle: detail == null ? null : note('$detail'),
      trailing: kind == _ActivityKind.cast
          ? const Icon(Icons.chevron_right)
          : row['total'] == null
          ? null
          : Tag('${row['total']}', color: arcane),
      onTap: kind == _ActivityKind.cast && row['id'] is String
          ? () => widget.openCast(row['id'] as String)
          : null,
    );
  }

  Widget _featureReference(BuildContext context) {
    final language = context.language;
    final l = language.text;
    final entries = widget.features;
    Widget row(int index) {
      final entry = entries[index];
      final rules = description(entry, language: language);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          actionButton(ruleName(entry, language: language), () {
            setState(() => feature = feature == index ? null : index);
          }),
          if (feature == index)
            SelectableText(
              rules.isEmpty
                  ? l(
                      '这项特性没有附带规则说明。',
                      'No rules text is available for this feature.',
                    )
                  : rules,
            ),
        ],
      );
    }

    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          PanelTitle(Icons.menu_book_outlined, l('特性速查', 'Feature reference')),
          for (var i = 0; i < entries.length && i < 4; i++) row(i),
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
              children: [for (var i = 4; i < entries.length; i++) row(i)],
            ),
        ],
      ),
    );
  }

  Future<void> _addNote() async {
    final l = context.language.text;
    var draft = '';
    var saving = false;
    var failed = false;
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, redraw) => AlertDialog(
          title: Text(l('战斗备注', 'Combat note')),
          content: SizedBox(
            width: 420,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  autofocus: true,
                  minLines: 3,
                  maxLines: 5,
                  maxLength: 300,
                  enabled: !saving,
                  decoration: InputDecoration(labelText: l('备注', 'Note')),
                  onChanged: (value) => redraw(() => draft = value),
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
            TextButton(
              onPressed: saving ? null : () => Navigator.pop(context),
              child: Text(l('取消', 'Cancel')),
            ),
            FilledButton(
              onPressed: saving || draft.trim().isEmpty
                  ? null
                  : () async {
                      redraw(() {
                        saving = true;
                        failed = false;
                      });
                      final ok = await widget.saveNote(draft.trim());
                      if (!context.mounted) return;
                      if (ok) {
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
    );
    if (saved == true && mounted) setState(() => filter = _ActivityKind.all);
  }
}
