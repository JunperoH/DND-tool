import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeSpellHitDice extends StatefulWidget {
  const NativeSpellHitDice({
    super.key,
    required this.limit,
    required this.pools,
    required this.busy,
    required this.language,
    required this.onRoll,
  });

  final int limit;
  final List<Json> pools;
  final bool busy;
  final DesktopLanguage language;
  final Future<bool> Function(Json) onRoll;

  @override
  State<NativeSpellHitDice> createState() => _NativeSpellHitDiceState();
}

class _NativeSpellHitDiceState extends State<NativeSpellHitDice> {
  bool self = false, eligible = false, submitting = false, failed = false;
  String target = '';
  final selected = <String>[];

  Future<void> _roll() async {
    if (submitting || widget.busy) return;
    setState(() {
      submitting = true;
      failed = false;
    });
    final ok = await widget.onRoll({
      'eligibleTarget': true,
      'target': self
          ? {
              'kind': 'self',
              'pools': [...selected],
            }
          : {
              'kind': 'other',
              'name': target,
              'sides': selected.map(int.parse).toList(),
            },
    });
    if (mounted)
      setState(() {
        submitting = false;
        failed = !ok;
      });
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.language.text;
    final busy = submitting || widget.busy;
    final pools = {for (final pool in widget.pools) '${pool['id']}': pool};
    final options = self
        ? {
            for (final entry in pools.entries)
              entry.key: (
                integer(entry.value['die']),
                integer(entry.value['remaining']),
                ruleName(entry.value, language: widget.language),
              ),
          }
        : {
            for (final sides in [4, 6, 8, 10, 12])
              '$sides': (sides, widget.limit, ''),
          };
    int used(String key) => selected.where((choice) => choice == key).length;
    final valid =
        selected.isNotEmpty &&
        selected.length <= widget.limit &&
        selected.every((key) => used(key) <= (options[key]?.$2 ?? 0)) &&
        (self || target.isNotEmpty);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        selector<bool>(
          l('治疗对象', 'Healing recipient'),
          self,
          {false: l('其他生物', 'Another creature'), true: l('自己', 'Self')},
          busy
              ? null
              : (value) => setState(() {
                  self = value == true;
                  selected.clear();
                  eligible = false;
                }),
        ),
        if (!self)
          settlementInput(
            l('治疗目标', 'Healing target'),
            (value) => setState(() {
              target = value.trim();
              selected.clear();
              eligible = false;
            }),
            initial: target,
            enabled: !busy,
          ),
        if (self && options.isEmpty)
          note(
            l(
              '本体当前没有可用的已分配生命骰。',
              'There are no allocated, unspent Hit Dice for this body.',
            ),
          ),
        if (options.isNotEmpty)
          Wrap(
            spacing: 6,
            runSpacing: 4,
            children: [
              for (final entry in options.entries)
                OutlinedButton.icon(
                  icon: const Icon(Icons.add, size: 15),
                  label: Text(
                    self
                        ? '${entry.value.$3} · d${entry.value.$1} · ${entry.value.$2 - used(entry.key)}'
                        : 'd${entry.value.$1}',
                  ),
                  onPressed:
                      busy ||
                          selected.length >= widget.limit ||
                          used(entry.key) >= entry.value.$2
                      ? null
                      : () => setState(() => selected.add(entry.key)),
                ),
            ],
          ),
        if (selected.isNotEmpty)
          Wrap(
            spacing: 5,
            runSpacing: 4,
            children: [
              for (final (index, choice) in selected.indexed)
                InputChip(
                  label: Text('d${options[choice]?.$1 ?? '—'}'),
                  onDeleted: busy
                      ? null
                      : () => setState(() => selected.removeAt(index)),
                ),
            ],
          ),
        settlementCheck(
          l(
            '目标在本次法术范围内，并同意消耗所选未用生命骰',
            'The target is in the spell area and agrees to spend these unspent Hit Dice',
          ),
          eligible,
          busy ? null : (value) => setState(() => eligible = value),
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: actionButton(
            l('掷生命骰治疗', 'Roll Hit Dice healing'),
            busy || !eligible || !valid ? null : _roll,
            primary: true,
          ),
        ),
        if (failed)
          Semantics(
            liveRegion: true,
            child: note(
              l(
                '治疗没有保存，请核对所选生命骰的剩余次数。',
                'The roll was not saved. Check the remaining Hit Dice.',
              ),
              color: danger,
            ),
          ),
      ],
    );
  }
}
