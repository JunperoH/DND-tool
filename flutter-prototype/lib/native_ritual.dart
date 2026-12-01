import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

String _time(int seconds, DesktopLanguage language) => language.text(
  '${seconds ~/ 60} 分 ${seconds % 60} 秒',
  '${seconds ~/ 60} min ${seconds % 60} sec',
);

class NativeRitual extends StatelessWidget {
  const NativeRitual({
    super.key,
    this.entry,
    this.source,
    this.showEmpty = false,
    required this.view,
    required this.command,
    required this.busy,
  });

  final Json? entry;
  final String? source;
  final Json view;
  final SettleSpell command;
  final bool showEmpty, busy;

  @override
  Widget build(BuildContext context) {
    final spellId = entry?['spellId'];
    final plans = records(
      entry == null ? view['ritualPlans'] : entry?['rituals'],
    );
    final all = records(view['rituals']);
    final active = all.where((row) => row['status'] == 'casting').firstOrNull;
    final scoped = all.where(
      (row) => spellId == null || row['spellId'] == spellId,
    );
    final casting = jsonMap(view['spellCasting']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final kind
            in source == null ? const ['wizard', 'artificer'] : [source!])
          _RitualPanel(
            key: ValueKey((kind, spellId)),
            source: kind,
            showEmpty: showEmpty && kind == 'artificer',
            chooseSpell: entry == null,
            options: plans.where((row) => row['source'] == kind).toList(),
            records: scoped.where((row) => row['source'] == kind).toList(),
            active: active,
            matchesActive:
                active?['source'] == kind &&
                (spellId == null || active?['spellId'] == spellId),
            focus: records(casting['focus']),
            inventory: records(
              casting['inventory'],
            ).where((row) => row['retained'] != false).toList(),
            command: command,
            busy: busy,
          ),
      ],
    );
  }
}

class _RitualPanel extends StatefulWidget {
  const _RitualPanel({
    super.key,
    required this.source,
    required this.showEmpty,
    required this.chooseSpell,
    required this.options,
    required this.records,
    required this.active,
    required this.matchesActive,
    required this.focus,
    required this.inventory,
    required this.command,
    required this.busy,
  });

  final String source;
  final List<Json> options, records, focus, inventory;
  final Json? active;
  final SettleSpell command;
  final bool showEmpty, chooseSpell, matchesActive, busy;

  @override
  State<_RitualPanel> createState() => _RitualPanelState();
}

class _RitualPanelState extends State<_RitualPanel> {
  String? selectedSpell, selectedRecord;

  String _status(Json record, DesktopLanguage language) =>
      switch (record['status']) {
        'completed' => language.text('完成', 'Completed'),
        'casting' => language.text('施法中', 'Casting'),
        _ => language.text('中断', 'Interrupted'),
      };

