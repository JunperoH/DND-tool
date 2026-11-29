import 'package:flutter/material.dart';

import 'character.dart';
import 'native_dancing_item.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _creationAbilities = {
  'performance-of-creation': '造物表演',
  'animating-performance': '活化表演',
};
const creationSizes = {
  'tiny': '微型',
  'small': '小型',
  'medium': '中型',
  'large': '大型',
  'huge': '巨型',
};

class _CreatedItemDraft {
  String name = '', size = 'small', value = '';
}

class NativeBardCreation extends StatelessWidget {
  const NativeBardCreation({
    super.key,
    this.ability,
    required this.character,
    required this.view,
    required this.command,
    required this.busy,
  });
  static bool supports(Object? id) => _creationAbilities.containsKey(id);
  static Json readState(Json view) =>
      jsonMap(jsonMap(jsonMap(view['classActions'])['bard'])['creation']);
  static bool hasEffects(Json view) {
    final state = readState(view);
    return jsonMap(state['dancing']).isNotEmpty ||
        const [
          'items',
          'bursts',
          'dance',
        ].any((key) => records(state[key]).isNotEmpty);
  }

  final String? ability;
  final Json character, view;
  final SettleSpell command;
  final bool busy;
  Json get combat => jsonMap(view['classActions']);
  Json get college => jsonMap(combat['bardColleges']);
  Json get state => readState(view);
  Json get limits => jsonMap(college['creationLimits']);
  bool get animate => ability == 'animating-performance';
  List<Json> get items => records(state['items']);
  int get free {
    final pool = jsonMap(
      jsonMap(character['feature_resources_json'])['rule:bard:$ability'],
    );
    return integer(pool['max']) - integer(pool['used']);
  }

