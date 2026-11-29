import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeArtificerCantrips extends StatelessWidget {
  const NativeArtificerCantrips({
    super.key,
    required this.plan,
    required this.command,
    required this.busy,
  });

  final Json plan;
  final SettleSpell command;
  final bool busy;

  String _name(Object? id) => '${jsonMap(plan['names'])[id] ?? id ?? '空缺'}';

  @override
  Widget build(BuildContext context) {
    final slots = jsonList(plan['slots']);
    final review = jsonList(plan['review']);
    final unlocks = jsonList(plan['unlocks']);
    final receipt = jsonMap(plan['receipt']);
    return V4Panel(
      child: ExpansionTile(
        tilePadding: EdgeInsets.zero,
        title: const PanelTitle(Icons.auto_fix_high, '奇械师戏法学习与替换'),
        subtitle: note(
          '已学 ${slots.whereType<String>().length} / ${slots.length} · 可用升级替换 ${plan['replacements']} 次',
        ),
        expandedCrossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (review.isNotEmpty)
            note('旧记录超额或包含职业表外的戏法。请先保留符合职业规则的旧选择，再补齐名额。', color: brass),
          if (review.isNotEmpty) note('旧记录 · ${review.map(_name).join('、')}'),
          Wrap(
            spacing: 8,
            runSpacing: 5,
            children: [
              for (final (index, id) in slots.indexed)
                Tag('${unlocks[index]} 级 · ${_name(id)}'),
            ],
          ),
          if (receipt.isNotEmpty) ...[
            note(
              '${receipt['level']} 级学习 · ${jsonList(receipt['learned']).map(_name).join('、')}',
            ),
            if (jsonList(receipt['forgotten']).isNotEmpty)
              note(
                '替换掉 ${jsonList(receipt['forgotten']).map(_name).join('、')}',
              ),
            if (jsonList(receipt['usedLevels']).isNotEmpty)
              note('已使用 ${jsonList(receipt['usedLevels']).length} 次升级替换。'),
          ],
          actionButton(
            review.isNotEmpty ? '复核旧戏法' : '学习或替换戏法',
            busy ||
                    records(plan['catalog']).isEmpty ||
                    review.isEmpty &&
                        integer(plan['empty']) == 0 &&
                        integer(plan['replacements']) == 0
                ? null
                : () => _learn(context),
            primary: true,
          ),
        ],
      ),
    );
  }

  Future<void> _learn(BuildContext context) async {
    final previous = jsonList(
      plan['slots'],
    ).map((id) => id as String?).toList();
    final unlocks = jsonList(plan['unlocks']).whereType<int>().toList();
    final pending = jsonList(plan['pending']).whereType<int>().toList();
    final reserved = jsonList(plan['reserved']).toSet();
    final catalog = records(plan['catalog']);
    final spellNames = {
      for (final row in catalog) '${row['id']}': ruleName(row),
    };
    final legacy = jsonList(plan['review']).whereType<String>().toList();
    final needsReview = plan['review'] != null;
    final eligible = legacy.where(spellNames.containsKey).toSet();
    final draft = needsReview
        ? List<String?>.generate(
            previous.length,
            (index) => eligible.elementAtOrNull(index),
          )
        : [...previous];
    var confirmed = false;

    String? issue() {
      final picked = draft.whereType<String>().toSet();
      if (picked.length != draft.length) return '请选满 ${draft.length} 个不同的职业戏法。';
      if (needsReview) {
        final required = eligible.length.clamp(0, draft.length);
        if (picked.intersection(eligible).length < required)
          return '请保留 $required 个有效的旧戏法。';
        return null;
      }
      final available = [...pending];
      var changed = false;
      for (final (index, id) in draft.indexed) {
        if (id == previous[index]) continue;
        changed = true;
        if (previous[index] == null) continue;
        final afterUnlock = available.indexWhere(
          (level) => level > unlocks[index],
        );
        if (afterUnlock < 0) return '本次升级替换机会不足，或该名额在本次升级时才解锁。';
        available.removeAt(afterUnlock);
      }
      return changed ? null : '请选择要学习或替换的戏法。';
    }

    final choice = await settlementDialog(
      context,
      title: '奇械师戏法学习与替换',
      submit: '保存戏法学习',
      fields: (refresh) => [
        if (needsReview)
          note('请先保留符合规则的旧选择，再补齐名额。')
        else
          note('新奇械师等级可替换一个更早等级学会的戏法。短休和长休不会恢复这项机会。'),
        for (final (index, id) in draft.indexed)
          if (!needsReview &&
              previous[index] != null &&
              !pending.any((level) => level > unlocks[index]))
            note('名额 ${index + 1} · ${unlocks[index]} 级 · ${_name(id)}')
          else
            selector(
              '戏法名额 ${index + 1}（${unlocks[index]} 级）',
              id,
              {
                for (final entry in spellNames.entries)
                  if (entry.key == id ||
                      !draft.contains(entry.key) &&
                          (needsReview ||
                              !reserved.contains(entry.key) &&
                                  (!previous.contains(entry.key) ||
                                      previous[index] == entry.key)))
                    entry.key: entry.value,
              },
              (value) {
                draft[index] = value;
                confirmed = false;
                refresh();
              },
            ),
        if (issue() case final String message) note(message, color: brass),
        settlementCheck('确认本次的戏法学习与升级替换', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () => confirmed && issue() == null
          ? {'expectedLevel': plan['level'], 'spells': draft, 'confirmed': true}
          : null,
    );
    if (context.mounted && choice != null)
      await command('learn-artificer-cantrips', choice);
  }
}
