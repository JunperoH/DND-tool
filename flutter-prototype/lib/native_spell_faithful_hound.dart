import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeSpellFaithfulHound extends StatelessWidget {
  const NativeSpellFaithfulHound({
    super.key,
    required this.hound,
    required this.castId,
    required this.busy,
    required this.command,
  });
  final Json hound;
  final String castId;
  final bool busy;
  final SettleSpell command;

  Future<bool> _send(String action, [Json fields = const {}]) =>
      command('spell-faithful-hound-$action', {'castId': castId, ...fields});

  Future<void> _settle(
    BuildContext context,
    String action,
    Future<Json?> dialog,
  ) async {
    final fields = await dialog;
    if (fields != null && context.mounted) await _send(action, fields);
  }

  Future<Json?> _entry(BuildContext context) {
    var name = '', size = 'medium', spoken = '', entered = false;
    return settlementDialog(
      context,
      title: '登记生物进入 30 尺警戒范围',
      submit: '检查是否警戒吠叫',
      fields: (refresh) => [
        settlementInput('进入的生物', (value) {
          name = value.trim();
          entered = false;
          refresh();
        }, limit: 100),
        selector(
          '生物体型',
          size,
          const {
            'tiny': '微型',
            'small': '小型',
            'medium': '中型',
            'large': '大型',
            'huge': '巨型',
            'gargantuan': '超巨型',
          },
          (value) {
            size = value!;
            entered = false;
            refresh();
          },
        ),
        settlementInput(
          '实际念出的口令（可留空）',
          (value) => spoken = value.trim(),
          limit: 100,
        ),
        settlementCheck('此生物确实进入忠犬 30 尺内', entered, (value) {
          entered = value;
          refresh();
        }),
      ],
      selection: () => name.isEmpty || !entered
          ? null
          : {
              'target': name,
              'size': size,
              'spoken': spoken,
              'enteredWithinThirty': true,
            },
    );
  }

  Future<Json?> _bite(BuildContext context, int turn) {
    var name = '',
        armor = '',
        eligible = false,
        seen = false,
        advantage = false,
        disadvantage = false;
    return settlementDialog(
      context,
      title: '回合开始 · 忠犬咬击',
      submit: '掷忠犬咬击',
      fields: (refresh) => [
        note('忠犬能看见隐形生物和以太位面，并无视幻术。'),
        note('忠犬命中加值 ${signed(integer(hound['attackBonus']))}', color: arcane),
        settlementInput('咬击目标', (value) {
          name = value.trim();
          eligible = false;
          refresh();
        }, limit: 100),
        settlementInput('目标 AC（可留空）', (value) {
          armor = value.trim();
          refresh();
        }, numeric: true),
        settlementCheck('回合开始时，目标是距忠犬 5 尺内的敌对生物', eligible, (value) {
          eligible = value;
          refresh();
        }),
        settlementCheck('目标能看见忠犬', seen, (value) {
          seen = value;
          refresh();
        }),
        settlementCheck('有其他优势来源', advantage, (value) {
          advantage = value;
          refresh();
        }),
        settlementCheck('有劣势来源', disadvantage, (value) {
          disadvantage = value;
          refresh();
        }),
      ],
      selection: () {
        final ac = int.tryParse(armor);
        if (!eligible ||
            name.isEmpty ||
            (armor.isNotEmpty && (ac == null || ac < 1 || ac > 100)))
          return null;
        return {
          'target': name,
          'turn': turn,
          'hostileWithinFive': true,
          if (ac != null) 'armorClass': ac,
          'seen': seen,
          'advantage': advantage,
          'disadvantage': disadvantage,
        };
      },
    );
  }

  Future<Json?> _apply(BuildContext context, Json bite, Json damage) {
    var resistant = false,
        vulnerable = false,
        immune = false,
        confirmed = false,
        reduction = '0';
    int? reduced() {
      final value = int.tryParse(reduction);
      if (value == null || value < 0 || value > 128) return null;
      final base = (integer(damage['total']) - value).clamp(0, 64);
      return immune ? 0 : (resistant ? base ~/ 2 : base) * (vulnerable ? 2 : 1);
    }

    return settlementDialog(
      context,
      title: '登记实际穿刺伤害',
      submit: '确认落实伤害',
      fields: (refresh) => [
        note('${bite['target']} · 基础穿刺伤害 ${damage['total']}', color: arcane),
        settlementCheck('抗性', resistant, (value) {
          resistant = value;
          confirmed = false;
          refresh();
        }),
        settlementCheck('易伤', vulnerable, (value) {
          vulnerable = value;
          confirmed = false;
          refresh();
        }),
        settlementCheck('免疫', immune, (value) {
          immune = value;
          confirmed = false;
          refresh();
        }),
        settlementInput(
          '抗性前额外减伤',
          (value) {
            reduction = value.trim();
            confirmed = false;
            refresh();
          },
          initial: '0',
          numeric: true,
        ),
        if (reduced() != null) note('实际穿刺伤害 · ${reduced()}', color: brass),
        settlementCheck('已在目标卡落实实际伤害', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () => !confirmed || reduced() == null
          ? null
          : {
              'attackId': bite['id'],
              'damageId': damage['id'],
              'appliedOnTarget': true,
              'resistant': resistant,
              'vulnerable': vulnerable,
              'immune': immune,
              'reduction': int.parse(reduction),
            },
    );
  }

  Future<Json?> _motion(BuildContext context, {required bool distance}) {
    final label = distance ? '施法者移动后距忠犬多少尺' : '经过秒数';
    var text = distance ? '' : '6', confirmed = false;
    return settlementDialog(
      context,
      title: distance ? '施法者与忠犬的距离' : '推进游戏时间',
      submit: distance ? '登记施法者距离' : '推进时间',
      fields: (refresh) => [
        if (distance) note('施法者移动到 100 尺外时，忠犬消失。'),
        settlementInput(
          label,
          (value) {
            text = value.trim();
            confirmed = false;
            refresh();
          },
          initial: text,
          numeric: true,
        ),
        if (distance)
          settlementCheck('施法者已实际移动至该距离', confirmed, (value) {
            confirmed = value;
            refresh();
          }),
      ],
      selection: () {
        final value = int.tryParse(text);
        if (value == null ||
            value < (distance ? 0 : 1) ||
            value > (distance ? 100000 : 86400) ||
            (distance && !confirmed))
          return null;
        return distance
            ? {'feet': value, 'casterMoved': true}
            : {'seconds': value};
      },
    );
  }

  Future<Json?> _dismiss(BuildContext context, List<String> actions) {
    var source = actions.first;
    return settlementDialog(
      context,
      title: '用动作解散忠犬',
      submit: '解散忠犬',
      fields: (refresh) => [
        selector(
          '解散使用的动作',
          source,
          {
            for (final action in actions)
              action: switch (action) {
                'normal' => '普通动作',
                'surge' => '动作如潮',
                _ => '狂野浪涌立即动作',
              },
          },
          (value) {
            source = value!;
            refresh();
          },
        ),
      ],
      selection: () => {
        'actionSource': source == 'surge' ? 'surge' : 'normal',
        if (source != 'normal' && source != 'surge') 'wildActionId': source,
      },
    );
  }

  Future<Json?> _password(BuildContext context) {
    var password = '';
    return settlementDialog(
      context,
      title: '补录旧刻纹口令',
      submit: '记录原口令',
      fields: (refresh) => [
        settlementInput('旧刻纹的原警戒口令', (value) {
          password = value.trim();
          refresh();
        }, limit: 100),
      ],
      selection: () => password.isEmpty ? null : {'password': password},
    );
  }

  @override
  Widget build(BuildContext context) {
    final alive = hound['ended'] == null;
    final entry = jsonMap(hound['latestEntry']),
        bite = jsonMap(hound['lastBite']);
    final damage = jsonMap(bite['damage']),
        applied = jsonMap(damage['applied']);
    final attackId = {'attackId': bite['id']};
    final turn = integer(hound['biteTurn']);
    final actions = jsonList(
      hound['dismissActions'],
    ).whereType<String>().toList();
    const outcomes = {
      'pending': '待裁定',
      'hit': '命中',
      'miss': '未命中',
      'critical': '重击',
    };
    final dice = jsonList(bite['dice']).join(' / ');
    final attackBonus = signed(integer(hound['attackBonus']));
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const PanelTitle(
            Icons.shield_outlined,
            '摩登肯忠犬 · 警戒与咬击',
            color: arcane,
          ),
          note(
            '守卫位置 · ${hound['location']}${hound['password'] == null ? '' : ' · 口令 ${hound['password']}'}',
          ),
          note(
            alive
                ? '剩余 ${hound['seconds']} 秒'
                : const {
                        'elapsed': '时限结束',
                        'too-far': '施法者已离开 100 尺范围',
                        'dismissed': '已使用动作解散',
                        'dispelled': '已被驱散',
                      }[hound['ended']] ??
                      '效果结束',
          ),
          if (entry.isNotEmpty)
            note(
              '${entry['target']} · ${const {'barked': '忠犬大声吠叫', 'password': '口令正确，保持安静', 'tiny': '微型生物，保持安静'}[entry['result']]}',
              color: brass,
            ),
          if (alive && hound['canBite'] != true && hound['pending'] != true)
            note('在施法者下一个回合开始时检查咬击。'),
          if (hound['canRecordOwnTurn'] == true)
            actionButton(
              '确认自己的新回合',
              busy
                  ? null
                  : () => command('manual-effect', {'effect': 'new-turn'}),
            ),
          if (alive)
            Wrap(
              spacing: 7,
              runSpacing: 7,
              children: [
                if (hound['password'] != null)
                  actionButton(
                    '登记生物进入 30 尺警戒范围',
                    busy
                        ? null
                        : () => _settle(context, 'entry', _entry(context)),
                  )
                else
                  actionButton(
                    '补录旧刻纹口令',
                    busy
                        ? null
                        : () =>
                              _settle(context, 'password', _password(context)),
                  ),
                if (hound['canBite'] == true) ...[
                  actionButton(
                    '回合开始 · 忠犬咬击',
                    busy
                        ? null
                        : () => _settle(context, 'bite', _bite(context, turn)),
                    primary: true,
                  ),
                  actionButton(
                    '本回合无合格目标',
                    busy
                        ? null
                        : () => _send('skip', {
                            'turn': turn,
                            'noEligibleTarget': true,
                          }),
                  ),
                ],
                actionButton(
                  '登记施法者距离',
                  busy
                      ? null
                      : () => _settle(
                          context,
                          'distance',
                          _motion(context, distance: true),
                        ),
                ),
                actionButton(
                  '推进游戏时间',
                  busy
                      ? null
                      : () => _settle(
                          context,
                          'time',
                          _motion(context, distance: false),
                        ),
                ),
                if (actions.isNotEmpty)
                  actionButton(
                    '用动作解散忠犬',
                    busy
                        ? null
                        : () => _settle(
                            context,
                            'dismiss',
                            _dismiss(context, actions),
                          ),
                  ),
                actionButton(
                  '登记忠犬被驱散',
                  busy
                      ? null
                      : () async {
                          if (await confirm(
                                context,
                                '登记忠犬被驱散',
                                '确认忠犬效果已被驱散。',
                                action: '确认驱散',
                              ) &&
                              context.mounted) {
                            await _send('dispel', {'confirmed': true});
                          }
                        },
                ),
              ],
            ),
          if (bite.isNotEmpty) ...[
            const Divider(),
            note(
              '${bite['target']} · d20 [$dice] $attackBonus = ${bite['total']} · ${outcomes[bite['outcome']]}${bite['armorClass'] == null ? '' : ' · AC ${bite['armorClass']}'}',
              color: arcane,
            ),
            if (bite['outcome'] == 'pending')
              Wrap(
                spacing: 7,
                children: [
                  for (final outcome in const ['hit', 'miss', 'critical'])
                    actionButton(
                      outcomes[outcome]!,
                      busy
                          ? null
                          : () => _send('outcome', {
                              ...attackId,
                              'outcome': outcome,
                            }),
                    ),
                ],
              ),
            if (damage.isEmpty &&
                (bite['outcome'] == 'hit' || bite['outcome'] == 'critical'))
              actionButton(
                '掷穿刺伤害 · ${bite['outcome'] == 'critical' ? 8 : 4}d8',
                busy ? null : () => _send('damage', attackId),
                primary: true,
              ),
            if (damage.isNotEmpty)
              note(
                '穿刺伤害 · ${jsonList(damage['dice']).join(' + ')} = ${damage['total']}',
              ),
            if (damage.isNotEmpty && applied.isEmpty)
              actionButton(
                '登记实际穿刺伤害',
                busy
                    ? null
                    : () => _settle(
                        context,
                        'applied',
                        _apply(context, bite, damage),
                      ),
                primary: true,
              ),
            if (applied.isNotEmpty)
              note('实际伤害已登记 · ${applied['total']}', color: brass),
          ],
          if (hound['canClose'] == true)
            actionButton('关闭忠犬记录', busy ? null : () => _send('close')),
        ],
      ),
    );
  }
}
