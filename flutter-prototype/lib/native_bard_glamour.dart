import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _features = {
  'mantle-of-inspiration': '激励光环',
  'enthralling-performance': '醉人表演',
  'mantle-of-majesty': '统御光环',
  'unbreakable-majesty': '绝对统御',
};
const _words = {
  'approach': '靠近',
  'drop': '丢下',
  'flee': '逃跑',
  'grovel': '匍匐',
  'halt': '停下',
  'custom': '自定义单词',
};
const _commandEffects = {
  'approach': '目标沿最短路线向你移动，到 5 尺之内结束回合。',
  'drop': '目标丢下手持物品并结束回合。',
  'flee': '目标用自己的回合以最快方式远离你。',
  'grovel': '目标倒地并结束回合。',
  'halt': '目标停止移动且不执行动作。若正在飞行，为维持飞行所必需的移动除外。',
  'custom': '由桌上裁定目标如何在下回合执行这个命令。',
};
const _saves = {'passed': '豁免成功', 'failed': '豁免失败'};

class _AudienceMember {
  String name = '', save = 'pending';
  bool self = false, accept = true;
}

class NativeBardGlamour extends StatelessWidget {
  const NativeBardGlamour({
    super.key,
    this.ability,
    required this.character,
    required this.view,
    required this.command,
    required this.busy,
  });
  static bool supports(Object? ability) => _features.containsKey(ability);
  static Json readState(Json view) =>
      jsonMap(jsonMap(jsonMap(view['classActions'])['bard'])['glamour']);
  static bool hasEffects(Json view) {
    final state = readState(view);
    return jsonMap(state['inspiration']).isNotEmpty ||
        integer(state['majestySeconds']) > 0 ||
        integer(state['unbreakableSeconds']) > 0 ||
        const [
          'enthralled',
          'commands',
          'attackers',
          'vulnerable',
        ].any((key) => records(state[key]).isNotEmpty);
  }

  final String? ability;
  final Json character, view;
  final SettleSpell command;
  final bool busy;
  Json get combat => jsonMap(view['classActions']);
  Json get college => jsonMap(combat['bardColleges']);
  Json get state => readState(view);
  String get actor => '${college['name'] ?? character['name'] ?? ''}';
  bool get own => combat['ownTurn'] == true;
  bool get canAct => !busy && combat['cannotAct'] != true;
  bool get bonus => combat['bonusUsed'] != true;
  bool get majesty => college['majestyActive'] == true;
  int get remaining {
    final key = ability == 'mantle-of-inspiration'
        ? 'bardic-inspiration'
        : ability;
    final pool = jsonMap(
      jsonMap(character['feature_resources_json'])['rule:bard:$key'],
    );
    return integer(pool['max']) - integer(pool['used']);
  }

