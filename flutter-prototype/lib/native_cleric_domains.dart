import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _domainNames = {
  'guided-strike': '导引打击',
  'war-god-blessing': '战神祝福',
  'path-to-grave': '往墓之途',
  'destructive-wrath': '毁灭狂怒',
  'divine-strike': '神圣打击',
};
const _graveStatuses = {
  'active': '等待首次攻击命中',
  'hit': '已绑定命中 · 待结算伤害',
  'resolved': '伤害已结算 · 诅咒结束',
  'expired': '已到期',
};

Json clericFeatures(Json view) =>
    jsonMap(jsonMap(view['classActions'])['clericFeatures']);
Json clericDomains(Json view) =>
    jsonMap(jsonMap(jsonMap(view['classActions'])['cleric'])['domains']);
bool hasWrath(Json features) =>
    features['destructiveWrath'] == true && integer(features['channel']) > 0;
Widget wrathCheck(Json features, bool selected, ValueChanged<bool> change) =>
    destructiveWrathToggle(integer(features['channel']), selected, change);

class NativeGuidedStrike extends StatelessWidget {
  const NativeGuidedStrike({
    super.key,
    required this.attackId,
    required this.readyAttackId,
    required this.receipt,
    required this.command,
    required this.busy,
  });

  NativeGuidedStrike.attack({
    super.key,
    required this.attackId,
    required Json view,
    required this.command,
    required this.busy,
  }) : readyAttackId = clericFeatures(view)['guidedStrikeAttackId'],
       receipt = records(clericDomains(view)['war']).firstWhere(
         (row) =>
             row['ability'] == 'guided-strike' && row['sourceId'] == attackId,
         orElse: () => const {},
       );

  final Object? attackId, readyAttackId;
  final Json receipt;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final id = attackId;
    if (id is! String) return const SizedBox.shrink();
    if (receipt.isNotEmpty) {
      final calculation = '${receipt['original']} + 10 = ${receipt['total']}';
      final natural = switch (receipt['natural']) {
        1 => l(' · 自然 1 仍未命中', ' · Natural 1 still misses'),
        20 => l(' · 自然 20 仍是重击', ' · Natural 20 remains a critical hit'),
        _ => '',
      };
      return note(
        l(
          '导引打击 · $calculation$natural',
          'Guided Strike · $calculation$natural',
        ),
        color: brass,
      );
    }
    if (id != readyAttackId) return const SizedBox.shrink();
    return actionButton(
      l('判定命中前施加导引打击 +10', 'Guided Strike +10 before ruling on the hit'),
      busy
          ? null
          : () => command('guided-strike', {
              'self': true,
              'sourceId': id,
              'beforeOutcome': true,
            }),
    );
  }
}

class NativeClericDomains extends StatelessWidget {
  const NativeClericDomains({
    super.key,
    required this.ability,
    required this.view,
    required this.command,
    required this.busy,
    this.receiptsOnly = false,
  });

  static bool supports(Object? id) => _domainNames.containsKey(id);
  final String ability;
  final Json view;
  final SettleSpell command;
  final bool busy, receiptsOnly;