  @override
  Widget build(BuildContext context) {
    if (!widget.showEmpty && widget.options.isEmpty && widget.records.isEmpty)
      return const SizedBox.shrink();

    final language = context.language, l = language.text;
    final wizard = widget.source == 'wizard';
    final plan =
        widget.options
            .where((row) => row['spellId'] == selectedSpell)
            .firstOrNull ??
        widget.options.firstOrNull;
    final history = widget.records
        .where((row) => row['status'] != 'casting')
        .toList();
    final record =
        history.where((row) => row['id'] == selectedRecord).firstOrNull ??
        history.firstOrNull;
    final active = widget.active;
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            PanelTitle(
              Icons.hourglass_bottom,
              wizard
                  ? l('法师仪式施法', 'Wizard ritual casting')
                  : l('奇械师仪式施法', 'Artificer ritual casting'),
            ),
            note(
              wizard
                  ? l(
                      '从法术书施放，无需准备或消耗法术位。期间持续专注，并在每回合投入动作。',
                      'Cast from your spellbook without preparing the spell or spending a slot. Maintain concentration and use an action each turn.',
                    )
                  : l(
                      '从已准备的仪式中选择，使用奇械师法器。期间持续专注，并在每回合投入动作。',
                      'Choose a prepared ritual and use an artificer focus. Maintain concentration and use an action each turn.',
                    ),
            ),
            const SizedBox(height: 8),
            if (active != null)
              if (widget.matchesActive)
                _RitualProgress(
                  key: ValueKey((active['id'], active['elapsed'])),
                  source: widget.source,
                  active: active,
                  inventory: widget.inventory,
                  command: widget.command,
                  busy: widget.busy,
                )
              else
                note(
                  l(
                    '${ruleName(active, language: language)}正在施放。先完成或中断该仪式。',
                    '${ruleName(active, language: language)} is in progress. Complete or cancel it first.',
                  ),
                )
            else if (plan != null) ...[
              if (widget.chooseSpell)
                selector(
                  wizard
                      ? l('法术书中的仪式', 'Ritual in your spellbook')
                      : l('已准备的仪式', 'Prepared ritual'),
                  '${plan['spellId']}',
                  {
                    for (final row in widget.options)
                      '${row['spellId']}': ruleName(row, language: language),
                  },
                  (value) => setState(() => selectedSpell = value),
                ),
              _RitualPreparation(
                key: ValueKey(plan['spellId']),
                source: widget.source,
                plan: plan,
                focus: widget.focus,
                inventory: widget.inventory,
                command: widget.command,
                busy: widget.busy,
              ),
            ] else if (!wizard)
              note(
                l(
                  '请先准备一个可用的奇械师仪式法术。',
                  'Prepare an eligible artificer ritual first.',
                ),
              ),
            if (record != null) ...[
              const Divider(),
              if (history.length > 1)
                selector(
                  l('选择仪式记录', 'Choose ritual record'),
                  '${record['id']}',
                  {
                    for (final (index, row) in history.indexed)
                      '${row['id']}':
                          '${history.length - index} · ${ruleName(row, language: language)} · ${_status(row, language)}',
                  },
                  (value) => setState(() => selectedRecord = value),
                ),
              _RitualReceipt(
                key: ValueKey(record['id']),
                source: widget.source,
                record: record,
                inventory: widget.inventory,
                command: widget.command,
                busy: widget.busy,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _RitualPreparation extends StatefulWidget {
  const _RitualPreparation({
    super.key,
    required this.source,
    required this.plan,
    required this.focus,
    required this.inventory,
    required this.command,
    required this.busy,
  });

  final String source;
  final Json plan;
  final List<Json> focus, inventory;
  final SettleSpell command;
  final bool busy;

  @override
  State<_RitualPreparation> createState() => _RitualPreparationState();
}

class _RitualPreparationState extends State<_RitualPreparation> {
  String? focusKey;
  bool focusReady = false, componentsReady = false;
  final materials = _RitualMaterialDraft();

  @override
  Widget build(BuildContext context) {
    final language = context.language, l = language.text;
    final wizard = widget.source == 'wizard';
    final requirement = jsonMap(widget.plan['materials']);
    final materialChoice = materials.choice(widget.inventory, wizard: wizard);
    final focus = widget.focus
        .where((row) => row['itemKey'] == focusKey)
        .firstOrNull;
    final worn = focus?['worn'] == true;
    final issue = widget.plan['issue'] as String?;
    final ready =
        !widget.busy &&
        issue == null &&
        componentsReady &&
        (wizard || focus != null && focusReady) &&
        (requirement.isEmpty || materialChoice != null);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note(
          l('总施法时间', 'Total casting time') +
              ' · ${_time(integer(widget.plan['seconds']), language)}',
        ),
        if (issue != null) note(_ritualIssue(issue, language), color: danger),
        if (!wizard) ...[
          if (widget.focus.isEmpty)
            note(
              l(
                '需要可用的工具、注法物品或奥术护甲。',
                'An eligible tool, infused item or Arcane Armor is required.',
              ),
              color: danger,
            ),
          selector(
            l('仪式法器', 'Ritual focus'),
            focusKey,
            {
              for (final item in widget.focus)
                '${item['itemKey']}': ruleName(item, language: language),
            },
            (value) => setState(() {
              focusKey = value;
              focusReady = false;
            }),
          ),
          if (focus != null)
            settlementCheck(
              worn
                  ? l('已穿戴所选奥术护甲', 'I am wearing the selected Arcane Armor')
                  : l('已持握所选法器', 'I am holding the selected focus'),
              focusReady,
              (value) => setState(() => focusReady = value),
            ),
        ],
        if (requirement.isNotEmpty)
          ...materials.fields(
            language,
            requirement,
            widget.inventory,
            () => setState(() {}),
            wizard: wizard,
          ),
        settlementCheck(
          wizard
              ? l(
                  '法术书、言语、姿势与所需材料均已准备',
                  'My spellbook is available and I can provide the required verbal, somatic and material components',
                )
              : l(
                  '言语、姿势与所需材料均已准备',
                  'I can provide the required verbal, somatic and material components',
                ),
          componentsReady,
          (value) => setState(() => componentsReady = value),
        ),
        actionButton(
          l('开始仪式', 'Begin ritual'),
          ready
              ? () {
                  widget.command('start-${widget.source}-ritual', {
                    'spellId': widget.plan['spellId'],
                    if (wizard) ...{
                      'bookAndComponents': true,
                      if (materialChoice != null) 'materials': materialChoice,
                    } else ...{
                      'componentsReady': true,
                      'focus': {
                        'itemKey': focusKey,
                        'held': !worn,
                        if (worn) 'worn': true,
                        if (materialChoice != null) 'materials': materialChoice,
                      },
                    },
                  });
                }
              : null,
          primary: true,
        ),
      ],
    );
  }
}

String _ritualIssue(String issue, DesktopLanguage language) {
  if (issue.contains(' / ')) {
    final parts = issue.split(' / ');
    return language.text(parts.first, parts.last);
  }
  if (issue.startsWith('Use your own turn')) {
    return language.text('请在自己的回合开始或完成仪式。', issue);
  }
  return language.text('角色当前无法施放此仪式。', issue);
}

class _RitualProgress extends StatefulWidget {
  const _RitualProgress({
    super.key,
    required this.source,
    required this.active,
    required this.inventory,
    required this.command,
    required this.busy,
  });

  final String source;
  final Json active;
  final List<Json> inventory;
  final SettleSpell command;
  final bool busy;

  @override
  State<_RitualProgress> createState() => _RitualProgressState();
}

class _RitualProgressState extends State<_RitualProgress> {
  bool maintained = false;
  final materials = _RitualMaterialDraft();

  @override
  Widget build(BuildContext context) {
    final language = context.language, l = language.text;
    final active = widget.active, wizard = widget.source == 'wizard';
    final duration = integer(active['seconds']);
    final left = (duration - integer(active['elapsed'])).clamp(0, duration);
    final focus = jsonMap(active['focus']);
    final requirement = jsonMap(active['materialRequirement']);
    final legacy =
        wizard && requirement.isNotEmpty && active['materials'] == null;
    final choice = legacy
        ? materials.choice(widget.inventory, wizard: true)
        : null;
    final canFinish = active['canFinish'] == true;
    final ready = !widget.busy && maintained && canFinish;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Tag(
          '${ruleName(active, language: language)} · ' +
              l(
                '剩余 ${_time(left, language)}',
                '${_time(left, language)} remaining',
              ),
          color: arcane,
        ),
        if (focus.isNotEmpty)
          note(
            l('已绑定法器', 'Bound focus') +
                ' · ${ruleName(focus, language: language)}',
          ),
        if (!canFinish)
          note(
            l(
              '当前施法条件不满足。请核对回合、专注、法器和材料。',
              'Check your turn, concentration, focus and materials before continuing.',
            ),
            color: danger,
          ),
        if (legacy)
          ...materials.fields(
            language,
            requirement,
            widget.inventory,
            () => setState(() {}),
            wizard: true,
          ),
        settlementCheck(
          l(
            '已持续专注，并在每回合投入施法动作',
            'I maintained concentration and spent each turn’s action casting',
          ),
          maintained,
          (value) => setState(() => maintained = value),
        ),
        Wrap(
          spacing: 7,
          runSpacing: 7,
          children: [
            if (!wizard && left > 60)
              actionButton(
                l('记录已施法 1 分钟', 'Record 1 minute of casting'),
                ready
                    ? () => widget.command('advance-artificer-ritual', {
                        'ritualId': active['id'],
                        'seconds': 60,
                        'maintainedCasting': true,
                      })
                    : null,
              ),
            actionButton(
              l('完成并补记剩余时间', 'Complete and record remaining time'),
              ready && (!legacy || choice != null)
                  ? () => widget.command('finish-${widget.source}-ritual', {
                      'ritualId': active['id'],
                      'maintainedCasting': true,
                      if (choice != null) 'materials': choice,
                    })
                  : null,
              primary: true,
            ),
            actionButton(
              l('中断仪式', 'Cancel ritual'),
              widget.busy
                  ? null
                  : () async {
                      if (await confirm(
                            context,
                            l('中断仪式', 'Cancel ritual'),
                            l(
                              '确认停止此次施法。重试需要重新计时。',
                              'Confirm that casting has stopped. Retrying starts the timer over.',
                            ),
                            action: l('中断仪式', 'Cancel ritual'),
                          ) &&
                          context.mounted) {
                        await widget.command('cancel-${widget.source}-ritual', {
                          'ritualId': active['id'],
                        });
                      }
                    },
            ),
          ],
        ),
        if (!legacy)
          _RitualReceipt(
            source: widget.source,
            record: active,
            inventory: widget.inventory,
            command: widget.command,
            busy: widget.busy,
          ),
      ],
    );
  }
}

