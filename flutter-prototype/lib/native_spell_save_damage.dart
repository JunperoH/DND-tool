import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

typedef SpellSaveDamageSource = ({int index, Json roll});

class _DamageGroup {
  _DamageGroup({this.type});

  String? type;
  String amount = '';
  final parts = <int>[];
  final traits = <String>{};
}

class NativeSpellSaveDamage extends StatefulWidget {
  const NativeSpellSaveDamage({
    super.key,
    required this.save,
    required this.sources,
    required this.manualAllowed,
    required this.finalOnly,
    required this.autoSelect,
    required this.conversion,
    required this.busy,
    required this.language,
    required this.onRecord,
  });

  final Json save, conversion;
  final List<SpellSaveDamageSource> sources;
  final bool manualAllowed, finalOnly, autoSelect, busy;
  final DesktopLanguage language;
  final Future<bool> Function(Json) onRecord;

  @override
  State<NativeSpellSaveDamage> createState() => _NativeSpellSaveDamageState();
}

class _NativeSpellSaveDamageState extends State<NativeSpellSaveDamage> {
  List<_DamageGroup> _groups = [_DamageGroup()];
  Json _source = const {};
  bool _open = false, _confirmed = false, _sending = false, _failed = false;
  String _mode = 'base';

  bool get _busy => widget.busy || _sending;
  bool get _linked => _source.isNotEmpty;
  Json? get _current => widget.sources
      .where((entry) => entry.roll['id'] == _source['id'])
      .firstOrNull
      ?.roll;
  bool get _stale =>
      _linked &&
      (_current == null || _current?['revision'] != _source['revision']);
  String get _effectiveMode => _linked
      ? 'base'
      : widget.finalOnly
      ? 'final'
      : _mode;
  bool get _base => _effectiveMode == 'base';
  String? get _success =>
      (jsonMap(jsonMap(_source['stage'])['save'])['success'] ??
              jsonMap(widget.save['damageRule'])['success'])
          as String?;

  void _pickSource(Json? roll) {
    _source = roll == null ? const {} : Map<String, dynamic>.of(roll);
    _confirmed = false;
    _failed = false;
    _mode = 'base';
    final byType = <String, _DamageGroup>{};
    for (final part in records(_source['parts'])) {
      final type = part['type'];
      if (type is! String) continue;
      final group = byType.putIfAbsent(type, () => _DamageGroup(type: type));
      group.parts.add(integer(part['total']));
      group.amount = '${group.parts.fold<int>(0, (sum, part) => sum + part)}';
    }
    _groups = roll == null ? [_DamageGroup()] : byType.values.toList();
  }

  void _toggle() => setState(() {
    _open = !_open;
    if (_open) {
      final sole = widget.sources.length == 1
          ? widget.sources.single.roll
          : null;
      _pickSource(
        sole != null && (widget.autoSelect || jsonMap(sole['stage']).isNotEmpty)
            ? sole
            : null,
      );
    }
  });

  int _adjusted(_DamageGroup group, int amount) {
    if (!_base) return amount;
    if (group.traits.contains('immune')) return 0;
    int reduce(int raw) {
      var result = widget.save['result'] == 'passed'
          ? switch (_success) {
              'half' => raw ~/ 2,
              'none' => 0,
              _ => raw,
            }
          : raw;
      if (group.traits.contains('resistant')) result ~/= 2;
      if (group.traits.contains('vulnerable')) result *= 2;
      return result;
    }

    if (jsonMap(_source['stage'])['prismatic'] == true)
      return group.parts.fold<int>(0, (sum, part) => sum + reduce(part));
    return reduce(amount);
  }

  Future<void> _record(Json choice) async {
    if (_busy) return;
    setState(() {
      _sending = true;
      _failed = false;
    });
    var saved = false;
    try {
      saved = await widget.onRecord(choice);
    } finally {
      if (mounted) {
        setState(() {
          _sending = false;
          _failed = !saved;
          if (saved) _open = false;
        });
      }
    }
  }

