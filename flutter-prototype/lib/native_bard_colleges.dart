import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _collegeNames = {
  'unsettling-words': '扰神之词',
  'infectious-inspiration': '启悟传播',
  'silver-tongue': '巧舌如簧',
  'universal-speech': '统一言说',
  'words-of-terror': '恶毒言辞',
  'mantle-of-whispers': '低语光环',
  'shadow-lore': '阴暗学识',
};

class NativeBardColleges extends StatelessWidget {
  const NativeBardColleges({
    super.key,
    required this.ability,
    required this.character,
    required this.view,
    required this.command,
    required this.busy,
    this.receiptsOnly = false,
  });
  static bool supports(Object? id) => _collegeNames.containsKey(id);
  final String ability;
  final Json character, view;
  final SettleSpell command;
  final bool busy, receiptsOnly;

  Json get combat => jsonMap(view['classActions']);
  Json get bard => jsonMap(combat['bard']);
  Json get college => jsonMap(combat['bardColleges']);
  Json get social => jsonMap(bard['social']);
  bool get mainAvailable =>
      !busy && !receiptsOnly && combat['cannotAct'] != true;
  bool get own => combat['ownTurn'] == true;
  bool get reaction => combat['reactionUsed'] != true;
  int get uses {
    final key = ability == 'unsettling-words' ? 'bardic-inspiration' : ability;
    final value = jsonMap(
      jsonMap(character['feature_resources_json'])['rule:bard:$key'],
    );
    return (integer(value['max']) - integer(value['used'])).clamp(0, 1000);
  }

