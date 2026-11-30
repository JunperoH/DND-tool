import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_spellbook.dart';
import 'native_ui.dart';
import 'rules_client.dart';
import 'theme.dart';

class NativeCombatResources extends StatefulWidget {
  const NativeCombatResources({
    super.key,
    required this.character,
    required this.view,
    required this.busy,
    required this.managing,
    required this.toggleManagement,
    required this.action,
    required this.openAction,
  });

  final Json character, view;
  final bool busy, managing;
  final VoidCallback toggleManagement;
  final Future<bool> Function(Json) action;
  final void Function(Json) openAction;

  @override
  State<NativeCombatResources> createState() => _NativeCombatResourcesState();
}

class _NativeCombatResourcesState extends State<NativeCombatResources> {
  static const sorceryResource = 'rule:sorcerer:font-of-magic';
  bool sorceryOpen = false;
  String? sorceryChoice;
  ({String id, String name, String max, String reset})? draft;
  bool get blocked =>
      widget.busy ||
      (jsonMap(widget.view['vitals'])['life'] ??
              widget.character['life_status']) ==
          'dead';

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final slots = records(widget.view['resources']);
    final pools = jsonMap(widget.character['feature_resources_json']);
    final hasPact = slots.any((slot) => slot['pact'] == true);
    final rows = [
      for (final slot in slots) _slot(slot, hasPact),
      for (final entry in pools.entries)
        if (widget.managing ||
            (jsonMap(entry.value)['inactive'] != true &&
                integer(jsonMap(entry.value)['max']) > 0))
          _pool(entry.key, jsonMap(entry.value)),
    ];
    return V4Panel(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: PanelTitle(
                  Icons.account_balance_wallet_outlined,
                  l('资源', 'Resources'),
                ),
              ),
              TextButton(
                onPressed: widget.toggleManagement,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      widget.managing
                          ? l('收起管理', 'Close management')
                          : l('管理', 'Manage'),
                    ),
                    Icon(
                      widget.managing ? Icons.expand_less : Icons.expand_more,
                      size: 16,
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (rows.isEmpty) note(l('暂无次数型资源', 'No tracked pools')),
          for (final (i, row) in rows.indexed) ...[
            if (i > 0) const Divider(height: 1),
            row,
          ],
          if (widget.managing) ...[
            const SizedBox(height: 8),
            if (draft case final value?)
              _edit(value)
            else
              Align(
                alignment: Alignment.centerLeft,
                child: actionButton(
                  l('添加资源', 'Add resource'),
                  widget.busy ? null : () => _openEditor('', {}),
                ),
              ),
          ],
        ],
      ),
    );
  }

  Widget _slot(Json slot, bool hasPact) {
    final l = context.l;
    final level = circle(slot['level'], language: context.language);
    final label = slot['pact'] == true
        ? l('契约 $level法术位', 'Pact · $level')
        : slot['created'] == true
        ? l('临时 $level', 'Created · $level')
        : l(
            '${hasPact ? '普通 ' : ''}$level法术位',
            '${hasPact ? 'Regular · ' : ''}$level',
          );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _balance(
          id: '${slot['id']}',
          label: label,
          count: integer(slot['remaining']),
          total: integer(slot['total']),
          adjust: (spend) => widget.action(spellSlotAdjustment(slot, spend)),
        ),
        if (widget.managing && slot['created'] == true)
          note(l('短休保留，长休消失', 'Vanishes on a long rest')),
      ],
    );
  }

  Widget _pool(String id, Json resource) {
    final l = context.l;
    final label = ruleName({'id': id, ...resource}, language: context.language);
    final inactive = resource['inactive'] == true;
    final total = integer(resource['max']).clamp(0, 9007199254740991);
    final spent = integer(resource['used']);
    final sorcery = id == sorceryResource && !inactive;
    final custom = resource['sourceId'] == null && !id.startsWith('rule:');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _balance(
          id: id,
          label: label,
          count: (total - spent).clamp(0, total),
          total: total,
          canReturn: spent > 0,
          inactive: inactive,
          toggle: sorcery
              ? () => setState(() => sorceryOpen = !sorceryOpen)
              : null,
          adjust: (spend) => widget.action({
            'type': spend ? 'useFeatureResource' : 'returnFeatureResource',
            'resourceId': id,
            'amount': 1,
          }),
        ),
        if (sorcery && sorceryOpen) _sorceryUses(),
        if (widget.managing) ...[
          note(
            [
              resource['reset'] == 'short'
                  ? l('短休恢复', 'Short rest')
                  : l('长休恢复', 'Long rest'),
              custom ? l('自定义', 'Custom') : l('规则资源', 'Rule resource'),
              if (inactive) l('当前不可用，保留已用次数', 'Unavailable; spending retained'),
              if (spent > total) l('已用 $spent 次', '$spent uses spent'),
            ].join(' · '),
          ),
          if (custom)
            Wrap(
              spacing: 6,
              children: [
                actionButton(
                  l('修改资源', 'Edit resource'),
                  widget.busy ? null : () => _openEditor(id, resource),
                ),
                actionButton(
                  l('移除资源', 'Remove resource'),
                  widget.busy
                      ? null
                      : () async {
                          if (await widget.action({
                                'type': 'removeResource',
                                'resourceId': id,
                              }) &&
                              mounted &&
                              draft?.id == id) {
                            setState(() => draft = null);
                          }
                        },
                ),
              ],
            ),
        ],
      ],
    );
  }

  Widget _balance({
    required String id,
    required String label,
    required int count,
    required int total,
    required void Function(bool) adjust,
    bool? canReturn,
    bool inactive = false,
    VoidCallback? toggle,
  }) {
    final l = context.l;
    final style = IconButton.styleFrom(
      minimumSize: const Size.square(28),
      padding: EdgeInsets.zero,
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5)),
      backgroundColor: context.v4Color(raised),
      foregroundColor: context.v4Color(brass),
      side: BorderSide(color: context.v4Color(hairline)),
    );
    return Padding(
      key: ValueKey('combat-resource-$id'),
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          Expanded(
            flex: 3,
            child: toggle == null
                ? Text(label, style: const TextStyle(fontSize: 13))
                : InkWell(
                    key: const ValueKey('sorcery-point-uses-toggle'),
                    onTap: toggle,
                    child: Wrap(
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 3,
                      children: [
                        V4Text(
                          label,
                          color: brass,
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        Icon(
                          sorceryOpen ? Icons.expand_less : Icons.expand_more,
                          size: 14,
                          color: context.v4Color(brass),
                        ),
                      ],
                    ),
                  ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: total <= 0
                ? const SizedBox.shrink()
                : LinearProgressIndicator(
                    semanticsLabel: label,
                    value: (count / total).clamp(0.0, 1.0).toDouble(),
                    minHeight: 6,
                    borderRadius: BorderRadius.circular(3),
                    backgroundColor: context.v4Color(hairline),
                    color: context.v4Color(arcane),
                  ),
          ),
          const SizedBox(width: 8),
          IconButton(
            style: style,
            tooltip: l('消耗一次 · $label', 'Spend one use · $label'),
            onPressed: blocked || inactive || count <= 0
                ? null
                : () => adjust(true),
            icon: const Icon(Icons.remove, size: 15),
          ),
          SizedBox(
            width: 56,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 3),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  '$count / $total',
                  textAlign: TextAlign.center,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: context.v4Color(count <= 0 ? danger : ink),
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ),
          ),
          IconButton(
            style: style,
            tooltip: l('恢复一次 · $label', 'Recover one use · $label'),
            onPressed: blocked || !(canReturn ?? count < total)
                ? null
                : () => adjust(false),
            icon: const Icon(Icons.add, size: 15),
          ),
        ],
      ),
    );
  }

  Widget _sorceryUses() {
    final l = context.l;
    final plan = jsonMap(widget.view['sorceryPointUses']);
    final actions = {
      for (final row in [
        ...records(widget.view['actions']),
        ...records(widget.view['spells']),
      ])
        '${row['id']}': row,
    };
    final groups = {
      for (final entry in {
        'conversion': l('法术位转换', 'Slot conversion'),
        'casting': l('施法与超魔', 'Casting & Metamagic'),
        'features': l('职业能力', 'Class abilities'),
      }.entries)
        entry.value: jsonList(
          plan[entry.key],
        ).whereType<String>().where(actions.containsKey).toList(),
    }..removeWhere((_, ids) => ids.isEmpty);
    final chosen = groups.values.any((ids) => ids.contains(sorceryChoice))
        ? actions[sorceryChoice]
        : null;
    final title = l('术法点用途', 'Use sorcery points for');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 6,
      children: [
        if (groups.isNotEmpty)
          DropdownButtonFormField<String>(
            key: ValueKey(('sorcery-use', chosen?['id'])),
            initialValue: chosen?['id'] as String?,
            hint: Text(l('选择具体用途', 'Choose a use')),
            isExpanded: true,
            decoration: InputDecoration(labelText: title),
            items: [
              for (final entry in groups.entries) ...[
                DropdownMenuItem<String>(
                  enabled: false,
                  child: V4Text(entry.key, color: brass),
                ),
                for (final id in entry.value)
                  DropdownMenuItem<String>(
                    value: id,
                    enabled: actions[id]!['unavailable'] != true,
                    child: Text(
                      ruleName(actions[id]!, language: context.language),
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
              ],
            ],
            onChanged: blocked
                ? null
                : (id) => setState(() => sorceryChoice = id),
          )
        else
          note(title, color: brass),
        note(
          l(
            '选择用途后打开对应操作，术法点随施法、转换或能力一起结算，无需提前扣点。',
            'Open the matching action. Casting, conversions and abilities settle their point costs automatically.',
          ),
        ),
        if (chosen?['spell'] != null)
          note(
            l(
              '在施法面板选择「本次超魔」或术法点施法方式。强效、追踪在掷骰记录中使用。',
              'Choose Metamagic or a point-based method in the casting panel. Empowered and Seeking are used in roll records.',
            ),
          ),
        Align(
          alignment: Alignment.centerLeft,
          child: actionButton(
            l('打开对应操作', 'Open action'),
            blocked || chosen == null || chosen['unavailable'] == true
                ? null
                : () => widget.openAction(chosen),
          ),
        ),
        if (groups.isEmpty)
          note(
            l(
              '当前没有可联动的用途，请检查角色的职业特性与超魔选择。',
              'No linked uses are available. Check class features and Metamagic choices.',
            ),
          ),
      ],
    );
  }

  void _openEditor(String id, Json resource) => setState(
    () => draft = (
      id: id,
      name: '${resource['name'] ?? ''}',
      max: '${resource['max'] ?? 1}',
      reset: resource['reset'] == 'long' ? 'long' : 'short',
    ),
  );

  Widget _edit(({String id, String name, String max, String reset}) value) {
    final l = context.l;
    final maximum = int.tryParse(value.max);
    return KeyedSubtree(
      key: ValueKey(value.id),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 6,
        children: [
          settlementInput(
            l('资源名称', 'Resource name'),
            (name) => setState(
              () => draft = (
                id: value.id,
                name: name,
                max: value.max,
                reset: value.reset,
              ),
            ),
            initial: value.name,
            limit: 120,
          ),
          settlementInput(
            l('使用次数上限', 'Maximum uses'),
            (max) => setState(
              () => draft = (
                id: value.id,
                name: value.name,
                max: max,
                reset: value.reset,
              ),
            ),
            initial: value.max,
            numeric: true,
          ),
          selector(
            l('恢复时机', 'Recovery timing'),
            value.reset,
            {'short': l('短休', 'Short rest'), 'long': l('长休', 'Long rest')},
            (reset) => setState(
              () => draft = (
                id: value.id,
                name: value.name,
                max: value.max,
                reset: reset ?? 'short',
              ),
            ),
          ),
          Wrap(
            spacing: 6,
            children: [
              actionButton(
                value.id.isEmpty
                    ? l('添加资源', 'Add resource')
                    : l('保存资源', 'Save resource'),
                widget.busy ||
                        value.name.trim().isEmpty ||
                        maximum == null ||
                        maximum <= 0 ||
                        maximum > 9007199254740991
                    ? null
                    : () async {
                        final saved = await widget.action({
                          'type': 'configureResource',
                          'resourceId': value.id.isEmpty
                              ? 'custom-${requestId()}'
                              : value.id,
                          'name': value.name.trim(),
                          'max': maximum,
                          'reset': value.reset,
                        });
                        if (saved && mounted) setState(() => draft = null);
                      },
                primary: true,
              ),
              actionButton(
                l('取消', 'Cancel'),
                widget.busy ? null : () => setState(() => draft = null),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
