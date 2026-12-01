import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'native_wild_surge_choices.dart';
import 'theme.dart';

const _timedEffects = {
  'regeneration': '自身回合开始时恢复 5 点生命',
  'resistance': '全伤害抗性',
  'shield': 'AC +2，免疫魔法飞弹',
  'recurring': '自身回合开始时再次浪涌，忽略 01–02',
  'invisibility': '隐形且不可被听见，攻击或施法时结束',
  'growth': '体型增大一级',
  'nextDamage': '下一次伤害法术取最大值',
  'nextSave': '下次法术的目标豁免具有劣势',
  'eye': '额头眼睛提供基于视觉的察觉优势',
  'bonusCasting': '动作施法时间改为附赠动作',
  'mute': '无法说话',
  'seeInvisible': '可见视线内的隐形生物',
  'alcohol': '免疫醉酒',
};

class NativeWildSurgeScene extends StatelessWidget {
  const NativeWildSurgeScene({
    super.key,
    required this.surge,
    required this.ownTurn,
    required this.busy,
    required this.command,
  });

  final Json surge;
  final bool ownTurn, busy;
  final SettleSpell command;
  bool get canRecordExternalTurn =>
      !busy && (surge['manual'] == true || !ownTurn);

  @override
  Widget build(BuildContext context) {
    final timed = _timedEffects.entries.where(
      (entry) => integer(jsonMap(surge[entry.key])['seconds']) > 0,
    );
    final teleport = jsonMap(surge['teleport']);
    final fire = jsonMap(surge['fireTouch']);
    final visual = jsonMap(surge['appearance']);
    final creatures = records(
      surge['creatures'],
    ).where((row) => row['departure'] == null);
    final journeys = records(
      surge['astral'],
    ).where((row) => row['returned'] == null);
    final activeAreas = records(
      surge['areas'],
    ).where((row) => integer(row['seconds']) > 0 && row['ending'] == null);
    final lights = records(surge['glows']).where(
      (row) =>
          integer(row['seconds']) > 0 ||
          records(row['targets']).any(
            (target) => target['blind'] == true || target['synced'] != true,
          ),
    );
    final timer =
        timed.isNotEmpty ||
        [
          fire,
          teleport,
          jsonMap(visual['hair']),
          ...creatures,
          ...activeAreas,
          ...lights,
          for (final key in [
            'poison',
            'piercing',
            'veils',
            'aerial',
            'flights',
            'mirrors',
          ])
            ...records(surge[key]),
          ...records(jsonMap(surge['reincarnation'])['windows']),
          ...jsonMap(surge['manifestations']).values.map(jsonMap),
        ].any((row) => integer(row['seconds']) > 0);
    final planar = jsonMap(surge['planarPosition']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (planar.isNotEmpty)
          note(
            '当前位面 · ${planar['plane']}${planar['location'] == null ? '' : ' · ${planar['location']}'}',
          ),
        if (jsonMap(surge['plant'])['active'] == true)
          note('盆栽形态 · 无法行动，承受所有伤害时易伤。'),
        for (final entry in timed)
          note('${entry.value} · 剩余 ${jsonMap(surge[entry.key])['seconds']} 秒'),
        if (integer(teleport['seconds']) > 0) ...[
          note('浪涌附赠动作传送 · 至多 20 尺 · 剩余 ${teleport['seconds']} 秒'),
          actionButton(
            '附赠动作传送',
            busy || surge['canTeleport'] != true
                ? null
                : () => _teleport(context, teleport, planar),
          ),
          if (surge['canTeleport'] == false) note('需要处于自己的回合、可以行动且附赠动作可用。'),
        ],
        if (integer(fire['seconds']) > 0) ...[
          note('触碰可燃物会点燃它 · 剩余 ${fire['seconds']} 秒'),
          actionButton('记录触碰点燃', busy ? null : () => _ignite(context, fire)),
        ],
        for (final (key, label, action, reason) in [
          ('beard', '羽毛胡须', '打喷嚏散去羽毛', 'sneezed'),
          ('blue', '蓝色皮肤', '解除诅咒恢复肤色', 'remove-curse'),
          ('hair', '头发脱落', '确认头发已经长回', 'regrown'),
        ])
          if (jsonMap(visual[key]) case final Json effect
              when effect['active'] == true)
            Row(
              children: [
                Expanded(
                  child: note(
                    '$label${effect['seconds'] == null ? '' : ' · 剩余 ${effect['seconds']} 秒'}',
                  ),
                ),
                actionButton(
                  action,
                  busy
                      ? null
                      : () => _confirmed(
                          context,
                          action,
                          '确认该外观变化已在场景中结束。',
                          'wild-surge-appearance-end',
                          {
                            'kind': key,
                            'reason': reason,
                            'sourceId': effect['sourceId'],
                            'resolvedAtTable': true,
                          },
                        ),
                ),
              ],
            ),
        for (final row in creatures) ...[
          note(
            '${row['creature']} · ${row['location']} · 由主持人控制 · 剩余 ${row['seconds']} 秒',
          ),
          if (integer(row['seconds']) == 0)
            actionButton(
              '登记 ${row['creature']} 消失',
              busy
                  ? null
                  : () => _confirmed(
                      context,
                      '浪涌生物消失',
                      '确认已从场景中移除 ${row['creature']}。',
                      'wild-surge-creature-departed',
                      {'id': row['id'], 'removedFromScene': true},
                    ),
            ),
        ],
        for (final row in journeys) ...[
          note(
            '星界旅程 · 原位置 ${row['plane']} / ${row['location']} · 还需 ${row['ownEnds']} 次自身回合结束',
          ),
          if (integer(row['ownEnds']) == 0)
            actionButton(
              '登记返回原位面',
              busy ? null : () => _returnFromAstral(context, row),
            ),
        ],
        for (final row in activeAreas)
          if (jsonMap(row['cast']) case final cast) ...[
            note(
              '${cast['name']} · ${row['location']} · 剩余 ${row['seconds']} 秒',
            ),
            actionButton(
              '结束 ${cast['name']} 区域',
              busy ? null : () => _endArea(context, cast),
            ),
          ],
        for (final row in lights) _glow(context, row),
        if (timer ||
            integer(jsonMap(surge['polymorph'])['remainingSeconds']) > 0)
          actionButton('推进浪涌持续时间', busy ? null : () => _time(context)),
      ],
    );
  }

  Future<void> _teleport(BuildContext context, Json effect, Json planar) async {
    final choice = await surgeTeleport(context, planar, 20);
    if (choice != null && context.mounted)
      await command('wild-surge-teleport', {
        ...choice,
        'sourceId': effect['sourceId'],
        'destinationConfirmed': true,
      });
  }

  Future<void> _ignite(BuildContext context, Json effect) async {
    String name = '', holder = 'unattended';
    bool confirmed = false;
    final choice = await settlementDialog(
      context,
      title: '浪涌触碰点燃',
      submit: '登记点燃',
      fields: (refresh) => [
        settlementInput('可燃物名称', (value) {
          name = value.trim();
          confirmed = false;
          refresh();
        }, limit: 160),
        selector(
          '物品归属',
          holder,
          const {'unattended': '无人穿戴或携带', 'self': '本人穿戴或携带'},
          (value) {
            holder = value ?? 'unattended';
            confirmed = false;
            refresh();
          },
        ),
        settlementCheck('该物品可燃，本回合已实际触碰', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () => confirmed && name.isNotEmpty
          ? {
              'sourceId': effect['sourceId'],
              'object': name,
              'holder': holder,
              'flammable': true,
              'touchedNow': true,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('wild-surge-ignite', choice);
  }

  Future<void> _returnFromAstral(BuildContext context, Json row) async {
    final origin = '${row['location']}';
    String alternate = '';
    bool occupied = false, confirmed = false;
    final choice = await settlementDialog(
      context,
      title: '从星界返回 · ${row['plane']}',
      submit: '登记返回',
      fields: (refresh) => [
        note('原位置 · $origin'),
        settlementCheck('原位置被占据', occupied, (value) {
          occupied = value;
          confirmed = false;
          refresh();
        }),
        if (occupied)
          settlementInput(
            '最近未被占据的落点',
            (value) {
              alternate = value.trim();
              confirmed = false;
              refresh();
            },
            initial: alternate,
            limit: 160,
          ),
        settlementCheck('角色已在场景中返回到指定落点', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () =>
          confirmed &&
              (!occupied || (alternate.isNotEmpty && alternate != origin))
          ? {
              'id': row['id'],
              'location': occupied ? alternate : origin,
              'originalOccupied': occupied,
              'nearestUnoccupied': true,
              'returnedInScene': true,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('wild-surge-astral-return', choice);
  }

  Future<void> _endArea(BuildContext context, Json cast) async {
    String reason = 'dispelled', basis = '';
    double? wind;
    bool confirmed = false;
    final choice = await settlementDialog(
      context,
      title: '结束 ${cast['name']} 区域',
      submit: '登记结束',
      fields: (refresh) => [
        selector(
          '区域结束原因',
          reason,
          {
            'dispelled': '被解除',
            if (cast['spellId'] == 'fog-cloud') 'wind': '被风吹散',
            'other': '桌上规则裁定',
          },
          (value) {
            reason = value ?? 'dispelled';
            confirmed = false;
            refresh();
          },
        ),
        if (reason == 'wind')
          settlementInput('风速（英里/小时，至少 10）', (value) {
            wind = double.tryParse(value.trim());
            confirmed = false;
            refresh();
          }, limit: 8),
        settlementInput('结束依据', (value) {
          basis = value.trim();
          confirmed = false;
          refresh();
        }, limit: 300),
        settlementCheck('已在场景中移除区域效果', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () =>
          confirmed &&
              basis.isNotEmpty &&
              (reason != 'wind' ||
                  (wind != null && wind!.isFinite && wind! >= 10))
          ? {
              'castId': cast['id'],
              'reason': reason,
              'note': basis,
              'resolvedAtTable': true,
              if (reason == 'wind') 'windMph': wind,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('wild-surge-area-ended', choice);
  }

  Widget _glow(BuildContext context, Json row) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      const PanelTitle(Icons.light_mode_outlined, '浪涌明亮光照', color: arcane),
      note('剩余 ${row['seconds']} 秒 · 目标须在 5 尺内结束自己的回合才触发目盲。'),
      for (final target in records(row['targets'])) ...[
        note(
          '${target['name']} · ${target['blind'] == true
              ? '目盲'
              : target['immune'] == true
              ? '免疫目盲'
              : '目盲已结束'}',
        ),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (target['blind'] == true || integer(row['seconds']) > 0)
              actionButton(
                '记录该目标回合结束',
                canRecordExternalTurn
                    ? () => _glowTurn(context, row, target)
                    : null,
              ),
            if (target['synced'] != true)
              actionButton(
                '同步目盲状态',
                busy
                    ? null
                    : () => _confirmed(
                        context,
                        '同步目盲状态',
                        '确认 ${target['name']} 的角色卡已更新当前目盲状态。',
                        'wild-surge-glow-sync',
                        {
                          'id': row['id'],
                          'name': target['name'],
                          'currentStateOnTarget': true,
                        },
                      ),
              ),
          ],
        ),
      ],
      if (integer(row['seconds']) > 0)
        actionButton(
          '记录其他生物回合结束',
          canRecordExternalTurn ? () => _glowTurn(context, row, {}) : null,
        ),
      if (surge['manual'] != true && ownTurn) note('请先结束自己的回合。'),
    ],
  );

  Future<void> _glowTurn(BuildContext context, Json row, Json target) async {
    String name = '${target['name'] ?? ''}';
    double? distance = 5;
    bool immune = target['immune'] == true, confirmed = false;
    final manual = surge['manual'] == true;
    final known = records(row['targets']);
    String targetName() => tableTargetName(
      name,
      context.language,
      number: 1,
      existing: [
        '${surge['casterName']}',
        ...known.map((row) => '${row['name']}'),
      ],
    );
    final choice = await settlementDialog(
      context,
      title: '核对目标回合结束时的光照',
      submit: '应用该回合的目盲状态',
      fields: (refresh) => [
        settlementInput(
          '目标名称（选填）',
          (value) {
            name = value.trim();
            confirmed = false;
            refresh();
          },
          initial: name,
          limit: 160,
        ),
        settlementInput(
          '结束回合时的距离（尺）',
          (value) {
            distance = double.tryParse(value.trim());
            confirmed = false;
            refresh();
          },
          initial: '5',
          limit: 8,
        ),
        settlementCheck('目标免疫目盲', immune, (value) {
          immune = value;
          confirmed = false;
          refresh();
        }),
        if (manual)
          note('${targetName()} · 第 ${_nextLightTurn(targetName())} 次回合结束记录'),
        settlementCheck('该生物已结束自己的回合，位置和免疫已核对', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () {
        final feet = distance;
        final label = targetName();
        final existing = known.any(
          (target) => '${target['name']}'.toLowerCase() == label.toLowerCase(),
        );
        return confirmed &&
                label.toLowerCase() != '${surge['casterName']}'.toLowerCase() &&
                feet != null &&
                feet.isFinite &&
                feet >= 0 &&
                feet <= 100000 &&
                (existing || (integer(row['seconds']) > 0 && feet <= 5))
            ? {
                'id': row['id'],
                'name': label,
                'feet': feet,
                'immune': immune,
                'targetTurnEnded': true,
                if (manual) 'targetTurn': _nextLightTurn(label),
              }
            : null;
      },
    );
    if (choice != null && context.mounted)
      await command('wild-surge-glow-turn', choice);
  }

  int _nextLightTurn(String name) {
    final key = name.toLowerCase();
    var latest = 0;
    for (final light in records(surge['glows'])) {
      for (final target in records(light['targets'])) {
        final turn = integer(target['lastTurn']);
        if ('${target['name']}'.toLowerCase() == key && turn > latest)
          latest = turn;
      }
    }
    return latest + 1;
  }

  Future<void> _time(BuildContext context) async {
    int? seconds = 6;
    bool confirmed = false;
    final choice = await settlementDialog(
      context,
      title: '推进浪涌持续时间',
      submit: '推进游戏时间',
      fields: (refresh) => [
        note('同时减少所有正在计时的浪涌效果的剩余时间。'),
        settlementInput(
          '场景中经过的秒数',
          (value) {
            seconds = int.tryParse(value);
            confirmed = false;
            refresh();
          },
          initial: '6',
          numeric: true,
          limit: 7,
        ),
        settlementCheck('确认场景中已经经过这段时间', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () =>
          confirmed && seconds != null && seconds! > 0 && seconds! <= 2592000
          ? {'seconds': seconds, 'elapsedInGame': true}
          : null,
    );
    if (choice != null && context.mounted)
      await command('wild-surge-time', choice);
  }

  Future<void> _confirmed(
    BuildContext context,
    String title,
    String detail,
    String action,
    Json payload,
  ) async {
    if (await confirm(context, title, detail, action: '确认') &&
        context.mounted) {
      await command(action, payload);
    }
  }
}
