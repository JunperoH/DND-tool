import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ability_check.dart';
import 'native_checks.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeMarkChecks extends StatefulWidget {
  const NativeMarkChecks({
    super.key,
    required this.cast,
    required this.mark,
    required this.busy,
    required this.command,
    required this.language,
    this.checks = const {},
    this.checkPreview,
    this.geniusPlan = const {},
    this.openHunterCheck,
  });

  final Json cast, mark;
  final bool busy;
  final SettleSpell command;
  final DesktopLanguage language;
  final Json checks, geniusPlan;
  final AbilityCheckPreview? checkPreview;
  final VoidCallback? openHunterCheck;

  @override
  State<NativeMarkChecks> createState() => _NativeMarkChecksState();
}

class _NativeMarkChecksState extends State<NativeMarkChecks> {
  bool hunting = false;

  @override
  Widget build(BuildContext context) {
    final NativeMarkChecks(
      :cast,
      :mark,
      :busy,
      :command,
      :language,
      :checks,
      :checkPreview,
      :geniusPlan,
      :openHunterCheck,
    ) = widget;
    final l = language.text;
    final hex = cast['spellId'] == 'hex';
    final ready = cast['markCheckReady'] == true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        if (ready && hex)
          _HexMarkCheck(
            castId: cast['id'] as String,
            target: mark['target'] as String,
            hexAbility: mark['hexAbility'] as String,
            busy: busy,
            command: command,
            language: language,
          ),
        if (ready &&
            !hex &&
            (checkPreview != null || openHunterCheck != null)) ...[
          Align(
            alignment: Alignment.centerLeft,
            child: actionButton(
              l('寻找标记目标', 'Find the marked target'),
              busy
                  ? null
                  : openHunterCheck ?? () => setState(() => hunting = !hunting),
            ),
          ),
          note(
            l(
              '在检定表中确认正在寻找标记目标，即可计入优势。',
              'Confirm that you are finding the marked target in the check form to apply advantage.',
            ),
          ),
          if (hunting && checkPreview != null && openHunterCheck == null)
            NativeAbilityCheckForm(
              checks: checks,
              preview: checkPreview,
              command: command,
              busy: busy,
              hunter: {'castId': cast['id'], 'target': mark['target']},
            ),
        ],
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
}

class _HexMarkCheck extends StatefulWidget {
  const _HexMarkCheck({
    required this.castId,
    required this.target,
    required this.hexAbility,
    required this.busy,
    required this.command,
    required this.language,
  });

  final String castId, target, hexAbility;
  final bool busy;
  final SettleSpell command;
  final DesktopLanguage language;

  @override
  State<_HexMarkCheck> createState() => _HexMarkCheckState();
}

class _HexMarkCheckState extends State<_HexMarkCheck> {
  late String attribute = widget.hexAbility;
  String mode = 'normal', modifier = '', dc = '';
  bool confirmed = false, submitting = false, failed = false;

  Future<void> _roll(int bonus, int? difficulty) async {
    if (submitting || widget.busy) return;
    setState(() {
      submitting = true;
      failed = false;
    });
    var saved = false;
    try {
      saved = await widget.command('roll-hex-target-check', {
        'castId': widget.castId,
        'target': widget.target,
        'attribute': attribute,
        'targetModifier': bonus,
        'targetCanCheck': true,
        'otherMode': mode,
        if (difficulty != null) 'dc': difficulty,
      });
    } finally {
      if (mounted) {
        setState(() {
          submitting = false;
          failed = !saved;
          if (saved) confirmed = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final language = widget.language;
    final l = language.text;
    final enabled = !widget.busy && !submitting;
    final advantage = mode == 'advantage' || mode == 'both';
    final disadvantage =
        attribute == widget.hexAbility ||
        mode == 'disadvantage' ||
        mode == 'both';
    final dice = advantage == disadvantage
        ? '1d20'
        : advantage
        ? l('2d20 取高', '2d20 keep highest')
        : l('2d20 取低', '2d20 keep lowest');
    final bonus = int.tryParse(modifier.trim());
    final difficulty = int.tryParse(dc.trim());
    final dcValid =
        dc.trim().isEmpty ||
        difficulty != null && difficulty >= 1 && difficulty <= 1000;
    final valid = bonus != null && bonus.abs() <= 1000 && dcValid;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        const Divider(),
        Text(
          l(
            '被诅咒目标的检定 · ${widget.target}',
            'Hexed target’s check · ${widget.target}',
          ),
          style: const TextStyle(fontWeight: FontWeight.bold),
        ),
        selector<String>(
          l('目标本次使用属性', 'Target’s ability for this check'),
          attribute,
          {for (final id in abilities.keys) id: abilityName(id, language)},
          enabled
              ? (value) => setState(() {
                  attribute = value ?? widget.hexAbility;
                  confirmed = false;
                })
              : null,
        ),
        settlementInput(
          l('目标检定总加值', 'Target’s total check modifier'),
          (value) => setState(() => modifier = value),
          enabled: enabled,
          numeric: true,
          signed: true,
          limit: 5,
        ),
        note(
          l(
            '按目标数据或主持人裁定填写加值。',
            'Use the target’s modifier or the DM’s ruling.',
          ),
        ),
        selector<String>(
          l('其他优势／劣势', 'Other advantage or disadvantage'),
          mode,
          {
            'normal': l('没有其他来源', 'No other source'),
            'advantage': l('另有优势', 'Other advantage'),
            'disadvantage': l('另有劣势', 'Other disadvantage'),
            'both': l('其他优势和劣势同时存在', 'Both other advantage and disadvantage'),
          },
          enabled ? (value) => setState(() => mode = value ?? 'normal') : null,
        ),
        settlementInput(
          l('目标检定 DC（选填）', 'Target check DC (optional)'),
          (value) => setState(() => dc = value),
          enabled: enabled,
          numeric: true,
          limit: 4,
        ),
        settlementCheck(
          l('确认目标能进行这次属性检定', 'The target can attempt this check'),
          confirmed,
          enabled ? (value) => setState(() => confirmed = value) : null,
        ),
        note(
          '${l('本次投掷', 'This roll')} · $dice ${bonus == null ? '—' : signed(bonus)}',
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: actionButton(
            l('记录目标检定', 'Record target check'),
            enabled && valid && confirmed
                ? () => _roll(bonus, difficulty)
                : null,
            primary: true,
          ),
        ),
        if (failed)
          Semantics(
            liveRegion: true,
            child: note(
              l(
                '目标检定未保存，请核对当前标记和目标。',
                'Target check was not saved. Verify the active mark and target.',
              ),
              color: danger,
            ),
          ),
      ],
    );
  }
}
