import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'rules_client.dart';
import 'theme.dart';

const _presetAbilities = {'none': '无属性调整', ...abilities};
const _categories = {
  'action': '动作',
  'bonus': '附赠动作',
  'reaction': '反应',
  'other': '其他',
};

Json _newDamagePart() => {
  'id': requestId(),
  'name': '伤害',
  'count': 1,
  'die': 6,
  'bonus': 0,
  'ability': 'none',
  'damageType': 'force',
  'optional': false,
  'enabled': true,
  'critical': true,
  'condition': '',
};

Future<Json?> editCombatPreset(
  BuildContext context, {
  Json? action,
  Json? existing,
}) {
  final custom = existing != null
      ? existing['sourceType'] == 'custom'
      : action == null;
  final id = existing?['id'] ?? requestId();
  var name = '${existing?['name'] ?? (action == null ? '' : ruleName(action))}';
  var category = '${existing?['category'] ?? action?['category'] ?? 'action'}';
  var attack = existing?['attack'] == true,
      proficient = existing?['attackProficiency'] == true;
  var attribute = '${existing?['attackAbility'] ?? 'none'}';
  var bonus = '${existing?['attackBonus'] ?? 0}';
  final parts = existing == null
      ? <Json>[if (custom) _newDamagePart()]
      : records(existing['parts']).map((part) => {...part}).toList();
  final native = records(
    action?['parts'],
  ).where((part) => part['optional'] == true).toList();
  final enabled = <Object?>{
    ...jsonList(existing?['enabledParts']),
    if (existing == null)
      for (final part in native)
        if (part['enabled'] == true) part['id'],
  };

  return settlementDialog(
    context,
    title: '行动预设',
    submit: '保存预设',
    fields: (refresh) => [
      if (!custom && action != null) note('来源 · ${ruleName(action)}'),
      settlementInput(
        '预设名称',
        (value) {
          name = value.trim();
          refresh();
        },
        initial: name,
        limit: 120,
      ),
      if (custom) ...[
        selector('动作类别', category, _categories, (value) {
          category = value ?? 'action';
          refresh();
        }),
        settlementCheck('需要先掷攻击检定', attack, (value) {
          attack = value;
          refresh();
        }),
        if (attack) ...[
          selector('攻击属性', attribute, _presetAbilities, (value) {
            attribute = value ?? 'none';
            refresh();
          }),
          settlementCheck('加入熟练加值', proficient, (value) {
            proficient = value;
            refresh();
          }),
          settlementInput(
            '额外攻击调整',
            (value) {
              bonus = value;
              refresh();
            },
            initial: bonus,
            numeric: true,
            signed: true,
            limit: 5,
          ),
        ],
      ],
      for (final part in native)
        settlementCheck(ruleName(part), enabled.contains(part['id']), (value) {
          if (value) {
            enabled.add(part['id']);
          } else {
            enabled.remove(part['id']);
          }
          refresh();
        }),
      for (final (index, part) in parts.indexed)
        ExpansionTile(
          key: ValueKey(part['id']),
          title: Text('${index + 1} · ${ruleName(part)}'),
          initiallyExpanded: parts.length == 1,
          children: [
            settlementInput(
              '效果名称',
              (value) {
                part['name'] = value.trim();
                refresh();
              },
              initial: '${part['name']}',
              limit: 120,
            ),
            selector('伤害或治疗类型', '${part['damageType']}', damageNames, (value) {
              part['damageType'] = value ?? 'force';
              refresh();
            }),
            Row(
              children: [
                for (final field in const {
                  'count': '骰数',
                  'die': '骰面',
                  'bonus': '固定调整',
                }.entries)
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: settlementInput(
                        field.value,
                        (value) {
                          part[field.key] = int.tryParse(value);
                          refresh();
                        },
                        initial: '${part[field.key] ?? ''}',
                        numeric: true,
                        signed: field.key == 'bonus',
                        limit: 5,
                      ),
                    ),
                  ),
              ],
            ),
            selector('再加上属性调整', '${part['ability']}', _presetAbilities, (
              value,
            ) {
              part['ability'] = value ?? 'none';
              refresh();
            }),
            settlementCheck('重击时增加骰数', part['critical'] == true, (value) {
              part['critical'] = value;
              refresh();
            }),
            settlementCheck('只有满足条件时才掷这组骰', part['optional'] == true, (value) {
              part['optional'] = value;
              refresh();
            }),
            if (part['optional'] == true) ...[
              settlementInput(
                '触发条件',
                (value) {
                  part['condition'] = value.trim();
                  refresh();
                },
                initial: '${part['condition']}',
                limit: 300,
              ),
              settlementCheck('默认勾选此项', part['enabled'] == true, (value) {
                part['enabled'] = value;
                refresh();
              }),
            ],
            Align(
              alignment: Alignment.centerLeft,
              child: actionButton('移除此组骰', () {
                parts.remove(part);
                refresh();
              }),
            ),
          ],
        ),
      if (parts.length < 12)
        Align(
          alignment: Alignment.centerLeft,
          child: actionButton('添加伤害或治疗骰', () {
            parts.add(_newDamagePart());
            refresh();
          }),
        ),
      if (custom && parts.isEmpty && !attack)
        note('至少添加一组效果，或启用攻击投掷。', color: danger),
    ],
    selection: () {
      final adjustment = int.tryParse(bonus);
      if (name.isEmpty ||
          adjustment == null ||
          adjustment.abs() > 1000 ||
          custom && !attack && parts.isEmpty ||
          parts.any((part) {
            final count = integer(part['count'], -1),
                side = integer(part['die']),
                bonus = integer(part['bonus'], 1001);
            return part['name'] == '' ||
                count < 0 ||
                count > 50 ||
                side < 2 ||
                side > 100 ||
                bonus.abs() > 1000;
          }))
        return null;
      return {
        ...?existing,
        'id': id,
        'name': name,
        'sourceType':
            existing?['sourceType'] ?? action?['sourceType'] ?? 'custom',
        'sourceId': existing?['sourceId'] ?? action?['sourceId'] ?? '',
        'category': category,
        'attack': attack,
        'attackAbility': attribute,
        'attackProficiency': proficient,
        'attackBonus': adjustment,
        'enabledParts': enabled.toList(),
        'parts': parts,
      };
    },
  );
}