  @override
  Widget build(BuildContext context) {
    final controls = switch (ability) {
      'mantle-of-inspiration' => [
        note('附赠动作 · 消耗 1 次激励（剩余 $remaining 次）'),
        note(
          '至多 ${college['speechLimit']} 个目标各获得 ${college['glamourTempHp']} 点临时生命，随后可立即用各自的反应移动。',
        ),
        actionButton(
          '选择激励光环目标',
          canAct && own && bonus && remaining > 0
              ? () => _assignAudience(context, inspiration: true)
              : null,
          primary: true,
        ),
      ],
      'enthralling-performance' => [
        note(
          '完成 1 分钟表演后，至多选 ${college['speechLimit']} 个听见并看到表演的类人生物。感知 DC ${college['saveDc']}，失败魅惑至多 1 小时。剩余 $remaining 次。',
        ),
        actionButton(
          '登记表演和听众',
          canAct && remaining > 0
              ? () => _assignAudience(context, inspiration: false)
              : null,
          primary: true,
        ),
      ],
      'mantle-of-majesty' => [
        note(
          majesty
              ? '专注剩余 ${state['majestySeconds']} 秒 · 可继续用附赠动作施放命令术。'
              : '剩余 $remaining 次 · 首次施放开启 1 分钟专注。每次命令术都使用附赠动作。',
        ),
        if (college['majestyTimingIssue'] == true)
          note('本回合的施法记录限制了这次附赠动作施法。', color: danger),
        if (college['majestyArmorIssue'] == true)
          note('当前护甲熟练条件限制了施法。', color: danger),
        actionButton(
          majesty ? '施放本回合命令术' : '开启统御光环并施放命令术',
          canAct &&
                  own &&
                  bonus &&
                  combat['raging'] != true &&
                  college['majestyTimingIssue'] != true &&
                  college['majestyArmorIssue'] != true &&
                  (majesty || remaining > 0)
              ? () => _giveCommand(context)
              : null,
          primary: true,
        ),
      ],
      'unbreakable-majesty' => [
        note('附赠动作 · 持续 1 分钟，或直到失能。每回合首次尝试攻击你的生物都要进行魅力豁免。剩余 $remaining 次。'),
        actionButton(
          '开启绝对统御',
          canAct &&
                  own &&
                  bonus &&
                  remaining > 0 &&
                  integer(state['unbreakableSeconds']) == 0
              ? () => _confirm(
                  context,
                  '开启绝对统御',
                  '使用一次能力并开始计时。',
                  'unbreakable-majesty',
                )
              : null,
          primary: true,
        ),
      ],
      _ => _effects(context),
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(
          Icons.auto_awesome_outlined,
          _features[ability] ?? '魅惑学院 · 进行中的效果',
          color: arcane,
        ),
        ...controls,
      ],
    );
  }

  Future<void> _assignAudience(
    BuildContext context, {
    required bool inspiration,
  }) async {
    final limit = integer(college['speechLimit'], 1).clamp(1, 20);
    final targets = [_AudienceMember()];
    final hp = integer(college['glamourTempHp']);
    var confirmed = false;
    await _ask(
      context,
      inspiration ? 'mantle-of-inspiration' : 'enthralling-performance',
      settlementDialog(
        context,
        title: inspiration ? '激励光环 · 分配临时生命' : '醉人表演 · 逐一登记听众',
        submit: inspiration ? '授予临时生命并消耗激励' : '登记表演并消耗次数',
        fields: (refresh) => [
          if (inspiration)
            note(
              '每名接受的生物获得 $hp 点临时生命。自己的现有临时生命为 ${integer(jsonMap(view['vitals'])['tempHp'])}。',
            ),
          for (final target in targets)
            V4Panel(
              key: ObjectKey(target),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (inspiration)
                    settlementCheck('这一名目标是我自己', target.self, (value) {
                      target.self = value;
                      confirmed = false;
                      refresh();
                    }),
                  if (target.self)
                    note(actor)
                  else
                    settlementInput(
                      '第 ${targets.indexOf(target) + 1} 名目标的名称（选填）',
                      (value) {
                        target.name = value.trim();
                        confirmed = false;
                        refresh();
                      },
                      initial: target.name,
                    ),
                  if (inspiration)
                    settlementCheck('接受本次的 $hp 点临时生命', target.accept, (value) {
                      target.accept = value;
                      refresh();
                    })
                  else
                    selector(
                      '感知豁免 DC ${college['saveDc']}',
                      target.save,
                      const {'pending': '稍后登记', ..._saves, 'immune': '免疫魅惑'},
                      (value) {
                        target.save = value ?? 'pending';
                        refresh();
                      },
                    ),
                  if (targets.length > 1)
                    actionButton('移除此目标', () {
                      targets.remove(target);
                      confirmed = false;
                      refresh();
                    }),
                ],
              ),
            ),
          if (targets.length < limit)
            actionButton('添加目标', () {
              targets.add(_AudienceMember());
              confirmed = false;
              refresh();
            }),
          settlementCheck(
            inspiration ? '能看见所有目标，且都在 60 尺内' : '所有目标都是看完并听完 1 分钟表演的类人生物',
            confirmed,
            (value) {
              confirmed = value;
              refresh();
            },
          ),
        ],
        selection: () {
          final names = [
            for (final (index, target) in targets.indexed)
              target.self
                  ? actor
                  : tableTargetName(
                      target.name,
                      context.language,
                      number: index + 1,
                    ),
          ];
          if (!confirmed ||
              names.any((name) => name.isEmpty) ||
              names.map(_key).toSet().length != names.length ||
              (inspiration &&
                  targets.any(
                    (target) =>
                        !target.self && _key(target.name) == _key(actor),
                  )))
            return null;
          return {
            'targets': [
              for (final (index, target) in targets.indexed)
                {
                  'name': names[index],
                  if (inspiration) ...{
                    'self': target.self,
                    'accept': target.accept,
                  } else
                    'save': target.save,
                },
            ],
            if (inspiration)
              'visibleWithin60': true
            else
              'watchedAndHeardMinute': true,
          };
        },
      ),
    );
  }

  Future<void> _giveCommand(BuildContext context) async {
    var target = '', word = 'halt', custom = '', result = 'pending';
    var language = true,
        undead = false,
        harmful = false,
        charmed = false,
        ready = false;
    bool charmedHere() =>
        records(state['enthralled']).any(
          (row) =>
              row['pending'] == false &&
              _key('${row['target']}') == _key(target),
        ) ||
        records(jsonMap(jsonMap(combat['bard'])['social'])['influences']).any(
          (row) =>
              row['kind'] == 'lore' &&
              row['pending'] == false &&
              _key('${row['target']}') == _key(target),
        );
    final focus = view['concentration'];
    await _ask(
      context,
      'mantle-of-majesty',
      settlementDialog(
        context,
        title: majesty ? '统御光环 · 本回合命令' : '统御光环 · 开启专注并命令',
        submit: '施放命令术',
        fields: (refresh) => [
          if (!majesty && focus is String && focus.isNotEmpty)
            note('这次施放会替换当前的专注。', color: brass),
          settlementInput('命令目标名称（选填）', (value) {
            target = value.trim();
            ready = false;
            charmed = false;
            refresh();
          }),
          selector('命令词', word, _words, (value) {
            word = value ?? 'halt';
            ready = false;
            refresh();
          }),
          if (word == 'custom')
            settlementInput('自定义命令（一个词）', (value) {
              custom = value.trim();
              ready = false;
              refresh();
            }, limit: 30),
          note(_commandEffects[word]!),
          settlementCheck('目标理解所用语言', language, (value) {
            language = value;
            refresh();
          }),
          settlementCheck('目标是不死生物', undead, (value) {
            undead = value;
            refresh();
          }),
          settlementCheck('命令会直接伤害目标', harmful, (value) {
            harmful = value;
            refresh();
          }),
          if (!language || undead || harmful)
            note('此命令无效。施放仍会使用附赠动作，并支付首次开启的次数。', color: danger)
          else ...[
            if (!charmedHere())
              settlementCheck('目标还受到我的其他魅惑效果', charmed, (value) {
                charmed = value;
                refresh();
              }),
            if (charmed || charmedHere())
              note('目标已被你魅惑，自动豁免失败。', color: brass)
            else
              selector(
                '感知豁免 DC ${college['saveDc']}',
                result,
                const {'pending': '稍后登记', ..._saves},
                (value) {
                  result = value ?? 'pending';
                  refresh();
                },
              ),
          ],
          settlementCheck('目标可见且在 60 尺内，可以提供言语成分并符合附赠动作施法时机', ready, (value) {
            ready = value;
            refresh();
          }),
        ],
        selection: () =>
            ready &&
                (word != 'custom' ||
                    custom.isNotEmpty && !RegExp(r'\s').hasMatch(custom))
            ? {
                'target': tableTargetName(target, context.language),
                'word': word,
                if (word == 'custom') 'customWord': custom,
                'visibleWithin60': true,
                'canCastVerbal': true,
                'spellTimingConfirmed': true,
                'understands': language,
                'undead': undead,
                'directlyHarmful': harmful,
                'charmedByMe': charmed,
                'save': charmed || charmedHere() ? 'pending' : result,
              }
            : null,
      ),
    );
  }

  List<Widget> _effects(BuildContext context) {
    final gift = jsonMap(state['inspiration']);
    final ward = integer(state['unbreakableSeconds']);
    return [
      if (gift.isNotEmpty)
        _effectCard('激励光环 · ${gift['hp']} 点临时生命', [
          for (final target in records(gift['targets'])) ...[
            note(
              '${target['name']} · ${target['accepted'] != true ? '保留原有临时生命' : '已接受临时生命'}',
            ),
            if (gift['open'] == true && target['movement'] == 'pending')
              _buttons([
                actionButton(
                  '立即用 ${target['name']} 的反应移动',
                  !busy &&
                          (target['self'] != true ||
                              combat['reactionUsed'] != true &&
                                  canAct &&
                                  college['glamourSelfMovement'] == true)
                      ? () => _confirm(
                          context,
                          '激励光环 · 立即移动',
                          '确认 ${target['name']} 有可用反应且能移动。移动至多自身速度，不触发借机攻击。',
                          'glamour-move',
                          {
                            'grantId': gift['id'],
                            'target': target['name'],
                            'move': true,
                            'reactionAndMovementAvailable': true,
                          },
                        )
                      : null,
                ),
                actionButton(
                  '放弃移动',
                  busy
                      ? null
                      : () => command('glamour-move', {
                          'grantId': gift['id'],
                          'target': target['name'],
                          'move': false,
                        }),
                ),
              ])
            else if (target['movement'] == 'moved')
              note('已使用反应移动。'),
          ],
        ]),
      for (final target in records(state['enthralled']))
        _effectCard('醉人表演 · ${target['target']}', [
          note(
            '${target['pending'] == true ? '感知豁免 DC ${target['dc']}' : '被你魅惑'} · 剩余 ${target['secondsLeft']} 秒',
          ),
          if (target['pending'] == true)
            _buttons([
              for (final result in const {..._saves, 'immune': '免疫魅惑'}.entries)
                actionButton(
                  result.value,
                  busy
                      ? null
                      : () => command('enthralling-save', {
                          'effectId': target['id'],
                          'target': target['target'],
                          'result': result.key,
                        }),
                ),
            ]),
          actionButton(
            '结束 ${target['target']} 的魅惑',
            busy ? null : () => _finishEnthralling(context, target),
          ),
        ]),
      if (integer(state['majestySeconds']) > 0)
        _effectCard('统御光环 · 专注 ${state['majestySeconds']} 秒', [
          actionButton(
            '结束统御光环专注',
            busy
                ? null
                : () => _confirm(
                    context,
                    '结束统御光环',
                    '已施放的命令继续结算。',
                    'end-mantle-majesty',
                  ),
          ),
        ]),
      for (final order in records(state['commands']))
        _effectCard(
          '${order['target']} · ${_words[order['word']] ?? order['word']}',
          [
            note(
              order['automatic'] == true
                  ? '被你魅惑，自动豁免失败。目标下回合执行命令。'
                  : order['pending'] == true
                  ? '待感知豁免 DC ${order['dc']}${order['disadvantage'] == true ? ' · 劣势' : ''}'
                  : '豁免失败，目标下回合执行命令。',
            ),
            _buttons([
              if (order['pending'] == true)
                for (final entry in _saves.entries)
                  actionButton(
                    entry.value,
                    busy
                        ? null
                        : () => command('majesty-command-save', {
                            'effectId': order['id'],
                            'result': entry.key,
                          }),
                  ),
              actionButton(
                '目标已执行命令',
                busy
                    ? null
                    : () => order['pending'] == true
                          ? _confirm(
                              context,
                              '结束命令',
                              '确认 ${order['target']} 已在桌上完成豁免并执行命令。',
                              'end-majesty-command',
                              {'effectId': order['id'], 'reason': 'completed'},
                            )
                          : command('end-majesty-command', {
                              'effectId': order['id'],
                              'reason': 'completed',
                            }),
              ),
              actionButton(
                '目标无法执行 · 结束',
                busy
                    ? null
                    : () => command('end-majesty-command', {
                        'effectId': order['id'],
                        'reason': 'unable',
                      }),
              ),
            ]),
          ],
        ),
      if (ward > 0)
        _effectCard('绝对统御 · 剩余 $ward 秒', [
          actionButton(
            '登记首次攻击与魅力豁免',
            busy ? null : () => _attacker(context),
            primary: true,
          ),
        ]),
      for (final attacker in records(state['attackers']))
        _effectCard('${attacker['target']} · 魅力豁免 DC ${attacker['dc']}', [
          if (attacker['result'] == 'pending')
            _buttons([
              for (final entry in _saves.entries)
                actionButton(
                  entry.value,
                  busy
                      ? null
                      : () => command('unbreakable-save', {
                          'effectId': attacker['id'],
                          'result': entry.key,
                        }),
                ),
            ])
          else
            note(
              attacker['result'] == 'passed'
                  ? '本回合可以攻击你。你的下一回合，对你法术的豁免有劣势。'
                  : '本回合无法攻击你。必须改选目标，否则浪费该次攻击。',
            ),
        ]),
      for (final target in records(state['vulnerable']))
        if (own && target['stage'] == 'current')
          _effectCard('${target['target']} · 本回合法术豁免具有劣势', [
            actionButton(
              '掷 ${target['target']} 的法术豁免',
              busy
                  ? null
                  : () => _glamourPenaltySave(
                      context,
                      command,
                      '${target['target']}',
                    ),
            ),
          ])
        else
          note('${target['target']} · 你的下一回合对你法术的豁免具有劣势'),
      actionButton(
        '经过 1 分钟 · 推进诗人效果',
        busy ? null : () => command('bard-social-time', {'minutes': 1}),
      ),
    ];
  }

  Future<void> _finishEnthralling(BuildContext context, Json target) async {
    var reason = 'table';
    await _ask(
      context,
      'end-enthralling',
      settlementDialog(
        context,
        title: '${target['target']} · 结束魅惑',
        submit: '结束效果',
        fields: (refresh) => [
          selector(
            '触发原因',
            reason,
            const {
              'damaged': '目标受到伤害',
              'bard-attacked': '被我攻击',
              'witnessed-bard': '目击我攻击或伤害盟友',
              'table': '桌上已解除',
            },
            (value) {
              reason = value ?? 'table';
              refresh();
            },
          ),
        ],
        selection: () => {
          'effectId': target['id'],
          'target': target['target'],
          'reason': reason,
        },
      ),
    );
  }

  Future<void> _attacker(BuildContext context) async {
    var name = '', save = 'pending';
    var confirmed = false;
    final used = {
      for (final attacker in records(state['attackers']))
        _key('${attacker['target']}'),
    };
    await _ask(
      context,
      'unbreakable-attack',
      settlementDialog(
        context,
        title: '绝对统御 · 攻击者',
        submit: '登记首次攻击',
        fields: (refresh) => [
          settlementInput('试图攻击我的生物名称（选填）', (value) {
            name = value.trim();
            confirmed = false;
            refresh();
          }),
          if (used.contains(_key(name))) note('这个生物在当前回合已有记录。', color: danger),
          selector(
            '魅力豁免 DC ${college['saveDc']}',
            save,
            const {'pending': '稍后登记', ..._saves},
            (value) {
              save = value ?? 'pending';
              refresh();
            },
          ),
          settlementCheck('该生物本回合首次尝试攻击我', confirmed, (value) {
            confirmed = value;
            refresh();
          }),
        ],
        selection: () => confirmed && !used.contains(_key(name))
            ? {
                'target': tableTargetName(
                  name,
                  context.language,
                  number: 1,
                  existing: used,
                ),
                'firstAttackThisTurn': true,
                'save': save,
              }
            : null,
      ),
    );
  }

  Future<void> _ask(
    BuildContext context,
    String ability,
    Future<Json?> dialog,
  ) async {
    final result = await dialog;
    if (context.mounted && result != null) await command(ability, result);
  }

  Future<void> _confirm(
    BuildContext context,
    String title,
    String body,
    String ability, [
    Json data = const {},
  ]) async {
    if (await confirm(context, title, body) && context.mounted)
      await command(ability, data);
  }
}

