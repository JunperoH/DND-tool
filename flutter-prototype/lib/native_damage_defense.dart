import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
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

  List<Widget> fields(
    VoidCallback refresh, {
    DesktopLanguage language = DesktopLanguage.chinese,
    bool enabled = true,
  }) {
    final l = language.text;
    final remaining = integer(jsonMap(options['bastion'])['remaining']);
    return [
      PanelTitle(
        Icons.shield_outlined,
        requireSource
            ? l('传送失败时的防御', 'Defenses if teleportation fails')
            : l('本卡伤害调整', 'Damage adjustments'),
      ),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final entry in {
            'resistant': l('场景${damageLabel}抗性', 'Scene force resistance'),
            'vulnerable': l('场景${damageLabel}易伤', 'Scene force vulnerability'),
            'immune': l('场景${damageLabel}免疫', 'Scene force immunity'),
          }.entries)
            FilterChip(
              label: Text(entry.value),
              selected: modifiers.contains(entry.key),
              onSelected: enabled
                  ? (on) {
                      if (on) {
                        modifiers.add(entry.key);
                      } else {
                        modifiers.remove(entry.key);
                      }
                      refresh();
                    }
                  : null,
            ),
        ],
      ),
      if (modifiers.isNotEmpty && requireSource)
        settlementInput(
          l('场景防御来源', 'Scene defense source'),
          (value) {
            externalSource = value.trim();
            refresh();
          },
          initial: externalSource,
          limit: 160,
          enabled: enabled,
        ),
      if (remaining > 0)
        selector<int>(
          l('律法壁垒骰', 'Bastion dice'),
          bastionDice,
          {
            0: l('保留壁垒', 'Keep ward'),
            for (var i = 1; i <= remaining; i++) i: l('$i 个 d8', '$i d8'),
          },
          enabled
              ? (value) {
                  bastionDice = value ?? 0;
                  refresh();
                }
              : null,
        ),
      if (options['strengthGrave'] == true)
        settlementCheck(
          l('生命降到 0 时尝试终焉之力', 'Use Strength of the Grave if reduced to 0 HP'),
          tryGrave,
          enabled
              ? (value) {
                  tryGrave = value;
                  refresh();
                }
              : null,
        ),
      if (tryGrave) ...[
        selector<String>(
          l('魅力豁免方式', 'Charisma save mode'),
          graveMode,
          settlementModeLabels(language),
          enabled
              ? (value) {
                  graveMode = value ?? 'normal';
                  refresh();
                }
              : null,
        ),
        settlementInput(
          l('额外豁免加值', 'Other save modifier'),
          (value) {
            bonus = value.trim();
            refresh();
          },
          initial: bonus,
          numeric: true,
          signed: true,
          limit: 4,
          enabled: enabled,
        ),
        if ((int.tryParse(bonus) ?? 0) != 0)
          settlementInput(
            l('额外加值来源与已结算骰值', 'Modifier source and resolved roll'),
            (value) {
              bonusSource = value.trim();
              refresh();
            },
            initial: bonusSource,
            limit: 120,
            enabled: enabled,
          ),
      ],
    ];
  }
}
