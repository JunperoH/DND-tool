import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_cleric_domains.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

final _spellBase = RegExp(r'^spell-base(?::\d+)?$');

class NativeSpellDamageDice extends StatefulWidget {
  const NativeSpellDamageDice({
    super.key,
    required this.damage,
    required this.remaining,
    required this.paid,
    required this.typePending,
    required this.busy,
    required this.language,
    required this.onEmpower,
  });

  final Json damage;
  final int remaining;
  final bool paid, typePending, busy;
  final DesktopLanguage language;
  final Future<bool> Function(List<Json>) onEmpower;

  @override
  State<NativeSpellDamageDice> createState() => _NativeSpellDamageDiceState();
}

class _NativeSpellDamageDiceState extends State<NativeSpellDamageDice> {
  final _selected = <(int, int)>{};
  bool _sending = false, _failed = false;

  bool get _busy => widget.busy || _sending;

  bool _empowerable(Json part) =>
      _spellBase.hasMatch('${part['id']}') && part['maximized'] != true;

  Future<void> _empower() async {
    if (_busy || _selected.isEmpty || _selected.length > widget.remaining)
      return;
    setState(() {
      _sending = true;
      _failed = false;
    });
    var saved = false;
    try {
      saved = await widget.onEmpower([
        for (final (part, die) in _selected) {'part': part, 'die': die},
      ]);
    } finally {
      if (mounted) {
        setState(() {
          _sending = false;
          _failed = !saved;
          if (saved) _selected.clear();
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.language.text;
    final parts = records(widget.damage['parts']);
    final showEmpower =
        widget.remaining > 0 &&
        parts.any(
          (part) =>
              _empowerable(part) &&
              records(part['dice']).any((die) => die['rerolled'] != true),
        );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 6,
      children: [
        for (final (index, part) in parts.indexed)
          _part(index, part, showEmpower),
        if (showEmpower) ...[
          note(
            l(
              '强效可重掷 ${_selected.length}/${widget.remaining} 颗。一次选定本组骰子，其余攻击或伤害阶段共用余额。',
              'Empowered Spell · ${_selected.length}/${widget.remaining} dice selected. Choose this roll’s dice together. Other attacks or damage stages share the remaining allowance.',
            ),
          ),
          actionButton(
            widget.paid
                ? l('使用本次剩余强效骰', 'Use remaining Empowered dice')
                : l('强效重掷 · 1 术法点', 'Empower · 1 sorcery point'),
            _busy || _selected.isEmpty || _selected.length > widget.remaining
                ? null
                : _empower,
            primary: true,
          ),
        ],
        if (_failed)
          note(
            l(
              '强效未保存，请检查伤害版本和剩余骰数。',
              'Empowered Spell failed. Check the damage version and remaining dice.',
            ),
            color: danger,
          ),
      ],
    );
  }

  Widget _part(int index, Json part, bool showEmpower) {
    final l = widget.language.text;
    final rawType = part['type'];
    final label = widget.typePending
        ? l('待选类型', 'Choose a type')
        : damageName(rawType, widget.language);
    final name = part['name'] != null
        ? ruleName(part, language: widget.language)
        : part['id'] == 'class:favored-foe'
        ? l('宿怨', 'Favored Foe')
        : part['id'] == 'hex' || part['id'] == 'mark:hex'
        ? l('脆弱诅咒', 'Hex')
        : '';
    final bonus = integer(part['bonus']);
    final dice = records(part['dice']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 4,
      children: [
        note(
          [
            if (name.isNotEmpty) name,
            if (label.isNotEmpty) label,
            '${part['total']}',
          ].join(' · '),
        ),
        if (dice.isNotEmpty || bonus != 0)
          Wrap(
            spacing: 6,
            runSpacing: 5,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              for (final (dieIndex, die) in dice.indexed)
                if (showEmpower &&
                    _empowerable(part) &&
                    die['rerolled'] != true)
                  _chooseDie(index, dieIndex, part, die)
                else
                  Tag(
                    die['rerolled'] == true
                        ? '${die['original']} → ${die['value']}'
                        : '${die['value']}',
                    color: die['rerolled'] == true ? success : muted,
                  ),
              if (bonus != 0) note(signed(bonus)),
            ],
          ),
      ],
    );
  }

  Widget _chooseDie(int partIndex, int dieIndex, Json part, Json die) {
    final l = widget.language.text;
    final key = (partIndex, dieIndex);
    final selected = _selected.contains(key);
    final details = l(
      '强效选择第 ${dieIndex + 1} 颗 d${part['sides']} · ${die['value']}',
      'Empower die ${dieIndex + 1}, d${part['sides']} · ${die['value']}',
    );
    return Tooltip(
      message: details,
      child: FilterChip(
        key: ValueKey(key),
        label: Text('${die['value']}', semanticsLabel: details),
        selected: selected,
        onSelected: _busy || !selected && _selected.length >= widget.remaining
            ? null
            : (value) => setState(() {
                if (value) {
                  _selected.add(key);
                } else {
                  _selected.remove(key);
                }
              }),
      ),
    );
  }
}

class NativeHealingReroll<T extends Object> extends StatefulWidget {
  const NativeHealingReroll({
    super.key,
    required this.dice,
    required this.description,
    required this.confirmation,
    required this.action,
    required this.busy,
    required this.language,
    required this.onReroll,
  });

  final Map<T, String> dice;
  final String description, confirmation, action;
  final bool busy;
  final DesktopLanguage language;
  final Future<bool> Function(List<T>) onReroll;

  @override
  State<NativeHealingReroll<T>> createState() => _NativeHealingRerollState<T>();
}

class _NativeHealingRerollState<T extends Object>
    extends State<NativeHealingReroll<T>> {
  final _selected = <T>{};
  bool _confirmed = false, _sending = false, _failed = false;

  bool get _busy => widget.busy || _sending;

  Future<void> _reroll(List<T> dice) async {
    if (_busy || !_confirmed || dice.isEmpty) return;
    setState(() {
      _sending = true;
      _failed = false;
    });
    var saved = false;
    try {
      saved = await widget.onReroll(dice);
    } finally {
      if (mounted) {
        setState(() {
          _sending = false;
          _failed = !saved;
          if (saved) {
            _selected.clear();
            _confirmed = false;
          }
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.language.text;
    final dice = widget.dice.keys.where(_selected.contains).toList();
    return V4Panel(
      padding: const EdgeInsets.all(9),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 6,
        children: [
          note(widget.description),
          Wrap(
            spacing: 7,
            runSpacing: 5,
            children: [
              for (final entry in widget.dice.entries)
                FilterChip(
                  key: ValueKey(entry.key),
                  label: Text(entry.value),
                  selected: _selected.contains(entry.key),
                  onSelected:
                      _busy ||
                          !(_selected.contains(entry.key) || dice.length < 100)
                      ? null
                      : (value) => setState(() {
                          if (value) {
                            _selected.add(entry.key);
                          } else {
                            _selected.remove(entry.key);
                          }
                        }),
                ),
            ],
          ),
          settlementCheck(
            widget.confirmation,
            _confirmed,
            _busy ? null : (value) => setState(() => _confirmed = value),
          ),
          actionButton(
            widget.action,
            _busy || !_confirmed || dice.isEmpty ? null : () => _reroll(dice),
            primary: true,
          ),
          if (_failed)
            note(
              l(
                '强效治疗未保存，请核对原骰、时机和术法点。',
                'Empowered Healing failed. Check the dice, timing and sorcery points.',
              ),
              color: danger,
            ),
        ],
      ),
    );
  }
}

class NativeSpellHealingTargets extends StatefulWidget {
  const NativeSpellHealingTargets({
    super.key,
    this.maxTargets = 1,
    this.initialTarget = '',
    required this.busy,
    required this.language,
    required this.onSubmit,
  });

  final int maxTargets;
  final String initialTarget;
  final bool busy;
  final DesktopLanguage language;
  final Future<bool> Function(Json) onSubmit;

  @override
  State<NativeSpellHealingTargets> createState() =>
      _NativeSpellHealingTargetsState();
}

class _NativeSpellHealingTargetsState extends State<NativeSpellHealingTargets> {
  late String _target = widget.initialTarget;
  int _targetCount = 1;
  bool _shared = true, _sending = false, _failed = false;

  bool get _busy => widget.busy || _sending;
  bool get _group => widget.maxTargets > 1;

  Future<void> _submit(List<String> names) async {
    if (_busy) return;
    setState(() {
      _sending = true;
      _failed = false;
    });
    var saved = false;
    try {
      saved = await widget.onSubmit(
        _group
            ? {'targets': names, 'sharedDice': _shared, 'eligibleTargets': true}
            : {'target': names.single, 'eligibleTarget': true},
      );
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
    final entered = (_group ? _target.split(RegExp(r'[,，\n]+')) : [_target])
        .map((name) => name.trim())
        .where((name) => name.isNotEmpty)
        .toList();
    final count = entered.length > _targetCount ? entered.length : _targetCount;
    final names = tableTargetNames([
      ...entered,
      for (var index = entered.length; index < count; index++) '',
    ], widget.language);
    final distinct =
        names.map((name) => name.toLowerCase()).toSet().length == names.length;
    final valid =
        distinct &&
        names.length <= widget.maxTargets &&
        names.every((name) => name.length <= 100);
    return V4Panel(
      padding: const EdgeInsets.all(9),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 6,
        children: [
          settlementInput(
            _group
                ? l('治疗目标名称（选填）', 'Healing target names (optional)')
                : l('治疗目标名称（选填）', 'Healing target name (optional)'),
            (value) => setState(() {
              _target = value;
            }),
            initial: _target,
            enabled: !_busy,
            lines: _group ? 2 : 1,
            limit: _group ? widget.maxTargets * 101 : 100,
          ),
          if (_group) ...[
            selector<int>(
              l('治疗目标数量', 'Number of healing targets'),
              count <= widget.maxTargets ? count : null,
              {
                for (var option = 1; option <= widget.maxTargets; option++)
                  if (option >= entered.length) option: '$option',
              },
              _busy || entered.length > widget.maxTargets
                  ? null
                  : (value) {
                      if (value == null) return;
                      setState(() {
                        _targetCount = value;
                      });
                    },
            ),
            note(
              l('用逗号或换行分隔目标。', 'Separate targets with commas or new lines.'),
            ),
            if (!distinct)
              note(
                l('有重复的治疗目标。', 'A healing target appears more than once.'),
                color: danger,
              ),
            settlementCheck(
              l('多个目标共用同一组治疗骰', 'Targets share the same healing roll'),
              _shared,
              _busy ? null : (value) => setState(() => _shared = value),
            ),
          ],
          actionButton(
            _group
                ? l('确认治疗目标', 'Confirm healing targets')
                : l('掷治疗骰', 'Roll healing'),
            _busy || !valid ? null : () => _submit(names),
            primary: true,
          ),
          if (_failed)
            note(
              l(
                '治疗目标未保存，请核对法术条件。',
                'Could not save the healing targets. Check the spell conditions.',
              ),
              color: danger,
            ),
        ],
      ),
    );
  }
}

class NativeSpellGrave extends StatefulWidget {
  const NativeSpellGrave({
    super.key,
    required this.instance,
    required this.attack,
    required this.damage,
    required this.curses,
    required this.command,
    required this.busy,
    required this.language,
  });

  final Json attack, damage;
  final List<Json> curses;
  final int instance;
  final SettleSpell command;
  final bool busy;
  final DesktopLanguage language;

  @override
  State<NativeSpellGrave> createState() => _NativeSpellGraveState();
}

class _NativeSpellGraveState extends State<NativeSpellGrave> {
  final _defenses = <String, String>{};
  String? _curseId;
  bool _firstHit = false, _sending = false, _failed = false;

  bool get _busy => widget.busy || _sending;

  Set<String> get _damageTypes => records(
    widget.damage['parts'],
  ).map((part) => part['type']).whereType<String>().toSet();

  Future<void> _submit(Json curse) async {
    final binding = widget.damage.isEmpty;
    if (_busy || curse['status'] == 'active' && !_firstHit) return;
    setState(() {
      _sending = true;
      _failed = false;
    });
    var saved = false;
    try {
      saved = binding
          ? await widget.command('spell-grave-hit', {
              'index': widget.instance,
              'attackId': widget.attack['id'],
              'graveId': curse['id'],
              'firstHit': true,
            })
          : await widget.command('spell-grave-damage', {
              'index': widget.instance,
              'damageId': widget.damage['id'],
              'expectedDamageRevision': widget.damage['revision'],
              'choice': {
                'graveId': curse['id'],
                'attackId': widget.attack['id'],
                'firstHit': _firstHit,
                'modifiers': graveModifiers({
                  for (final type in _damageTypes)
                    if (_defenses[type] case final String choice) type: choice,
                }),
              },
            });
    } finally {
      if (mounted) {
        setState(() {
          _sending = false;
          _failed = !saved;
          if (saved) _firstHit = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.language.text;
    final options = widget.curses.where((row) => row['id'] is String).toList();
    final bound = options.where((row) => row['status'] == 'hit').firstOrNull;
    final binding = widget.damage.isEmpty;
    final selected = _curseId ?? bound?['id'];
    final curse = options.where((row) => row['id'] == selected).firstOrNull;
    final needsHit = curse?['status'] == 'active';
    final types = _damageTypes;
    if (options.isEmpty || !binding && types.isEmpty)
      return const SizedBox.shrink();

    return V4Panel(
      padding: const EdgeInsets.all(9),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 6,
        children: [
          PanelTitle(
            Icons.brightness_3_outlined,
            l('往墓之途', 'Path to the Grave'),
          ),
          if (bound != null)
            note(
              l(
                '已绑定本击 · ${bound['target']}',
                'Bound to this hit · ${bound['target']}',
              ),
            ),
          if (!binding || bound == null)
            selector<String>(
              l('往墓之途目标', 'Path to the Grave target'),
              curse?['id'] as String? ?? '',
              {
                '': binding
                    ? l('选择本击诅咒', 'Choose this hit’s curse')
                    : l('本击不使用诅咒', 'No curse for this attack'),
                for (final option in options)
                  option['id'] as String: binding
                      ? '${option['target']}'
                      : '${option['target']} · ${option['status'] == 'hit' ? l('已绑定命中', 'Hit recorded') : l('等待首次命中', 'Awaiting first hit')}',
              },
              _busy
                  ? null
                  : (value) => setState(() {
                      _curseId = value;
                      _firstHit = false;
                      _defenses.clear();
                    }),
            ),
          if (needsHit && (!binding || bound == null))
            settlementCheck(
              l(
                '这是诅咒后对目标的首次攻击命中',
                'This is the first attack to hit the target after the curse',
              ),
              _firstHit,
              _busy ? null : (value) => setState(() => _firstHit = value),
            ),
          if (binding && bound != null)
            note(
              l(
                '完成本击伤害和重掷后处理目标减免。',
                'Finish damage and rerolls before resolving target reductions.',
              ),
            ),
          if (!binding) ...[
            if (curse != null)
              for (final type in types)
                graveDefense(
                  type,
                  _defenses[type],
                  _busy
                      ? null
                      : (value) =>
                            setState(() => _defenses[type] = value ?? 'normal'),
                  language: widget.language,
                ),
            note(
              l(
                '完成本击全部重掷后，按目标当前的抗性或免疫结算。易伤只计算一次。',
                'Finish all rerolls for this hit, then resolve the target’s current resistance or immunity. Apply vulnerability once.',
              ),
            ),
          ],
          if (!binding || bound == null)
            actionButton(
              binding
                  ? l('绑定命中', 'Confirm hit and bind curse')
                  : l('结算易伤', 'Finish rerolls and resolve Path to the Grave'),
              _busy || curse == null || needsHit && !_firstHit
                  ? null
                  : () => _submit(curse),
              primary: true,
            ),
          if (_failed)
            note(
              l(
                '往墓之途未保存，请核对目标、首次命中和伤害版本。',
                'Path to the Grave failed. Check the target, first hit and damage version.',
              ),
              color: danger,
            ),
        ],
      ),
    );
  }
}
