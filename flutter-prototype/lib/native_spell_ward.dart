import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _events = {
  'snare-step': ['踏入圈套', 'Step into the snare'],
  'snare-escape': ['回合结束 · 挣脱', 'End of turn · escape'],
  'cordon-entry': ['本回合首次进入 30 尺内', 'First entry within 30 feet this turn'],
  'cordon-turn-end': [
    '目标在 30 尺内结束自己的回合',
    'Target ends its turn within 30 feet',
  ],
  'guardian-entry': [
    '敌对生物本回合首次移动到 10 尺内',
    'Hostile creature first moves within 10 feet this turn',
  ],
  'investigation': ['智力（调查）', 'Intelligence (Investigation)'],
  'arcana': ['智力（奥秘）', 'Intelligence (Arcana)'],
};

String _eventName(Object? event, DesktopLanguage language) =>
    pairedRuleText(_events[event], language) ?? '';

class NativeSpellWard extends StatelessWidget {
  const NativeSpellWard({
    super.key,
    required this.ward,
    required this.castId,
    required this.command,
    required this.busy,
    this.casterName,
  });

  final Json ward;
  final String castId;
  final SettleSpell command;
  final bool busy;
  final String? casterName;

  bool get _snare => ward['kind'] == 'snare';
  bool get _cordon => ward['kind'] == 'cordon-of-arrows';

  Future<bool> _send(String ability, [Json fields = const {}]) =>
      command(ability, {'castId': castId, ...fields});

