import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _kinds = {
  'other': '其他效果／状态',
  'spell': '正在生效的法术',
  'disease': '疾病',
  'poison': '毒素',
};

class NativeSelfEffects extends StatelessWidget {
  const NativeSelfEffects({
    super.key,
    required this.plan,
    required this.busy,
    required this.command,
    this.initiallyExpanded = false,
  });

  final Json plan;
  final bool busy, initiallyExpanded;
  final SettleSpell command;

  Json get _labels => jsonMap(plan['labels']);
  String _label(Object? key, [int index = 0]) {
    final names = jsonList(_labels[key]);
    return index < names.length ? '${names[index]}' : '${key ?? ''}';
  }

  @override
  Widget build(BuildContext context) {
    if (plan.isEmpty) return const SizedBox.shrink();
    final active = jsonList(plan['active']);
    final entries = records(plan['records']);
    final immune = jsonMap(plan['immunities']);
    final latest = jsonMap(plan['last']);
    final adding = !busy && plan['canAdd'] == true;
    return V4Panel(
      child: ExpansionTile(
        initiallyExpanded: initiallyExpanded,
        tilePadding: EdgeInsets.zero,
        expandedCrossAxisAlignment: CrossAxisAlignment.start,
        title: const PanelTitle(Icons.health_and_safety_outlined, '自身状态与效果'),
        subtitle: active.isEmpty
            ? null
            : note(active.map(_label).join(' · '), color: arcane),
        children: [
          Wrap(
            spacing: 7,
            runSpacing: 6,
            children: [
              if (immune['poison'] == true) const Tag('免疫毒素', color: success),
              if (immune['disease'] == true) const Tag('免疫疾病', color: success),
              actionButton('快速添加状态', adding ? () => _quick(context) : null),
              actionButton(
                '记录详细效果',
                adding ? () => _edit(context) : null,
                primary: true,
              ),
            ],
          ),
          if (plan['canAdd'] == false) note('效果记录已满，请先结束一条。'),
          if (latest['summary'] is String)
            note('${latest['summary']}', color: arcane),
          for (final effect in entries) _record(effect),
        ],
      ),
    );
  }

  Widget _record(Json effect) {
    final expiry = jsonMap(effect['expiry']);
    final original = jsonList(effect['conditions']);
    final applied = jsonList(effect['effective']);
    final suppressed = effect['suppressed'] == true;
    final inactive = original.where((id) => !applied.contains(id));
    final name = ruleName(effect);
    return Padding(
      padding: const EdgeInsets.only(top: 7),
      child: V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(name, style: const TextStyle(fontWeight: FontWeight.bold)),
            note(
              [
                if (effect['kind'] != 'other') _kinds[effect['kind']],
                if (effect['fromSpell'] == true) '来自法术',
                if (effect['alcoholIntoxication'] == true) '醉酒',
                if (applied.isNotEmpty) applied.map(_label).join(' · '),
                if (suppressed) '受免疫或当前状态影响，暂未生效',
                if (!suppressed && inactive.isNotEmpty)
                  '暂未生效 ${inactive.map(_label).join('、')}',
              ].whereType<String>().join(' · '),
            ),
            note(
              expiry.isEmpty
                  ? '手动结束'
                  : '在自己第 ${expiry['remaining']} 次回合${expiry['boundary'] == 'start-own-turn' ? '开始' : '结束'}时到期',
            ),
            actionButton(
              '结束 $name',
              busy
                  ? null
                  : () =>
                        command('end-self-effect', {'effectId': effect['id']}),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _quick(BuildContext context) async {
    String? state;
    final entry = await settlementDialog(
      context,
      title: '快速添加自身状态',
      submit: '记录状态',
      fields: (refresh) => [
        selector(
          '添加状态',
          state,
          {for (final name in _labels.keys) name: _label(name)},
          (value) {
            state = value;
            refresh();
          },
        ),
      ],
      selection: () => state == null
          ? null
          : {
              'name': _label(state),
              'nameEn': _label(state, 1),
              'kind': 'other',
              'conditions': [state],
            },
    );
    if (context.mounted && entry != null)
      await command('apply-self-effect', entry);
  }

  Future<void> _edit(BuildContext context) async {
    var name = '',
        english = '',
        kind = 'other',
        boundary = 'manual',
        rounds = '1';
    var spell = false, intoxicated = false;
    final selected = <String>{};
    final entry = await settlementDialog(
      context,
      title: '记录自身效果',
      submit: '记录到自身',
      fields: (refresh) => [
        settlementInput('效果／来源名称', (value) {
          name = value;
          refresh();
        }),
        settlementInput('英文名称（选填）', (value) {
          english = value;
          refresh();
        }),
        selector('效果类型', kind, _kinds, (value) {
          kind = value ?? kind;
          spell = false;
          refresh();
        }),
        if (kind == 'disease' || kind == 'poison')
          settlementCheck('此效果属于仍在生效的法术', spell, (value) {
            spell = value;
            refresh();
          }),
        settlementCheck('记录饮酒醉酒造成的效果', intoxicated, (value) {
          intoxicated = value;
          refresh();
        }),
        note('效果造成的状态'),
        Wrap(
          spacing: 6,
          runSpacing: 5,
          children: [
            for (final state in _labels.keys)
              FilterChip(
                label: Text(_label(state)),
                selected: selected.contains(state),
                onSelected: (value) {
                  if (value) {
                    selected.add(state);
                  } else {
                    selected.remove(state);
                  }
                  refresh();
                },
              ),
          ],
        ),
        selector(
          '效果持续方式',
          boundary,
          const {
            'manual': '手动结束',
            'start-own-turn': '自己回合开始时计数',
            'end-own-turn': '自己回合结束时计数',
          },
          (value) {
            boundary = value ?? boundary;
            refresh();
          },
        ),
        if (boundary != 'manual')
          settlementInput(
            '剩余自身回合次数（1–600）',
            (value) {
              rounds = value;
              refresh();
            },
            initial: rounds,
            numeric: true,
            limit: 3,
          ),
      ],
      selection: () {
        final count = int.tryParse(rounds);
        if (name.trim().isEmpty ||
            (kind == 'other' && selected.isEmpty && !intoxicated) ||
            (boundary != 'manual' &&
                (count == null || count < 1 || count > 600)))
          return null;
        return {
          'name': name.trim(),
          'nameEn': english.trim(),
          'kind': kind,
          if (spell) 'fromSpell': true,
          if (intoxicated) 'alcoholIntoxication': true,
          'conditions': selected.toList(),
          if (boundary != 'manual')
            'expiry': {'boundary': boundary, 'remaining': count},
        };
      },
    );
    if (context.mounted && entry != null)
      await command('apply-self-effect', entry);
  }
}
