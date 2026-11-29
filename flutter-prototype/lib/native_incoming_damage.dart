import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_damage_defense.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeIncomingDamage extends StatefulWidget {
  const NativeIncomingDamage({
    super.key,
    required this.options,
    required this.initialAmount,
    required this.busy,
    required this.command,
  });

  final Json options;
  final int initialAmount;
  final bool busy;
  final SettleSpell command;

  @override
  State<NativeIncomingDamage> createState() => _IncomingDamageState();
}

class _IncomingDamageState extends State<NativeIncomingDamage> {
  late final defense = SpellDamageDefenseDraft(
    widget.options,
    damageLabel: '',
    requireSource: false,
  );
  late int? amount = widget.initialAmount > 0 ? widget.initialAmount : null;
  late bool relentless = widget.options['relentless'] == true;
  String type = '', evasion = '';
  bool critical = false,
      dodge = false,
      magicMissile = false,
      nonmagical = false;
  bool pending = false, failed = false;
  Object? wardId;
  int wardDice = 0;

  bool get physical =>
      const {'bludgeoning', 'slashing', 'piercing'}.contains(type);

  @override
  void didUpdateWidget(NativeIncomingDamage oldWidget) {
    super.didUpdateWidget(oldWidget);
    defense.options = widget.options;
    if (widget.options['strengthGrave'] != true) defense.tryGrave = false;
    if (widget.options['uncannyDodge'] != true) dodge = false;
    if (widget.options['evasion'] != true) evasion = '';
    if (widget.options['relentless'] == true &&
        oldWidget.options['relentless'] != true) {
      relentless = true;
    }
  }

  Future<void> _apply() async {
    if (pending || widget.busy) return;
    final options = widget.options;
    final data = {
      'amount': amount,
      'critical': critical,
      'relentless': options['relentless'] == true && relentless,
      if (type.isNotEmpty) 'damageType': type,
      if (dodge) ...{'uncannyDodge': true, 'visibleAttacker': true},
      if (evasion.isNotEmpty) ...{
        'evasion': evasion,
        'dexteritySaveForHalf': true,
      },
      if (type == 'force' && magicMissile) 'magicMissile': true,
      if (options['shape'] == true && physical && nonmagical)
        'nonmagicalWeapon': true,
      ...?defense.defense,
    };
    setState(() {
      pending = true;
      failed = false;
    });
    final saved = await widget.command('receive-damage', data);
    if (!mounted) return;
    setState(() {
      pending = false;
      failed = !saved;
      if (saved) {
        dodge = false;
        defense.tryGrave = false;
        defense.bastionDice = 0;
        wardDice = 0;
        wardId = null;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final options = widget.options;
    final ward = jsonMap(options['bastion']);
    final last = jsonMap(options['latest']);
    final stale =
        defense.bastionDice > 0 &&
        (ward['id'] != wardId ||
            integer(ward['remaining']) < defense.bastionDice);
    final valid =
        (amount ?? 0) > 0 && (amount ?? 0) <= 100000 && defense.valid && !stale;
    void refresh() => setState(() => failed = false);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        selector(
          l('伤害类型', 'Damage type'),
          type,
          {
            '': l('已计算减免的最终伤害', 'Already resolved damage'),
            for (final id in damageNames.keys)
              if (id != 'healing') id: damageName(id, context.language),
          },
          (value) => setState(() {
            type = value ?? '';
            magicMissile = false;
            nonmagical = false;
          }),
        ),
        settlementInput(
          type.isEmpty
              ? l('实际伤害', 'Actual damage')
              : l('减免前伤害', 'Damage before reductions'),
          (value) => setState(() => amount = int.tryParse(value)),
          key: const ValueKey('incoming-damage-amount'),
          initial: widget.initialAmount > 0 ? '${widget.initialAmount}' : '',
          numeric: true,
          limit: 6,
        ),
        if (type.isNotEmpty)
          note(
            l(
              '角色已有的抗性和免疫会随本次伤害结算。',
              'The character’s existing resistances and immunities apply to this damage.',
            ),
          ),
        if (type == 'force')
          settlementCheck(
            l('来自魔法飞弹', 'Damage is from Magic Missile'),
            magicMissile,
            (value) => setState(() => magicMissile = value),
          ),
        if (options['shape'] == true && physical)
          settlementCheck(
            l('来自非魔法武器', 'Damage is from a nonmagical weapon'),
            nonmagical,
            (value) => setState(() => nonmagical = value),
          ),
        settlementCheck(
          l('本次是重击伤害', 'This damage is from a critical hit'),
          critical,
          (value) => setState(() => critical = value),
        ),
        if (options['uncannyDodge'] == true && evasion.isEmpty)
          settlementCheck(
            l(
              '使用直觉闪避。攻击者可见且反应可用',
              'Use Uncanny Dodge. The attacker is visible and your reaction is available.',
            ),
            dodge,
            (value) => setState(() => dodge = value),
          ),
        if (options['evasion'] == true && !dodge)
          selector(l('反射闪避', 'Evasion'), evasion, {
            '': l('不使用', 'Do not use'),
            'passed': l('敏捷豁免成功 · 免伤', 'DEX save passed · No damage'),
            'failed': l('敏捷豁免失败 · 半伤', 'DEX save failed · Half damage'),
          }, (value) => setState(() => evasion = value ?? '')),
        ...defense.fields(() {
          if (wardDice != defense.bastionDice) {
            wardDice = defense.bastionDice;
            wardId = wardDice > 0 ? ward['id'] : null;
          }
          refresh();
        }),
        if (stale) ...[
          note(
            l(
              '所选律法壁垒已失效或骰数不足。',
              'The selected Bastion of Law has expired or has too few dice.',
            ),
            color: danger,
          ),
          actionButton(
            l('清除壁垒选择', 'Clear Bastion selection'),
            () => setState(() {
              defense.bastionDice = 0;
              wardDice = 0;
              wardId = null;
            }),
          ),
        ],
        if (options['relentless'] == true)
          settlementCheck(
            l('生命降至 0 时尝试坚韧狂暴', 'Attempt Relentless Rage at 0 HP'),
            relentless,
            (value) => setState(() => relentless = value),
          ),
        if (failed)
          note(
            l(
              '伤害未保存，请检查角色状态后重试。',
              'Damage was not recorded. Check the character’s state and try again.',
            ),
            color: danger,
          ),
        actionButton(
          l('应用伤害', 'Apply damage'),
          !valid || pending || widget.busy ? null : _apply,
          primary: true,
        ),
        if (last.isNotEmpty)
          Semantics(
            liveRegion: true,
            child: note(
              '${(context.language.isEnglish ? last['summaryEn'] : null) ?? last['summary'] ?? ''}',
              color: arcane,
            ),
          ),
      ],
    );
  }
}
