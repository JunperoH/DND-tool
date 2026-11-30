import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'theme.dart';

const _stats = {
  'armorClass': ('护甲等级 AC', 'Armor class'),
  'speed': ('速度', 'Speed'),
  'initiative': ('先攻', 'Initiative'),
  'maxHp': ('生命上限', 'Maximum HP'),
  'proficiencyBonus': ('熟练加值', 'Proficiency bonus'),
};

class NativeStatOverrides extends StatefulWidget {
  const NativeStatOverrides({
    super.key,
    required this.character,
    required this.busy,
    required this.action,
  });

  final Character character;
  final bool busy;
  final Future<bool> Function(Json) action;

  @override
  State<NativeStatOverrides> createState() => _NativeStatOverridesState();
}

class _NativeStatOverridesState extends State<NativeStatOverrides> {
  final fields = {for (final key in _stats.keys) key: TextEditingController()};

  int? _parse(String key) {
    final value = int.tryParse(fields[key]!.text.trim());
    final minimum = switch (key) {
      'initiative' => -1000,
      'maxHp' => 1,
      _ => 0,
    };
    return value != null && value >= minimum && value <= 1000 ? value : null;
  }

  Future<void> _submit(String key, int? value) async {
    if (widget.busy) return;
    final done = await widget.action({
      'type': value == null ? 'resetOverride' : 'setOverride',
      'key': key,
      if (value != null) 'value': value,
    });
    if (mounted && done) setState(() => fields[key]!.clear());
  }

  @override
  void dispose() {
    for (final controller in fields.values) {
      controller.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final character = widget.character;
    final defaults = jsonMap(jsonMap(character.data['derived'])['defaults']);
    final current = {
      'armorClass': character.armor,
      'speed': character.speed,
      'initiative': character.initiative,
      'maxHp': character.maxHp,
      'proficiencyBonus': character.proficiency,
    };
    final overrides = {
      if (character.data['custom_proficiency_bonus'] is num)
        'proficiencyBonus': character.data['custom_proficiency_bonus'],
      for (final key in _stats.keys)
        if (character.customStats.containsKey(key))
          key: character.customStats[key],
    };
    return V4Panel(
      padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 4),
      child: ExpansionTile(
        tilePadding: EdgeInsets.zero,
        childrenPadding: const EdgeInsets.only(bottom: 12),
        leading: Icon(Icons.tune, size: 18, color: context.v4Color(brass)),
        title: Text(l('数值覆盖', 'Stat overrides')),
        subtitle: overrides.isEmpty
            ? null
            : Text(
                l(
                  '${overrides.length} 项自定义',
                  '${overrides.length} custom values',
                ),
              ),
        children: [
          LayoutBuilder(
            builder: (context, constraints) {
              final width = constraints.maxWidth >= 720
                  ? (constraints.maxWidth - 9) / 2
                  : constraints.maxWidth;
              return Wrap(
                spacing: 9,
                runSpacing: 9,
                children: [
                  for (final stat in _stats.entries)
                    SizedBox(
                      width: width,
                      child: V4Panel(
                        key: ValueKey('override-panel-${stat.key}'),
                        padding: const EdgeInsets.all(10),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Wrap(
                              spacing: 7,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                Text(
                                  l(stat.value.$1, stat.value.$2),
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                if (overrides.containsKey(stat.key))
                                  Tag(l('自定义', 'Custom'), color: brass),
                              ],
                            ),
                            note(
                              l(
                                '自动 ${defaults[stat.key] ?? (overrides.containsKey(stat.key) ? '—' : current[stat.key])} · 当前 ${current[stat.key]}',
                                'Automatic ${defaults[stat.key] ?? (overrides.containsKey(stat.key) ? '—' : current[stat.key])} · Current ${current[stat.key]}',
                              ),
                            ),
                            const SizedBox(height: 7),
                            SizedBox(
                              width: 160,
                              child: TextField(
                                key: ValueKey('override-${stat.key}'),
                                controller: fields[stat.key],
                                enabled: !widget.busy,
                                keyboardType:
                                    const TextInputType.numberWithOptions(
                                      signed: true,
                                    ),
                                decoration: InputDecoration(
                                  labelText: l(stat.value.$1, stat.value.$2),
                                  errorText:
                                      fields[stat.key]!.text
                                              .trim()
                                              .isNotEmpty &&
                                          _parse(stat.key) == null
                                      ? l('请输入有效整数', 'Enter a valid integer')
                                      : null,
                                ),
                                onChanged: (_) => setState(() {}),
                                onSubmitted: (_) {
                                  final value = _parse(stat.key);
                                  if (value != null) _submit(stat.key, value);
                                },
                              ),
                            ),
                            const SizedBox(height: 7),
                            Wrap(
                              spacing: 7,
                              runSpacing: 4,
                              children: [
                                actionButton(
                                  l('保存覆盖', 'Save override'),
                                  widget.busy || _parse(stat.key) == null
                                      ? null
                                      : () => _submit(
                                          stat.key,
                                          _parse(stat.key)!,
                                        ),
                                  primary: true,
                                ),
                                actionButton(
                                  l('恢复自动值', 'Restore automatic'),
                                  widget.busy ||
                                          !overrides.containsKey(stat.key)
                                      ? null
                                      : () => _submit(stat.key, null),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}