String _key(String name) => name.trim().toLowerCase();
Widget _buttons(List<Widget> children) =>
    Wrap(spacing: 8, runSpacing: 7, children: children);
Widget _effectCard(String title, List<Widget> children) => Padding(
  padding: const EdgeInsets.only(top: 8),
  child: V4Panel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: const TextStyle(fontWeight: FontWeight.bold)),
        ...children,
      ],
    ),
  ),
);

Future<void> _glamourPenaltySave(
  BuildContext context,
  SettleSpell command,
  String target,
) async {
  var bonus = '0';
  var advantage = false, confirmed = false;
  final data = await settlementDialog(
    context,
    title: '$target · 绝对统御豁免',
    submit: '掷目标豁免',
    fields: (refresh) => [
      note('目标本回合对你的法术豁免具有劣势。'),
      settlementInput(
        '目标豁免加值',
        (value) {
          bonus = value.trim();
          refresh();
        },
        initial: bonus,
        numeric: true,
        signed: true,
        limit: 4,
      ),
      settlementCheck('目标另外具有优势，抵消本次劣势', advantage, (value) {
        advantage = value;
        refresh();
      }),
      settlementCheck('这是该目标对我的法术所作的豁免', confirmed, (value) {
        confirmed = value;
        refresh();
      }),
    ],
    selection: () {
      final amount = int.tryParse(bonus);
      return confirmed && amount != null && amount.abs() <= 100
          ? {
              'target': target,
              'againstMySpell': true,
              'bonus': amount,
              'advantage': advantage,
            }
          : null;
    },
  );
  if (context.mounted && data != null)
    await command('unbreakable-spell-save', data);
}
