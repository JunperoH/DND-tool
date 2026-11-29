import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class SpellDamageDefenseDraft {
  SpellDamageDefenseDraft(
    this.options, {
    this.damageLabel = '力场',
    this.requireSource = true,
  });

  Json options;
  final String damageLabel;
  final bool requireSource;
  final modifiers = <String>{};
  String externalSource = '';
  int bastionDice = 0;
  bool tryGrave = false;
  String graveMode = 'normal', bonus = '0', bonusSource = '';

  bool get valid {
    final adjustment = int.tryParse(bonus.trim());
    return (!requireSource || modifiers.isEmpty || externalSource.isNotEmpty) &&
        (!tryGrave ||
            (adjustment != null &&
                adjustment.abs() <= 100 &&
                (adjustment == 0 || bonusSource.isNotEmpty)));
  }

  Json? get defense {
    final adjustment = int.tryParse(bonus.trim()) ?? 0;
    if (modifiers.isEmpty && bastionDice == 0 && !tryGrave) return null;
    return {
      if (modifiers.isNotEmpty && requireSource)
        'external': {
          'source': externalSource,
          'confirmed': true,
          for (final flag in modifiers) flag: true,
        },
      if (!requireSource)
        for (final flag in modifiers) flag: true,
      if (bastionDice > 0)
        'bastion': {
          'wardId': jsonMap(options['bastion'])['id'],
          'count': bastionDice,
        },
      if (tryGrave)
        'strengthGrave': {
          'saveMode': graveMode,
          if (adjustment != 0)
            'adjustment': {'bonus': adjustment, 'reason': bonusSource},
        },
    };
  }

  List<Widget> fields(VoidCallback refresh) {
    final remaining = integer(jsonMap(options['bastion'])['remaining']);
    return [
      PanelTitle(Icons.shield_outlined, requireSource ? '传送失败时的防御' : '本卡伤害调整'),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final entry in {
            'resistant': '场景${damageLabel}抗性',
            'vulnerable': '场景${damageLabel}易伤',
            'immune': '场景${damageLabel}免疫',
          }.entries)
            FilterChip(
              label: Text(entry.value),
              selected: modifiers.contains(entry.key),
              onSelected: (on) {
                if (on) {
                  modifiers.add(entry.key);
                } else {
                  modifiers.remove(entry.key);
                }
                refresh();
              },
            ),
        ],
      ),
      if (modifiers.isNotEmpty && requireSource)
        settlementInput(
          '场景防御来源',
          (value) {
            externalSource = value.trim();
            refresh();
          },
          initial: externalSource,
          limit: 160,
        ),
      if (remaining > 0)
        selector(
          '律法壁垒骰',
          bastionDice,
          {0: '保留壁垒', for (var i = 1; i <= remaining; i++) i: '$i 个 d8'},
          (value) {
            bastionDice = value ?? 0;
            refresh();
          },
        ),
      if (options['strengthGrave'] == true)
        settlementCheck('生命降到 0 时尝试终焉之力', tryGrave, (value) {
          tryGrave = value;
          refresh();
        }),
      if (tryGrave) ...[
        selector(
          '魅力豁免方式',
          graveMode,
          const {'normal': '正常', 'advantage': '优势', 'disadvantage': '劣势'},
          (value) {
            graveMode = value ?? 'normal';
            refresh();
          },
        ),
        settlementInput(
          '额外豁免加值',
          (value) {
            bonus = value.trim();
            refresh();
          },
          initial: bonus,
          numeric: true,
          signed: true,
          limit: 4,
        ),
        if ((int.tryParse(bonus) ?? 0) != 0)
          settlementInput(
            '额外加值来源与已结算骰值',
            (value) {
              bonusSource = value.trim();
              refresh();
            },
            initial: bonusSource,
            limit: 120,
          ),
      ],
    ];
  }
}