  @override
  Widget build(BuildContext context) {
    final controls = switch (ability) {
      'unsettling-words' => _unsettling(context),
      'infectious-inspiration' => _infectious(context),
      'silver-tongue' => _silver(context),
      'universal-speech' => _speech(context),
      'words-of-terror' => _influence(context, terror: true),
      'shadow-lore' => _influence(context, terror: false),
      _ => _mantle(context),
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(
          Icons.auto_awesome_outlined,
          _collegeNames[ability]!,
          color: arcane,
        ),
        ...controls,
      ],
    );
  }

  List<Widget> _unsettling(BuildContext context) => [
    if (!receiptsOnly) ...[
      note('用附赠动作掷 d${college['die']}，减少目标下一次豁免的总值。剩余 $uses 次激励。'),
      actionButton(
        '掷扰神之词',
        mainAvailable && own && uses > 0
            ? () => _speakUnsettling(context)
            : null,
        primary: true,
      ),
    ],
    for (final effect in records(bard['unsettled'])) ...[
      note('${effect['target']} · 下次豁免 −${effect['penalty']} · 至自己的下回合开始'),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          actionButton(
            '登记目标豁免并扣减',
            busy ? null : () => _applyPenalty(context, effect),
          ),
          actionButton(
            '登记桌上已处理',
            busy
                ? null
                : () => _confirmed(
                    context,
                    '关闭扰神之词',
                    '确认已在桌上处理 ${effect['target']} 的扰神效果。',
                    'end-unsettling',
                    {'effectId': effect['id']},
                  ),
          ),
        ],
      ),
    ],
  ];

  Future<void> _speakUnsettling(BuildContext context) async {
    String name = '';
    bool visible = false;
    await _run(
      context,
      'unsettling-words',
      settlementDialog(
        context,
        title: '扰神之词 · 选择目标',
        submit: '消耗一次激励并掷骰',
        fields: (refresh) => [
          settlementInput('要动摇的生物名称（选填）', (value) {
            name = value.trim();
            visible = false;
            refresh();
          }),
          settlementCheck('60 尺内，可以看见这个生物', visible, (value) {
            visible = value;
            refresh();
          }),
        ],
        selection: () => visible
            ? {
                'target': tableTargetName(name, context.language),
                'visibleWithin60': true,
              }
            : null,
      ),
    );
  }

  Future<void> _applyPenalty(BuildContext context, Json effect) async {
    int? before;
    await _run(
      context,
      'unsettling-save',
      settlementDialog(
        context,
        title: '${effect['target']} · 应用扰神减值',
        submit: '扣减并消耗效果',
        fields: (refresh) => [
          settlementInput(
            '扣减前的豁免合计',
            (value) {
              before = int.tryParse(value.trim());
              refresh();
            },
            numeric: true,
            signed: true,
            limit: 7,
          ),
          if (before != null)
            note('扣减后为 ${before! - integer(effect['penalty'])}。'),
        ],
        selection: () => before != null && before! >= -1000 && before! <= 100000
            ? {'effectId': effect['id'], 'base': before}
            : null,
      ),
    );
  }

  List<Widget> _infectious(BuildContext context) {
    final trigger = jsonMap(bard['infectious']);
    return [
      note('反应 · 剩余 $uses 次 · 激励成功后，将新骰授予另一生物。'),
      if (trigger.isEmpty)
        note('等待记录一次成功的激励结果。')
      else ...[
        note('${trigger['target']} 已成功使用激励。'),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            actionButton(
              '传播激励给另一生物',
              mainAvailable && reaction && uses > 0
                  ? () => _spread(context, trigger)
                  : null,
              primary: true,
            ),
            actionButton(
              '放弃本次反应机会',
              busy ? null : () => command('end-infectious', {}),
            ),
          ],
        ),
      ],
    ];
  }

  Future<void> _spread(BuildContext context, Json trigger) async {
    String target = '';
    bool allowed = false;
    final existing = {
      '${college['name'] ?? character['name']}'.trim().toLowerCase(),
      '${trigger['target']}'.toLowerCase(),
      ...records(bard['grants']).map((row) => '${row['target']}'.toLowerCase()),
    };
    await _run(
      context,
      'infectious-inspiration',
      settlementDialog(
        context,
        title: '传播 ${trigger['target']} 的激励',
        submit: '使用反应并授予激励骰',
        fields: (refresh) => [
          settlementInput('接受激励的新目标名称（选填）', (value) {
            target = value.trim();
            allowed = false;
            refresh();
          }),
          if (existing.contains(target.toLowerCase()))
            note('请选择未持有激励骰的另一生物。', color: danger),
          settlementCheck('两名生物均在 60 尺内，新目标可以听见我', allowed, (value) {
            allowed = value;
            refresh();
          }),
        ],
        selection: () => allowed && !existing.contains(target.toLowerCase())
            ? {
                'triggerId': trigger['id'],
                'target': tableTargetName(
                  target,
                  context.language,
                  number: 1,
                  existing: existing,
                ),
                'eligibleTargets': true,
              }
            : null,
      ),
    );
  }

  List<Widget> _silver(BuildContext context) {
    final checks = jsonMap(college['checks']);
    return [
      note(
        '游说 ${signed(integer(checks['persuasion']))} · 欺瞒 ${signed(integer(checks['deception']))}',
      ),
      note('这两种检定的 d20 低于 10 时按 10 计算。'),
      actionButton(
        '进行游说或欺瞒检定',
        mainAvailable ? () => _socialCheck(context, disguise: false) : null,
        primary: true,
      ),
    ];
  }

  List<Widget> _speech(BuildContext context) => [
    if (!receiptsOnly) ...[
      note('使 60 尺内至多 ${college['speechLimit']} 个生物能理解你的话一小时。'),
      actionButton(
        '邀请生物理解你的话',
        mainAvailable && own && (uses > 0 || _speechSlots().isNotEmpty)
            ? () => _speak(context)
            : null,
        primary: true,
      ),
    ],
    for (final item in records(social['speech']))
      note(
        '${jsonList(item['targets']).join('、')} · 剩余 ${item['secondsLeft']} 秒',
      ),
    if (records(social['speech']).isNotEmpty)
      actionButton('推进言说时间', busy ? null : () => _time(context)),
  ];

  List<Json> _speechSlots() => records(
    view['resources'],
  ).where((row) => integer(row['remaining']) > 0).toList();

  Future<void> _speak(BuildContext context) async {
    final slots = _speechSlots();
    final targets = <String>[''];
    final limit = integer(college['speechLimit'], 1).clamp(1, 20);
    String? payment = uses > 0 ? 'free' : slots.firstOrNull?['id'] as String?;
    bool confirmed = false;
    await _run(
      context,
      'universal-speech',
      settlementDialog(
        context,
        title: '统一言说 · 选择听众',
        submit: '施加一小时的理解效果',
        fields: (refresh) => [
          selector(
            '使用来源',
            payment,
            {
              if (uses > 0) 'free': '长休恢复的免费次数',
              for (final row in slots)
                '${row['id']}':
                    '${row['label']} · ${row['level']} 环 · ${row['availability']}',
            },
            (value) {
              payment = value;
              refresh();
            },
          ),
          for (var i = 0; i < targets.length; i++)
            settlementInput('听众 ${i + 1} 名称（选填）', (value) {
              targets[i] = value.trim();
              confirmed = false;
              refresh();
            }),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              if (targets.length < limit)
                actionButton('添加听众', () {
                  targets.add('');
                  confirmed = false;
                  refresh();
                }),
              if (targets.length > 1)
                actionButton('移除最后一名听众', () {
                  targets.removeLast();
                  confirmed = false;
                  refresh();
                }),
            ],
          ),
          settlementCheck('所选生物都在 60 尺内', confirmed, (value) {
            confirmed = value;
            refresh();
          }),
        ],
        selection: () {
          final listeners = [
            for (final (index, name) in targets.indexed)
              tableTargetName(name, context.language, number: index + 1),
          ];
          if (!confirmed ||
              listeners.map((name) => name.toLowerCase()).toSet().length !=
                  listeners.length)
            return null;
          final slot = slots.where((row) => row['id'] == payment).firstOrNull;
          if (payment != 'free' && slot == null) return null;
          return {
            'targets': listeners,
            'within60': true,
            'payment': {
              'pool': payment == 'free'
                  ? 'free'
                  : slot?['pact'] == true
                  ? 'pact'
                  : slot?['created'] == true
                  ? 'created'
                  : 'regular',
              if (slot != null && slot['pact'] != true) 'level': slot['level'],
            },
          };
        },
      ),
    );
  }

  List<Widget> _influence(BuildContext context, {required bool terror}) {
    final effects = records(
      social['influences'],
    ).where((row) => row['kind'] == (terror ? 'terror' : 'lore')).toList();
    return [
      if (!receiptsOnly) ...[
        note(
          terror
              ? '与一名类人生物独处交谈一分钟。剩余 $uses 次。'
              : '低语影响 30 尺内能听见并理解你的生物。剩余 $uses 次。',
        ),
        actionButton(
          terror ? '记录独处交谈并施加恐惧' : '选择低语目标',
          mainAvailable && uses > 0 && (terror || own)
              ? () => _sendInfluence(context, terror: terror)
              : null,
          primary: true,
        ),
      ],
      for (final effect in effects) ...[
        note(
          '${effect['target']} · ${effect['pending'] == true
              ? '等待感知豁免 DC ${effect['dc']}'
              : terror
              ? '恐惧 · 来源 ${effect['source']}'
              : '魅惑'} · 剩余 ${effect['secondsLeft']} 秒',
        ),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (effect['pending'] == true)
              for (final (result, label) in [
                ('passed', '豁免成功'),
                ('failed', '豁免失败'),
                ('immune', '目标免疫'),
              ])
                actionButton(
                  label,
                  busy
                      ? null
                      : () => command('bard-social-save', {
                          'effectId': effect['id'],
                          'result': result,
                        }),
                ),
            actionButton(
              '登记结束原因',
              busy
                  ? null
                  : () => _endInfluence(context, effect, terror: terror),
            ),
          ],
        ),
      ],
      if (effects.isNotEmpty)
        actionButton('推进学院效果时间', busy ? null : () => _time(context)),
    ];
  }

  Future<void> _sendInfluence(
    BuildContext context, {
    required bool terror,
  }) async {
    String target = '', source = '', save = 'pending';
    bool confirmed = false, shares = true, hears = true;
    await _run(
      context,
      ability,
      settlementDialog(
        context,
        title: terror ? '恶毒言辞' : '阴暗学识',
        submit: '消耗次数并登记效果',
        fields: (refresh) => [
          settlementInput('受影响的生物名称（选填）', (value) {
            target = value.trim();
            confirmed = false;
            refresh();
          }),
          if (terror)
            settlementInput('目标恐惧的生物名称（选填）', (value) {
              source = value.trim();
              confirmed = false;
              refresh();
            })
          else ...[
            settlementCheck('目标与你有共通语言', shares, (value) {
              shares = value;
              refresh();
            }),
            settlementCheck('目标可以听见低语', hears, (value) {
              hears = value;
              refresh();
            }),
          ],
          if (!terror && (!shares || !hears))
            note('按规则，此目标自动成功。')
          else
            selector(
              '目标的感知豁免',
              save,
              const {
                'pending': '留待下一步登记',
                'passed': '成功',
                'failed': '失败',
                'immune': '免疫',
              },
              (value) {
                save = value ?? 'pending';
                refresh();
              },
            ),
          settlementCheck(
            terror ? '已与该类人生物独处交谈至少一分钟' : '确认生物在 30 尺内',
            confirmed,
            (value) {
              confirmed = value;
              refresh();
            },
          ),
        ],
        selection: () => !confirmed
            ? null
            : terror
            ? {
                'target': tableTargetName(target, context.language, number: 1),
                'source': tableTargetName(source, context.language, number: 2),
                'privateHumanoidMinute': true,
                'save': save,
              }
            : {
                'target': tableTargetName(target, context.language, number: 1),
                'within30': true,
                'sharesLanguage': shares,
                'canHear': hears,
                'save': save,
              },
      ),
    );
  }

  Future<void> _endInfluence(
    BuildContext context,
    Json effect, {
    required bool terror,
  }) async {
    String? reason;
    await _run(
      context,
      'end-bard-influence',
      settlementDialog(
        context,
        title: '${effect['target']} · 结束学院影响',
        submit: '登记效果结束',
        fields: (refresh) => [
          selector(
            '结束事件',
            reason,
            {
              if (terror) ...{
                'target-attacked': '目标受到攻击',
                'ally-witnessed': '目标看见盟友受到攻击',
              },
              if (!terror) 'caster-party-harmed': '诗人或其同伴伤害了目标',
              'table': '主持人按场景规则裁定结束',
            },
            (value) {
              reason = value;
              refresh();
            },
          ),
        ],
        selection: () => reason == null
            ? null
            : {'effectId': effect['id'], 'reason': reason},
      ),
    );
  }

  List<Widget> _mantle(BuildContext context) {
    final disguise = jsonMap(social['disguise']);
    final shadows = records(social['shadows']);
    return [
      if (!receiptsOnly) ...[
        note('可以捕获已在近处死亡的类人生物的影子。剩余 $uses 次。'),
        actionButton(
          '捕获死亡生物的影子',
          mainAvailable && reaction && uses > 0
              ? () => _capture(context)
              : null,
          primary: true,
        ),
      ],
      for (final shadow in shadows)
        actionButton(
          '消耗影子 · 伪装为 ${shadow['persona']}',
          mainAvailable && own
              ? () => _confirmed(
                  context,
                  '使用低语影子',
                  '确认使用动作和 ${shadow['persona']} 的影子，伪装一小时。',
                  'use-whisper-shadow',
                  {'shadowId': shadow['id']},
                )
              : null,
        ),
      if (disguise.isNotEmpty) ...[
        note('伪装为 ${disguise['persona']} · 剩余 ${disguise['secondsLeft']} 秒'),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            actionButton(
              '掷伪装欺瞒检定',
              mainAvailable
                  ? () => _socialCheck(context, disguise: true)
                  : null,
            ),
            actionButton(
              '主动结束伪装',
              mainAvailable && own && combat['bonusUsed'] != true
                  ? () => _confirmed(
                      context,
                      '结束伪装',
                      '确认使用附赠动作恢复原貌。',
                      'end-whisper-disguise',
                      {},
                    )
                  : null,
            ),
            actionButton('推进伪装时间', busy ? null : () => _time(context)),
          ],
        ),
      ],
    ];
  }

  Future<void> _capture(BuildContext context) async {
    String identity = '';
    bool death = false;
    await _run(
      context,
      'mantle-of-whispers',
      settlementDialog(
        context,
        title: '低语光环 · 捕获影子',
        submit: '消耗反应并捕获',
        fields: (refresh) => [
          settlementInput('死亡类人生物的身份', (value) {
            identity = value.trim();
            death = false;
            refresh();
          }),
          settlementCheck('该类人生物刚在 30 尺内死亡', death, (value) {
            death = value;
            refresh();
          }),
        ],
        selection: () => death && identity.isNotEmpty
            ? {'persona': identity, 'humanoidDiedWithin30': true}
            : null,
      ),
    );
  }

  Future<void> _socialCheck(
    BuildContext context, {
    required bool disguise,
  }) async {
    String skill = 'persuasion', mode = 'normal', insight = '';
    bool fear = false;
    await _run(
      context,
      disguise ? 'whisper-disguise-check' : 'silver-tongue',
      settlementDialog(
        context,
        title: disguise ? '低语伪装 · 欺瞒' : '巧舌如簧 · 魅力检定',
        submit: '掷检定',
        fields: (refresh) => [
          if (!disguise)
            selector(
              '检定技能',
              skill,
              const {'persuasion': '游说', 'deception': '欺瞒'},
              (value) {
                skill = value ?? 'persuasion';
                refresh();
              },
            ),
          selector('额外优势或劣势', mode, settlementModes, (value) {
            mode = value ?? 'normal';
            refresh();
          }),
          settlementCheck('此刻可以看到恐惧来源', fear, (value) {
            fear = value;
            refresh();
          }),
          if (disguise) ...[
            note('这次欺瞒额外获得 +5 加值。'),
            settlementInput(
              '观察者的洞察合计（选填）',
              (value) {
                insight = value.trim();
                refresh();
              },
              numeric: true,
              signed: true,
              limit: 7,
            ),
          ],
        ],
        selection: () {
          final observer = int.tryParse(insight);
          if (insight.isNotEmpty &&
              (observer == null || observer < -1000 || observer > 100000))
            return null;
          return {
            'mode': mode,
            'fearSourceVisible': fear,
            if (!disguise) 'skill': skill,
            if (observer != null) 'insight': observer,
          };
        },
      ),
    );
  }

  Future<void> _time(BuildContext context) async {
    int? minutes;
    bool elapsed = false;
    await _run(
      context,
      'bard-social-time',
      settlementDialog(
        context,
        title: '推进场景时间',
        submit: '登记经过的时间',
        fields: (refresh) => [
          note('同时推进持续中的激励和学院效果。'),
          settlementInput(
            '已经经过的分钟数',
            (value) {
              minutes = int.tryParse(value);
              elapsed = false;
              refresh();
            },
            numeric: true,
            limit: 3,
          ),
          settlementCheck('确认场景已经过这段时间', elapsed, (value) {
            elapsed = value;
            refresh();
          }),
        ],
        selection: () =>
            elapsed && minutes != null && minutes! > 0 && minutes! <= 480
            ? {'minutes': minutes}
            : null,
      ),
    );
  }

  Future<void> _run(
    BuildContext context,
    String id,
    Future<Json?> action,
  ) async {
    final value = await action;
    if (value != null && context.mounted) await command(id, value);
  }

  Future<void> _confirmed(
    BuildContext context,
    String title,
    String text,
    String id,
    Json value,
  ) async {
    if (await confirm(context, title, text, action: '确认') && context.mounted)
      await command(id, value);
  }
}