  List<Json> get slots => records(view['resources'])
      .where(
        (slot) =>
            integer(slot['level']) >= (animate ? 3 : 2) &&
            integer(slot['remaining']) > 0,
      )
      .toList();

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      PanelTitle(
        Icons.auto_awesome_outlined,
        _creationAbilities[ability] ?? '造物与舞空物品',
        color: arcane,
      ),
      if (ability == null)
        ..._effects(context)
      else ...[
        if (animate)
          note('以动作活化大型或更小的非魔法物品 1 小时。再次活化时，原来的舞空物品恢复无生命状态。')
        else
          note(
            '最多维持 ${limits['count']} 件物品，最大${creationSizes[limits['size']] ?? ''}。${limits['value'] == null ? '无价值上限' : '每件至多 ${limits['value']} 金币'}，持续 ${integer(limits['seconds']) ~/ 3600} 小时。',
          ),
        note('免费剩余 $free 次 · ${animate ? '3' : '2'} 环及以上法术位也可使用。'),
        actionButton(
          animate ? '选择要活化的物品' : '选择要创造的物品',
          !busy &&
                  combat['cannotAct'] != true &&
                  combat['ownTurn'] == true &&
                  (free > 0 || slots.isNotEmpty)
              ? () => _start(context)
              : null,
          primary: true,
        ),
      ],
    ],
  );

  Future<void> _start(BuildContext context) async {
    final maxCount = animate ? 1 : integer(limits['count'], 1).clamp(1, 20);
    final maxSize = animate ? 'large' : '${limits['size'] ?? 'medium'}';
    final cap = limits['value'] as num?;
    final sizeOrder = creationSizes.keys.toList();
    final allowedSizes = Map.fromEntries(
      creationSizes.entries.take(sizeOrder.indexOf(maxSize) + 1),
    );
    final drafts = [_CreatedItemDraft()];
    final replaced = <String>{};
    final availableSlots = slots;
    var payment = free > 0 ? 'free' : '${availableSlots.first['id']}';
    var from = '', confirmed = false;
    final eligibleItems = {
      for (final item in items)
        if (allowedSizes.containsKey(item['size'])) '${item['id']}': item,
    };
    List<Json> retained() => maxCount == 1
        ? []
        : items.where((item) => !replaced.contains(item['id'])).toList();
    String? issue() {
      if (animate) return null;
      final kept = retained();
      if (kept.length + drafts.length > maxCount)
        return '选择要替换的已有物品，或减少本次物品数量。';
      if ([
            ...kept.map((item) => item['size']),
            ...drafts.map((item) => item.size),
          ].where((size) => sizeOrder.indexOf('$size') > 1).length >
          1) {
        return '同时维持的物品中最多一件大于小型。';
      }
      return null;
    }

    final result = await settlementDialog(
      context,
      title: animate ? '活化表演 · 选择物品' : '造物表演 · 登记物品',
      submit: animate ? '活化物品' : '创造物品',
      fields: (refresh) => [
        if (animate) ...[
          selector(
            '物品来源',
            from,
            {
              '': '场上的非魔法物品',
              for (final entry in eligibleItems.entries)
                entry.key:
                    '${entry.value['name']} · ${creationSizes[entry.value['size']]}',
            },
            (value) {
              from = value ?? '';
              confirmed = false;
              refresh();
            },
          ),
          if (jsonMap(state['dancing']).isNotEmpty)
            note('现有舞空物品会恢复无生命状态。', color: brass),
        ],
        if (from.isEmpty)
          for (final draft in drafts)
            V4Panel(
              key: ObjectKey(draft),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  settlementInput(
                    animate ? '物品名称' : '物品 ${drafts.indexOf(draft) + 1} 名称',
                    (value) {
                      draft.name = value.trim();
                      confirmed = false;
                      refresh();
                    },
                    initial: draft.name,
                  ),
                  selector('体型', draft.size, allowedSizes, (value) {
                    draft.size = value ?? 'small';
                    confirmed = false;
                    refresh();
                  }),
                  if (!animate)
                    settlementInput(
                      '价值（金币）',
                      (value) {
                        draft.value = value.trim();
                        refresh();
                      },
                      initial: draft.value,
                      numeric: true,
                      decimal: true,
                      limit: 18,
                    ),
                  if (drafts.length > 1)
                    actionButton('移除这件物品', () {
                      drafts.remove(draft);
                      confirmed = false;
                      refresh();
                    }),
                ],
              ),
            ),
        if (!animate && drafts.length < maxCount)
          actionButton('再加一件物品', () {
            drafts.add(_CreatedItemDraft());
            confirmed = false;
            refresh();
          }),
        if (!animate && maxCount == 1 && items.isNotEmpty)
          note(
            '本次创造会替换 ${items.map((item) => item['name']).join('、')}。',
            color: brass,
          ),
        if (!animate && maxCount > 1)
          for (final item in items)
            settlementCheck(
              '替换 ${item['name']} · ${creationSizes[item['size']]}',
              replaced.contains(item['id']),
              (value) {
                if (value) {
                  replaced.add('${item['id']}');
                } else {
                  replaced.remove(item['id']);
                }
                refresh();
              },
            ),
        if (issue() case final String message) note(message, color: danger),
        selector(
          '本次费用',
          payment,
          {
            if (free > 0) 'free': '长休恢复的免费次数',
            for (final slot in availableSlots)
              '${slot['id']}':
                  '${slot['label']} · ${slot['level']} 环 · ${slot['availability']}',
          },
          (value) {
            if (value != null) payment = value;
            refresh();
          },
        ),
        settlementCheck(
          animate
              ? '大型或更小的非魔法物品在 30 尺内可见，且无人穿戴或携带'
              : '非魔法物品出现在 10 尺内的空位，由表面或液体承托',
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      selection: () {
        if (!confirmed || issue() != null) return null;
        final slot = availableSlots
            .where((slot) => slot['id'] == payment)
            .firstOrNull;
        final cost = {
          'pool': payment == 'free'
              ? 'free'
              : slot?['pact'] == true
              ? 'pact'
              : slot?['created'] == true
              ? 'created'
              : 'regular',
          if (slot != null && slot['pact'] != true) 'level': slot['level'],
        };
        if (animate) {
          final item = eligibleItems[from];
          final name = item?['name'] ?? drafts.single.name;
          return name == ''
              ? null
              : {
                  'name': name,
                  'size': item?['size'] ?? drafts.single.size,
                  if (item != null) 'sourceItemId': item['id'],
                  'eligibleItemWithin30': true,
                  'payment': cost,
                };
        }
        final values = drafts.map((item) => num.tryParse(item.value)).toList();
        if (drafts.any((item) => item.name.isEmpty) ||
            values.any(
              (value) =>
                  value == null ||
                  !value.isFinite ||
                  value < 0 ||
                  cap != null && value > cap,
            ))
          return null;
        return {
          'items': [
            for (final (index, item) in drafts.indexed)
              {'name': item.name, 'size': item.size, 'value': values[index]},
          ],
          'removeIds': replaced.toList(),
          'supportedSpaceWithin10': true,
          'payment': cost,
        };
      },
    );
    if (context.mounted && result != null) await command(ability!, result);
  }

  List<Widget> _effects(BuildContext context) {
    final dancing = jsonMap(state['dancing']);
    return [
      for (final item in items)
        _card('${item['name']} · ${creationSizes[item['size']]}', [
          note('${item['value']} 金币 · 剩余 ${item['secondsLeft']} 秒'),
          actionButton(
            '结束 ${item['name']}',
            busy ? null : () => _finishItem(context, item),
          ),
        ]),
      if (dancing.isNotEmpty)
        NativeDancingItem(
          view: view,
          character: character,
          item: dancing,
          dance: records(state['dance']),
          command: command,
          busy: busy,
        )
      else
        for (final entry in records(state['dance']))
          note(
            '${entry['target']} · 步行 ${signed(integer(entry['delta']))} 尺 · 至本回合结束',
          ),
      for (final burst in records(state['bursts']))
        _card('潜能微尘 · ${burst['source']}', [
          note(
            '体质 DC ${burst['dc']} · 豁免失败 ${burst['damage']} 雷鸣伤害，成功 0 伤害。攻击结果单独结算。',
          ),
          for (final target in records(burst['targets'])) ...[
            note(
              '${target['name']} · ${target['save'] == 'pending' ? '待豁免' : '${target['save'] == 'failed' ? burst['damage'] : 0} 雷鸣伤害'}',
            ),
            if (target['save'] == 'pending')
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final entry in const {
                    'passed': '豁免成功',
                    'failed': '豁免失败',
                  }.entries)
                    actionButton(
                      entry.value,
                      busy
                          ? null
                          : () => command('mote-thunder-save', {
                              'burstId': burst['id'],
                              'target': target['name'],
                              'result': entry.key,
                            }),
                    ),
                ],
              ),
          ],
          actionButton(
            '确认雷鸣伤害已落实',
            busy
                ? null
                : () async {
                    final unresolved = records(
                      burst['targets'],
                    ).any((target) => target['save'] == 'pending');
                    if (unresolved &&
                        !await confirm(
                          context,
                          '结束潜能微尘',
                          '还有待登记的豁免。确认剩余豁免和伤害已经在桌上处理。',
                        ))
                      return;
                    if (context.mounted)
                      await command('end-mote-thunder', {
                        'burstId': burst['id'],
                      });
                  },
          ),
        ]),
      actionButton(
        '经过 1 分钟 · 推进造物计时',
        busy ? null : () => command('bard-social-time', {'minutes': 1}),
      ),
    ];
  }

  Future<void> _finishItem(BuildContext context, Json item) async {
    var reason = 'consumed';
    final data = await settlementDialog(
      context,
      title: '结束 ${item['name']}',
      submit: '结束物品',
      fields: (refresh) => [
        if (jsonMap(state['dancing'])['sourceItemId'] == item['id'])
          note('这件物品的活化也将结束。', color: brass),
        selector(
          '结束原因',
          reason,
          const {'consumed': '已消耗', 'destroyed': '已摧毁', 'table': '桌上已结束'},
          (value) {
            reason = value ?? 'consumed';
            refresh();
          },
        ),
      ],
      selection: () => {'itemId': item['id'], 'reason': reason},
    );
    if (context.mounted && data != null)
      await command('end-created-item', data);
  }
}

Widget _card(String title, List<Widget> children) => Padding(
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
