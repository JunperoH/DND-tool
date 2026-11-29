import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeClericCombat extends StatelessWidget {
  const NativeClericCombat({
    super.key,
    required this.ability,
    required this.character,
    required this.view,
    required this.command,
    required this.busy,
    this.receiptsOnly = false,
  });
  static const areas = {
    'turn-undead': '驱散不死生物',
    'radiance-dawn': '黎明曙光',
    'charm-animals': '魅惑动物与植物',
    'orders-demand': '秩序的要求',
  };
  static const healing = {'preserve-life': '维系生命', 'balm-peace': '和平抚慰'};
  static const intervention = 'divine-intervention';
  static bool supports(Object? id) =>
      areas.containsKey(id) || healing.containsKey(id) || id == intervention;
  final String ability;
  final Json character, view;
  final SettleSpell command;
  final bool busy, receiptsOnly;

  static double? _cr(Object? input) {
    final value = double.tryParse('${input ?? ''}'.trim());
    return value != null && value.isFinite && value >= 0 && value <= 100
        ? value
        : null;
  }

  static bool _validNames(List<String> names) =>
      names.length <= 40 &&
      names.every((name) => name.isNotEmpty && name.length <= 100) &&
      names.map((name) => name.toLowerCase()).toSet().length == names.length;

  @override
  Widget build(BuildContext context) {
    final combat = jsonMap(view['classActions']);
    final cleric = jsonMap(combat['cleric']);
    if (ability == intervention)
      return _intervention(
        context,
        jsonMap(cleric['intervention']),
        enabled:
            !busy && combat['cannotAct'] != true && combat['ownTurn'] == true,
      );
    final pool = jsonMap(
      jsonMap(character['feature_resources_json'])['rule:channel-divinity'],
    );
    final maxUses = integer(pool['max']);
    final remaining = (maxUses - integer(pool['used'])).clamp(0, maxUses);
    final ready =
        !busy &&
        combat['cannotAct'] != true &&
        combat['ownTurn'] == true &&
        remaining > 0;
    final area = areas.containsKey(ability);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (receiptsOnly)
          PanelTitle(Icons.auto_awesome, areas[ability] ?? healing[ability]!)
        else ...[
          Tag('引导神力 $remaining / $maxUses', color: arcane),
          actionButton(
            area ? '选择范围内的目标' : '分配引导神力治疗',
            ready
                ? () => _submit(
                    context,
                    ability,
                    area ? _targets(context) : _heal(context),
                  )
                : null,
            primary: true,
          ),
        ],
        if (area)
          for (final effect in records(
            cleric['areas'],
          ).reversed.where((row) => row['ability'] == ability))
            _area(context, effect),
        if (!area)
          for (final effect in records(
            cleric['healing'],
          ).reversed.where((row) => row['ability'] == ability)) ...[
            const Divider(),
            for (final (index, target) in records(effect['targets']).indexed)
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('${target['name']} · ${target['amount']} 治疗'),
                trailing: target['applied'] == true
                    ? const V4Icon(Icons.check, color: success)
                    : actionButton(
                        '应用治疗',
                        busy
                            ? null
                            : () => command('channel-healing-applied', {
                                'effectId': effect['id'],
                                'index': index,
                              }),
                      ),
              ),
            actionButton(
              '关闭治疗记录',
              busy ? null : () => _close(context, effect, healing: true),
            ),
          ],
      ],
    );
  }

  Future<void> _submit(
    BuildContext context,
    String id,
    Future<Json?> choice,
  ) async {
    final payload = await choice;
    if (payload != null && context.mounted) await command(id, payload);
  }

  Future<Json?> _targets(BuildContext context) {
    final options = switch (ability) {
      'turn-undead' => const {'undead': '不死生物'},
      'radiance-dawn' => const {'other': '敌对生物', 'undead': '敌对不死生物'},
      'charm-animals' => const {'beast': '野兽', 'plant': '植物'},
      _ => const {
        'other': '生物',
        'undead': '不死生物',
        'beast': '野兽',
        'plant': '植物',
      },
    };
    final targets = <Json>[
      {'name': '', 'creature': options.keys.first},
    ];
    final charmAnimals = ability == 'charm-animals';
    final destroyCR = jsonMap(
      jsonMap(view['classActions'])['clericFeatures'],
    )['destroyCR'];
    List<String> friendly = [];
    var eligible = false, respectsCharm = false;
    final charmed = jsonMap(view['spellCasting'])['charmed'] == true;
    return settlementDialog(
      context,
      title: areas[ability]!,
      submit: '使用引导神力',
      fields: (refresh) => [
        if (ability == 'turn-undead' && destroyCR != null)
          note('豁免失败且挑战等级不超过 $destroyCR 的不死生物会被摧毁。'),
        if (ability == 'radiance-dawn')
          note('对范围内敌人造成 2d10＋牧师等级的光耀伤害，并驱散 30 尺内的魔法黑暗。'),
        if (charmAnimals)
          settlementInput('额外友善对象（逗号分隔，选填）', (value) {
            friendly = value
                .split(RegExp('[,，\\n]'))
                .map((part) => part.trim())
                .where((part) => part.isNotEmpty)
                .toList();
            refresh();
          }, limit: 4000),
        for (final (index, target) in targets.indexed) ...[
          settlementInput(
            '目标 ${index + 1}',
            (value) {
              target['name'] = value.trim();
              eligible = false;
              refresh();
            },
            key: ObjectKey(target),
            initial: '${target['name']}',
          ),
          if (options.length > 1)
            selector(
              '目标 ${index + 1} 的类型',
              target['creature'] as String,
              options,
              (value) {
                target['creature'] = value ?? options.keys.first;
                refresh();
              },
            ),
          if (ability == 'turn-undead' && destroyCR != null)
            settlementInput(
              '挑战等级（如 0.5，可稍后登记）',
              (value) {
                target['crText'] = value.trim();
                refresh();
              },
              key: ValueKey((target, 'crText')),
              limit: 8,
            ),
          if (targets.length > 1)
            Align(
              alignment: Alignment.centerLeft,
              child: actionButton('移除目标 ${index + 1}', () {
                targets.removeAt(index);
                refresh();
              }),
            ),
        ],
        if (targets.length < 40)
          Align(
            alignment: Alignment.centerLeft,
            child: actionButton('添加引导神力目标', () {
              targets.add({'name': '', 'creature': options.keys.first});
              eligible = false;
              refresh();
            }),
          ),
        settlementCheck('这些目标均在范围内，且符合本特性的目标条件', eligible, (value) {
          eligible = value;
          refresh();
        }),
        if (charmed)
          settlementCheck('这些目标均不是魅惑来源', respectsCharm, (value) {
            respectsCharm = value;
            refresh();
          }),
      ],
      selection: () =>
          eligible &&
              (!charmed || respectsCharm) &&
              _validNames(friendly) &&
              targets.every(
                (target) =>
                    target['name'] != '' &&
                    ((target['crText'] ?? '') == '' ||
                        _cr(target['crText']) != null),
              ) &&
              _validNames(targets.map((target) => '${target['name']}').toList())
          ? {
              'targets': [
                for (final target in targets)
                  {
                    'name': target['name'],
                    'creature': target['creature'],
                    if (_cr(target['crText']) case final cr?) 'cr': cr,
                  },
              ],
              'eligibleTargets': true,
              'targetNotCharmer': respectsCharm,
              if (charmAnimals) 'friendlyTo': friendly,
            }
          : null,
    );
  }

  Widget _area(BuildContext context, Json effect) {
    final friendly = jsonList(effect['friendlyTo']);
    final duration = switch (ability) {
      'radiance-dawn' => '本次光耀伤害 ${effect['damage']}。豁免成功减半，再处理伤害抗性。',
      _ when integer(effect['secondsLeft']) == 0 => '持续效果已结束。',
      'orders-demand' => '直到你下回合结束，或目标受到伤害。',
      _ => '剩余 ${effect['secondsLeft']} 秒。目标受伤时结束。',
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Divider(),
        note(
          '${ability == 'radiance-dawn' ? '体质' : '感知'}豁免 DC ${effect['dc']}',
          color: arcane,
        ),
        note(duration),
        if (ability == 'turn-undead' && integer(effect['secondsLeft']) > 0)
          note('被驱散的目标不能反应，须尽可能远离你且不能自愿靠近你 30 尺内。其动作限于疾走或挣脱，无法移动时可闪避。'),
        if (ability == 'charm-animals')
          note('被魅惑的目标对${['你', ...friendly].join('、')}保持友善。'),
        for (final (index, target) in records(effect['targets']).indexed)
          _targetResult(context, effect, target, index),
        actionButton('关闭目标记录', busy ? null : () => _close(context, effect)),
      ],
    );
  }

  Widget _targetResult(
    BuildContext context,
    Json effect,
    Json target,
    int index,
  ) {
    final outcome = target['outcome'];
    final fields = {'effectId': effect['id'], 'index': index};
    final status = {
      'pending': '待豁免',
      'none': '未受影响',
      'turned': '被驱散',
      'destroyed': '被摧毁',
      'charmed': '被魅惑',
      'damage': '${target['damage']} 伤害',
      'ended': '效果已结束',
    }[outcome];
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 7,
            runSpacing: 5,
            children: [
              Tag('${target['name']} · $status'),
              if (target['saveTotal'] != null)
                Tag('豁免 ${target['saveTotal']} / DC ${effect['dc']}'),
              if (target['cr'] != null) Tag('挑战等级 ${target['cr']}'),
            ],
          ),
          if (target['dropped'] == true) note('目标须丢下手持物品。'),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              if (outcome == 'pending')
                actionButton(
                  '结算目标豁免',
                  busy
                      ? null
                      : () => _submit(
                          context,
                          'channel-save',
                          _save(context, effect, target, index),
                        ),
                ),
              if (effect['destroyCR'] != null &&
                  target['cr'] == null &&
                  outcome != 'ended')
                actionButton(
                  '登记挑战等级',
                  busy
                      ? null
                      : () => _submit(
                          context,
                          'channel-target-cr',
                          _recordCr(context, effect, target, fields),
                        ),
                ),
              if (outcome == 'turned' ||
                  outcome == 'charmed' ||
                  outcome == 'destroyed' ||
                  outcome == 'damage')
                actionButton(
                  target['applied'] == true ? '已应用效果' : '确认效果已应用',
                  busy || target['applied'] == true
                      ? null
                      : () => command('channel-target-end', {
                          ...fields,
                          'reason': 'applied',
                        }),
                ),
              if (outcome == 'turned' || outcome == 'charmed') ...[
                actionButton(
                  '目标受伤，效果结束',
                  busy
                      ? null
                      : () => command('channel-target-end', {
                          ...fields,
                          'reason': 'damaged',
                        }),
                ),
                actionButton(
                  '登记效果结束',
                  busy
                      ? null
                      : () => command('channel-target-end', {
                          ...fields,
                          'reason': 'ended',
                        }),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }

  Future<Json?> _recordCr(
    BuildContext context,
    Json effect,
    Json target,
    Json fields,
  ) {
    double? cr;
    return settlementDialog(
      context,
      title: '${target['name']} · 摧毁不死生物',
      submit: '确认挑战等级',
      fields: (refresh) => [
        note('目标豁免失败且挑战等级不超过 ${effect['destroyCR']} 时，改为摧毁。'),
        settlementInput('主持人确认的挑战等级（如 0.5）', (value) {
          cr = _cr(value);
          refresh();
        }, limit: 8),
      ],
      selection: () => cr == null ? null : {...fields, 'cr': cr},
    );
  }

  Future<void> _close(
    BuildContext context,
    Json record, {
    bool healing = false,
  }) async {
    final close = await confirm(
      context,
      healing ? '关闭治疗记录' : '关闭目标记录',
      healing ? '确认已处理这次引导神力的治疗。' : '确认已处理这次引导神力的目标结果。',
      action: '关闭记录',
    );
    if (context.mounted && close)
      await command(healing ? 'end-channel-healing' : 'end-channel-area', {
        'effectId': record['id'],
      });
  }

  Future<Json?> _save(
    BuildContext context,
    Json effect,
    Json target,
    int index,
  ) {
    var result = 'roll', bonus = '0', mode = 'normal', damage = 'normal';
    var drop = false;
    return settlementDialog(
      context,
      title: '${target['name']} · DC ${effect['dc']}',
      submit: '结算豁免',
      fields: (refresh) => [
        selector(
          '豁免结果',
          result,
          const {
            'roll': '应用内掷骰',
            'passed': '桌上成功',
            'failed': '桌上失败',
            'immune': '目标免疫',
          },
          (value) {
            result = value ?? 'roll';
            refresh();
          },
        ),
        if (result == 'roll') ...[
          selector('掷骰方式', mode, settlementModes, (value) {
            mode = value ?? 'normal';
            refresh();
          }),
          settlementInput(
            '目标豁免调整',
            (value) {
              bonus = value;
              refresh();
            },
            numeric: true,
            signed: true,
            initial: bonus,
            limit: 4,
          ),
        ],
        if (ability == 'radiance-dawn')
          selector(
            '光耀伤害减免',
            damage,
            const {
              'normal': '无',
              'resistant': '抗性',
              'vulnerable': '易伤',
              'immune': '免疫',
            },
            (value) {
              damage = value ?? 'normal';
              refresh();
            },
          ),
        if (ability == 'orders-demand')
          settlementCheck('失败时令目标放下手持物', drop, (value) {
            drop = value;
            refresh();
          }),
      ],
      selection: () {
        final modifier = result == 'roll' ? int.tryParse(bonus.trim()) : 0;
        return modifier != null && modifier.abs() <= 100
            ? {
                'effectId': effect['id'],
                'index': index,
                'result': result,
                'mode': mode,
                'bonus': modifier,
                'damageModifier': damage,
                'dropHeld': drop,
              }
            : null;
      },
    );
  }

  Future<Json?> _heal(BuildContext context) {
    final preserve = ability == 'preserve-life';
    final level = integer(
      records(
        character['classes'],
      ).where((row) => row['class_id'] == 'cleric').firstOrNull?['level'],
    );
    final targets = <Json>[{}];
    var eligible = false;
    int spent() => targets.fold(0, (sum, row) => sum + integer(row['amount']));
    return settlementDialog(
      context,
      title: healing[ability]!,
      submit: '结算治疗',
      fields: (refresh) => [
        note(
          preserve
              ? '治疗池 ${spent()} / ${level * 5}。每个目标的恢复上限为最大生命的一半。'
              : '移动期间你经过 5 尺内的生物每人恢复一次 2d6＋感知调整值。',
        ),
        for (final (index, target) in targets.indexed) ...[
          if (preserve)
            settlementCheck('目标 ${index + 1} 是本人', target['self'] == true, (
              value,
            ) {
              target['self'] = value;
              refresh();
            }),
          if (target['self'] != true)
            settlementInput('目标 ${index + 1} 名称', (value) {
              target['name'] = value.trim();
              eligible = false;
              refresh();
            }, key: ObjectKey(target)),
          if (preserve) ...[
            if (target['self'] != true)
              for (final entry in const {
                'hp': '受益者当前生命',
                'maxHp': '受益者最大生命',
              }.entries)
                settlementInput(
                  entry.value,
                  (value) {
                    target[entry.key] = int.tryParse(value);
                    refresh();
                  },
                  key: ValueKey((target, entry.key)),
                  numeric: true,
                  limit: 6,
                ),
            settlementInput(
              '分配的治疗点数',
              (value) {
                target['amount'] = int.tryParse(value);
                refresh();
              },
              key: ValueKey((target, 'amount')),
              numeric: true,
              limit: 3,
            ),
          ],
          if (targets.length > 1)
            Align(
              alignment: Alignment.centerLeft,
              child: actionButton('移除目标 ${index + 1}', () {
                targets.removeAt(index);
                refresh();
              }),
            ),
        ],
        if (targets.length < 40)
          Align(
            alignment: Alignment.centerLeft,
            child: actionButton('添加治疗目标', () {
              targets.add({});
              eligible = false;
              refresh();
            }),
          ),
        settlementCheck(
          preserve ? '目标在范围内，且均不是不死生物或构装体' : '本次移动满足能力要求，且经过所有这些目标',
          eligible,
          (value) {
            eligible = value;
            refresh();
          },
        ),
      ],
      selection: () {
        if (!eligible || preserve && spent() > level * 5) return null;
        final actual = [
          for (final row in targets)
            {
              ...row,
              'name': row['self'] == true ? character['name'] : row['name'],
            },
        ];
        if (!_validNames(actual.map((row) => '${row['name'] ?? ''}').toList()))
          return null;
        if (!preserve &&
            actual.any(
              (row) =>
                  '${row['name']}'.toLowerCase() ==
                  '${character['name']}'.trim().toLowerCase(),
            ))
          return null;
        if (preserve &&
            actual.any((row) {
              final current = integer(
                    row['self'] == true ? character['current_hp'] : row['hp'],
                    -1,
                  ),
                  max = integer(
                    row['self'] == true ? character['max_hp'] : row['maxHp'],
                  );
              final amount = integer(row['amount']);
              return current < 0 ||
                  max < 1 ||
                  amount < 1 ||
                  amount > 100 ||
                  amount > max ~/ 2 - current;
            }))
          return null;
        return {
          if (preserve) 'eligibleTargets': true else 'eligibleMovement': true,
          'targets': actual,
        };
      },
    );
  }

  Widget _intervention(
    BuildContext context,
    Json status, {
    required bool enabled,
  }) {
    final attempt = jsonMap(status['attempt']);
    final seconds = integer(status['secondsLeft']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (receiptsOnly) const PanelTitle(Icons.auto_awesome, '神圣干预'),
        if (attempt.isNotEmpty)
          note(
            '${attempt['request']} · ${attempt['success'] == true ? '神祇回应' : '未得到回应'}${attempt['roll'] != null ? ' · d100 ${attempt['roll']}' : ''}',
          ),
        if (attempt['success'] == true && attempt['ruling'] == null)
          actionButton(
            '登记神祇回应',
            busy
                ? null
                : () => _submit(
                    context,
                    'intervention-ruling',
                    _interventionText(context, attempt),
                  ),
          ),
        if (attempt['ruling'] != null)
          note('${attempt['ruling']}', color: success),
        if (status['waitForRest'] == true) note('长休后可再次尝试。'),
        if (!receiptsOnly)
          actionButton(
            '请求神圣干预',
            enabled && seconds == 0 && status['waitForRest'] != true
                ? () =>
                      _submit(context, ability, _interventionText(context, {}))
                : null,
            primary: true,
          ),
      ],
    );
  }

  Future<Json?> _interventionText(BuildContext context, Json attempt) {
    var request = '';
    return settlementDialog(
      context,
      title: attempt.isEmpty ? '神圣干预' : '登记裁决',
      submit: attempt.isEmpty ? '请求神祇' : '保存裁决',
      fields: (refresh) => [
        settlementInput(attempt.isEmpty ? '向神祇请求的协助' : '主持人裁决', (value) {
          request = value.trim();
          refresh();
        }, limit: attempt.isEmpty ? 300 : 500),
      ],
      selection: () => request.isEmpty
          ? null
          : attempt.isEmpty
          ? {'request': request}
          : {'attemptId': attempt['id'], 'ruling': request},
    );
  }
}

