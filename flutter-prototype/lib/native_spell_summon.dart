import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_devil.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

bool isDemonSummonSpell(Object? id) =>
    id == 'summon-greater-demon' || id == 'summon-lesser-demons';

class DemonWardDraft {
  var enabled = false, confirmed = false, location = '';

  bool get ready => !enabled || (confirmed && location.isNotEmpty);
  Json? get selection =>
      enabled ? {'location': location, 'freshHumanoidBlood': true} : null;

  List<Widget> fields(DesktopLanguage language, VoidCallback refresh) {
    final l = language.text;
    return [
      settlementCheck(
        l('施法时画下鲜血保护圈', 'Draw a protective blood circle when casting'),
        enabled,
        (value) {
          enabled = value;
          refresh();
        },
      ),
      if (enabled) ...[
        settlementInput(l('保护圈位置', 'Protective circle location'), (value) {
          location = value.trim();
          refresh();
        }, limit: 120),
        settlementCheck(
          l(
            '确认使用了过去 24 小时内被杀死的类人生物鲜血',
            'Confirm the blood is from a humanoid killed within the past 24 hours',
          ),
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
    ];
  }
}

class NativeSpellSummon extends StatelessWidget {
  const NativeSpellSummon({
    super.key,
    required this.summon,
    required this.command,
    required this.busy,
  });

  final Json summon;
  final SettleSpell command;
  final bool busy;

  Future<bool> _send(String ability, [Json fields = const {}]) =>
      command(ability, {'castId': jsonMap(summon['cast'])['id'], ...fields});

  Future<void> _place(BuildContext context, bool greater, bool devil) async {
    final language = context.language;
    final l = language.text;
    final fixed = summon['metamagicTarget'] as String?;
    var name = fixed ?? '', location = '', legal = false;
    final ward = DemonWardDraft();
    final devilDraft = DevilPositionDraft(
      integer(jsonMap(summon['formation'])['challenge']),
    );
    final choice = await settlementDialog(
      context,
      title: devil
          ? l('登记魔鬼召唤位置', 'Place the summoned devil')
          : greater
          ? l('登记高等恶魔位置', 'Place the greater demon')
          : l('登记低等恶魔群组位置', 'Place the lesser demon group'),
      submit: l('确认召唤位置', 'Confirm summoning position'),
      fields: (refresh) => [
        if (fixed != null)
          note(l('恶魔名称 · $fixed', 'Demon name · $fixed'))
        else
          settlementInput(
            devil
                ? l('魔鬼名称', 'Devil name')
                : greater
                ? l('恶魔名称', 'Demon name')
                : l('主持人确认的恶魔群组', 'GM-confirmed demon group'),
            (value) {
              name = value.trim();
              refresh();
            },
          ),
        settlementInput(l('召唤位置', 'Summoning position'), (value) {
          location = value.trim();
          refresh();
        }, limit: 120),
        settlementCheck(
          l(
            '确认挑战等级符合上限，位置在射程内、可见且未被占据',
            'Confirm the CR limit and unoccupied visible spaces within range',
          ),
          legal,
          (value) {
            legal = value;
            refresh();
          },
        ),
        if (devil)
          ...devilDraft.fields(language, refresh)
        else
          ...ward.fields(language, refresh),
      ],
      selection: () =>
          name.isEmpty ||
              location.isEmpty ||
              !legal ||
              !ward.ready ||
              (devil && devilDraft.selection == null)
          ? null
          : {
              'position': {
                'name': name,
                'location': location,
                'legalSpaces': true,
                if (ward.selection != null) 'ward': ward.selection,
                if (devil) 'devil': devilDraft.selection,
              },
            },
    );
    if (choice != null && context.mounted) {
      await _send('spell-summon-place', choice);
    }
  }

  Future<void> _initiative(
    BuildContext context,
    bool greater,
    bool devil,
  ) async {
    final l = context.l;
    final choice = await _numberDialog(
      context,
      title: devil
          ? l('魔鬼独立先攻', 'Devil initiative')
          : greater
          ? l('恶魔独立先攻', 'Demon initiative')
          : l('恶魔群组先攻', 'Demon group initiative'),
      label: l('召唤物先攻加值', 'Summoned initiative modifier'),
      submit: l('掷召唤先攻', 'Roll summoned initiative'),
      key: 'bonus',
      min: -30,
      max: 50,
    );
    if (choice != null && context.mounted) {
      await _send('spell-summon-initiative', choice);
    }
  }

  Future<void> _command(BuildContext context) async {
    final l = context.l;
    var text = '';
    final choice = await settlementDialog(
      context,
      title: l('给高等恶魔下达口头命令', 'Give the greater demon a verbal command'),
      submit: l('记录命令', 'Record command'),
      fields: (refresh) => [
        note(l('登记你在自己的回合已经下达的命令。', 'Record an order you gave on your turn.')),
        settlementInput(
          l('给恶魔的口头命令', 'Verbal command for the demon'),
          (value) {
            text = value.trim();
            refresh();
          },
          limit: 200,
          lines: 2,
        ),
      ],
      selection: () => text.isEmpty ? null : {'text': text},
    );
    if (choice != null && context.mounted) {
      await _send('spell-summon-command', choice);
    }
  }

  Future<void> _save(BuildContext context) async {
    final language = context.language;
    final l = language.text;
    final turn = integer(summon['completedTurns']) + 1;
    var bonus = '', mode = 'normal';
    var trueName = false, turnEnded = false;
    final choice = await settlementDialog(
      context,
      title: l('恶魔第 $turn 回合结束', 'End of demon turn $turn'),
      submit: l('掷控制豁免', 'Roll control save'),
      fields: (refresh) => [
        note(
          l('魅力豁免 DC ${summon['dc']}', 'Charisma save DC ${summon['dc']}'),
          color: arcane,
        ),
        settlementInput(
          l('恶魔魅力豁免加值', 'Demon Charisma save modifier'),
          (value) {
            bonus = value.trim();
            refresh();
          },
          numeric: true,
          signed: true,
        ),
        selector(
          l('其他优势或劣势', 'Other advantage or disadvantage'),
          mode,
          settlementModeLabels(language),
          (value) {
            if (value != null) mode = value;
            refresh();
          },
        ),
        settlementCheck(
          l(
            '念出了恶魔的真名，施加劣势',
            'Spoke the demon’s true name, imposing disadvantage',
          ),
          trueName,
          (value) {
            trueName = value;
            refresh();
          },
        ),
        settlementCheck(
          l('确认该恶魔的回合已经结束', 'Confirm the demon ended its turn'),
          turnEnded,
          (value) {
            turnEnded = value;
            refresh();
          },
        ),
      ],
      selection: () {
        final modifier = int.tryParse(bonus);
        if (!turnEnded || modifier == null || modifier < -30 || modifier > 50) {
          return null;
        }
        return {
          'number': turn,
          'bonus': modifier,
          'mode': mode,
          'trueNameSpoken': trueName,
          'turnEnded': true,
        };
      },
    );
    if (choice != null && context.mounted) {
      await _send('spell-summon-save', choice);
    }
  }

  Future<void> _advance(BuildContext context, int seconds) async {
    final l = context.l;
    if (await confirm(
          context,
          l('推进游戏时间', 'Advance in-game time'),
          l(
            '确认游戏中已经过去 $seconds 秒。',
            'Confirm $seconds seconds elapsed in the game.',
          ),
          action: l('推进时间', 'Advance time'),
        ) &&
        context.mounted) {
      await _send('spell-summon-time', {
        'seconds': seconds,
        'elapsedConfirmed': true,
      });
    }
  }

  Future<void> _loss(BuildContext context, bool single, int remaining) async {
    final l = context.l;
    if (single) {
      final creature = summon['kind'] == 'infernal-calling'
          ? l('魔鬼', 'Devil')
          : l('恶魔', 'Demon');
      if (await confirm(
            context,
            l('${creature}降至 0 生命值', '$creature reduced to 0 HP'),
            l(
              '确认这只${creature}已经降至 0 生命值并消失。',
              'Confirm the creature reached 0 HP and disappeared.',
            ),
            action: l('登记消失', 'Record disappearance'),
          ) &&
          context.mounted) {
        await _send('spell-summon-loss', {'count': 1, 'zeroHp': true});
      }
      return;
    }
    final choice = await _numberDialog(
      context,
      title: l('登记降至 0 生命值的恶魔', 'Record demons reduced to 0 HP'),
      label: l('本次降至 0 的数量', 'Creatures reduced to 0 HP'),
      submit: l('登记消失', 'Record disappearance'),
      key: 'count',
      min: 1,
      max: remaining,
    );
    if (choice != null && context.mounted) {
      await _send('spell-summon-loss', {...choice, 'zeroHp': true});
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final greater = summon['kind'] == 'summon-greater-demon';
    final devil = summon['kind'] == 'infernal-calling';
    final phase = summon['phase'];
    final present = phase == 'present';
    final pending = phase == 'pending-linger';
    final lingering = phase == 'lingering';
    final ended = phase == 'ended';
    final position = jsonMap(summon['position']);
    final ward = jsonMap(position['ward']);
    final devilPosition = jsonMap(position['devil']);
    final formation = jsonMap(summon['formation']);
    final challenge = (formation['challenge'] as num?) ?? 1;
    final cr = summonChallengeLabel(challenge);
    final initiative = jsonMap(summon['initiative']);
    final order = jsonMap(summon['command']);
    final last = records(summon['saves']).lastOrNull;
    final remaining = integer(summon['remainingCreatures']);
    final seconds = integer(summon['remainingSeconds']);
    final uncontrolled = summon['uncontrolled'] == true;
    final target = jsonMap(jsonMap(summon['cast'])['glyphRelease'])['target'];
    final die = formation['die'];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(
          Icons.pets_outlined,
          devil
              ? l('地狱呼唤 · 魔鬼召唤', 'Infernal Calling · summon a devil')
              : greater
              ? l('高等恶魔 · 召唤与控制', 'Greater demon · summoning and control')
              : l('低等恶魔 · 召唤群组', 'Lesser demons · summoned group'),
          color: arcane,
        ),
        note(
          l(
            '${die == null ? '' : '1d6 = $die · '}召唤 ${formation['count']} 个 · CR ≤ $cr',
            '${die == null ? '' : '1d6 = $die · '}Summon ${formation['count']} · CR ≤ $cr',
          ),
        ),
        if (target != null)
          note(
            l('刻纹初始攻击目标 · $target', 'Initial glyph attack target · $target'),
          ),
        if (position.isNotEmpty)
          note(
            '${position['name']} · ${position['location']}${devilPosition.isNotEmpty ? ' · CR ${summonChallengeLabel(devilPosition['challenge'] as num)}' : ''}',
          ),
        if (present && ward.isNotEmpty)
          note(
            l(
              '鲜血保护圈 · ${ward['location']} · 恶魔无法穿越、损坏保护圈或攻击圈中生物。',
              'Protective blood circle · ${ward['location']} · Demons cannot cross or damage the circle or target creatures inside it.',
            ),
          ),
        if (initiative.isNotEmpty)
          note(
            l(
              '先攻 · 1d20 [${initiative['die']}] ${signed(integer(initiative['bonus']))} = ${initiative['total']}',
              'Initiative · 1d20 [${initiative['die']}] ${signed(integer(initiative['bonus']))} = ${initiative['total']}',
            ),
          ),
        if (!devil && (present || pending || lingering))
          Tag(
            l(
              '剩余 $remaining 个 · ${uncontrolled ? '敌对，追击最近的非恶魔' : '仍受控制'}',
              '$remaining remaining · ${uncontrolled ? 'Hostile. Pursues the nearest non-demons.' : 'Controlled'}',
            ),
            color: brass,
          ),
        if (present &&
            greater &&
            !uncontrolled &&
            target == null &&
            order.isEmpty)
          note(
            l(
              '无命令时，恶魔会攻击触及范围内曾攻击它的生物。',
              'Without a command, the demon attacks creatures in reach that attacked it.',
            ),
          ),
        if (order.isNotEmpty)
          note(
            l(
              '恶魔第 ${order['demonTurn']} 回合命令 · ${order['text']}',
              'Command for demon turn ${order['demonTurn']} · ${order['text']}',
            ),
          ),
        if (last != null)
          note(
            [
              l(
                '第 ${last['number']} 回合 · 魅力豁免 DC ${last['dc']}',
                'Turn ${last['number']} · Charisma save DC ${last['dc']}',
              ),
              if (last['careful'] == true)
                l('谨慎法术自动成功', 'Careful Spell automatically passed')
              else
                'd20 [${jsonList(last['dice']).join(', ')}] ${signed(integer(last['bonus']))} = ${last['total']}',
              last['passed'] == true
                  ? l('成功，失控', 'Passed. Uncontrolled.')
                  : l('失败，仍受控制', 'Failed. Still controlled.'),
            ].join(' · '),
          ),
        if (devil)
          NativeDevilOrders(summon: summon, command: command, busy: busy),
        if (summon['lingerRoll'] != null)
          note(
            devil
                ? l(
                    '魔鬼逗留 · 3d6 [${jsonList(jsonMap(summon['devil'])['lingeringDice']).join(', ')}] = ${summon['lingerRoll']} 分钟',
                    'Devil duration · 3d6 [${jsonList(jsonMap(summon['devil'])['lingeringDice']).join(', ')}] = ${summon['lingerRoll']} minutes',
                  )
                : l(
                    '失控逗留 · 1d6 = ${summon['lingerRoll']} 轮',
                    'Uncontrolled duration · 1d6 = ${summon['lingerRoll']} rounds',
                  ),
          ),
        if (seconds > 0) note(l('剩余 $seconds 秒', '$seconds seconds remaining')),
        if (ended) Tag(l('召唤已结束', 'Summon ended'), color: brass),
        Wrap(
          spacing: 7,
          runSpacing: 7,
          children: [
            if (phase == 'placing')
              actionButton(
                l('登记召唤位置', 'Place the summoned creature or group'),
                busy ? null : () => _place(context, greater, devil),
                primary: true,
              ),
            if (present && initiative.isEmpty)
              actionButton(
                l('掷召唤先攻', 'Roll summoned initiative'),
                busy ? null : () => _initiative(context, greater, devil),
                primary: true,
              ),
            if (summon['canCommand'] == true)
              actionButton(
                l('下达口头命令', 'Give a verbal command'),
                busy ? null : () => _command(context),
              ),
            if (summon['canSave'] == true)
              actionButton(
                l('回合结束 · 掷控制豁免', 'End turn · roll control save'),
                busy ? null : () => _save(context),
                primary: true,
              ),
            if (pending)
              actionButton(
                devil
                    ? l('掷魔鬼逗留分钟数 · 3d6', 'Roll devil duration · 3d6 minutes')
                    : l(
                        '掷失控逗留轮数 · 1d6',
                        'Roll uncontrolled duration · 1d6 rounds',
                      ),
                busy ? null : () => _send('spell-summon-linger'),
                primary: true,
              ),
            if (seconds > 0) ...[
              actionButton(
                l('推进一轮时间', 'Advance one round of time'),
                busy
                    ? null
                    : () => _advance(context, seconds < 6 ? seconds : 6),
              ),
              actionButton(
                l('经过剩余时间', 'Remaining time elapsed'),
                busy ? null : () => _advance(context, seconds),
              ),
            ],
            if (summon['canDismiss'] == true)
              actionButton(
                l('结束本次专注', 'End concentration on this summon'),
                busy
                    ? null
                    : () async {
                        if (await confirm(
                              context,
                              l('结束本次专注', 'End concentration on this summon'),
                              l(
                                '确认自愿结束对这次召唤的专注。',
                                'Confirm that you choose to end concentration on this summon.',
                              ),
                              action: l('结束', 'End'),
                            ) &&
                            context.mounted) {
                          await _send('spell-summon-dismiss', {
                            'confirmConcentrationEnd': true,
                          });
                        }
                      },
              ),
            if (present || pending || lingering)
              actionButton(
                l('登记消失', 'Record disappearance'),
                busy ? null : () => _loss(context, greater || devil, remaining),
              ),
            if (ended)
              actionButton(
                l('关闭召唤记录', 'Close summon record'),
                busy ? null : () => _send('spell-summon-close'),
              ),
          ],
        ),
      ],
    );
  }
}

Future<Json?> _numberDialog(
  BuildContext context, {
  required String title,
  required String label,
  required String submit,
  required String key,
  required int min,
  required int max,
}) {
  var text = '';
  return settlementDialog(
    context,
    title: title,
    submit: submit,
    fields: (refresh) => [
      settlementInput(
        label,
        (value) {
          text = value.trim();
          refresh();
        },
        numeric: true,
        signed: min < 0,
      ),
    ],
    selection: () {
      final value = int.tryParse(text);
      return value == null || value < min || value > max ? null : {key: value};
    },
  );
}
