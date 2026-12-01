import 'dart:math';

import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'native_dice_overlay.dart';
import 'rules_client.dart' show requestId;
import 'theme.dart';

class NativeAlliedHealing extends StatefulWidget {
  const NativeAlliedHealing({
    super.key,
    required this.plan,
    required this.turn,
    required this.busy,
    required this.command,
  });

  final Json plan;
  final int turn;
  final bool busy;
  final SettleSpell command;

  @override
  State<NativeAlliedHealing> createState() => _NativeAlliedHealingState();
}

class _NativeAlliedHealingState extends State<NativeAlliedHealing> {
  Json? _pending;
  final _selected = <int>{};
  int? _rollTurn;

  @override
  Widget build(BuildContext context) {
    final pending = _pending;
    final ready = widget.plan['ready'] == true && !widget.busy;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.healing_outlined, '盟友强效治疗', color: arcane),
        note('盟友在 5 尺内刚掷出的法术治疗可重掷选中的骰子。消耗 1 术法点，与本人的强效治疗共用每回合一次。'),
        if (jsonMap(widget.plan['spells']).isNotEmpty && pending == null)
          actionButton('掷盟友治疗骰', ready ? _roll : null, primary: true),
        if (pending != null)
          _selection(pending, ready && _rollTurn == widget.turn),
        for (final record in records(widget.plan['records'])) _receipt(record),
      ],
    );
  }

  Widget _selection(Json pending, bool ready) {
    final dice = jsonList(pending['original']);
    final bonus = integer(pending['bonus']);
    final total = max(
      0,
      dice.fold(bonus, (value, die) => value + integer(die)),
    );
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(
            '${pending['caster']} · ${pending['name']} · 治疗 ${jsonList(pending['targets']).join('、')}',
          ),
          note('本次原始治疗 $total 点 · 固定加值 ${signed(bonus)}'),
          Wrap(
            spacing: 7,
            runSpacing: 5,
            children: [
              for (final (index, face) in dice.indexed)
                FilterChip(
                  label: Text('第 ${index + 1} 骰 · $face'),
                  selected: _selected.contains(index),
                  onSelected: ready
                      ? (value) => setState(() {
                          if (value) {
                            _selected.add(index);
                          } else {
                            _selected.remove(index);
                          }
                        })
                      : null,
                ),
            ],
          ),
          if (_rollTurn != widget.turn) note('本次重掷时机已过。请在目标卡落实原治疗。'),
          Wrap(
            spacing: 7,
            runSpacing: 7,
            children: [
              actionButton(
                '消耗 1 术法点并重掷',
                ready && _selected.isNotEmpty ? () => _empower(pending) : null,
                primary: true,
              ),
              actionButton(
                '保留原治疗骰',
                widget.busy ? null : () => setState(_clear),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _receipt(Json record) => Padding(
    padding: const EdgeInsets.only(top: 7),
    child: V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(
            '${record['caster']} · ${record['name']} · ${jsonList(record['targets']).join('、')}',
          ),
          note(
            '${jsonList(record['original']).join('、')} → ${jsonList(record['values']).join('、')} · 治疗 ${record['total']} 点',
            color: success,
          ),
          actionButton(
            record['applied'] == true ? '盟友治疗已落实' : '同步所有目标的治疗',
            widget.busy || record['applied'] == true
                ? null
                : () => widget.command('apply-allied-healing', {
                    'id': record['id'],
                    'appliedOnTargets': true,
                  }),
          ),
        ],
      ),
    ),
  );

  Future<void> _roll() async {
    final sourceTurn = widget.turn;
    final rules = jsonMap(widget.plan['spells']);
    var spell = rules.keys.first, caster = '', bonus = '0';
    Json rule() => jsonMap(rules[spell]);
    var level = integer(rule()['level']);
    int diceCount() =>
        integer(rule()['count']) +
        (level - integer(rule()['level'])) * integer(rule()['upcast']);
    int? fixedBonus() => switch (spell) {
      'regenerate' => 15,
      'aura-of-vitality' || 'healing-spirit' => 0,
      _ => null,
    };
    final targets = [''];
    var near = false, trigger = false;
    final roll = await settlementDialog(
      context,
      title: '盟友治疗 · 原始骰',
      submit: '掷原始治疗骰',
      fields: (refresh) => [
        settlementInput('施法并掷骰的盟友', (value) {
          caster = value;
          near = false;
          refresh();
        }),
        selector(
          '盟友治疗法术',
          spell,
          {
            for (final entry in rules.entries)
              entry.key: '${jsonMap(entry.value)['name']}',
          },
          (value) {
            if (value == null || value == spell) return;
            spell = value;
            level = integer(rule()['level']);
            bonus = '0';
            final maxTargets = integer(rule()['targets']);
            if (maxTargets < targets.length)
              targets.removeRange(maxTargets, targets.length);
            trigger = false;
            refresh();
          },
        ),
        selector(
          '实际施法环级',
          level,
          {for (var i = integer(rule()['level']); i <= 9; i++) i: '$i 环'},
          (value) {
            level = value ?? level;
            trigger = false;
            refresh();
          },
        ),
        for (final (index, target) in targets.indexed)
          settlementInput(
            '治疗目标 ${index + 1} 名称（选填）',
            (value) {
              targets[index] = value;
              trigger = false;
              refresh();
            },
            initial: target,
            key: ValueKey(index),
          ),
        if (targets.length > 1 || targets.length < integer(rule()['targets']))
          Wrap(
            spacing: 7,
            children: [
              if (targets.length < integer(rule()['targets']))
                actionButton('添加共享治疗目标', () {
                  targets.add('');
                  trigger = false;
                  refresh();
                }),
              if (targets.length > 1)
                actionButton('移除最后一个目标', () {
                  targets.removeLast();
                  trigger = false;
                  refresh();
                }),
            ],
          ),
        if (fixedBonus() case final int fixed)
          note('法术固定治疗加值 ${signed(fixed)}')
        else
          settlementInput(
            '盟友施法调整值',
            (value) {
              bonus = value;
              refresh();
            },
            key: ValueKey(spell),
            initial: bonus,
            numeric: true,
            signed: true,
            limit: 4,
          ),
        note('共享治疗骰 · ${diceCount()}d${rule()['sides']}'),
        settlementCheck('掷骰盟友在本人 5 尺内', near, (value) {
          near = value;
          refresh();
        }),
        settlementCheck('已核对盟友施法费用、治疗触发与目标条件，本次治疗尚未落实', trigger, (value) {
          trigger = value;
          refresh();
        }),
      ],
      selection: () {
        final people = [
          for (final (index, name) in targets.indexed)
            tableTargetName(name, context.language, number: index + 1),
        ];
        final modifier = fixedBonus() ?? int.tryParse(bonus.trim());
        if (!near ||
            !trigger ||
            caster.trim().isEmpty ||
            people.map((name) => name.toLowerCase()).toSet().length !=
                people.length ||
            modifier == null ||
            modifier.abs() > 100)
          return null;
        return {
          'caster': caster.trim(),
          'spellId': spell,
          'name': rule()['name'],
          'level': level,
          'targets': people,
          'bonus': modifier,
          'count': diceCount(),
          'sides': rule()['sides'],
        };
      },
    );
    if (roll == null || !mounted) return;
    final random = Random.secure();
    final sides = integer(roll['sides']);
    final dice = List.generate(
      integer(roll['count']),
      (_) => random.nextInt(sides) + 1,
    );
    setState(() {
      _rollTurn = sourceTurn;
      _pending = {...roll, 'sourceRollId': requestId(), 'original': dice};
    });
    showNativeDice(context, sides, dice);
  }

  void _clear() {
    _pending = null;
    _selected.clear();
    _rollTurn = null;
  }

  Future<void> _empower(Json pending) async {
    final saved = await widget.command('empower-allied-healing', {
      for (final key in [
        'sourceRollId',
        'caster',
        'spellId',
        'level',
        'targets',
        'bonus',
        'original',
      ])
        key: pending[key],
      'selected': _selected.toList()..sort(),
      'withinFiveFeet': true,
      'spellDiceNow': true,
      'eligibleTargets': true,
    });
    if (saved && mounted) setState(_clear);
  }
}