class NativeClericTime extends StatelessWidget {
  const NativeClericTime({
    super.key,
    required this.intervention,
    required this.busy,
    required this.command,
  });
  final Json intervention;
  final bool busy;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    final minutes = (integer(intervention['secondsLeft']) / 60).ceil();
    final remaining = [
      if (minutes >= 1440) '${minutes ~/ 1440} 天',
      if (minutes % 1440 >= 60) '${minutes % 1440 ~/ 60} 小时',
      if (minutes % 60 > 0) '${minutes % 60} 分钟',
    ].join(' ');
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const PanelTitle(Icons.hourglass_bottom, '引导神力与游戏时间'),
          note('引导神力次数与圣武士共享，短休或长休恢复。'),
          if (remaining.isNotEmpty) note('神圣干预冷却 · 剩余 $remaining。'),
          actionButton('推进引导神力时间', busy ? null : () => _advance(context)),
        ],
      ),
    );
  }

  Future<void> _advance(BuildContext context) async {
    var minutes = 1, elapsed = false;
    final choice = await settlementDialog(
      context,
      title: '引导神力与游戏时间',
      submit: '推进游戏时间',
      fields: (refresh) => [
        note('同时推进其他有时限的战斗效果。'),
        settlementInput(
          '场外经过的分钟数（1–10080）',
          (value) {
            minutes = int.tryParse(value) ?? 0;
            elapsed = false;
            refresh();
          },
          numeric: true,
          initial: '1',
          limit: 5,
        ),
        settlementCheck('游戏中已经过这段时间', elapsed, (value) {
          elapsed = value;
          refresh();
        }),
      ],
      selection: () => elapsed && minutes >= 1 && minutes <= 10080
          ? {'minutes': minutes}
          : null,
    );
    if (context.mounted && choice != null) await command('cleric-time', choice);
  }
}