  Json? _choice(Map<String, String> types) {
    if (!_confirmed ||
        _stale ||
        !_linked && !widget.manualAllowed ||
        _groups.isEmpty)
      return null;
    final seen = <String>{};
    final result = <Json>[];
    for (final group in _groups) {
      final type = group.type, amount = int.tryParse(group.amount.trim());
      if (type == null ||
          !types.containsKey(type) ||
          !seen.add(type) ||
          amount == null ||
          amount < 0 ||
          amount > 100000)
        return null;
      result.add({
        'type': type,
        'amount': amount,
        if (_base)
          for (final trait in group.traits) trait: true,
      });
    }
    return {
      'mode': _effectiveMode,
      if (_linked)
        'sourceRoll': {'id': _source['id'], 'revision': _source['revision']},
      'groups': result,
      'damageUsesThisSave': true,
    };
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.language.text;
    final types = {
      for (final type in damageNames.keys)
        if (type != 'healing' && (_linked || type != widget.conversion['from']))
          type: damageName(type, widget.language),
    };
    final choice = _choice(types);
    final ready = _linked || widget.manualAllowed;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 7,
      children: [
        actionButton(
          _open
              ? l('收起伤害结算', 'Hide damage settlement')
              : l('记录对应伤害', 'Record damage for this save'),
          _busy ? null : _toggle,
        ),
        if (_open)
          V4Panel(
            padding: const EdgeInsets.all(9),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 7,
              children: [
                if (widget.sources.isNotEmpty || _linked)
                  selector<String>(
                    l('伤害来源', 'Damage source'),
                    _source['id'] as String? ?? '',
                    {
                      '': widget.manualAllowed
                          ? l('手动输入伤害', 'Enter damage manually')
                          : l('选择本次阶段伤害', 'Choose damage for this phase'),
                      if (_linked && _current == null)
                        _source['id'] as String: l(
                          '原伤害已不可用',
                          'Previous damage is unavailable',
                        ),
                      for (final source in widget.sources)
                        source.roll['id'] as String: _sourceLabel(source),
                    },
                    _busy
                        ? null
                        : (value) => setState(
                            () => _pickSource(
                              widget.sources
                                  .where((entry) => entry.roll['id'] == value)
                                  .firstOrNull
                                  ?.roll,
                            ),
                          ),
                  ),
                if (!ready)
                  note(
                    widget.sources.isEmpty
                        ? l(
                            '请先掷出与这次豁免对应的伤害。',
                            'Roll the damage for this save first.',
                          )
                        : l(
                            '选择与本次豁免对应的伤害。',
                            'Choose the damage roll for this save.',
                          ),
                  ),
                if (_stale) ...[
                  note(
                    l(
                      '伤害来源已更新，请重新选择当前结果。',
                      'The source damage changed. Select the current result again.',
                    ),
                    color: danger,
                  ),
                  if (_current case final Json latest)
                    actionButton(
                      l('载入最新伤害', 'Load latest damage'),
                      _busy ? null : () => setState(() => _pickSource(latest)),
                    ),
                ],
                if (ready && !_stale) ...[
                  selector<String>(
                    l('伤害输入方式', 'Damage input'),
                    _effectiveMode,
                    {
                      'base': l('减免前的伤害', 'Damage before reductions'),
                      'final': l(
                        '已处理全部减免的最终伤害',
                        'Final damage after all reductions',
                      ),
                    },
                    _busy || _linked || widget.finalOnly
                        ? null
                        : (value) => setState(() {
                            _mode = value ?? 'base';
                            _confirmed = false;
                          }),
                  ),
                  if (widget.conversion.isNotEmpty)
                    note(
                      l('本次法术转化', 'Transmuted for this cast') +
                          ' · ${damageName(widget.conversion['from'], widget.language)} → ${damageName(widget.conversion['to'], widget.language)}',
                    ),
                  for (final (i, group) in _groups.indexed)
                    _group(i, group, types),
                  if (!_linked && _groups.length < 12)
                    actionButton(
                      l('添加伤害类型', 'Add damage type'),
                      _busy
                          ? null
                          : () => setState(() {
                              _groups.add(_DamageGroup());
                              _confirmed = false;
                            }),
                    ),
                  note(
                    !_base
                        ? l(
                            '输入已计入豁免、反射闪避和其他减免的最终值。',
                            'Enter final damage after the save, Evasion, and other reductions.',
                          )
                        : widget.save['result'] == 'passed' &&
                              _success == 'half'
                        ? l(
                            '豁免成功先减半并向下取整，再按类型处理抗性、易伤和免疫。',
                            'Halve damage and round down for the save, then apply resistance, vulnerability, and immunity by type.',
                          )
                        : l(
                            '按伤害类型处理抗性、易伤和免疫。',
                            'Apply resistance, vulnerability, and immunity by damage type.',
                          ),
                  ),
                  settlementCheck(
                    l(
                      '确认伤害属于本次豁免，输入方式符合目标规则',
                      'This damage belongs to this save and uses the target’s applicable rules',
                    ),
                    _confirmed,
                    _busy
                        ? null
                        : (value) => setState(() => _confirmed = value),
                  ),
                  actionButton(
                    l('保存目标伤害', 'Save target damage'),
                    _busy || choice == null ? null : () => _record(choice),
                    primary: true,
                  ),
                  if (_failed)
                    note(
                      l(
                        '伤害未保存，请检查来源和当前结果。',
                        'Damage was not saved. Check its source and current result.',
                      ),
                      color: danger,
                    ),
                ],
              ],
            ),
          ),
      ],
    );
  }

  String _sourceLabel(SpellSaveDamageSource source) {
    final l = widget.language.text;
    final stage = jsonMap(source.roll['stage']);
    final name = stage.isEmpty
        ? l('本次第 ${source.index + 1} 组伤害', 'Damage roll ${source.index + 1}')
        : ruleName(stage, language: widget.language);
    return '$name · ${source.roll['total']}';
  }

  Widget _group(int index, _DamageGroup group, Map<String, String> types) {
    final l = widget.language.text;
    final amount = int.tryParse(group.amount);
    return Column(
      key: ObjectKey(group),
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 5,
      children: [
        if (!_linked)
          Row(
            children: [
              Expanded(
                child: selector<String>(
                  l('伤害类型 ${index + 1}', 'Damage type ${index + 1}'),
                  group.type,
                  types,
                  _busy
                      ? null
                      : (value) => setState(() {
                          group.type = value;
                          group.traits.clear();
                          _confirmed = false;
                        }),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: settlementInput(
                  l('伤害数值 ${index + 1}', 'Damage amount ${index + 1}'),
                  (value) => setState(() {
                    group.amount = value;
                    _confirmed = false;
                  }),
                  initial: group.amount,
                  enabled: !_busy,
                  numeric: true,
                  limit: 6,
                ),
              ),
              if (_groups.length > 1)
                IconButton(
                  tooltip: l('移除伤害 ${index + 1}', 'Remove damage ${index + 1}'),
                  onPressed: _busy
                      ? null
                      : () => setState(() {
                          _groups.remove(group);
                          _confirmed = false;
                        }),
                  icon: const Icon(Icons.close),
                ),
            ],
          ),
        if (amount != null && group.type != null && _base)
          note(
            '${types[group.type] ?? group.type} · $amount → ${_adjusted(group, amount)}',
            color: danger,
          ),
        if (_base)
          Wrap(
            spacing: 7,
            runSpacing: 5,
            children: [
              for (final (trait, zh, en) in const [
                ('resistant', '抗性', 'Resistance'),
                ('vulnerable', '易伤', 'Vulnerability'),
                ('immune', '免疫', 'Immunity'),
              ])
                FilterChip(
                  label: Text(l(zh, en)),
                  selected: group.traits.contains(trait),
                  onSelected: _busy
                      ? null
                      : (value) => setState(() {
                          value
                              ? group.traits.add(trait)
                              : group.traits.remove(trait);
                          _confirmed = false;
                        }),
                ),
            ],
          ),
      ],
    );
  }
}