  Future<void> _place(BuildContext context) async {
    final l = context.l;
    final fixed = ward['fixedLocation'] as String?;
    var location = fixed ?? '',
        ammunition = 'arrow',
        exempt = '',
        confirmed = false;
    final label = _snare
        ? l(
            '已在触及的地面画出 5 尺半径的绳圈',
            'The 5-foot rope circle was laid on reachable ground',
          )
        : _cordon
        ? l(
            '已把所选非魔法弹药插入射程内的地面',
            'The chosen nonmagical ammunition was planted within range',
          )
        : l(
            '守卫已在射程内可见、未被占据的位置出现',
            'The guardian appeared in an unoccupied visible space within range',
          );
    final choice = await settlementDialog(
      context,
      title: l('登记布置', 'Record placement'),
      submit: l('确认布置', 'Confirm placement'),
      fields: (refresh) => [
        if (fixed != null)
          note(l('布置位置 · $fixed', 'Placement position · $fixed'))
        else
          settlementInput(l('布置位置', 'Placement position'), (value) {
            location = value.trim();
            refresh();
          }, limit: 120),
        if (_cordon) ...[
          selector(
            l('弹药类型', 'Ammunition type'),
            ammunition,
            {'arrow': l('箭', 'Arrows'), 'bolt': l('弩矢', 'Bolts')},
            (value) {
              if (value != null) ammunition = value;
              refresh();
            },
          ),
          settlementInput(
            l('豁免名单（每行一个）', 'Exempt creatures (one per line)'),
            (value) {
              exempt = value;
              refresh();
            },
            lines: 3,
            limit: 4040,
          ),
        ],
        settlementCheck(label, confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () {
        final names = exempt
            .split(RegExp('[,，\n]'))
            .map((name) => name.trim())
            .where((name) => name.isNotEmpty)
            .toList();
        if (!confirmed ||
            location.isEmpty ||
            names.length > 40 ||
            names.any((name) => name.length > 100) ||
            names.map((name) => name.toLowerCase()).toSet().length !=
                names.length)
          return null;
        return {
          'placement': {
            'location': location,
            'confirmed': true,
            'exempt': names,
            if (_cordon) 'ammunition': ammunition,
          },
        };
      },
    );
    if (choice != null && context.mounted)
      await _send('spell-ward-place', choice);
  }

  Future<void> _trigger(BuildContext context, String kind) async {
    final language = context.language;
    final l = language.text;
    final step = kind == 'snare-step', escape = kind == 'snare-escape';
    final lastEscape = integer(ward['lastEscapeTurn']);
    final firstTurn = escape ? lastEscape + 1 : 1;
    final rule = step
        ? l('目标实际踏入了圈套内的地面', 'The target stepped onto ground inside the circle')
        : escape
        ? l('受束缚目标已结束自己的回合', 'The restrained creature ended its turn')
        : _eventName(kind, language);
    var target = '',
        size = 'medium',
        turn = '$firstTurn',
        bonus = '0',
        mode = 'normal',
        confirmed = false;
    final choice = await settlementDialog(
      context,
      title: l('触发敏捷豁免', 'Trigger Dexterity save'),
      submit: l('掷敏捷豁免', 'Roll Dexterity save'),
      fields: (refresh) => [
        note(
          l('敏捷豁免 DC ${ward['dc']}', 'Dexterity save DC ${ward['dc']}'),
          color: arcane,
        ),
        if (escape)
          note(
            l(
              '触发目标 · ${ward['caught']}',
              'Triggering target · ${ward['caught']}',
            ),
          ),
        if (!escape)
          settlementInput(l('触发目标', 'Triggering target'), (value) {
            target = value.trim();
            confirmed = false;
            refresh();
          }),
        if (step)
          selector(
            l('目标体型', 'Target size'),
            size,
            {
              'small': l('小型', 'Small'),
              'medium': l('中型', 'Medium'),
              'large': l('大型', 'Large'),
            },
            (value) {
              if (value != null) size = value;
              confirmed = false;
              refresh();
            },
          ),
        if (!step) ...[
          settlementInput(
            l('触发回合编号', 'Trigger turn number'),
            (value) {
              turn = value.trim();
              confirmed = false;
              refresh();
            },
            initial: '$firstTurn',
            numeric: true,
          ),
          note(
            l(
              '同一回合沿用相同编号。',
              'Keep the same number for events on the same turn.',
            ),
          ),
        ],
        settlementInput(
          l('敏捷豁免加值', 'Dexterity save modifier'),
          (value) {
            bonus = value.trim();
            refresh();
          },
          initial: '0',
          numeric: true,
          signed: true,
        ),
        selector(l('投掷方式', 'Roll mode'), mode, settlementModeLabels(language), (
          value,
        ) {
          if (value != null) mode = value;
          refresh();
        }),
        settlementCheck(rule, confirmed, (value) {
          confirmed = value;
          refresh();
        }),
        if (_triggerIssue(kind, target, turn, language) case final String issue)
          note(issue, color: danger),
      ],
      selection: () {
        final modifier = int.tryParse(bonus), turnNumber = int.tryParse(turn);
        if (!confirmed ||
            (!escape && target.isEmpty) ||
            modifier == null ||
            modifier < -100 ||
            modifier > 100 ||
            (!step && turnNumber == null) ||
            _triggerIssue(kind, target, turn, language) != null)
          return null;
        return {
          'bonus': modifier,
          'mode': mode,
          'event': {
            'kind': kind,
            if (!escape) 'target': target,
            if (!step) 'turn': turnNumber,
            if (step) ...{'size': size, 'steppedOnGround': true},
            if (escape) 'targetTurnEnded': true,
            if (kind == 'cordon-entry') 'firstEntry': true,
            if (kind == 'cordon-turn-end') 'endedWithinRange': true,
            if (kind == 'guardian-entry') 'hostileFirstMovement': true,
          },
        };
      },
    );
    if (choice != null && context.mounted)
      await _send('spell-ward-trigger', choice);
  }

  String? _triggerIssue(
    String kind,
    String target,
    String turn,
    DesktopLanguage language,
  ) {
    final l = language.text;
    final name = target.toLowerCase();
    if (_cordon &&
        name.isNotEmpty &&
        (name == casterName?.trim().toLowerCase() ||
            jsonList(jsonMap(ward['placement'])['exempt'])
                .whereType<String>()
                .any((entry) => name == entry.trim().toLowerCase()))) {
      return l(
        '警戒箭阵不会对施法者或豁免名单里的生物触发。',
        'Cordon of Arrows ignores its caster and exempt creatures.',
      );
    }
    if (kind == 'snare-step') return null;
    final number = int.tryParse(turn);
    if (number == null || number < 1 || number > 9007199254740991)
      return l('请输入有效的正整数回合编号。', 'Enter a valid positive turn number.');
    if (kind == 'snare-escape') {
      final last = integer(ward['lastEscapeTurn']);
      return number <= last
          ? l(
              '已登记第 $last 回合的挣脱豁免。请使用之后的回合编号。',
              'An escape save was recorded for turn $last. Use a later turn number.',
            )
          : null;
    }
    final visit = records(ward['visits'])
        .where((entry) => '${entry['target']}'.trim().toLowerCase() == name)
        .firstOrNull;
    if (visit == null) return null;
    final last = integer(visit['turn']);
    final end = kind == 'cordon-turn-end';
    final recorded = visit['ended'] == true || !end && visit['entered'] == true;
    return number < last || number == last && recorded
        ? l(
            '该目标已记录到第 $last 回合。本次触发重复或属于更早的回合。',
            'This target already has a record through turn $last. This trigger is a duplicate or belongs to an earlier turn.',
          )
        : null;
  }

  Future<void> _check(BuildContext context, bool arcana) async {
    final language = context.language;
    final l = language.text;
    var actor = '', bonus = '0', mode = 'normal', confirmed = false;
    final choice = await settlementDialog(
      context,
      title: arcana
          ? l('用奥秘解除束缚', 'Release the snare with Arcana')
          : l('调查圈套', 'Investigate the snare'),
      submit: arcana
          ? l('掷智力（奥秘）', 'Roll Intelligence (Arcana)')
          : l('掷智力（调查）', 'Roll Intelligence (Investigation)'),
      fields: (refresh) => [
        note(
          l('智力检定 DC ${ward['dc']}', 'Intelligence check DC ${ward['dc']}'),
          color: arcane,
        ),
        if (arcana)
          note(
            l(
              '受束缚目标 · ${ward['caught']}',
              'Restrained target · ${ward['caught']}',
            ),
          ),
        settlementInput(l('检定者', 'Creature making the check'), (value) {
          actor = value.trim();
          confirmed = false;
          refresh();
        }),
        settlementInput(
          arcana
              ? l('奥秘检定加值', 'Arcana modifier')
              : l('调查检定加值', 'Investigation modifier'),
          (value) {
            bonus = value.trim();
            refresh();
          },
          initial: '0',
          numeric: true,
          signed: true,
        ),
        selector(l('投掷方式', 'Roll mode'), mode, settlementModeLabels(language), (
          value,
        ) {
          if (value != null) mode = value;
          refresh();
        }),
        settlementCheck(
          arcana
              ? l(
                  '检定者可触及受束缚生物并已花费动作',
                  'The creature can reach the restrained target and spent its action',
                )
              : l(
                  '检定者正在调查圈套位置',
                  'The creature is investigating the location of the snare',
                ),
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      selection: () {
        final modifier = int.tryParse(bonus);
        if (!confirmed ||
            actor.isEmpty ||
            modifier == null ||
            modifier < -100 ||
            modifier > 100)
          return null;
        return {
          'actor': actor,
          'bonus': modifier,
          'mode': mode,
          'check': arcana
              ? const {'kind': 'arcana', 'canReach': true, 'spentAction': true}
              : const {'kind': 'investigation', 'inspectedCircle': true},
        };
      },
    );
    if (choice != null && context.mounted)
      await _send('spell-ward-check', choice);
  }

  Future<void> _apply(BuildContext context, Json pending) async {
    final language = context.language;
    final l = language.text;
    var resistant = false, vulnerable = false, immune = false, applied = false;
    var reduction = '0';
    final dealt = integer(pending['dealt']);
    int preview() {
      final typed = immune
          ? 0
          : (resistant ? dealt ~/ 2 : dealt) * (vulnerable ? 2 : 1);
      return (typed - (int.tryParse(reduction) ?? 0)).clamp(0, 100);
    }

    final choice = await settlementDialog(
      context,
      title: l(
        '本次实际伤害 · ${pending['target']}',
        'Actual damage dealt · ${pending['target']}',
      ),
      submit: l('登记实际伤害', 'Record damage dealt'),
      fields: (refresh) => [
        note(
          '${_cordon ? '1d6' : l('固定', 'Fixed')} ${pending['rolled']} · '
          '${damageName(_cordon ? 'piercing' : 'radiant', language)} · ${l('豁免后', 'After save')} $dealt',
        ),
        settlementCheck(l('抗性', 'Resistance'), resistant, (value) {
          resistant = value;
          applied = false;
          refresh();
        }),
        settlementCheck(l('易伤', 'Vulnerability'), vulnerable, (value) {
          vulnerable = value;
          applied = false;
          refresh();
        }),
        settlementCheck(l('伤害免疫', 'Damage immunity'), immune, (value) {
          immune = value;
          applied = false;
          refresh();
        }),
        settlementInput(
          l('其他减伤', 'Other reduction'),
          (value) {
            reduction = value.trim();
            applied = false;
            refresh();
          },
          initial: '0',
          numeric: true,
        ),
        settlementCheck(
          '${l('已在目标卡落实', 'Applied on the target sheet')} · ${preview()}',
          applied,
          (value) {
            applied = value;
            refresh();
          },
        ),
      ],
      selection: () {
        final amount = int.tryParse(reduction);
        if (!applied || amount == null || amount < 0 || amount > 100)
          return null;
        return {
          'saveId': pending['saveId'],
          'resistant': resistant,
          'vulnerable': vulnerable,
          'immune': immune,
          'otherReduction': amount,
          'appliedOnTarget': true,
        };
      },
    );
    if (choice != null && context.mounted)
      await _send('spell-ward-apply', choice);
  }

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final l = language.text;
    final place = jsonMap(ward['placement']),
        pending = jsonMap(ward['pending']),
        latest = jsonMap(ward['latest']);
    final caught = ward['caught'] as String?;
    final seconds = integer(ward['remainingSeconds']),
        dealt = integer(ward['damageDealt']);
    final active = ward['phase'] == 'active', ended = ward['phase'] == 'ended';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(
          Icons.shield_outlined,
          _snare
              ? l('圈套术 · 触发与挣脱', 'Snare · triggering and escape')
              : _cordon
              ? l('警戒箭阵 · 弹药与触发', 'Cordon of Arrows · ammunition and triggers')
              : l('信仰守卫 · 移动触发', 'Guardian of Faith · movement triggers'),
          color: arcane,
        ),
        note(
          '${l('法术豁免', 'Spell save')} DC ${ward['dc']}${place.isEmpty ? '' : ' · ${place['location']}'}',
        ),
        if (_cordon)
          Tag(
            '${l('剩余弹药', 'Ammunition remaining')} · ${ward['remainingAmmo']}',
            color: brass,
          ),
        if (!_cordon && !_snare) ...[
          note('${l('累计实际伤害', 'Total damage dealt')} · $dealt / 60'),
          LinearProgressIndicator(
            value: (dealt / 60).clamp(0, 1),
            color: brass,
            semanticsLabel: l('累计实际伤害', 'Total damage dealt'),
          ),
        ],
        if (jsonList(place['exempt']).isNotEmpty)
          note(
            '${l('豁免名单', 'Exempt creatures')} · ${jsonList(place['exempt']).join(l('、', ', '))}',
          ),
        if (caught != null)
          note(
            '$caught · ${l('束缚，倒吊在离地 3 尺处', 'Restrained and hanging 3 feet above the ground')}',
          ),
        if (latest.isNotEmpty)
          note(
            '${latest['target']} · ${_eventName(latest['event'], language)} · ${latest['total'] ?? '—'}'
            ' · ${latest['result'] == 'passed' ? l('成功', 'Passed') : l('失败', 'Failed')}'
            '${latest['damage'] == null ? '' : ' · ${l('实际伤害 ${latest['damage']}', '${latest['damage']} damage dealt')}'}',
          ),
        if (ended) Tag(l('法术效果已结束', 'Ward has ended'), color: brass),
        if (ward['endedReason'] case final String reason when ended)
          note(switch (reason) {
            'time' => l('持续时间结束。', 'Duration expired.'),
            'dispelled' => l('法术已被解除。', 'The ward was dispelled.'),
            'released' => l('受束缚目标已挣脱。', 'The target was freed.'),
            'evaded' => l('目标躲开了圈套。', 'The target evaded the snare.'),
            'ammunition' => l('弹药已用尽。', 'All ammunition was spent.'),
            'damage-limit' => l(
              '守卫已达到累计伤害上限。',
              'The guardian reached its damage limit.',
            ),
            _ => '',
          }),
        if (seconds > 0) note(l('剩余 $seconds 秒', '$seconds seconds remaining')),
        Wrap(
          spacing: 7,
          runSpacing: 7,
          children: [
            if (ward['phase'] == 'placing')
              actionButton(
                l('登记布置', 'Record placement'),
                busy ? null : () => _place(context),
                primary: true,
              ),
            if (active && pending.isEmpty) ...[
              if (_snare) ...[
                actionButton(
                  caught == null
                      ? l('登记踏入圈套', 'Record entry into snare')
                      : l('回合结束 · 掷挣脱豁免', 'End of turn · Roll escape save'),
                  busy
                      ? null
                      : () => _trigger(
                          context,
                          caught == null ? 'snare-step' : 'snare-escape',
                        ),
                  primary: true,
                ),
                actionButton(
                  l('调查圈套', 'Investigate the snare'),
                  busy ? null : () => _check(context, false),
                ),
                if (caught != null)
                  actionButton(
                    l('用奥秘解除束缚', 'Release the snare with Arcana'),
                    busy ? null : () => _check(context, true),
                  ),
              ] else if (_cordon) ...[
                actionButton(
                  l('首次进入 30 尺内', 'First entry within 30 feet'),
                  busy ? null : () => _trigger(context, 'cordon-entry'),
                  primary: true,
                ),
                actionButton(
                  l('在 30 尺内结束回合', 'End turn within 30 feet'),
                  busy ? null : () => _trigger(context, 'cordon-turn-end'),
                ),
              ] else
                actionButton(
                  l(
                    '登记敌对生物移动到 10 尺内',
                    'Record hostile movement within 10 feet',
                  ),
                  busy ? null : () => _trigger(context, 'guardian-entry'),
                  primary: true,
                ),
            ],
            if (pending.isNotEmpty)
              actionButton(
                l('登记实际伤害', 'Record damage dealt'),
                busy ? null : () => _apply(context, pending),
                primary: true,
              ),
            if (seconds > 0) ...[
              actionButton(
                l('经过剩余时间', 'Remaining time elapsed'),
                busy
                    ? null
                    : () async {
                        if (await confirm(
                              context,
                              l('推进游戏时间', 'Advance in-game time'),
                              l(
                                '确认已经过去 $seconds 秒游戏时间。',
                                'Confirm $seconds seconds elapsed in the game.',
                              ),
                              action: l('确认', 'Confirm'),
                            ) &&
                            context.mounted) {
                          await _send('spell-ward-time', {
                            'seconds': seconds,
                            'elapsedConfirmed': true,
                          });
                        }
                      },
              ),
              actionButton(
                l('已解除魔法', 'Dispelled'),
                busy
                    ? null
                    : () async {
                        if (await confirm(
                              context,
                              l('解除魔法', 'Dispel ward'),
                              l(
                                '确认该法术效果已被解除。',
                                'Confirm that the ward was dispelled.',
                              ),
                              action: l('确认', 'Confirm'),
                            ) &&
                            context.mounted) {
                          await _send('spell-ward-end', {'dispelled': true});
                        }
                      },
              ),
            ],
            if (ended && pending.isEmpty)
              actionButton(
                l('关闭结算记录', 'Close ward record'),
                busy ? null : () => _send('spell-ward-close'),
              ),
          ],
        ),
      ],
    );
  }
}