  Json get status => jsonMap(view['classActions']);
  Json get features => clericFeatures(view);
  Json get domains => clericDomains(view);
  Json get attack => jsonMap(features['currentAttack']);
  bool get canUse => !busy && !receiptsOnly && status['cannotAct'] != true;
  bool get channelReady => canUse && integer(features['channel']) > 0;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      PanelTitle(Icons.flare_outlined, _domainNames[ability]!, color: arcane),
      if (!receiptsOnly && ability != 'divine-strike')
        note('引导神力剩余 ${features['channel']} 次'),
      ...switch (ability) {
        'guided-strike' || 'war-god-blessing' => _war(context),
        'path-to-grave' => _graves(context),
        'destructive-wrath' => _tempest(context),
        _ => _divine(),
      },
    ],
  );

  List<Widget> _war(BuildContext context) {
    final blessing = ability == 'war-god-blessing';
    final receipts = records(
      domains['war'],
    ).where((row) => row['ability'] == ability);
    final applied = receipts.any((row) => row['sourceId'] == attack['id']);
    final available =
        channelReady && (!blessing || status['reactionUsed'] != true);
    return [
      if (attack.isEmpty)
        note('先掷攻击骰，在桌上判定命中前使用。')
      else
        note('当前攻击 ${attack['total']}${_natural(attack['natural'])}'),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          actionButton(
            '自己的攻击 +10',
            available &&
                    attack.isNotEmpty &&
                    !applied &&
                    attack['favoredByGods'] == null
                ? () => _warAdjustment(context, self: true)
                : null,
            primary: true,
          ),
          if (blessing)
            actionButton(
              '另一生物的攻击 +10',
              available ? () => _warAdjustment(context, self: false) : null,
            ),
        ],
      ),
      for (final row in receipts.take(3))
        note(
          '${row['target']} · ${row['original']} + 10 = ${row['total']}${_natural(row['natural'])}',
          color: arcane,
        ),
    ];
  }

  String _natural(Object? value) => switch (value) {
    1 => ' · 自然 1 仍未命中',
    20 => ' · 自然 20 仍是重击',
    _ => '',
  };

  Future<void> _warAdjustment(
    BuildContext context, {
    required bool self,
  }) async {
    final blessing = ability == 'war-god-blessing';
    final source = self
        ? attack['id']
        : 'table:${DateTime.now().microsecondsSinceEpoch}';
    var target = '', total = '', natural = 'none';
    var confirmed = false;
    final selection = await settlementDialog(
      context,
      title: _domainNames[ability]!,
      submit: '加 10 并扣次',
      fields: (refresh) => [
        if (self)
          note(
            '本次攻击 ${attack['total']} → ${integer(attack['total']) + 10}${_natural(attack['natural'])}',
          )
        else ...[
          settlementInput('攻击者', (value) {
            target = value.trim();
            refresh();
          }),
          settlementInput(
            '原攻击合计',
            (value) {
              total = value.trim();
              refresh();
            },
            numeric: true,
            signed: true,
            limit: 7,
          ),
          selector(
            '自然骰结果（可选）',
            natural,
            const {'none': '其他或未知', '1': '自然 1', '20': '自然 20'},
            (value) {
              natural = value ?? 'none';
              refresh();
            },
          ),
        ],
        settlementCheck(
          blessing ? '能看见 30 尺内的攻击者且可用反应，桌上尚未判定命中' : '已看到攻击骰，桌上尚未判定命中',
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      selection: () {
        final number = int.tryParse(total);
        if (!confirmed ||
            (!self &&
                (target.isEmpty || number == null || number.abs() > 100000)))
          return null;
        return {
          'self': self,
          'sourceId': source,
          'beforeOutcome': true,
          if (!self) ...{
            'target': target,
            'total': number,
            if (natural != 'none') 'natural': int.parse(natural),
          },
          if (blessing) ...{'within30': true, 'reactionAvailable': true},
        };
      },
    );
    if (context.mounted && selection != null) await command(ability, selection);
  }

  List<Widget> _graves(BuildContext context) => [
    if (!receiptsOnly) ...[
      note('持续至你的下一回合结束。你或盟友首次攻击命中时，目标对此次攻击的所有伤害易伤。'),
      actionButton(
        '选择诅咒目标',
        channelReady && status['ownTurn'] == true
            ? () => _curse(context)
            : null,
        primary: true,
      ),
    ],
    for (final grave in records(domains['graves']))
      V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${grave['target']}',
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            note(_graveStatuses[grave['status']] ?? ''),
            if (grave['damageTotal'] != null)
              note('本击最终伤害 ${grave['damageTotal']}', color: brass),
            if (grave['status'] == 'hit' && grave['self'] == true)
              note('返回这次攻击的伤害结算，选择 ${grave['target']} 的诅咒。'),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                if (grave['status'] == 'active') ...[
                  if (attack.isNotEmpty &&
                      attack['natural'] != 1 &&
                      (attack['target'] == null ||
                          attack['target'] == grave['target']) &&
                      !'${attack['sourceActionId'] ?? ''}'.startsWith('spell:'))
                    actionButton(
                      '绑定自己的当前命中',
                      busy ? null : () => _bindHit(context, grave, self: true),
                    ),
                  actionButton(
                    '登记盟友首次命中',
                    busy ? null : () => _bindHit(context, grave, self: false),
                  ),
                ],
                if (grave['status'] == 'hit' && grave['self'] != true)
                  actionButton(
                    '录入盟友本击伤害',
                    busy ? null : () => _allyDamage(context, grave),
                    primary: true,
                  ),
                actionButton(
                  '关闭诅咒记录',
                  busy
                      ? null
                      : () async {
                          if (await confirm(
                                context,
                                '关闭诅咒记录',
                                '关闭 ${grave['target']} 的记录？',
                                action: '关闭',
                              ) &&
                              context.mounted) {
                            await command('end-grave', {
                              'graveId': grave['id'],
                            });
                          }
                        },
                ),
              ],
            ),
          ],
        ),
      ),
  ];

  Future<void> _curse(BuildContext context) async {
    final charmed = jsonMap(view['spellCasting'])['charmed'] == true;
    var target = '';
    var visible = false, different = false;
    final result = await settlementDialog(
      context,
      title: '往墓之途',
      submit: '施加诅咒并扣次',
      fields: (refresh) => [
        settlementInput('诅咒目标', (value) {
          target = value.trim();
          refresh();
        }),
        settlementCheck('能看见 30 尺内的目标', visible, (value) {
          visible = value;
          refresh();
        }),
        if (charmed)
          settlementCheck('目标不是魅惑来源', different, (value) {
            different = value;
            refresh();
          }),
      ],
      selection: () => target.isNotEmpty && visible && (!charmed || different)
          ? {
              'target': target,
              'visibleWithin30': true,
              'targetNotCharmer': different,
            }
          : null,
    );
    if (context.mounted && result != null)
      await command('path-to-grave', result);
  }

  Future<void> _bindHit(
    BuildContext context,
    Json grave, {
    required bool self,
  }) async {
    var attacker = self ? '${features['name']}' : '';
    final id = self
        ? attack['id']
        : 'table:${DateTime.now().microsecondsSinceEpoch}';
    var firstHit = false;
    final result = await settlementDialog(
      context,
      title: '${grave['target']} · 绑定命中',
      submit: '绑定本次命中',
      fields: (refresh) => [
        if (!self)
          settlementInput('命中盟友', (value) {
            attacker = value.trim();
            refresh();
          }),
        settlementCheck('这是诅咒生效后对该目标的首次攻击命中', firstHit, (value) {
          firstHit = value;
          refresh();
        }),
      ],
      selection: () => firstHit && attacker.isNotEmpty
          ? {
              'graveId': grave['id'],
              'self': self,
              'attacker': attacker,
              'attackId': id,
              'firstAlliedHit': true,
            }
          : null,
    );
    if (context.mounted && result != null) await command('grave-hit', result);
  }

  Future<void> _allyDamage(BuildContext context, Json grave) async {
    final types = {...damageNames}..remove('healing');
    final amounts = <String, String>{'slashing': ''};
    final defenses = <String, String>{};
    final result = await settlementDialog(
      context,
      title: '${grave['target']} · 盟友伤害',
      submit: '结算易伤并结束诅咒',
      fields: (refresh) => [
        note('${grave['attacker']} 的本击伤害。录入暴击与附加骰之后、抗性及易伤之前的各类型合计。'),
        for (final type in amounts.keys) ...[
          selector(
            '伤害类型',
            type,
            {
              for (final entry in types.entries)
                if (entry.key == type || !amounts.containsKey(entry.key))
                  entry.key: entry.value,
            },
            (value) {
              if (value == null || value == type) return;
              amounts[value] = amounts.remove(type)!;
              defenses.remove(type);
              refresh();
            },
          ),
          settlementInput(
            '${types[type]}伤害',
            (value) {
              amounts[type] = value;
              refresh();
            },
            key: ValueKey(type),
            initial: amounts[type]!,
            numeric: true,
            limit: 6,
          ),
          graveDefense(type, defenses[type], (value) {
            defenses[type] = value ?? 'normal';
            refresh();
          }),
          if (amounts.length > 1)
            actionButton('移除${types[type]}伤害', () {
              amounts.remove(type);
              defenses.remove(type);
              refresh();
            }),
        ],
        if (amounts.length < types.length)
          actionButton('添加伤害类型', () {
            amounts[types.keys.firstWhere(
                  (type) => !amounts.containsKey(type),
                )] =
                '';
            refresh();
          }),
      ],
      selection: () {
        final totals = amounts.map(
          (type, value) => MapEntry(type, int.tryParse(value)),
        );
        if (totals.values.any((value) => value == null || value > 100000))
          return null;
        return {
          'graveId': grave['id'],
          'attackId': grave['attackId'],
          'parts': [
            for (final entry in totals.entries)
              {'type': entry.key, 'total': entry.value},
          ],
          'modifiers': graveModifiers(defenses),
        };
      },
    );
    if (context.mounted && result != null)
      await command('grave-external-damage', result);
  }

  List<Widget> _tempest(BuildContext context) {
    final sources = records(features['tempestSources']);
    final receipts = records(view['history']).where(
      (row) => records(row['rows']).any((part) => part['maximized'] == true),
    );
    return [
      note('从武器或法术的伤害结算使用，也可以选择已有的雷鸣／闪电伤害骰组。'),
      if (sources.isNotEmpty)
        actionButton(
          '选择已有伤害骰组',
          channelReady ? () => _maximize(context, sources) : null,
          primary: true,
        ),
      for (final receipt in receipts.take(3))
        note(
          '${ruleName(receipt)} · ${receipt['formula']} · ${receipt['total']}',
          color: arcane,
        ),
    ];
  }

  Future<void> _maximize(BuildContext context, List<Json> sources) async {
    var source = sources.first;
    var level = '', target = '';
    var hit = false, critical = false, notCharmer = false;
    final enabled = <String>{};
    final charmed = jsonMap(view['spellCasting'])['charmed'] == true;
    void reset() {
      level = '${integer(jsonMap(source['spell'])['level'])}';
      enabled
        ..clear()
        ..addAll(
          records(source['parts'])
              .where(
                (part) => part['optional'] == true && part['enabled'] == true,
              )
              .map((part) => '${part['id']}'),
        );
      hit = false;
      critical = false;
    }

    reset();
    final result = await settlementDialog(
      context,
      title: '毁灭狂怒 · 已有骰组',
      submit: '取最大值并扣次',
      fields: (refresh) => [
        selector(
          '伤害来源',
          '${source['id']}',
          {for (final row in sources) '${row['id']}': ruleName(row)},
          (value) {
            source = sources.firstWhere(
              (row) => row['id'] == value,
              orElse: () => source,
            );
            reset();
            refresh();
          },
        ),
        if (integer(jsonMap(source['spell'])['level']) > 0)
          settlementInput(
            '本次施法环级',
            (value) {
              level = value;
              refresh();
            },
            key: ValueKey(source['id']),
            initial: level,
            numeric: true,
            limit: 1,
          ),
        for (final part in records(source['parts']))
          if (part['optional'] == true)
            settlementCheck(
              '${ruleName(part)} · ${damageNames[part['damageType']] ?? ''}',
              enabled.contains(part['id']),
              (value) {
                if (value) {
                  enabled.add('${part['id']}');
                } else {
                  enabled.remove(part['id']);
                }
                refresh();
              },
            )
          else
            note(
              '${ruleName(part)} · ${part['count']}d${part['die']} · ${damageNames[part['damageType']] ?? ''}',
            ),
        if (source['attackBonus'] != null) ...[
          settlementInput('攻击目标', (value) {
            target = value.trim();
            refresh();
          }),
          if (charmed)
            settlementCheck('目标不是魅惑来源', notCharmer, (value) {
              notCharmer = value;
              refresh();
            }),
          settlementCheck('本次攻击已命中', hit, (value) {
            hit = value;
            refresh();
          }),
          settlementCheck('本次命中是重击', critical, (value) {
            critical = value;
            refresh();
          }),
        ],
      ],
      selection: () {
        final min = integer(jsonMap(source['spell'])['level']);
        final ring = int.tryParse(level);
        final attacking = source['attackBonus'] != null;
        if (ring == null ||
            ring < min ||
            ring > 9 ||
            (attacking && (!hit || (charmed && !notCharmer))) ||
            !records(source['parts']).any(
              (part) =>
                  isThunderDamage(part['damageType']) &&
                  integer(part['count']) > 0 &&
                  (part['optional'] != true || enabled.contains(part['id'])),
            ))
          return null;
        return {
          'actionId': source['id'],
          'choice': {'maximize': true},
          'enabled': enabled.toList(),
          'hit': hit,
          'critical': critical,
          if (min > 0) 'slotLevel': ring,
          if (attacking)
            'context': {
              'targetNotCharmer': notCharmer,
              if (target.isNotEmpty)
                'attackTarget': {'target': target, 'creature': true},
            },
        };
      },
    );
    if (context.mounted && result != null)
      await command('destructive-wrath', result);
  }

  List<Widget> _divine() => [
    note('自己回合内一次。使用武器或徒手攻击命中生物后，可在该次伤害中追加 ${features['divineStrikeDice']}d8。'),
    for (final entry in records(features['divineStrikes']))
      note(
        '${entry['name']}领域 · ${jsonList(entry['types']).map((type) => type == 'weapon' ? '武器原伤害类型' : damageNames[type] ?? type).join('／')}',
      ),
    if (features['divineStrikeReady'] != true) note('本回合不可用。'),
  ];
}

