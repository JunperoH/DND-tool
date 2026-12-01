import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _directions = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
const _speeds = {'walk': '步行', 'climb': '攀爬', 'swim': '游泳', 'fly': '飞行'};

class NativeConfusion extends StatelessWidget {
  const NativeConfusion({
    super.key,
    required this.cast,
    required this.command,
    required this.busy,
  });
  final Json cast;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final targets = records(jsonMap(cast['saves'])['targets']);
    final rows = <Widget>[];
    for (final (index, target) in targets.indexed) {
      final state = jsonMap(target['confusion']);
      final last = records(target['saves']).lastOrNull;
      final turns = records(target['confusionTurns']);
      if (state['active'] != true && turns.isEmpty) continue;
      rows.add(
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                '${target['name']}',
                style: const TextStyle(fontWeight: FontWeight.bold),
              ),
              if (state['active'] == true)
                note('困惑中 · 无法使用反应 · 回合开始掷行为，回合结束可再次感知豁免。'),
              if (state['canRoll'] == true && last != null)
                actionButton(
                  '掷回合行为',
                  busy
                      ? null
                      : () => _roll(
                          context,
                          index,
                          last,
                          integer(turns.lastOrNull?['targetTurn']) + 1,
                        ),
                  primary: true,
                )
              else if (state['active'] == true &&
                  state['own'] == true &&
                  !turns.any((row) => row['applied'] != true))
                note('本人须在自己的回合开始时掷行为。'),
              for (final row in turns.reversed.where(
                (row) => row['applied'] != true,
              ))
                _behavior(
                  context,
                  row,
                  state['currentOwn'] == true &&
                      row['id'] == turns.lastOrNull?['id'],
                  index,
                  '${target['name']}',
                  effectActive: state['active'] == true,
                ),
              if (turns.any((row) => row['applied'] == true))
                ExpansionTile(
                  title: const Text('已结算的回合行为'),
                  children: [
                    for (final row in turns.reversed.where(
                      (row) => row['applied'] == true,
                    ))
                      _behavior(
                        context,
                        row,
                        false,
                        index,
                        '${target['name']}',
                        effectActive: false,
                      ),
                  ],
                ),
            ],
          ),
        ),
      );
    }
    if (rows.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(
          Icons.sync_problem_outlined,
          '困惑术 · 回合行为',
          color: arcane,
        ),
        if (cast['confusionManualBoundary'] case final String boundary)
          actionButton(
            boundary == 'start' ? '登记本人困惑回合开始' : '结束回合并准备感知豁免',
            busy
                ? null
                : () => command('manual-effect', {
                    'effect': boundary == 'start'
                        ? 'new-turn'
                        : 'confusion-own-end',
                  }),
          ),
        for (final row in rows)
          Padding(padding: const EdgeInsets.only(top: 7), child: row),
      ],
    );
  }

  Widget _behavior(
    BuildContext context,
    Json row,
    bool currentOwn,
    int index,
    String name, {
    required bool effectActive,
  }) {
    final kind = row['behavior'];
    final direction = integer(row['direction']);
    final facing = direction >= 1 && direction <= 8
        ? _directions[direction - 1]
        : '骰示方向';
    final candidates = jsonList(row['candidates']);
    final chosen = integer(row['chosen'], -1);
    final forcedTarget = chosen >= 0
        ? candidates.elementAtOrNull(chosen)
        : null;
    final movement = jsonMap(row['movement']), strike = jsonMap(row['strike']);
    final applied = row['applied'] == true;
    final canAttack =
        !applied &&
        currentOwn &&
        kind == 'attack' &&
        forcedTarget is String &&
        strike['damageId'] == null;
    final trackedMovement = jsonMap(cast['confusionMovement']);
    final canMove =
        !applied &&
        effectActive &&
        kind == 'wander' &&
        direction >= 1 &&
        direction <= 8 &&
        movement.isEmpty &&
        (row['ownTurn'] == null || currentOwn && trackedMovement.isNotEmpty);
    final waitingForOwnAction =
        currentOwn &&
        (kind == 'wander' && movement.isEmpty ||
            kind == 'attack' && strike['damageId'] == null);
    final description = switch (kind) {
      'wander' => '向$facing用尽移动力，本回合不执行动作（d8 $direction）',
      'attack' => '对 $forcedTarget 进行一次指定近战攻击',
      'idle' => '不移动，也不执行动作',
      _ => '正常行动和移动',
    };
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 7),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(
            '第 ${row['targetTurn']} 回合 · d10 ${row['roll']} · $description',
            color: arcane,
          ),
          if (forcedTarget != null)
            note('触及范围内的候选生物 · ${candidates.join('、')}'),
          if (movement.isNotEmpty) ...[
            for (final segment in [
              ...records(movement['priorSegments']),
              movement,
            ])
              note(
                '${segment['route']} · ${segment['feet']} 尺 · 消耗 ${segment['cost']} 尺 · ${segment['basis']}',
              ),
            if ('${movement['obstacle'] ?? ''}'.isNotEmpty)
              note('受阻 · ${movement['obstacle']}'),
          ],
          if (row['attackTotal'] != null) note('攻击总值 ${row['attackTotal']}'),
          if (row['damageTotal'] != null)
            note('伤害 ${row['damageTotal']} 点 · 在随机目标的角色卡落实'),
          if (strike['outcome'] == 'miss') note('本次攻击未命中。'),
          if (canMove)
            actionButton(
              '记录向$facing的移动',
              busy
                  ? null
                  : () => _move(
                      context,
                      index,
                      row,
                      name,
                      facing,
                      currentOwn ? trackedMovement : const {},
                    ),
              primary: true,
            ),
          if (canAttack) ...[
            if (strike['attackId'] == null &&
                cast['confusionAttackBlocked'] == true)
              note('当前形态没有可用武器或徒手攻击。回合结束后可以确认行为结果。')
            else if (strike['attackId'] == null)
              actionButton(
                '掷指定近战攻击',
                busy
                    ? null
                    : () => _attack(
                        context,
                        row,
                        forcedTarget,
                        strike,
                        outcome: 'attack',
                      ),
                primary: true,
              )
            else
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  if (strike['natural'] != 1 && strike['natural'] != 20)
                    actionButton(
                      '命中 · 掷指定攻击伤害',
                      busy
                          ? null
                          : () => _attack(
                              context,
                              row,
                              forcedTarget,
                              strike,
                              outcome: 'hit',
                            ),
                    ),
                  if (strike['natural'] != 1)
                    actionButton(
                      '重击 · 掷指定攻击伤害',
                      busy
                          ? null
                          : () => _attack(
                              context,
                              row,
                              forcedTarget,
                              strike,
                              outcome: 'critical',
                            ),
                    ),
                  if (strike['natural'] != 20)
                    actionButton(
                      '登记未命中并结束行为',
                      busy
                          ? null
                          : () => _apply(context, index, row, miss: true),
                    ),
                ],
              ),
          ],
          if (applied)
            note('行为已落实。')
          else
            actionButton(
              '行为已结算',
              busy || waitingForOwnAction
                  ? null
                  : () => _apply(context, index, row),
            ),
        ],
      ),
    );
  }

  Future<void> _roll(
    BuildContext context,
    int index,
    Json save,
    int turn,
  ) async {
    var names = '';
    var eligible = false, start = false;
    final data = await settlementDialog(
      context,
      title: '掷困惑行为',
      submit: '掷 1d10',
      fields: (refresh) => [
        note('掷出 7 或 8 时，会在触及范围内随机选择一个生物进行近战攻击。'),
        settlementInput('触及范围内的所有生物（逗号分隔）', (value) {
          names = value;
          eligible = false;
          refresh();
        }, limit: 4100),
        settlementCheck('触及范围内的生物已列全，若无则留空', eligible, (value) {
          eligible = value;
          refresh();
        }),
        settlementCheck('该生物受困惑影响的第 $turn 个回合已经开始', start, (value) {
          start = value;
          refresh();
        }),
      ],
      selection: () {
        final candidates = names
            .split(RegExp('[,，\n]'))
            .map((name) => name.trim())
            .where((name) => name.isNotEmpty)
            .toList();
        if (!eligible ||
            !start ||
            candidates.length > 40 ||
            candidates.any((name) => name.length > 100) ||
            candidates.map((name) => name.toLowerCase()).toSet().length !=
                candidates.length)
          return null;
        return {
          'saveId': save['id'],
          'targetTurn': turn,
          'startOfTargetTurn': true,
          'candidates': candidates,
          'allCreaturesInReach': true,
        };
      },
    );
    if (context.mounted && data != null)
      await _send('spell-confusion-turn', index, data);
  }

  Future<void> _apply(
    BuildContext context,
    int index,
    Json row, {
    bool miss = false,
  }) async {
    if (await confirm(
          context,
          '确认困惑行为',
          miss ? '确认指定的近战攻击未命中。' : '确认已按回执落实本回合的行为。',
        ) &&
        context.mounted) {
      await _send('spell-confusion-applied', index, {
        'behaviorId': row['id'],
        'resolvedAtTable': true,
        if (miss) 'attackMiss': true,
      });
    }
  }

  Future<void> _attack(
    BuildContext context,
    Json row,
    String target,
    Json strike, {
    required String outcome,
  }) async {
    final attack = outcome == 'attack';
    final weapons = {
      for (final option in records(cast['confusionWeapons']))
        '${option['id']}': ruleName(option),
    };
    String? weapon = attack
        ? weapons.keys.firstOrNull
        : strike['weaponId'] as String?;
    var mode = 'normal';
    var reach = false, charmer = false, hit = false;
    final blocked = cast['charmed'] == true;
    final data = await settlementDialog(
      context,
      title: '$target · 困惑术指定攻击',
      submit: attack ? '掷命中骰' : '掷伤害',
      fields: (refresh) => [
        if (attack) ...[
          selector('近战武器', weapon, weapons, (value) {
            weapon = value;
            reach = false;
            refresh();
          }),
          selector('掷骰方式', mode, settlementModes, (value) {
            mode = value ?? 'normal';
            refresh();
          }),
        ],
        settlementCheck('随机目标 $target 在本次攻击触及范围内', reach, (value) {
          reach = value;
          refresh();
        }),
        if (blocked)
          settlementCheck('此目标不是魅惑我的生物', charmer, (value) {
            charmer = value;
            refresh();
          }),
        if (!attack)
          settlementCheck(
            '该击已${outcome == 'critical' ? '重击' : '命中'}随机目标',
            hit,
            (value) {
              hit = value;
              refresh();
            },
          ),
      ],
      selection: () =>
          weapon != null && reach && (!blocked || charmer) && (attack || hit)
          ? {
              'weaponId': weapon,
              'kind': attack ? 'attack' : 'damage',
              'hit': hit,
              'confusion': {
                'castId': cast['id'],
                'behaviorId': row['id'],
                'targetInReach': true,
              },
              'options': {
                'delivery': 'melee',
                'mode': mode,
                'critical': outcome == 'critical',
                if (strike['attackAbility'] != null)
                  'ability': strike['attackAbility'],
                if (strike['grip'] != null) 'grip': strike['grip'],
              },
              'context': {
                'attackTarget': {'target': target, 'creature': true},
                'targetNotCharmer': charmer,
              },
            }
          : null,
    );
    if (context.mounted && data != null) await command('weapon-roll', data);
  }

  Future<void> _move(
    BuildContext context,
    int index,
    Json row,
    String name,
    String direction,
    Json movement,
  ) async {
    final own = movement.isNotEmpty;
    final speeds = jsonMap(movement['speeds']);
    final surprised = movement['surprised'] == true;
    final modes = {
      'walk': '普通路线',
      if (!own || movement['umbral'] == true) 'umbral': '幽暗形态穿越',
      if (!own || movement['pliable'] == true) 'pliable': '血肉启示狭缝',
      if (!own) 'other': '其他路线',
    };
    final draft = _ConfusionRouteDraft(surprised: surprised);
    final prior = <Json>[];
    var movementVersion = 0;
    Json speed() => jsonMap(
      speeds['${draft.locomotion}${draft.walking ? ':walking' : ''}'],
    );
    num? budget() {
      if (!own) return _distance(draft.sceneBudget);
      final pace = speed()['speed'];
      if (surprised) return 0;
      if (pace is! num) return null;
      final used =
          (movement['spent'] as num? ?? 0) +
          prior.fold<num>(0, (sum, row) => sum + (row['cost'] as num));
      return (pace * (1 + integer(movement['dashes'])) - used).clamp(0, 10000);
    }

    Json? segment() {
      final available = budget(),
          feet = _distance(draft.feet),
          spent = _distance(draft.cost);
      if (available == null ||
          feet == null ||
          spent == null ||
          spent > available ||
          spent < feet ||
          feet == 0 && spent != 0 ||
          draft.route.isEmpty ||
          draft.basis.isEmpty ||
          !draft.confirmed)
        return null;
      if (feet > 0 &&
          movement['levitating'] == true &&
          (!draft.support || draft.locomotion != 'climb'))
        return null;
      if (movement['prone'] == true && draft.locomotion == 'fly' && feet > 0)
        return null;
      final multiplier =
          1 +
          (movement['prone'] == true ? 1 : 0) +
          integer(speed()['extraCost']) +
          (draft.mode == 'umbral' ? 1 : 0);
      if (own && spent < feet * multiplier) return null;
      return {
        'mode': draft.mode,
        'locomotion': draft.locomotion,
        'fixedSupport': draft.support,
        'walkingSpeed': draft.walking,
        'budget': available,
        'feet': feet,
        'cost': spent,
        'route': draft.route,
        'basis': draft.basis,
        if (draft.mode == 'umbral') 'endsInsideObject': draft.inside,
      };
    }

    final data = await settlementDialog(
      context,
      title: '$name · 朝$direction移动',
      submit: '保存指定方向移动',
      fields: (refresh) {
        void update() {
          draft.confirmed = false;
          refresh();
        }

        void resetFields() {
          draft.reset();
          movementVersion++;
          refresh();
        }

        final currentSegment = segment();
        return [
          note('方向由本回合行为骰决定。每段记录实际距离和消耗，最后用尽移动力或说明受阻原因。'),
          if (surprised) note('本回合受到突袭，移动额度为 0，请记录受阻原因。', color: danger),
          if (prior.isNotEmpty) ...[
            for (final (part, route) in prior.indexed)
              note(
                '第 ${part + 1} 段 · ${route['route']} · ${route['feet']} 尺 · 消耗 ${route['cost']} 尺',
              ),
            actionButton('移除最后一段', () {
              prior.removeLast();
              update();
            }),
          ],
          selector('路线', draft.mode, modes, (value) {
            draft.mode = value ?? 'walk';
            draft.inside = false;
            update();
          }),
          selector('使用速度', draft.locomotion, _speeds, (value) {
            draft.locomotion = value ?? 'walk';
            draft.walking = false;
            update();
          }),
          if (own &&
              (draft.locomotion == 'climb' || draft.locomotion == 'swim'))
            settlementCheck('改用步行速度计算此段', draft.walking, (value) {
              draft.walking = value;
              update();
            }),
          if (movement['levitating'] == true)
            settlementCheck('通过触及的固定支撑推拉，使用攀爬速度', draft.support, (value) {
              draft.support = value;
              update();
            }),
          if (own)
            note(
              budget() == null ? '没有适用的速度来源。' : '本段剩余移动额度 ${budget()} 尺。',
              color: arcane,
            )
          else
            settlementInput(
              '目标剩余移动额度（尺）',
              (value) {
                draft.sceneBudget = value;
                update();
              },
              numeric: true,
              decimal: true,
              limit: 12,
            ),
          settlementInput(
            '实际移动距离（尺）',
            (value) {
              draft.feet = value;
              update();
            },
            key: ValueKey((movementVersion, 'feet')),
            initial: draft.feet,
            numeric: true,
            decimal: true,
            limit: 12,
          ),
          settlementInput(
            '移动消耗（尺）',
            (value) {
              draft.cost = value;
              update();
            },
            key: ValueKey((movementVersion, 'cost')),
            initial: draft.cost,
            numeric: true,
            decimal: true,
            limit: 12,
          ),
          settlementInput(
            '路线与终点',
            (value) {
              draft.route = value.trim();
              update();
            },
            key: ValueKey((movementVersion, 'route')),
            limit: 300,
          ),
          settlementInput(
            '地形和移动消耗依据',
            (value) {
              draft.basis = value.trim();
              update();
            },
            key: ValueKey((movementVersion, 'basis')),
            limit: 300,
          ),
          settlementInput(
            '受阻原因（移动未用尽时填写）',
            (value) {
              draft.obstacle = value.trim();
              update();
            },
            key: ValueKey((movementVersion, 'obstacle')),
            limit: 300,
          ),
          if (draft.mode == 'umbral')
            settlementCheck('此段结束在物件内部', draft.inside, (value) {
              draft.inside = value;
              update();
            }),
          settlementCheck('已核对指定方向、距离和移动消耗', draft.confirmed, (value) {
            draft.confirmed = value;
            refresh();
          }),
          if (own && prior.length < 19)
            actionButton(
              '加入本段并继续',
              currentSegment == null || (currentSegment['feet'] as num) == 0
                  ? null
                  : () {
                      prior.add(currentSegment);
                      resetFields();
                    },
            ),
        ];
      },
      selection: () {
        final finalSegment = segment();
        if (finalSegment == null ||
            ((surprised || finalSegment['cost'] != finalSegment['budget']) &&
                draft.obstacle.isEmpty))
          return null;
        return {
          ...finalSegment,
          'direction': row['direction'],
          'behaviorId': row['id'],
          'obstacle': draft.obstacle,
          if (prior.isNotEmpty) 'priorSegments': prior,
          'allMovementAccounted': true,
        };
      },
    );
    if (context.mounted && data != null)
      await _send('spell-confusion-move', index, data);
  }

  Future<bool> _send(String ability, int index, Json selection) =>
      command(ability, {'castId': cast['id'], 'index': index, ...selection});
}

num? _distance(String text) {
  final value = num.tryParse(text.trim());
  return value != null && value.isFinite && value >= 0 && value <= 10000
      ? value
      : null;
}

class _ConfusionRouteDraft {
  _ConfusionRouteDraft({required bool surprised})
    : feet = surprised ? '0' : '',
      cost = surprised ? '0' : '';
  String mode = 'walk',
      locomotion = 'walk',
      sceneBudget = '',
      route = '',
      basis = '',
      obstacle = '';
  String feet, cost;
  bool walking = false, support = false, inside = false, confirmed = false;

  void reset() {
    feet = cost = route = basis = obstacle = '';
    confirmed = inside = false;
  }
}
