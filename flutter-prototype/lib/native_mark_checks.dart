import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ability_check.dart';
import 'native_checks.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';

class NativeMarkChecks extends StatelessWidget {
  const NativeMarkChecks({
    super.key,
    required this.cast,
    required this.mark,
    required this.busy,
    required this.command,
    this.checks = const {},
    this.checkPreview,
    this.geniusPlan = const {},
  });

  final Json cast, mark;
  final bool busy;
  final SettleSpell command;
  final Json checks, geniusPlan;
  final AbilityCheckPreview? checkPreview;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final hex = cast['spellId'] == 'hex';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (cast['markCheckReady'] == true && (hex || checkPreview != null))
          actionButton(
            hex
                ? l('掷妖术目标检定', 'Roll Hex target check')
                : l('寻找标记目标', 'Find the marked target'),
            busy
                ? null
                : () => hex
                      ? _hex(context)
                      : openAbilityCheck(
                          context,
                          checks: checks,
                          preview: checkPreview!,
                          command: command,
                          hunter: {
                            'castId': cast['id'],
                            'target': mark['target'],
                          },
                        ),
          ),
        for (final check in records(cast['markChecks']))
          NativeCheckResult(
            key: ValueKey(check['id']),
            check: check,
            command: command,
            busy: busy,
            guidance: checks['magicalGuidance'] == true,
            guidancePoints: integer(checks['guidancePoints']),
            geniusPlan: geniusPlan,
          ),
      ],
    );
  }

  Future<void> _hex(BuildContext context) async {
    final language = context.language, l = language.text;
    final affected = '${mark['hexAbility']}';
    var attribute = affected, mode = 'normal', modifier = '', dc = '';
    var confirmed = false;
    final choice = await settlementDialog(
      context,
      title: l(
        '${mark['target']} · 妖术目标检定',
        '${mark['target']} · Hex target check',
      ),
      submit: l('掷目标检定', 'Roll target check'),
      fields: (refresh) {
        final advantage = mode == 'advantage' || mode == 'both';
        final disadvantage =
            attribute == affected || mode == 'disadvantage' || mode == 'both';
        final dice = advantage == disadvantage
            ? '1d20'
            : advantage
            ? l('2d20 取高', '2d20 keep highest')
            : l('2d20 取低', '2d20 keep lowest');
        final ability = abilityName(affected, language);
        return [
          note(
            l(
              '妖术使此目标的${ability}检定具有劣势。',
              'Hex imposes disadvantage on this target’s $ability checks.',
            ),
          ),
          selector(
            l('目标本次使用属性', 'Target’s ability for this check'),
            attribute,
            {for (final id in abilities.keys) id: abilityName(id, language)},
            (value) {
              attribute = value ?? affected;
              confirmed = false;
              refresh();
            },
          ),
          settlementInput(
            l('目标检定总加值', 'Target’s check modifier'),
            (value) {
              modifier = value;
              refresh();
            },
            numeric: true,
            signed: true,
            limit: 5,
          ),
          selector(
            l('其他优势／劣势', 'Other advantage or disadvantage'),
            mode,
            {
              'normal': l('没有其他来源', 'No other source'),
              'advantage': l('另有优势', 'Other advantage'),
              'disadvantage': l('另有劣势', 'Other disadvantage'),
              'both': l('其他优势和劣势同时存在', 'Other advantage and disadvantage'),
            },
            (value) {
              mode = value ?? 'normal';
              refresh();
            },
          ),
          settlementInput(
            l('目标检定 DC（选填）', 'Target check DC (optional)'),
            (value) {
              dc = value;
              refresh();
            },
            numeric: true,
            limit: 4,
          ),
          settlementCheck(
            l('确认目标能进行这次属性检定', 'The target can attempt this check'),
            confirmed,
            (value) {
              confirmed = value;
              refresh();
            },
          ),
          note(
            '${l('本次投掷', 'This roll')} · $dice ${modifier.trim().isEmpty ? '' : signed(int.tryParse(modifier.trim()) ?? 0)}',
          ),
        ];
      },
      selection: () {
        final bonus = int.tryParse(modifier.trim());
        final difficulty = int.tryParse(dc.trim());
        return !confirmed ||
                bonus == null ||
                bonus.abs() > 1000 ||
                (dc.trim().isNotEmpty &&
                    (difficulty == null || difficulty < 1 || difficulty > 1000))
            ? null
            : {
                'castId': cast['id'],
                'target': mark['target'],
                'attribute': attribute,
                'targetModifier': bonus,
                'targetCanCheck': true,
                'otherMode': mode,
                if (difficulty != null) 'dc': difficulty,
              };
      },
    );
    if (context.mounted && choice != null)
      await command('roll-hex-target-check', choice);
  }
}
