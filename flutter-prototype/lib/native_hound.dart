import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _conditionNames = {
  'blinded': '目盲',
  'poisoned': '中毒',
  'frightened': '恐慌',
  'prone': '倒地',
  'incapacitated': '失能',
  'stunned': '震慑',
  'paralyzed': '麻痹',
  'restrained': '束缚',
  'grappled': '擒抱',
  'unconscious': '昏迷',
  'petrified': '石化',
};
const _unableConditions = {
  'incapacitated',
  'stunned',
  'paralyzed',
  'unconscious',
  'petrified',
};
const _biteOutcomes = {'miss': '未命中', 'hit': '命中', 'critical': '重击'};

class NativeHound extends StatefulWidget {
  const NativeHound({
    super.key,
    required this.view,
    required this.command,
    required this.busy,
  });
  final Json view;
  final SettleSpell command;
  final bool busy;

  @override
  State<NativeHound> createState() => _NativeHoundState();
}

class _NativeHoundState extends State<NativeHound> {
  String? selectedId;
  Json get sorcerer =>
      jsonMap(jsonMap(widget.view['classActions'])['sorcerer']);
  Json get data => jsonMap(sorcerer['hounds']);

  @override
  Widget build(BuildContext context) {
    final hounds = records(data['records']);
    final active = hounds.where((row) => row['ended'] == null).toList();
    final current =
        hounds.where((row) => row['id'] == selectedId).firstOrNull ??
        active.lastOrNull ??
        hounds.lastOrNull;
    final points = integer(sorcerer['availablePoints']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.pets_outlined, '凶兆猎犬', color: arcane),
        note('中型怪兽 · AC 14 · 生命 37 · 速度 50 尺 · 临时生命 ${data['tempHp'] ?? 0}'),
        note('力量 17 · 敏捷 15 · 体质 15 · 智力 3 · 感知 12 · 魅力 7'),
        note('察觉 +3（听觉和嗅觉有优势） · 隐匿 +4 · 被动察觉 13'),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            actionButton(
              '召唤猎犬 · 3 术法点',
              widget.busy ||
                      data['ready'] != true ||
                      points < 3 ||
                      active.length >= 20
                  ? null
                  : () => _summon(context),
              primary: true,
            ),
            if (active.isNotEmpty)
              actionButton(
                '推进所有猎犬的游戏时间',
                widget.busy ? null : () => _time(context),
              ),
          ],
        ),
        if (current != null) ...[
          const Divider(),
          selector('选择猎犬', '${current['id']}', {
            for (final (index, hound) in hounds.indexed)
              '${hound['id']}':
                  '${index + 1} · ${hound['target']} · ${hound['ended'] == null ? '在场' : '已消失'}',
          }, (value) => setState(() => selectedId = value)),
          _detail(context, current),
        ],
      ],
    );
  }

  Widget _detail(BuildContext context, Json hound) {
    final active = hound['active'] == true;
    final ended = const {
      'hp-zero': '猎犬生命归零',
      'target-zero': '指定目标生命归零',
      'expired': '持续时间到期',
    }[hound['ended']];
    final conditions = jsonList(
      hound['conditions'],
    ).whereType<String>().toSet();
    final unable = conditions.any(_unableConditions.contains);
    final distance = hound['distance'] as num? ?? 30;
    final movement = hound['movement'] as num? ?? 0;
    final biteReady = !widget.busy && !unable && distance <= 5;
    final attacks = records(hound['attacks']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 6,
          children: [
            Tag(
              '${hound['target']} · 先攻 ${hound['initiative']}',
              color: arcane,
            ),
            Tag('生命 ${hound['hp']} / 37 · 临时 ${hound['temp']}', color: success),
            if (ended == null)
              Tag('剩余 ${hound['remaining']} 秒 · 距目标 $distance 尺', color: arcane)
            else
              Tag('已消失 · $ended', color: danger),
          ],
        ),
        if (ended == null) ...[
          if (conditions.isNotEmpty)
            note(
              conditions.map((key) => _conditionNames[key] ?? key).join('、'),
            ),
          note(distance <= 5 ? '指定目标对你的法术豁免具有劣势。' : '进入指定目标 5 尺内后会影响其法术豁免。'),
          if (active)
            note('猎犬的第 ${hound['turn']} 回合 · 剩余移动 $movement 尺。已知晓指定目标的位置。'),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              actionButton(
                active ? '结束猎犬回合' : '开始猎犬回合',
                widget.busy ? null : () => _turn(context, hound, active),
                primary: true,
              ),
              actionButton(
                '登记实际距离',
                widget.busy ? null : () => _position(context, hound),
              ),
              actionButton(
                '向目标移动',
                widget.busy ||
                        !active ||
                        unable ||
                        conditions.contains('grappled') ||
                        conditions.contains('restrained') ||
                        movement <= 0
                    ? null
                    : () => _move(context, hound),
              ),
              actionButton(
                '啮咬 · 动作',
                biteReady && active && hound['actionUsed'] != true
                    ? () => _bite(context, hound, false)
                    : null,
              ),
              actionButton(
                '啮咬 · 借机攻击',
                biteReady && hound['reactionUsed'] != true
                    ? () => _bite(context, hound, true)
                    : null,
              ),
              actionButton(
                '调整猎犬生命',
                widget.busy ? null : () => _hp(context, hound),
              ),
              actionButton(
                '更新猎犬状态',
                widget.busy ? null : () => _conditions(context, hound),
              ),
              actionButton(
                '指定目标生命归零',
                widget.busy ? null : () => _targetZero(context, hound),
              ),
            ],
          ),
        ],
        for (final attack in attacks.where((row) => row['applied'] != true))
          _receipt(context, hound, attack),
        for (final attack
            in attacks
                .where((row) => row['applied'] == true)
                .toList()
                .reversed
                .take(3))
          _receipt(context, hound, attack),
      ],
    );
  }

  Widget _receipt(BuildContext context, Json hound, Json attack) {
    final hit = attack['outcome'] != 'miss';
    final applied = attack['applied'] == true;
    final save = jsonMap(attack['save']);
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(
            [
              attack['reaction'] == true
                  ? '借机啮咬'
                  : '第 ${attack['turn']} 回合 · 啮咬',
              'd20 [${jsonList(attack['dice']).join(' / ')}]',
              '${attack['total']} / AC ${attack['ac']}',
              _biteOutcomes[attack['outcome']] ?? '',
            ].join(' · '),
            color: arcane,
          ),
          if (hit)
            note(
              '穿刺 [${jsonList(attack['damageDice']).join(' / ')}] · ${attack['damage']} 点伤害',
            ),
          if (save.isNotEmpty)
            note(
              '力量豁免 ${save['total']} / DC 13 · ${save['passed'] == true ? '成功' : '失败，目标倒地'}',
            ),
          if (hit && applied) note('已在目标卡应用', color: success),
          if (hit && !applied)
            if (save.isEmpty)
              actionButton(
                '掷目标力量豁免 · DC 13',
                widget.busy ? null : () => _save(context, hound, attack),
                primary: true,
              )
            else
              actionButton(
                '伤害和倒地结果已应用',
                widget.busy
                    ? null
                    : () => widget.command('hound-applied', {
                        'id': hound['id'],
                        'attackId': attack['id'],
                        'appliedOnTarget': true,
                      }),
              ),
        ],
      ),
    );
  }

  Future<void> _summon(BuildContext context) async {
    final charmed = jsonMap(widget.view['spellCasting'])['charmed'] == true;
    var target = '';
    var visible = false, space = false, notCharmer = false;
    final fields = await settlementDialog(
      context,
      title: '凶兆猎犬 · 指定目标',
      submit: '消耗 3 术法点并掷猎犬先攻',
      fields: (refresh) => [
        settlementInput('指定目标名称（选填，可与法术目标同名）', (value) {
          target = value.trim();
          visible = false;
          space = false;
          notCharmer = false;
          refresh();
        }),
        settlementCheck('能看见 120 尺内的指定目标', visible, (value) {
          visible = value;
          refresh();
        }),
        settlementCheck('出生点在目标 30 尺内且未被占据', space, (value) {
          space = value;
          refresh();
        }),
        if (charmed)
          settlementCheck('指定目标不是魅惑我的生物', notCharmer, (value) {
            notCharmer = value;
            refresh();
          }),
        note('持续 5 分钟，独立先攻 1d20 +2，无需专注。召唤后可按场景更新与目标的距离。'),
      ],
      selection: () => visible && space && (!charmed || notCharmer)
          ? {
              'target': tableTargetName(
                target,
                context.language,
                number: 1,
                existing: records(
                  data['records'],
                ).map((row) => '${row['target']}'),
              ),
              'visibleWithin120': true,
              'unoccupiedWithin30': true,
              'targetNotCharmer': notCharmer,
            }
          : null,
    );
    if (!context.mounted || fields == null) return;
    if (await widget.command('hound-of-ill-omen', fields) && mounted)
      setState(() => selectedId = null);
  }

  Future<void> _turn(BuildContext context, Json hound, bool ending) async {
    var inside = false, confirmed = false;
    final fields = await settlementDialog(
      context,
      title: ending
          ? '结束猎犬回合 · ${hound['target']}'
          : '开始猎犬回合 · ${hound['target']}',
      submit: ending ? '登记回合结束' : '登记回合开始',
      fields: (refresh) => [
        if (ending)
          settlementCheck('回合结束时仍在物体内', inside, (value) {
            inside = value;
            refresh();
          })
        else
          note('回合开始时猎犬知晓指定目标的位置，并获得本回合的动作、反应和移动额度。'),
        settlementCheck('已核对猎犬的独立先攻顺序', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () => confirmed
          ? {
              'id': hound['id'],
              'phase': ending ? 'end' : 'start',
              'itsTurn': true,
              if (ending) 'insideObject': inside,
            }
          : null,
    );
    if (context.mounted && fields != null)
      await widget.command('hound-turn', fields);
  }

  Future<void> _position(BuildContext context, Json hound) async {
    double? feet = (hound['distance'] as num).toDouble();
    var confirmed = false;
    final fields = await settlementDialog(
      context,
      title: '猎犬与指定目标的距离',
      submit: '保存距离',
      fields: (refresh) => [
        settlementInput(
          '与 ${hound['target']} 的实际距离（尺）',
          (value) {
            feet = double.tryParse(value);
            confirmed = false;
            refresh();
          },
          numeric: true,
          decimal: true,
          initial: '${hound['distance']}',
          limit: 12,
        ),
        settlementCheck('已在场景中核对双方位置', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () {
        final distance = feet;
        return confirmed &&
                distance != null &&
                distance.isFinite &&
                distance >= 0 &&
                distance <= 100000
            ? {'id': hound['id'], 'distance': distance, 'confirmed': true}
            : null;
      },
    );
    if (context.mounted && fields != null)
      await widget.command('hound-position', fields);
  }

  Future<void> _move(BuildContext context, Json hound) async {
    final start = hound['distance'] as num;
    final allowance = hound['movement'] as num;
    final crawling = jsonList(hound['conditions']).contains('prone');
    double? feet, remaining;
    var difficult = false, direct = false;
    num cost() => (feet ?? 0) * (1 + (difficult ? 1 : 0) + (crawling ? 1 : 0));
    final fields = await settlementDialog(
      context,
      title: '猎犬移动 · ${hound['target']}',
      submit: '调整移动与距离',
      fields: (refresh) => [
        note('距指定目标 $start 尺 · 剩余移动 $allowance 尺。'),
        settlementInput(
          '本次移动（尺）',
          (value) {
            feet = double.tryParse(value);
            refresh();
          },
          numeric: true,
          decimal: true,
          limit: 10,
        ),
        settlementInput(
          '移动后与目标的距离（尺）',
          (value) {
            remaining = double.tryParse(value);
            refresh();
          },
          numeric: true,
          decimal: true,
          limit: 12,
        ),
        settlementCheck('穿越生物、物体或其他困难地形', difficult, (value) {
          difficult = value;
          refresh();
        }),
        settlementCheck('沿最直接的路线接近指定目标', direct, (value) {
          direct = value;
          refresh();
        }),
        note(
          '本次消耗 ${cost()} 尺移动${crawling ? '（含倒地爬行）' : ''}',
          color: cost() > allowance ? danger : arcane,
        ),
      ],
      selection: () {
        final moved = feet, end = remaining;
        if (!direct ||
            moved == null ||
            end == null ||
            !moved.isFinite ||
            !end.isFinite ||
            moved <= 0 ||
            moved > 50 ||
            end < 0 ||
            end > start ||
            start - end > moved ||
            cost() > allowance)
          return null;
        return {
          'id': hound['id'],
          'feet': moved,
          'distance': end,
          'difficult': difficult,
          'towardTargetDirectly': true,
        };
      },
    );
    if (context.mounted && fields != null)
      await widget.command('hound-move', fields);
  }

  Future<void> _hp(BuildContext context, Json hound) async {
    var kind = 'damage';
    var resistant = false, vulnerable = false, immune = false;
    int? amount;
    final fields = await settlementDialog(
      context,
      title: '猎犬生命 · ${hound['target']}',
      submit: '结算生命变动',
      fields: (refresh) => [
        note('生命 ${hound['hp']} / 37 · 临时生命 ${hound['temp']}'),
        selector('变动类型', kind, const {'damage': '受到伤害', 'heal': '恢复生命'}, (
          value,
        ) {
          kind = value ?? 'damage';
          refresh();
        }),
        settlementInput(
          '点数',
          (value) {
            amount = int.tryParse(value);
            refresh();
          },
          numeric: true,
          limit: 6,
        ),
        if (kind == 'damage') ...[
          settlementCheck('猎犬对本次伤害有抗性', resistant, (value) {
            resistant = value;
            refresh();
          }),
          settlementCheck('猎犬对本次伤害有易伤', vulnerable, (value) {
            vulnerable = value;
            refresh();
          }),
          settlementCheck('猎犬免疫本次伤害', immune, (value) {
            immune = value;
            refresh();
          }),
        ],
      ],
      selection: () {
        final count = amount;
        if (count == null || count <= 0 || count > 100000) return null;
        final heal = kind == 'heal';
        return {
          'id': hound['id'],
          'amount': count,
          'heal': heal,
          if (!heal) ...{
            'resistant': resistant,
            'vulnerable': vulnerable,
            'immune': immune,
          },
        };
      },
    );
    if (context.mounted && fields != null)
      await widget.command('hound-hp', fields);
  }

  Future<void> _conditions(BuildContext context, Json hound) async {
    final allowed = jsonList(data['conditions']).whereType<String>().toList();
    final current = jsonList(hound['conditions']).whereType<String>().toSet();
    final fields = await settlementDialog(
      context,
      title: '猎犬状态 · ${hound['target']}',
      submit: '保存状态',
      fields: (refresh) => [
        for (final condition in allowed)
          settlementCheck(
            _conditionNames[condition] ?? condition,
            current.contains(condition),
            (value) {
              value ? current.add(condition) : current.remove(condition);
              refresh();
            },
          ),
      ],
      selection: () => {
        'id': hound['id'],
        'conditions': [
          for (final condition in allowed)
            if (current.contains(condition)) condition,
        ],
      },
    );
    if (context.mounted && fields != null)
      await widget.command('hound-condition', fields);
  }

  Future<void> _bite(BuildContext context, Json hound, bool reaction) async {
    final conditions = jsonList(hound['conditions']);
    final imposed = conditions.any(
      const {
        'blinded',
        'poisoned',
        'frightened',
        'prone',
        'restrained',
      }.contains,
    );
    int? ac = 10;
    var pack = false, advantage = false, disadvantage = false, provokes = false;
    var resistant = false, vulnerable = false, immune = false;
    final fields = await settlementDialog(
      context,
      title: reaction ? '借机啮咬 · ${hound['target']}' : '啮咬 · ${hound['target']}',
      submit: '掷命中并结算啮咬伤害',
      fields: (refresh) {
        final high = pack || advantage, low = imposed || disadvantage;
        final formula = high == low
            ? '1d20 +5'
            : high
            ? '2d20 取高 +5'
            : '2d20 取低 +5';
        return [
          if (reaction)
            settlementCheck('指定目标在 5 尺内引发了借机攻击', provokes, (value) {
              provokes = value;
              refresh();
            }),
          settlementInput(
            '指定目标的护甲等级',
            (value) {
              ac = int.tryParse(value);
              refresh();
            },
            numeric: true,
            initial: '10',
            limit: 3,
          ),
          settlementCheck('集群战术 · 目标 5 尺内有未失能的猎犬盟友', pack, (value) {
            pack = value;
            refresh();
          }),
          settlementCheck('其他优势', advantage, (value) {
            advantage = value;
            refresh();
          }),
          settlementCheck('其他劣势（含看不见指定目标）', disadvantage, (value) {
            disadvantage = value;
            refresh();
          }),
          note('$formula · 命中 2d6 +3 穿刺 · 重击 4d6 +3', color: arcane),
          settlementCheck('目标具有穿刺抗性', resistant, (value) {
            resistant = value;
            refresh();
          }),
          settlementCheck('目标具有穿刺易伤', vulnerable, (value) {
            vulnerable = value;
            refresh();
          }),
          settlementCheck('目标免疫穿刺伤害', immune, (value) {
            immune = value;
            refresh();
          }),
        ];
      },
      selection: () {
        final armor = ac;
        if (armor == null || armor < 0 || armor > 100 || reaction && !provokes)
          return null;
        return {
          'id': hound['id'],
          'within5': true,
          'ac': armor,
          'reaction': reaction,
          'provokes': provokes,
          'packTactics': pack,
          'advantage': advantage,
          'disadvantage': disadvantage,
          'resistant': resistant,
          'vulnerable': vulnerable,
          'immune': immune,
        };
      },
    );
    if (context.mounted && fields != null)
      await widget.command('hound-attack', fields);
  }

  Future<void> _save(BuildContext context, Json hound, Json attack) async {
    int? bonus = 0;
    var mode = 'normal';
    final fields = await settlementDialog(
      context,
      title: '${hound['target']} · 啮咬后的力量豁免',
      submit: '投掷力量豁免',
      fields: (refresh) => [
        note('力量 DC 13 · 失败倒地 · 穿刺伤害 ${attack['damage']}'),
        settlementInput(
          '目标力量豁免调整值',
          (value) {
            bonus = value.trim().isEmpty ? 0 : int.tryParse(value);
            refresh();
          },
          numeric: true,
          signed: true,
          initial: '0',
          limit: 4,
        ),
        selector('目标投掷方式', mode, settlementModes, (value) {
          mode = value ?? 'normal';
          refresh();
        }),
      ],
      selection: () {
        final adjustment = bonus;
        return adjustment != null && adjustment.abs() <= 100
            ? {
                'id': hound['id'],
                'attackId': attack['id'],
                'bonus': adjustment,
                'mode': mode,
              }
            : null;
      },
    );
    if (context.mounted && fields != null)
      await widget.command('hound-bite-save', fields);
  }

  Future<void> _targetZero(BuildContext context, Json hound) async {
    if (await confirm(
          context,
          '指定目标生命归零',
          '确认 ${hound['target']} 已降至 0 生命。本次召唤随即结束。',
          action: '登记归零',
        ) &&
        context.mounted)
      await widget.command('hound-target-zero', {
        'id': hound['id'],
        'targetAtZero': true,
      });
  }

  Future<void> _time(BuildContext context) async {
    final fields = await settleElapsedTime(
      context,
      '所有猎犬 · 游戏时间',
      initial: 300,
    );
    if (context.mounted && fields != null)
      await widget.command('hound-time', fields);
  }
}
