import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_genius.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

String summonChallengeLabel(num value) =>
    value > 0 && value < 1 ? '1/${(1 / value).round()}' : '${value.toInt()}';

class DevilPositionDraft {
  DevilPositionDraft(this.baseLimit);

  final int baseLimit;
  var ruby = false, talisman = false;
  String? challenge;

  int get limit => baseLimit + (talisman ? 1 : 0);
  Json? get selection {
    final rating = num.tryParse(challenge ?? '');
    return ruby && rating != null && rating <= limit
        ? {
            'challenge': rating,
            'rubyConfirmed': true,
            if (talisman) 'talisman': true,
          }
        : null;
  }

  List<Widget> fields(DesktopLanguage language, VoidCallback refresh) {
    final l = language.text;
    final ratings = <num>[0, .125, .25, .5, for (var n = 1; n <= limit; n++) n];
    return [
      settlementCheck(
        l('持有这名魔鬼的专属护符', 'I have a talisman for this devil'),
        talisman,
        (value) {
          talisman = value;
          challenge = null;
          refresh();
        },
      ),
      selector(
        l('魔鬼挑战等级 · CR ≤ $limit', 'Devil challenge rating · CR ≤ $limit'),
        challenge,
        {for (final rating in ratings) '$rating': summonChallengeLabel(rating)},
        (value) {
          challenge = value;
          refresh();
        },
      ),
      settlementCheck(
        l(
          '确认施法时备有至少 999 GP 的红宝石',
          'Confirm a ruby worth at least 999 gp was available when cast',
        ),
        ruby,
        (value) {
          ruby = value;
          refresh();
        },
      ),
    ];
  }
}

class NativeDevilOrders extends StatelessWidget {
  const NativeDevilOrders({
    super.key,
    required this.summon,
    required this.command,
    required this.busy,
  });

  final Json summon;
  final SettleSpell command;
  final bool busy;

  Future<bool> _send(String ability, Json fields) =>
      command(ability, {'castId': jsonMap(summon['cast'])['id'], ...fields});

  Future<void> _order(
    BuildContext context,
    Json options,
    bool talisman,
    bool immune,
  ) async {
    final language = context.language;
    final l = language.text;
    var text = '',
        method = talisman
            ? 'talisman'
            : immune
            ? 'willing'
            : 'contest';
    var skill = 'persuasion', casterMode = 'normal', insightMode = 'normal';
    var trueName = false, insight = '', extra = '', reason = '';
    final bonuses = records(options['bonuses']);
    final choice = await settlementDialog(
      context,
      title: l('给魔鬼下达口头命令', 'Give the devil a verbal command'),
      submit: l('记录魔鬼命令', 'Record devil command'),
      fields: (refresh) => [
        settlementInput(
          l('给魔鬼的口头命令', 'Verbal command for the devil'),
          (value) {
            text = value.trim();
            refresh();
          },
          limit: 200,
          lines: 2,
        ),
        if (!talisman && !immune)
          selector(
            l('命令方式', 'Command method'),
            method,
            {
              'contest': l('魅力对抗洞悉', 'Charisma versus Insight'),
              'willing': l(
                '主持人确认魔鬼自愿服从',
                'GM confirms the devil willingly obeys',
              ),
            },
            (value) {
              if (value != null) method = value;
              refresh();
            },
          ),
        if (talisman)
          note(l('护符使该魔鬼服从命令。', 'The talisman compels the devil to obey.')),
        if (immune)
          note(
            l(
              '登记主持人确认魔鬼自愿接受的命令。',
              'Record the command that the GM confirms the devil accepted willingly.',
            ),
          ),
        if (method == 'contest') ...[
          selector(
            l('施法者魅力技能', 'Caster’s Charisma skill'),
            skill,
            {
              for (final row in bonuses)
                '${row['id']}':
                    '${ruleName(row, language: language)} ${signed(integer(row['bonus']))}',
            },
            (value) {
              if (value != null) skill = value;
              refresh();
            },
          ),
          selector(
            l('施法者其他优势或劣势', 'Caster’s other advantage or disadvantage'),
            casterMode,
            settlementModeLabels(language),
            (value) {
              if (value != null) casterMode = value;
              refresh();
            },
          ),
          settlementCheck(
            l(
              '念出魔鬼真名，施法者获得优势',
              'Spoke the devil’s true name, granting the caster advantage',
            ),
            trueName,
            (value) {
              trueName = value;
              refresh();
            },
          ),
          settlementInput(
            l('魔鬼洞悉加值', 'Devil’s Insight modifier'),
            (value) {
              insight = value.trim();
              refresh();
            },
            numeric: true,
            signed: true,
          ),
          selector(
            l('魔鬼洞悉投掷方式', 'Devil’s Insight roll mode'),
            insightMode,
            settlementModeLabels(language),
            (value) {
              if (value != null) insightMode = value;
              refresh();
            },
          ),
          settlementInput(
            l('施法者其他调整', 'Caster’s other modifier'),
            (value) {
              extra = value.trim();
              refresh();
            },
            numeric: true,
            signed: true,
          ),
          if ((int.tryParse(extra) ?? 0) != 0)
            settlementInput(l('调整来源', 'Source of the modifier'), (value) {
              reason = value.trim();
              refresh();
            }, limit: 150),
        ],
      ],
      selection: () {
        if (text.isEmpty) return null;
        final modifier = int.tryParse(insight),
            adjustment = int.tryParse(extra.isEmpty ? '0' : extra);
        if (method == 'contest' &&
            (modifier == null ||
                modifier < -30 ||
                modifier > 50 ||
                adjustment == null ||
                adjustment < -30 ||
                adjustment > 50 ||
                (adjustment != 0 && reason.isEmpty)))
          return null;
        return {
          'text': text,
          'order': {
            'method': method,
            if (method == 'contest') ...{
              'skill': skill,
              'insightBonus': modifier,
              'insightMode': insightMode,
              'casterMode': casterMode,
              'trueNameSpoken': trueName,
              'extraBonus': adjustment,
              'extraReason': reason,
            },
          },
        };
      },
    );
    if (choice != null && context.mounted)
      await _send('spell-devil-order', choice);
  }