class NativeSpellSaveApplied extends StatefulWidget {
  const NativeSpellSaveApplied({
    super.key,
    required this.blocked,
    required this.busy,
    required this.language,
    required this.onApply,
  });

  final bool blocked, busy;
  final DesktopLanguage language;
  final Future<bool> Function(String) onApply;

  @override
  State<NativeSpellSaveApplied> createState() => _NativeSpellSaveAppliedState();
}

class _NativeSpellSaveAppliedState extends State<NativeSpellSaveApplied> {
  bool _sending = false, _failed = false;
  String _note = '';

  Future<void> _apply() async {
    if (widget.busy || widget.blocked || _sending) return;
    setState(() {
      _sending = true;
      _failed = false;
    });
    var saved = false;
    try {
      saved = await widget.onApply(_note.trim());
    } finally {
      if (mounted) {
        setState(() {
          _sending = false;
          _failed = !saved;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.language.text;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 6,
      children: [
        ExpansionTile(
          tilePadding: EdgeInsets.zero,
          title: Text(l('目标效果与备注', 'Target effects and notes')),
          children: [
            settlementInput(
              l('目标效果备注', 'Target effect note'),
              (value) => _note = value,
              initial: _note,
              enabled: !widget.busy && !_sending,
              limit: 500,
              lines: 2,
            ),
          ],
        ),
        actionButton(
          l('效果已应用', 'Mark applied on target sheet'),
          widget.busy || widget.blocked || _sending ? null : _apply,
        ),
        if (_failed)
          note(
            l(
              '目标结果未保存，请核对是否仍有待结算的阶段。',
              'Target update failed. Check for a pending damage phase.',
            ),
            color: danger,
          ),
      ],
    );
  }
}
