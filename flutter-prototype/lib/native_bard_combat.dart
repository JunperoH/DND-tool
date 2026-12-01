import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_bard_colleges.dart';
import 'native_dancing_item.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeBardCombat extends StatelessWidget {
  const NativeBardCombat({
    super.key,
    required this.ability,
    required this.character,
    required this.view,
    required this.command,
    required this.busy,
  });
  static const supported = {
    'bardic-inspiration',
    'song-of-rest',
    'countercharm',
    'cutting-words',
    'peerless-skill',
    'superior-inspiration',
  };
  final String ability;
  final Json character, view;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final combat = jsonMap(view['classActions']);
    final bard = jsonMap(combat['bard']);
    final uses = jsonMap(
      jsonMap(
        character['feature_resources_json'],
      )['rule:bard:bardic-inspiration'],
    );
    final remaining = integer(uses['max']) - integer(uses['used']);
    final grants = records(bard['grants']);
    final canAct = !busy && combat['cannotAct'] != true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (ability == 'bardic-inspiration') ...[
          if (jsonMap(bard['infectious']).isNotEmpty)
            NativeBardColleges(
              ability: 'infectious-inspiration',
              character: character,
              view: view,
              command: command,
              busy: busy,
            ),
          Tag('激励 $remaining / ${uses['max'] ?? 0}', color: brass),
          note('将激励骰给予范围内能听见你的另一名生物，有效期 10 分钟。'),
          actionButton(
            '给予诗人激励',
            canAct &&
                    combat['ownTurn'] == true &&
                    combat['bonusUsed'] != true &&
                    remaining > 0
                ? () => _submit(
                    context,
                    ability,
                    _assignInspiration(context, combat, bard, grants),
                  )
                : null,
            primary: true,
          ),
          for (final grant in grants) _grant(context, grant),
          if (grants.isNotEmpty)
            actionButton(
              '登记场外经过 1 分钟',
              busy
                  ? null
                  : () => _submit(
                      context,
                      'inspiration-time',
                      _confirm(
                        context,
                        '激励与学院效果',
                        '确认游戏中已经过 1 分钟，推进激励和学院效果的计时。',
                        {'minutes': 1},
                      ),
                    ),
            ),
        ],
        if (ability == 'song-of-rest') ...[
          note('短休期间已经通过生命骰恢复生命的生物，可以额外恢复一次。'),
          actionButton(
            '掷休憩曲治疗',
            canAct && bard['shortRestReady'] == true
                ? () => _submit(
                    context,
                    ability,
                    _getTarget(
                      context,
                      '休憩曲',
                      '恢复生命的生物',
                      '目标听见表演，且此次短休已消耗生命骰恢复生命',
                      exclude: jsonList(
                        bard['restTargets'],
                      ).whereType<String>().toList(),
                    ),
                  )
                : null,
            primary: true,
          ),
        ],
        if (ability == 'countercharm') ...[
          note('让范围内听见你的友善生物对抗魅惑与恐慌时拥有优势。'),
          if (integer(bard['countercharmEnds']) > 0)
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                actionButton(
                  '掷反迷惑豁免',
                  busy
                      ? null
                      : () => _submit(
                          context,
                          'countercharm-save',
                          _counterSave(context),
                        ),
                ),
                actionButton(
                  '结束表演',
                  busy
                      ? null
                      : () => command('end-countercharm', {
                          'reason': 'voluntary',
                        }),
                ),
              ],
            )
          else
            actionButton(
              '开始表演',
              canAct && combat['ownTurn'] == true
                  ? () => _submit(
                      context,
                      ability,
                      _confirm(context, '反迷惑', '目前可以表演且未被噤声。', {
                        'canPerform': true,
                      }),
                    )
                  : null,
              primary: true,
            ),
        ],
        if (ability == 'cutting-words' || ability == 'peerless-skill')
          actionButton(
            ability == 'cutting-words' ? '结算尖刻言辞' : '掷无匹技艺',
            canAct &&
                    remaining > 0 &&
                    (ability != 'cutting-words' ||
                        combat['reactionUsed'] != true)
                ? () => _submit(context, ability, _modify(context))
                : null,
            primary: true,
          ),
        if (ability == 'superior-inspiration')
          actionButton(
            '恢复一次激励',
            canAct && remaining == 0
                ? () => _submit(
                    context,
                    ability,
                    _confirm(context, '先发激励', '现在投掷先攻，激励次数已用尽。', {
                      'rollingInitiative': true,
                    }),
                  )
                : null,
            primary: true,
          ),
      ],
    );
  }

  Widget _grant(BuildContext context, Json grant) {
    final pending = jsonMap(grant['pending']);
    final id = grant['id'];
    return Padding(
      padding: const EdgeInsets.only(top: 7),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Tag(
            '${grant['target']} · d${grant['sides']} · ${grant['roundsLeft']} 轮',
          ),
          if (pending.isNotEmpty)
            note(
              '激励 +${pending['bonus']} · 总计 ${pending['total']}',
              color: arcane,
            ),
          Wrap(
            spacing: 8,
            runSpacing: 7,
            children: [
              if (pending.isEmpty) ...[
                actionButton(
                  '使用该激励骰',
                  busy
                      ? null
                      : () => _submit(
                          context,
                          'use-inspiration',
                          _use(context, grant),
                        ),
                  primary: true,
                ),
                actionButton(
                  '结束激励',
                  busy
                      ? null
                      : () => command('end-inspiration', {'grantId': id}),
                ),
              ] else
                for (final result in [true, false])
                  actionButton(
                    result ? '结果成功' : '结果失败',
                    busy
                        ? null
                        : () => command('inspiration-outcome', {
                            'grantId': id,
                            'rollId': pending['id'],
                            'succeeded': result,
                          }),
                  ),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _submit(
    BuildContext context,
    String action,
    Future<Json?> selection,
  ) async {
    final data = await selection;
    if (data != null && context.mounted) await command(action, data);
  }

  Future<Json?> _confirm(
    BuildContext context,
    String title,
    String label,
    Json result,
  ) async => await confirm(context, title, label, action: '确认') ? result : null;

  Future<Json?> _assignInspiration(
    BuildContext context,
    Json combat,
    Json bard,
    List<Json> grants,
  ) {
    final hasMote = jsonMap(combat['bardColleges'])['mote'] == true;
    final dancing = jsonMap(jsonMap(bard['creation'])['dancing']);
    final order = DancingOrderDraft();
    final existing = {
      '${character['name']}',
      ...grants.map((row) => '${row['target']}'),
    }.map((name) => name.toLowerCase()).toSet();
    var target = '';
    var mote = hasMote, orderItem = false;
    String recipient() => tableTargetName(
      target,
      context.language,
      number: 1,
      existing: existing,
    );
    return settlementDialog(
      context,
      title: '给予诗人激励',
      submit: '消耗激励并授予骰子',
      fields: (refresh) => [
        settlementInput('受激励的生物名称（选填）', (value) {
          target = value.trim();
          refresh();
        }),
        if (hasMote)
          settlementCheck('附上潜能微尘', mote, (value) {
            mote = value;
            refresh();
          }),
        if (dancing.isNotEmpty)
          settlementCheck('同时命令 ${dancing['name']}（同一附赠动作）', orderItem, (
            value,
          ) {
            orderItem = value;
            refresh();
          }),
        if (orderItem) ...order.fields(refresh),
      ],
      selection: () =>
          !existing.contains(recipient().toLowerCase()) &&
              (!orderItem || order.payload != null)
          ? {
              'target': recipient(),
              'eligibleTarget': true,
              'mote': mote,
              if (orderItem) 'dancingCommand': order.payload,
            }
          : null,
    );
  }

  Future<Json?> _getTarget(
    BuildContext context,
    String title,
    String label,
    String condition, {
    required List<String> exclude,
  }) {
    var name = '', eligible = false;
    final taken = exclude.map((name) => name.toLowerCase()).toSet();
    String recipient() =>
        tableTargetName(name, context.language, number: 1, existing: taken);
    return settlementDialog(
      context,
      title: title,
      submit: '结算',
      fields: (refresh) => [
        settlementInput('$label（选填）', (value) {
          name = value.trim();
          eligible = false;
          refresh();
        }),
        settlementCheck(condition, eligible, (value) {
          eligible = value;
          refresh();
        }),
      ],
      selection: () => eligible && !taken.contains(recipient().toLowerCase())
          ? {'target': recipient(), 'eligibleTarget': true}
          : null,
    );
  }

  Future<Json?> _counterSave(BuildContext context) {
    String save = 'wis', against = 'frightened';
    var hear = false, cancelAdvantage = false;
    return settlementDialog(
      context,
      title: '反迷惑豁免',
      submit: '投掷豁免',
      fields: (refresh) => [
        selector('豁免属性', save, abilities, (value) {
          save = value ?? 'wis';
          refresh();
        }),
        selector(
          '对抗的效果',
          against,
          const {'charmed': '魅惑', 'frightened': '恐慌'},
          (value) {
            against = value ?? 'frightened';
            refresh();
          },
        ),
        settlementCheck('目标能听见表演', hear, (value) {
          hear = value;
          refresh();
        }),
        settlementCheck('同时具有一项抵消优势的劣势', cancelAdvantage, (value) {
          cancelAdvantage = value;
          refresh();
        }),
      ],
      selection: () => hear
          ? {
              'save': save,
              'against': against,
              'canHear': true,
              'disadvantage': cancelAdvantage,
            }
          : null,
    );
  }

  Future<Json?> _modify(BuildContext context) {
    final cutting = ability == 'cutting-words';
    var target = '', kind = 'attack', total = '', confirmed = false;
    return settlementDialog(
      context,
      title: cutting ? '尖刻言辞' : '无匹技艺',
      submit: '掷激励骰',
      fields: (refresh) => [
        settlementInput(cutting ? '受影响的生物名称（选填）' : '本次检定', (value) {
          target = value.trim();
          refresh();
        }),
        if (cutting)
          selector(
            '扣减的掷骰',
            kind,
            const {'attack': '攻击', 'check': '检定', 'damage': '伤害'},
            (value) {
              kind = value ?? 'attack';
              refresh();
            },
          ),
        settlementInput(
          '原掷骰总值',
          (value) {
            total = value;
            refresh();
          },
          numeric: true,
          signed: true,
          limit: 6,
        ),
        settlementCheck(
          cutting ? '目标能听见我且不免疫魅惑，正处于可反应时机' : '我尚不知道检定成败，当前可以使用激励',
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      selection: () {
        final base = int.tryParse(total);
        if (!confirmed ||
            !cutting && target.isEmpty ||
            base == null ||
            base < -1000 ||
            base > 100000)
          return null;
        return {
          'base': base,
          'timingConfirmed': true,
          if (cutting) ...{
            'target': tableTargetName(target, context.language),
            'purpose': kind,
            'eligibleTarget': true,
          } else
            'check': target,
        };
      },
    );
  }

  Future<Json?> _use(BuildContext context, Json grant) {
    final mote = grant['mote'] == true;
    var kind = 'check',
        total = '',
        target = '',
        neighbors = '',
        keep = 'higher';
    var confirmed = false, reroll = false, visible = false, reaction = false;
    final uses = {
      'check': '属性检定',
      'attack': '攻击检定',
      'save': '豁免',
      if (grant['valor'] == true) ...{'weapon-damage': '武器伤害', 'ac': '提高护甲等级'},
      if (grant['magical'] == true) ...{
        'spell-damage': '法术伤害',
        'spell-healing': '法术治疗',
      },
    };
    return settlementDialog(
      context,
      title: '${grant['target']} · 激励 d${grant['sides']}',
      submit: '掷激励骰',
      fields: (refresh) => [
        selector('激励用于', kind, uses, (value) {
          kind = value ?? 'check';
          confirmed = false;
          refresh();
        }),
        settlementInput(
          '原掷骰总值',
          (value) {
            total = value;
            refresh();
          },
          numeric: true,
          signed: true,
          limit: 6,
        ),
        if (kind.startsWith('spell-') || mote && kind == 'attack')
          settlementInput('本次效果的目标名称（选填）', (value) {
            target = value.trim();
            refresh();
          }),
        if (kind == 'ac')
          settlementCheck('目标现在可以花费一次反应', reaction, (value) {
            reaction = value;
            refresh();
          }),
        if (mote && kind == 'attack') ...[
          settlementInput('其他 5 尺内生物（以逗号分隔）', (value) {
            neighbors = value;
            refresh();
          }, limit: 480),
          settlementCheck('目标可见，所选其他生物均在目标 5 尺内', visible, (value) {
            visible = value;
            refresh();
          }),
        ],
        if (mote && kind == 'check') ...[
          settlementCheck('使用灵感微粒重掷激励骰', reroll, (value) {
            reroll = value;
            refresh();
          }),
          if (reroll)
            selector(
              '取哪一个结果',
              keep,
              const {
                'higher': '较高',
                'lower': '较低',
                'first': '首次',
                'second': '重掷',
              },
              (value) {
                keep = value ?? 'higher';
                refresh();
              },
            ),
        ],
        settlementCheck('符合此次激励的使用时机', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () {
        final base = int.tryParse(total);
        if (!confirmed ||
            base == null ||
            base < -1000 ||
            base > 100000 ||
            kind == 'ac' && !reaction ||
            mote && kind == 'attack' && !visible)
          return null;
        return {
          'grantId': grant['id'],
          'purpose': kind,
          'base': base,
          'timingConfirmed': true,
          if (kind == 'ac') 'reactionAvailable': true,
          if (kind.startsWith('spell-'))
            'spellTarget': tableTargetName(target, context.language),
          if (mote && kind == 'check' && reroll) ...{
            'moteReroll': true,
            'moteKeep': keep,
          },
          if (mote && kind == 'attack')
            'moteAttack': {
              'target': tableTargetName(target, context.language),
              'nearby': neighbors
                  .split(RegExp('[,，]'))
                  .map((value) => value.trim())
                  .where((value) => value.isNotEmpty)
                  .toSet()
                  .toList(),
              'visibleWithin5': true,
            },
        };
      },
    );
  }
}