Widget graveDefense(
  String type,
  String? value,
  ValueChanged<String?>? changed, {
  DesktopLanguage language = DesktopLanguage.chinese,
}) {
  final l = language.text;
  final name = damageName(type, language);
  return selector<String>(l('${name}防御', '$name defense'), value ?? 'normal', {
    'normal': l('无抗性／已有易伤', 'No resistance or already vulnerable'),
    'resistant': l('抗性', 'Resistance'),
    'immune': l('免疫', 'Immunity'),
  }, changed);
}

List<Json> graveModifiers(Map<String, String> defenses) => [
  for (final entry in defenses.entries)
    if (entry.value != 'normal')
      {
        'type': entry.key,
        'resistant': entry.value == 'resistant',
        'immune': entry.value == 'immune',
      },
];

Future<Json?> clericAttackDamage(
  BuildContext context,
  Json view,
  Json row,
  Json attack, {
  bool weapon = true,
}) async {
  final features = clericFeatures(view);
  final source = row['id'];
  final parts = records(row['parts'])
      .where((part) => part['optional'] != true || part['enabled'] == true)
      .toList();
  final strikes = weapon && features['divineStrikeReady'] == true
      ? records(features['divineStrikes'])
      : const <Json>[];
  final defaultStrike = jsonMap(
    jsonMap(jsonMap(row['preset'])['weaponOptions'])['divineStrike'],
  );
  final options = {
    for (final strike in strikes) '${strike['featureId']}': strike,
  };
  final graves = <String, Json>{
    for (final grave in records(clericDomains(view)['graves']))
      if (grave['target'] == attack['target'] &&
          (grave['status'] == 'active' ||
              grave['status'] == 'hit' &&
                  grave['self'] == true &&
                  grave['attackId'] == attack['id'] &&
                  (grave['attackSourceId'] == null ||
                      grave['attackSourceId'] == source)))
        '${grave['id']}': grave,
  };
  final bound = graves.values
      .where((grave) => grave['status'] == 'hit')
      .firstOrNull;
  final candidateWrath =
      hasWrath(features) &&
      (parts.any(
            (part) =>
                isThunderDamage(part['damageType']) &&
                integer(part['count']) > 0,
          ) ||
          strikes.any((row) => jsonList(row['types']).any(isThunderDamage)));
  if (options.isEmpty && graves.isEmpty && !candidateWrath) return const {};
  var feature = options.containsKey(defaultStrike['featureId'])
      ? '${defaultStrike['featureId']}'
      : '';
  String? strikeType = feature.isNotEmpty
      ? defaultStrike['damageType'] as String?
      : null;
  var graveId = bound?['id'] as String? ?? '';
  var creature = false, firstHit = false, maximize = false;
  final defenses = <String, String>{};
  List<String> strikeTypes() =>
      jsonList(options[feature]?['types']).whereType<String>().toList();
  Set<String> presentTypes() => {
    for (final part in parts)
      if (part['damageType'] case final String type
          when type.isNotEmpty && type != 'healing')
        type,
    if (strikeType case final String type
        when feature.isNotEmpty && type != 'weapon')
      type,
  };
  bool canMaximize() =>
      candidateWrath &&
      (parts.any(
            (part) =>
                isThunderDamage(part['damageType']) &&
                integer(part['count']) > 0,
          ) ||
          (feature.isNotEmpty && isThunderDamage(strikeType)));
  return settlementDialog(
    context,
    title: '${ruleName(row)} · 伤害附加效果',
    submit: '掷本次伤害',
    fields: (refresh) => [
      if (options.isNotEmpty) ...[
        selector(
          '神圣打击 · ${features['divineStrikeDice']}d8',
          feature,
          {
            '': '略过',
            for (final entry in options.entries)
              entry.key: '${entry.value['name']}领域',
          },
          (value) {
            feature = value ?? '';
            final types = strikeTypes();
            strikeType = types.length == 1 ? types.single : null;
            if (!canMaximize()) maximize = false;
            refresh();
          },
        ),
        if (feature.isNotEmpty) ...[
          selector(
            '神圣打击伤害类型',
            strikeType,
            {
              for (final type in strikeTypes())
                type: type == 'weapon' ? '武器原伤害类型' : damageNames[type] ?? type,
            },
            (value) {
              strikeType = value;
              if (!canMaximize()) maximize = false;
              refresh();
            },
          ),
          settlementCheck('本次武器或徒手攻击命中了生物', creature, (value) {
            creature = value;
            refresh();
          }),
        ],
      ],
      if (canMaximize())
        wrathCheck(features, maximize, (value) {
          maximize = value;
          refresh();
        }),
      if (bound != null)
        note('往墓之途 · 本次命中已绑定 ${bound['target']}')
      else if (graves.isNotEmpty)
        selector(
          '往墓之途',
          graveId,
          {
            '': '略过',
            for (final entry in graves.entries)
              entry.key: '${entry.value['target']}',
          },
          (value) {
            graveId = value ?? '';
            firstHit = false;
            refresh();
          },
        ),
      if (graveId.isNotEmpty) ...[
        if (bound == null)
          settlementCheck('这是诅咒后对目标的首次攻击命中', firstHit, (value) {
            firstHit = value;
            refresh();
          }),
        for (final type in presentTypes())
          graveDefense(type, defenses[type], (value) {
            defenses[type] = value ?? 'normal';
            refresh();
          }),
      ],
    ],
    selection: () {
      if ((feature.isNotEmpty && (strikeType == null || !creature)) ||
          (graveId.isNotEmpty && bound == null && !firstHit))
        return null;
      return {
        if (feature.isNotEmpty) ...{
          'divineStrike': {'featureId': feature, 'damageType': strikeType},
          'divineStrikeCreature': true,
        },
        if (maximize || graveId.isNotEmpty)
          'cleric': {
            'maximize': maximize,
            if (graveId.isNotEmpty) ...{
              'graveId': graveId,
              'firstHit': firstHit,
              'attackId': attack['id'],
              'modifiers': graveModifiers(
                Map.fromEntries(
                  defenses.entries.where(
                    (entry) => presentTypes().contains(entry.key),
                  ),
                ),
              ),
            },
          },
      };
    },
  );
}