  Future<void> _guide(BuildContext context, Json check, Json dice) async {
    final l = context.l;
    var index = '0', confirmed = false;
    final raw = jsonList(dice['dice']);
    final choice = await settlementDialog(
      context,
      title: l('魔法指引 · 重掷对抗检定', 'Magical Guidance · Reroll contest check'),
      submit: l('消耗 1 术法点重掷', 'Spend 1 sorcery point and reroll'),
      fields: (refresh) => [
        if (raw.length > 1)
          selector(
            l('重掷的 d20', 'd20 to reroll'),
            index,
            {
              for (final (idx, value) in raw.indexed)
                '$idx': '${idx + 1} · $value',
            },
            (value) {
              if (value != null) index = value;
              refresh();
            },
          ),
        settlementCheck(
          l(
            '确认仍在结算本次对抗，并采用新的检定结果',
            'Confirm the contest is still being resolved and use the new check result',
          ),
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      selection: () => confirmed ? {'dieIndex': int.parse(index)} : null,
    );
    if (choice != null && context.mounted) {
      await command('magical-guidance', {
        'checkId': check['id'],
        'resultId': dice['id'],
        'stillResolving': true,
        ...choice,
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final l = language.text;
    final devil = jsonMap(summon['devil']);
    final options = jsonMap(summon['devilOptions']);
    final position = jsonMap(jsonMap(summon['position'])['devil']);
    final pending = jsonMap(devil['pending']),
        check = jsonMap(options['check']);
    final result = jsonMap(check['result']), last = jsonMap(devil['last']);
    final contest = jsonMap(last['contest']), task = jsonMap(devil['task']);
    final talisman = position['talisman'] == true,
        immune = devil['immune'] == true;
    final present = summon['phase'] == 'present';
    String roll(Json row) =>
        'd20 [${jsonList(row['dice']).join(', ')}] ${signed(integer(row['bonus']))} = ${row['total']}';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (present)
          note(
            talisman
                ? l('护符使该魔鬼服从命令。', 'The talisman compels the devil to obey.')
                : immune
                ? l(
                    '魔鬼已免疫口头命令，仍可自愿提供服务。',
                    'The devil is immune to verbal commands but can serve willingly.',
                  )
                : l(
                    '魔鬼由主持人操控。每个施法者回合可尝试下达一次口头命令。',
                    'The GM controls the devil. You can attempt one verbal command on each of your turns.',
                  ),
          ),
        if (last.isNotEmpty)
          note(
            '${switch (last['outcome']) {
              'won' => l('对抗成功', 'Contest won'),
              'lost' => l('对抗失败', 'Contest lost'),
              'tied' => l('对抗平局，维持原状', 'Contest tied. The situation stays the same.'),
              'talisman' => l('护符命令', 'Talisman command'),
              _ => l('自愿服从', 'Willingly obeyed'),
            }} · ${last['text']}',
          ),
        if (contest.isNotEmpty)
          note(
            l(
              '施法者 ${roll(jsonMap(contest['caster']))} · 魔鬼洞悉 ${roll(jsonMap(contest['insight']))}',
              'Caster ${roll(jsonMap(contest['caster']))} · Devil’s Insight ${roll(jsonMap(contest['insight']))}',
            ),
          ),
        if (task.isNotEmpty)
          note(
            '${task['text']} · ${switch (task['status']) {
              'active' => l('执行中', 'In progress'),
              'completed' => l('已完成并回报', 'Completed and reported'),
              _ => l('已停止', 'Stopped'),
            }}',
          ),
        if (pending.isNotEmpty && result.isNotEmpty) ...[
          PanelTitle(
            Icons.balance_outlined,
            l('结算魅力对抗洞悉', 'Resolve Charisma versus Insight'),
            color: arcane,
          ),
          note(
            '${ruleName(check, language: language)} · ${roll({...result, 'bonus': check['bonus']})}',
          ),
          note(
            l(
              '魔鬼感知（洞悉） · ${roll(jsonMap(pending['insight']))}',
              'Devil’s Wisdom (Insight) · ${roll(jsonMap(pending['insight']))}',
            ),
          ),
          if (integer(check['floor']) > 1)
            note(
              l(
                '施法者 d20 最低视为 ${check['floor']}',
                'The caster’s minimum d20 result is ${check['floor']}',
              ),
            ),
        ],
        Wrap(
          spacing: 7,
          runSpacing: 7,
          children: [
            if (options['canOrder'] == true)
              actionButton(
                l('下达魔鬼命令', 'Give devil command'),
                busy ? null : () => _order(context, options, talisman, immune),
                primary: true,
              ),
            if (check['canGuide'] == true)
              actionButton(
                l('魔法指引 · 重掷', 'Magical Guidance · Reroll'),
                busy ? null : () => _guide(context, check, result),
              ),
            if (check['geniusBonus'] is int)
              actionButton(
                l('追加灵光一闪', 'Add Flash of Genius'),
                busy
                    ? null
                    : () => applyGeniusAfter(
                        context,
                        command,
                        {
                          'kind': 'check',
                          'checkId': check['id'],
                          'resultId': result['id'],
                        },
                        integer(result['total']),
                        integer(check['geniusBonus']),
                      ),
              ),
            if (pending.isNotEmpty && result.isNotEmpty)
              actionButton(
                l('确认对抗结果', 'Confirm contest result'),
                busy
                    ? null
                    : () => _send('spell-devil-settle', {
                        'checkId': check['id'],
                        'resultId': result['id'],
                      }),
                primary: true,
              ),
            if (present && task['status'] == 'active') ...[
              actionButton(
                l('登记命令完成并回报', 'Record task completion and report'),
                busy
                    ? null
                    : () => _send('spell-devil-task-end', {
                        'status': 'completed',
                        'confirmed': true,
                      }),
              ),
              actionButton(
                l('登记停止执行', 'Record task stopped'),
                busy
                    ? null
                    : () => _send('spell-devil-task-end', {
                        'status': 'stopped',
                        'confirmed': true,
                      }),
              ),
            ],
            if (options['canNextTurn'] == true)
              actionButton(
                l('已进入我的下一回合', 'My next turn has begun'),
                busy
                    ? null
                    : () => _send('spell-devil-next-turn', {
                        'beganOwnTurn': true,
                      }),
              ),
          ],
        ),
      ],
    );
  }
}
