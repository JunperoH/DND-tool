import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class StormFlightDraft {
  var timing = 'after', distance = '10', route = '';
  var movementConfirmed = false, immediate = false;

  Json? get choice {
    final feet = double.tryParse(distance);
    return movementConfirmed &&
            route.isNotEmpty &&
            feet != null &&
            feet.isFinite &&
            feet > 0 &&
            feet <= 10
        ? {
            'timing': timing,
            'feet': feet,
            'route': route,
            'movementAvailable': true,
          }
        : null;
  }

  List<Widget> fields(VoidCallback refresh, {bool afterCast = false}) => [
    if (!afterCast)
      selector('飞行时机', timing, const {'before': '紧接施法前', 'after': '紧接施法后'}, (
        value,
      ) {
        timing = value ?? 'after';
        movementConfirmed = false;
        refresh();
      }),
    settlementInput(
      '暴风魔法飞行距离（尺）',
      (value) {
        distance = value;
        movementConfirmed = false;
        refresh();
      },
      initial: distance,
      numeric: true,
      decimal: true,
      limit: 10,
    ),
    settlementInput(
      '飞行起点与终点',
      (value) {
        route = value.trim();
        movementConfirmed = false;
        refresh();
      },
      initial: route,
      limit: 160,
    ),
    settlementCheck('路径可通行，已按顺序确认法术目标与终点', movementConfirmed, (value) {
      movementConfirmed = value;
      refresh();
    }),
    if (afterCast)
      settlementCheck('施法后尚未进行其他行动或移动', immediate, (value) {
        immediate = value;
        refresh();
      }),
    note('消耗附赠动作，飞行至多 10 尺，无借机攻击。飞行结束时按终点情况处理落地。'),
  ];
}

Future<Json?> tempestuousAfterCast(BuildContext context) {
  final flight = StormFlightDraft();
  return settlementDialog(
    context,
    title: '暴风魔法 · 施法后飞行',
    submit: '确认飞行',
    fields: (refresh) => flight.fields(refresh, afterCast: true),
    selection: () {
      final choice = flight.choice;
      if (choice == null || !flight.immediate) return null;
      choice.remove('timing');
      return {...choice, 'immediatelyAfterCasting': true};
    },
  );
}

class _StormTarget {
  var name = '';
  final defenses = <String>{};
  Json get choice => {'name': name, for (final flag in defenses) flag: true};
}

class HeartStormDraft {
  HeartStormDraft(this.baseDamage, this.spellTypes);

  static const storm = {'lightning': '闪电', 'thunder': '雷鸣'};
  int baseDamage;
  final List<String> spellTypes;
  final targets = [_StormTarget()];
  String? trigger;
  var damage = 'lightning', enabled = false, visible = false;

  Set<String> types(String? from, String? to) => spellTypes
      .map((type) => from == type && to != null ? to : type)
      .where(storm.containsKey)
      .toSet();

  String? _trigger(Set<String> types) =>
      types.contains(trigger) ? trigger : types.firstOrNull;

  Json? choice(Set<String> types) {
    final selected = _trigger(types);
    final names = targets.map((row) => row.name.toLowerCase()).toSet();
    return enabled &&
            visible &&
            selected != null &&
            !names.contains('') &&
            names.length == targets.length
        ? {
            'triggerType': selected,
            'damageType': damage,
            'visibleWithin10': true,
            'targets': targets.map((row) => row.choice).toList(),
          }
        : null;
  }

  List<Widget> fields(Set<String> types, VoidCallback refresh) => [
    if (baseDamage > 0 && (types.isNotEmpty || enabled)) ...[
      const PanelTitle(Icons.electric_bolt_outlined, '风暴之心'),
      settlementCheck('本次施法触发风暴之心', enabled, (value) {
        enabled = value;
        visible = false;
        refresh();
      }),
      if (enabled && types.isEmpty) note('当前法术伤害类型无法触发风暴之心。', color: danger),
      if (enabled && types.isNotEmpty) ...[
        selector(
          '本法术的触发伤害类型',
          _trigger(types),
          {for (final type in types) type: storm[type]!},
          (value) {
            trigger = value;
            visible = false;
            refresh();
          },
        ),
        selector('风暴爆发伤害类型', damage, storm, (value) {
          damage = value ?? 'lightning';
          refresh();
        }),
        for (final (index, target) in targets.indexed) ...[
          settlementInput(
            '风暴之心目标 ${index + 1}',
            (value) {
              target.name = value.trim();
              visible = false;
              refresh();
            },
            key: ObjectKey(target),
            initial: target.name,
          ),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final (id, label) in const [
                ('resistant', '抗性'),
                ('immune', '免疫'),
                ('vulnerable', '易伤'),
              ])
                FilterChip(
                  label: Text(label),
                  selected: target.defenses.contains(id),
                  onSelected: (value) {
                    if (value) {
                      target.defenses.add(id);
                    } else {
                      target.defenses.remove(id);
                    }
                    refresh();
                  },
                ),
              if (targets.length > 1)
                actionButton('移除此目标', () {
                  targets.remove(target);
                  visible = false;
                  refresh();
                }),
            ],
          ),
        ],
        if (targets.length < 20)
          Align(
            alignment: Alignment.centerLeft,
            child: actionButton('添加风暴之心目标', () {
              targets.add(_StormTarget());
              visible = false;
              refresh();
            }),
          ),
        settlementCheck('施法开始时，这些生物都在 10 尺内且可见', visible, (value) {
          visible = value;
          refresh();
        }),
        note('每个选中目标的基础伤害为 $baseDamage 点，无需豁免。爆发结果随本次施法记录。'),
      ],
    ],
  ];
}

class PsionicComponentsDraft {
  PsionicComponentsDraft(this.requirement, this.inventory);

  final String? requirement;
  List<Json> inventory;
  final quantities = <String, int>{};
  var confirmed = false;

  Json? get choice =>
      requirement != null &&
          confirmed &&
          quantities.isNotEmpty &&
          quantities.length <= 8 &&
          quantities.values.every((value) => value <= 1000000) &&
          quantities.entries.every(
            (used) => inventory.any(
              (item) =>
                  item['itemKey'] == used.key &&
                  used.value <= integer(item['quantity']),
            ),
          )
      ? {
          'requirementsConfirmed': true,
          'items': [
            for (final entry in quantities.entries)
              {'itemKey': entry.key, 'quantity': entry.value},
          ],
        }
      : null;

  List<Widget> fields(VoidCallback refresh) => [
    const PanelTitle(Icons.psychology_outlined, '灵能术法'),
    note('免除言语、姿势和非消耗材料。专注和施法时间照常结算。'),
    if (requirement case final String material) ...[
      note(material, color: brass),
      if (inventory.isEmpty) note('当前没有可用的库存材料。', color: danger),
      for (final item in inventory)
        settlementInput(
          '${ruleName(item)}（库存 ${item['quantity']}）',
          (value) {
            final id = '${item['itemKey']}';
            final quantity = int.tryParse(value) ?? 0;
            if (quantity > 0) {
              quantities[id] = quantity;
            } else {
              quantities.remove(id);
            }
            confirmed = false;
            refresh();
          },
          initial: '${quantities[item['itemKey']] ?? ''}',
          numeric: true,
          limit: 7,
        ),
      settlementCheck('所选数量满足消耗材料与价值要求，确认立即消耗', confirmed, (value) {
        confirmed = value;
        refresh();
      }),
    ],
  ];
}