class _RitualReceipt extends StatefulWidget {
  const _RitualReceipt({
    super.key,
    required this.source,
    required this.record,
    required this.inventory,
    required this.command,
    required this.busy,
  });

  final String source;
  final Json record;
  final List<Json> inventory;
  final SettleSpell command;
  final bool busy;

  @override
  State<_RitualReceipt> createState() => _RitualReceiptState();
}

class _RitualReceiptState extends State<_RitualReceipt> {
  bool used = false;
  final legacyDraft = _RitualMaterialDraft();

  @override
  Widget build(BuildContext context) {
    final language = context.language, l = language.text;
    final record = widget.record, wizard = widget.source == 'wizard';
    final receipt = jsonMap(
      wizard ? record['materials'] : jsonMap(record['focus'])['materials'],
    );
    final consumed =
        (wizard ? receipt['consumedBy'] : record['consumedBy']) != null;
    final requirement = jsonMap(record['materialRequirement']);
    final status = record['status'];
    final completed = status == 'completed',
        interrupted = status == 'interrupted';
    final legacy =
        interrupted && wizard && receipt.isEmpty && requirement.isNotEmpty;
    final consumable =
        receipt.isNotEmpty && (wizard || receipt['consumed'] == true);
    final choice = legacy
        ? legacyDraft.choice(widget.inventory, wizard: true)
        : null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (completed || interrupted) ...[
          V4Text(ruleName(record, language: language), color: gold),
          if (completed)
            note(
              l('仪式已完成，未消耗法术位', 'Ritual complete, no spell slot spent') +
                  ' · ${_time(integer(record['seconds']), language)}',
            )
          else
            note(
              l(
                '仪式已中断。重试需要重新计时，已扣除的材料不返还。',
                'Ritual interrupted. Retrying starts over and consumed materials are not refunded.',
              ),
            ),
        ],
        if (receipt.isNotEmpty) ...[
          note(_requirementText(receipt, language, wizard)),
          for (final item in records(receipt['items']))
            note('${ruleName(item, language: language)} × ${item['quantity']}'),
          note(
            consumed
                ? l('材料已从物品栏扣除。', 'Materials deducted from inventory.')
                : interrupted && consumable
                ? l(
                    '材料尚未扣除。可补记中断前实际消耗的材料。',
                    'Materials are still in inventory. Record any components consumed before the interruption.',
                  )
                : consumable
                ? l(
                    '材料已绑定，完成时扣除。',
                    'Materials are bound and deducted on completion.',
                  )
                : l(
                    '有价材料已核验，数量保留。',
                    'Priced materials verified; quantities retained.',
                  ),
          ),
        ],
        if (legacy)
          ...legacyDraft.fields(
            language,
            requirement,
            widget.inventory,
            () => setState(() {}),
            wizard: true,
          ),
        if (!completed && !consumed && (consumable || legacy)) ...[
          settlementCheck(
            l('这些材料已在施法时消耗', 'These materials were consumed during casting'),
            used,
            (value) => setState(() => used = value),
          ),
          actionButton(
            l('记录已消耗材料', 'Record consumed materials'),
            widget.busy || !used || legacy && choice == null
                ? null
                : () => widget
                      .command('consume-${widget.source}-ritual-materials', {
                        'ritualId': record['id'],
                        'actuallyConsumed': true,
                        if (choice != null) 'materials': choice,
                      }),
          ),
        ],
        if (completed)
          if ('${record['effect'] ?? ''}'.isNotEmpty)
            note('${record['target']} · ${record['effect']}')
          else
            actionButton(
              l('记录目标效果', 'Record target outcome'),
              widget.busy ? null : () => _result(context),
            ),
      ],
    );
  }

  Future<void> _result(BuildContext context) async {
    final l = context.l;
    var target = '', effect = '', applied = false;
    final choice = await settlementDialog(
      context,
      title: l('仪式效果', 'Ritual outcome'),
      submit: l('保存效果', 'Save outcome'),
      fields: (refresh) => [
        settlementInput(
          l('目标或影响范围（选填）', 'Target or affected area (optional)'),
          (value) {
            target = value.trim();
            refresh();
          },
        ),
        settlementInput(
          l('实际效果', 'Effect outcome'),
          (value) {
            effect = value.trim();
            refresh();
          },
          limit: 1000,
          lines: 3,
        ),
        settlementCheck(
          l(
            '效果已在目标或场景落实',
            'The effect has been resolved on the target or scene',
          ),
          applied,
          (value) {
            applied = value;
            refresh();
          },
        ),
      ],
      selection: () => applied && effect.isNotEmpty
          ? {
              'ritualId': widget.record['id'],
              'target': tableTargetName(target, context.language),
              'effect': effect,
              'appliedOnTarget': true,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await widget.command('record-${widget.source}-ritual-effect', choice);
  }
}

String _requirementText(
  Json requirement,
  DesktopLanguage language,
  bool wizard,
) =>
    '${(wizard ? (language.isEnglish ? requirement['requirementEn'] : requirement['requirement']) : (language.isEnglish ? requirement['requirement'] : requirement['requirementZh'])) ?? requirement['requirement'] ?? ''}';

class _MaterialStack {
  String? itemKey;
  String quantity = '1';
}

class _RitualMaterialDraft {
  final stacks = [_MaterialStack()];
  bool confirmed = false;

  Json? choice(List<Json> inventory, {required bool wizard}) {
    if (!confirmed) return null;
    final items = <Json>[];
    final keys = <String>{};
    for (final stack in stacks) {
      final id = stack.itemKey;
      final available = inventory
          .where((row) => row['itemKey'] == id)
          .firstOrNull;
      final quantity = int.tryParse(stack.quantity);
      if (id == null ||
          !keys.add(id) ||
          quantity == null ||
          quantity < 1 ||
          quantity > 1000000 ||
          quantity > integer(available?['quantity']))
        return null;
      items.add({'itemKey': id, 'quantity': quantity});
    }
    return {
      wizard ? 'requirementConfirmed' : 'requirementsConfirmed': true,
      'items': items,
    };
  }

  List<Widget> fields(
    DesktopLanguage language,
    Json requirement,
    List<Json> inventory,
    VoidCallback refresh, {
    required bool wizard,
  }) {
    final l = language.text;
    void changed() {
      confirmed = false;
      refresh();
    }

    return [
      note(_requirementText(requirement, language, wizard), color: brass),
      if (inventory.isEmpty)
        note(
          l('物品栏没有可用材料。', 'No inventory materials are available.'),
          color: danger,
        ),
      for (final (index, stack) in stacks.indexed)
        Padding(
          key: ObjectKey(stack),
          padding: const EdgeInsets.only(top: 8),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: selector(
                  l('材料 ${index + 1}', 'Material ${index + 1}'),
                  stack.itemKey,
                  {
                    for (final item in inventory)
                      if (!stacks.any(
                        (other) =>
                            other != stack && other.itemKey == item['itemKey'],
                      ))
                        '${item['itemKey']}':
                            '${ruleName(item, language: language)} × ${item['quantity']}',
                  },
                  (value) {
                    stack.itemKey = value;
                    changed();
                  },
                ),
              ),
              const SizedBox(width: 8),
              SizedBox(
                width: 112,
                child: settlementInput(
                  l('数量', 'Quantity'),
                  (value) {
                    stack.quantity = value;
                    changed();
                  },
                  initial: stack.quantity,
                  numeric: true,
                  limit: 7,
                ),
              ),
              if (stacks.length > 1)
                IconButton(
                  tooltip: l(
                    '移除材料 ${index + 1}',
                    'Remove material ${index + 1}',
                  ),
                  onPressed: () {
                    stacks.remove(stack);
                    changed();
                  },
                  icon: const Icon(Icons.close),
                ),
            ],
          ),
        ),
      actionButton(
        l('添加材料堆', 'Add material stack'),
        stacks.length < 8 && stacks.length < inventory.length
            ? () {
                stacks.add(_MaterialStack());
                changed();
              }
            : null,
      ),
      settlementCheck(
        l(
          '所选材料满足成分和价值要求',
          'The selected materials satisfy the component and value requirements',
        ),
        confirmed,
        (value) {
          confirmed = value;
          refresh();
        },
      ),
    ];
  }
}
