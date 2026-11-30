import 'dart:convert';

import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'theme.dart';

typedef PreparationShortcut = ({String source, String spell, int sequence});

class NativeSpellPreparation extends StatefulWidget {
  const NativeSpellPreparation({
    super.key,
    required this.source,
    required this.plan,
    required this.busy,
    required this.focusItems,
    required this.spellNames,
    required this.titleKey,
    required this.command,
    this.shortcut,
  });

  final String source;
  final Json plan;
  final bool busy;
  final List<Json> focusItems;
  final Map<String, Json> spellNames;
  final Key titleKey;
  final Future<bool> Function(String, Json) command;
  final PreparationShortcut? shortcut;

  @override
  State<NativeSpellPreparation> createState() => _NativeSpellPreparationState();
}

class _NativeSpellPreparationState extends State<NativeSpellPreparation> {
  final search = TextEditingController();
  final headingFocus = FocusNode();
  late Set<String> selected;
  String? focus;
  bool open = false, confirmed = false, saving = false, failed = false;

  bool get artificer => widget.source == 'artificer';
  bool get locked => widget.plan['open'] != true;
  Set<String> get always =>
      jsonList(widget.plan['always']).whereType<String>().toSet();
  int get limit => integer(widget.plan['limit']);
  String _id(Json row) => '${row['spell_id'] ?? row['id']}';
  Iterable<Json> get candidates => records(
    widget.plan['spells'],
  ).where((row) => !artificer || !always.contains(_id(row)));

  Set<String> _saved() {
    final candidateIds = candidates.map(_id).toSet();
    return jsonList(widget.plan['selected'])
        .whereType<String>()
        .where(
          (id) =>
              !always.contains(id) && (artificer || candidateIds.contains(id)),
        )
        .toSet();
  }

  String _identity(NativeSpellPreparation view) => jsonEncode([
    view.plan['selected'],
    view.plan['always'],
    view.plan['open'],
    view.plan['rests'],
    view.plan['limit'],
    records(
      view.plan['spells'],
    ).map((row) => [_id(row), row['level']]).toList(),
    view.focusItems.map((row) => row['itemKey']).toList(),
  ]);

  @override
  void initState() {
    super.initState();
    selected = _saved();
    _handleShortcut();
  }

  @override
  void didUpdateWidget(NativeSpellPreparation oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (_identity(oldWidget) != _identity(widget)) {
      selected = _saved();
      confirmed = false;
      failed = false;
      if (!widget.focusItems.any((row) => row['itemKey'] == focus))
        focus = null;
    }
    if (oldWidget.shortcut != widget.shortcut) _handleShortcut();
  }

  void _handleShortcut() {
    final shortcut = widget.shortcut;
    if (shortcut == null || shortcut.source != widget.source) return;
    open = true;
    search.clear();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) headingFocus.requestFocus();
    });
    final id = shortcut.spell;
    if (locked ||
        widget.busy ||
        always.contains(id) ||
        !candidates.any((row) => _id(row) == id))
      return;
    if (!selected.remove(id)) selected.add(id);
    confirmed = false;
    failed = false;
  }

  @override
  void dispose() {
    search.dispose();
    headingFocus.dispose();
    super.dispose();
  }

  void _pick(String id, bool choose) => setState(() {
    if (choose) {
      selected.add(id);
    } else {
      selected.remove(id);
    }
    confirmed = false;
    failed = false;
  });

  Future<void> _save() async {
    if (saving) return;
    setState(() {
      saving = true;
      failed = false;
    });
    var completed = false;
    try {
      completed = await widget.command(
        artificer ? 'prepare-artificer-spells' : 'prepare-wizard-spells',
        {
          'spells': selected.toList(),
          'expectedRest': widget.plan['rests'],
          if (artificer) ...{
            'tinkered': true,
            'focus': {'itemKey': focus, 'held': true},
          } else
            'studied': true,
        },
      );
    } catch (_) {
      completed = false;
    } finally {
      if (mounted)
        setState(() {
          saving = false;
          failed = !completed;
          if (completed) confirmed = false;
        });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final language = context.language;
    final spellById = {for (final row in candidates) _id(row): row};
    String label(String id) => ruleName(
      spellById[id] ?? widget.spellNames[id] ?? {'id': id},
      language: language,
    );
    final minutes = selected.fold(
      0,
      (total, id) => total + integer(spellById[id]?['level']),
    );
    final ineligible = selected
        .where((id) => !spellById.containsKey(id))
        .toList();
    final invalid = jsonList(widget.plan['unavailable']).whereType<String>();
    final readOnly = locked || widget.busy || saving;
    final query = search.text.trim().toLowerCase();
    final target = widget.shortcut?.source == widget.source
        ? widget.shortcut?.spell
        : null;
    final rows = candidates
        .where(
          (row) => [
            row['name_zh'],
            row['name_en'],
            _id(row),
          ].whereType<String>().join(' ').toLowerCase().contains(query),
        )
        .toList();
    if (target != null) {
      final index = rows.indexWhere((row) => _id(row) == target);
      if (index > 0) rows.insert(0, rows.removeAt(index));
    }
    final focusOptions = {
      for (final row in widget.focusItems)
        '${row['itemKey']}': ruleName(row, language: language),
    };
    final canSave =
        !readOnly &&
        confirmed &&
        selected.length <= limit &&
        ineligible.isEmpty &&
        (!artificer || focusOptions.containsKey(focus));
    final last = jsonMap(widget.plan['last']);
    return V4Panel(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 8,
        children: [
          Semantics(
            expanded: open,
            child: ListTile(
              key: widget.titleKey,
              focusNode: headingFocus,
              contentPadding: EdgeInsets.zero,
              title: Text(
                artificer
                    ? l('奇械师准备法术', 'Prepare artificer spells')
                    : l('法师准备法术', 'Prepare wizard spells'),
              ),
              trailing: Icon(open ? Icons.expand_less : Icons.expand_more),
              onTap: () => setState(() => open = !open),
            ),
          ),
          if (open) ...[
            Wrap(
              spacing: 7,
              runSpacing: 5,
              children: [
                Tag(
                  l(
                    '已选 ${selected.length}/$limit',
                    'Selected ${selected.length}/$limit',
                  ),
                  color: selected.length > limit ? danger : brass,
                ),
                if (artificer && widget.plan['maxLevel'] != null)
                  Tag(
                    l(
                      '最高 ${widget.plan['maxLevel']} 环',
                      'Maximum level ${widget.plan['maxLevel']}',
                    ),
                  ),
                if (locked) Tag(l('准备已锁定', 'Preparation locked')),
              ],
            ),
            note(
              locked
                  ? l(
                      '完成长休后可以更换准备清单。',
                      'Complete a long rest to change this list.',
                    )
                  : artificer
                  ? l(
                      '初次配置或长休后可准备法术。开始其他活动后，需再次长休。',
                      'Prepare the initial list or prepare after a long rest, before other activities.',
                    )
                  : l(
                      '首次准备或长休后选择清单，再确认已完成所需研读。',
                      'Choose the initial list or a new list after a long rest, then confirm the required study.',
                    ),
            ),
            if (always.isNotEmpty)
              note(
                l('始终准备（不占名额）', 'Always prepared (does not count)') +
                    ' · ${always.map(label).join(l('、', ', '))}',
              ),
            if (widget.plan['overLimit'] == true)
              note(
                l(
                  '已保存清单超过当前准备上限。请在可准备时调整。',
                  'The saved list exceeds the current limit. Revise it when preparation opens.',
                ),
                color: danger,
              ),
            if (invalid.isNotEmpty)
              note(
                l('旧清单中已不符合条件的法术', 'Ineligible spells on the saved list') +
                    ' · ${invalid.map(label).join(l('、', ', '))}',
                color: danger,
              ),
            TextField(
              controller: search,
              decoration: InputDecoration(
                labelText: l('搜索可准备法术', 'Search preparable spells'),
                prefixIcon: const Icon(Icons.search, size: 16),
              ),
              onChanged: (_) => setState(() {}),
            ),
            for (final id in ineligible)
              CheckboxListTile(
                title: Text(
                  '${label(id)} · ${l('已不符合条件', 'No longer eligible')}',
                ),
                value: true,
                onChanged: readOnly ? null : (_) => _pick(id, false),
              ),
            if (rows.isEmpty)
              note(l('没有匹配的法术。', 'No matching spells.'))
            else
              ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 318),
                child: SingleChildScrollView(
                  primary: false,
                  child: LayoutBuilder(
                    builder: (context, size) {
                      final width = size.maxWidth >= 620
                          ? (size.maxWidth - 8) / 2
                          : size.maxWidth;
                      return Wrap(
                        spacing: 8,
                        runSpacing: 4,
                        children: [
                          for (final row in rows)
                            SizedBox(
                              width: width,
                              child: CheckboxListTile(
                                key: ValueKey(
                                  'prepare-${widget.source}-${_id(row)}',
                                ),
                                controlAffinity:
                                    ListTileControlAffinity.leading,
                                title: Text(
                                  '${circle(row['level'], language: language)} · ${label(_id(row))}',
                                ),
                                subtitle: always.contains(_id(row))
                                    ? Text(l('始终准备', 'Always prepared'))
                                    : null,
                                selected: target == _id(row),
                                selectedTileColor: context
                                    .v4Color(gold)
                                    .withValues(alpha: .1),
                                value:
                                    selected.contains(_id(row)) ||
                                    always.contains(_id(row)),
                                onChanged: readOnly || always.contains(_id(row))
                                    ? null
                                    : (value) => _pick(_id(row), value == true),
                              ),
                            ),
                        ],
                      );
                    },
                  ),
                ),
              ),
            if (artificer)
              selector<String>(
                l('用于准备的法器', 'Focus used for preparation'),
                focus,
                focusOptions,
                readOnly
                    ? null
                    : (value) => setState(() {
                        focus = value;
                        confirmed = false;
                      }),
              ),
            if (artificer && focusOptions.isEmpty && !locked)
              note(
                l(
                  '需要熟练工具或有效注法物品。',
                  'A proficient tool or active infusion is required.',
                ),
                color: danger,
              ),
            CheckboxListTile(
              key: ValueKey('prepare-${widget.source}-confirmation'),
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
              title: Text(
                artificer
                    ? l(
                        '已手持所选法器并调整至少 $minutes 分钟',
                        'I held and tinkered with this focus for at least $minutes minutes',
                      )
                    : l(
                        '已研读至少 $minutes 分钟',
                        'I studied for at least $minutes minutes',
                      ),
              ),
              subtitle: Text(l('这一步不会额外结算休息。', 'This does not advance rest.')),
              value: confirmed,
              onChanged: readOnly || (artificer && focus == null)
                  ? null
                  : (value) => setState(() => confirmed = value == true),
            ),
            Align(
              alignment: Alignment.centerLeft,
              child: actionButton(
                l('保存准备清单', 'Save prepared spells'),
                canSave ? _save : null,
                primary: true,
              ),
            ),
            if (last.isNotEmpty)
              note(
                l('上次准备', 'Last preparation') +
                    ' · ${l('${last['minutes']} 分钟', '${last['minutes']} minutes')}' +
                    ' · ${ruleName(jsonMap(last['focus']), language: language)}' +
                    ' · ${jsonList(last['spells']).whereType<String>().map(label).join(l('、', ', '))}',
              ),
            if (failed)
              note(
                l(
                  '准备清单未保存。请核对准备时机、法术来源和角色状态。',
                  'Preparation was not saved. Check timing, spell sources and character state.',
                ),
                color: danger,
              ),
            const SizedBox(height: 4),
          ],
        ],
      ),
    );
  }
}
