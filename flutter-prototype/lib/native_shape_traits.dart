import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_shape_special_actions.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeShapeTraits extends StatefulWidget {
  const NativeShapeTraits({
    super.key,
    required this.shapeId,
    required this.controls,
    required this.turn,
    required this.busy,
    required this.command,
  });

  final Object? shapeId;
  final Json controls;
  final int turn;
  final bool busy;
  final SettleSpell command;

  @override
  State<NativeShapeTraits> createState() => _NativeShapeTraitsState();
}

class _NativeShapeTraitsState extends State<NativeShapeTraits> {
  final coldFlags = FormDamageFlags();
  String inkSource = 'normal', inkLocation = '', waterCause = 'moved';
  String waterUnits = '1', movement = '0';
  String? hitId, confirmedHit;
  bool underwater = false, waterConfirmed = false, sending = false;
  String? rejected;

  bool get disabled => widget.busy || sending;

  @override
  void didUpdateWidget(NativeShapeTraits oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.turn != widget.turn) {
      waterConfirmed = false;
      confirmedHit = null;
      rejected = null;
    }
  }

  Future<void> _send(
    String ability,
    Json fields, {
    VoidCallback? accepted,
  }) async {
    if (disabled) return;
    setState(() {
      sending = true;
      rejected = null;
    });
    try {
      final saved = await widget.command(ability, fields);
      if (!mounted) return;
      setState(() {
        rejected = saved ? null : ability;
        if (saved) accepted?.call();
      });
    } finally {
      if (mounted) setState(() => sending = false);
    }
  }

  Widget _panel(
    String key,
    IconData icon,
    String title,
    List<Widget> children,
  ) => V4Panel(
    key: ValueKey(key),
    padding: const EdgeInsets.all(10),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 7,
      children: [PanelTitle(icon, title), ...children],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final traits = jsonMap(widget.controls['traits']);
    final ink = jsonMap(traits['ink']), rampage = jsonMap(traits['rampage']);
    final threshold = integer(traits['relentless']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        if (ink.isNotEmpty) _ink(ink),
        if (traits['waterFreeze'] == true)
          _panel('druid-freeze', Icons.ac_unit, l('受冷冻结', 'Freeze'), [
            note(
              traits['frozen'] == true
                  ? l(
                      '部分冻结，各移动速度降低 20 尺，持续至自身下回合结束。',
                      'Partially frozen. Each speed is reduced by 20 ft. until the end of your next turn.',
                    )
                  : l(
                      '受到实际寒冷伤害时自动降低速度。在受伤结算中选择寒冷类型。',
                      'Cold damage automatically reduces speed. Select cold in damage received.',
                    ),
            ),
          ]),
        if (traits['waterSusceptibility'] == true) _water(),
        if (threshold > 0)
          note(
            l(
              '坚韧 · ${traits['relentlessUsed'] == true ? '已用，短休或长休恢复' : '可用'}。单次实际受到不超过 $threshold 点伤害而将归零时，保留 1 点形态生命。临时生命不降低此判定的伤害。',
              'Relentless · ${traits['relentlessUsed'] == true ? 'spent, recharges after a short or long rest' : 'ready'}. If one damage event of $threshold or less would drop the form to 0, it retains 1 HP. Temporary HP does not lower the damage for this threshold.',
            ),
          ),
        if (traits['siege'] == true)
          note(
            l(
              '攻城使对物件或建筑的伤害翻倍，包括固定加值，并保留原始骰点。法术仍须允许选取物件。',
              'Siege Monster doubles damage to objects and structures, including flat bonuses, and retains the original dice. Spells must allow objects as targets.',
            ),
          ),
        if (rampage.isNotEmpty) _rampage(rampage),
        if (traits['attached'] == true)
          note(
            l(
              '当前已附着，先在吸血记录中处理失血或脱离。',
              'Attached to a target. Resolve blood loss or detach in the blood drain record.',
            ),
            color: arcane,
          ),
      ],
    );
  }

  Widget _ink(Json ink) {
    final l = context.l;
    final sources = jsonList(
      widget.controls['formActionSources'],
    ).whereType<String>().toSet();
    final spent = ink['spent'] == true;
    final location = inkLocation.trim();
    final ready =
        !disabled &&
        !spent &&
        underwater &&
        location.isNotEmpty &&
        location.length <= 100 &&
        sources.contains(inkSource);
    return _panel(
      'druid-ink-action',
      Icons.blur_on,
      l('墨云 · 动作', 'Ink Cloud · action'),
      [
        note(
          l(
            "水下形成半径 ${ink['radius']} 尺的重度遮蔽区域，持续 1 分钟。本回合可用附赠动作疾走。",
            "Underwater, create a heavily obscured area with a ${ink['radius']}-ft. radius for 1 minute. Dash as a bonus action this turn.",
          ),
        ),
        TextFormField(
          initialValue: inkLocation,
          enabled: !disabled && !spent,
          maxLength: 100,
          decoration: InputDecoration(
            labelText: l('墨云位置', 'Ink Cloud location'),
            hintText: l('记录释放时的位置', 'Location where the ink is released'),
            counterText: '',
          ),
          onChanged: (value) => setState(() {
            inkLocation = value;
            underwater = false;
          }),
        ),
        settlementCheck(
          l('当前在水下', 'Currently underwater'),
          underwater,
          disabled || spent
              ? null
              : (value) => setState(() => underwater = value),
        ),
        formActionSourcePicker(
          context,
          l('墨云动作来源', 'Ink Cloud action source'),
          inkSource,
          sources,
          disabled || spent
              ? null
              : (value) => setState(() => inkSource = value ?? 'normal'),
        ),
        actionButton(
          l('释放墨云', 'Release Ink Cloud'),
          ready
              ? () => _send('wild-shape-ink', {
                  'shapeId': widget.shapeId,
                  'location': location,
                  'underwater': true,
                  'source': inkSource,
                }, accepted: () => underwater = false)
              : null,
          primary: true,
        ),
        note(
          spent
              ? l('已用，短休或长休恢复', 'Spent; recharges after a short or long rest')
              : l('可用，短休或长休恢复', 'Ready; recharges after a short or long rest'),
        ),
        if (rejected == 'wild-shape-ink')
          note(
            l(
              '结算未保存。请检查动作、水下条件和墨云的恢复状态。',
              'Not saved. Check the action, underwater requirement and Ink Cloud availability.',
            ),
            color: danger,
          ),
      ],
    );
  }

  Widget _water() {
    final l = context.l;
    final units = int.tryParse(waterUnits.trim());
    final valid = units != null && units >= 1 && units <= 10000;
    final moved = waterCause == 'moved';
    return _panel(
      'druid-water',
      Icons.water_drop_outlined,
      l('遇水受伤 · 寒冷', 'Water Susceptibility · cold'),
      [
        note(
          l(
            '水中每移动 5 尺或每被泼 1 加仑水，受到 1 点寒冷伤害。直接结算形态生命及溢出伤害。',
            'Every 5 ft. moved in water or gallon splashed causes 1 cold damage, applied to form HP with overflow.',
          ),
        ),
        selector<String>(
          l('遇水原因', 'Water exposure cause'),
          waterCause,
          {
            'moved': l('水中移动（每份 5 尺）', 'Moving in water (5 ft. per unit)'),
            'splashed': l('被泼水（加仑）', 'Water splashed (gallons)'),
          },
          disabled
              ? null
              : (value) => setState(() {
                  waterCause = value ?? 'moved';
                  waterConfirmed = false;
                }),
        ),
        settlementInput(
          l('遇水份数', 'Water exposure units'),
          (value) => setState(() {
            waterUnits = value;
            waterConfirmed = false;
          }),
          initial: waterUnits,
          numeric: true,
          limit: 5,
          enabled: !disabled,
        ),
        if (valid)
          note(
            moved
                ? l(
                    '在水中移动 ${units * 5} 尺，逐份结算 1 点寒冷伤害。',
                    'Moved ${units * 5} ft. in water. Each unit deals 1 cold damage.',
                  )
                : l(
                    '被泼 $units 加仑水，本次原始伤害 $units 点。',
                    'Splashed with $units gallons. Base damage for this event is $units.',
                  ),
          ),
        settlementCheck(
          l(
            '上述遇水实际发生，尚未扣除生命',
            'This exposure occurred and its HP loss has not been applied',
          ),
          waterConfirmed,
          disabled ? null : (value) => setState(() => waterConfirmed = value),
        ),
        coldFlags.fields(
          () => setState(() {}),
          label: l('寒冷', 'Cold'),
          language: context.language,
          enabled: !disabled,
        ),
        actionButton(
          l('结算遇水伤害', 'Apply water exposure damage'),
          disabled || !valid || !waterConfirmed
              ? null
              : () => _send('wild-shape-water', {
                  'shapeId': widget.shapeId,
                  'cause': waterCause,
                  'units': units,
                  'confirmed': true,
                  ...coldFlags.choice,
                }, accepted: () => waterConfirmed = false),
          primary: true,
        ),
        if (rejected == 'wild-shape-water')
          note(
            l(
              '结算未保存。请检查当前形态和遇水份数。',
              'Not saved. Check the current form and exposure units.',
            ),
            color: danger,
          ),
      ],
    );
  }

  Widget _rampage(Json rampage) {
    final l = context.l;
    final hits = records(rampage['hits']);
    final current =
        hits.where((row) => row['id'] == hitId).firstOrNull ?? hits.lastOrNull;
    final selected = current?['id'] as String?;
    final limit = integer(rampage['limit']);
    final paid = jsonMap(rampage['paid']);
    final distance = int.tryParse(movement.trim());
    final canMove =
        distance != null &&
        distance >= 0 &&
        distance <= limit &&
        distance <= 1000;
    final ready =
        !disabled &&
        rampage['canStart'] == true &&
        selected != null &&
        confirmedHit == selected &&
        canMove;
    return _panel(
      'druid-rampage',
      Icons.bolt_outlined,
      l('狂暴冲杀 · 附赠', 'Rampage · bonus'),
      [
        note(
          l(
            '本回合用近战攻击将生物降至 0 生命后，可移动最多半速并啮咬一次。',
            'After your melee attack reduces a creature to 0 HP on your turn, move up to half your speed and make one Bite.',
          ),
        ),
        if (paid.isNotEmpty)
          note(
            l(
              "附赠动作已支付 · ${paid['movement']}/${paid['limit']} 尺 · ${paid['used'] == true ? '啮咬已掷出，可结算伤害' : '在下方选择目标并啮咬'}",
              "Bonus action already spent · ${paid['movement']}/${paid['limit']} ft · ${paid['used'] == true ? 'Bite started or completed. Finish any recorded hit damage.' : 'Choose a target below and use the available Bite.'}",
            ),
            color: arcane,
          ),
        if (hits.isEmpty && paid.isEmpty)
          note(
            l(
              '先记录本回合近战命中的伤害。',
              'First record damage from a melee hit on this turn.',
            ),
          ),
        if (hits.isNotEmpty) ...[
          selector<String>(
            l('狂暴冲杀触发伤害', 'Rampage triggering damage'),
            selected,
            {for (final hit in hits) '${hit['id']}': '${hit['target']}'},
            disabled
                ? null
                : (value) => setState(() {
                    hitId = value;
                    confirmedHit = null;
                  }),
          ),
          settlementCheck(
            l(
              '已落实此伤害，并由此次近战攻击将该生物降至 0',
              'Damage applied; this melee attack reduced that creature to 0',
            ),
            selected != null && confirmedHit == selected,
            disabled
                ? null
                : (value) =>
                      setState(() => confirmedHit = value ? selected : null),
          ),
          settlementInput(
            l('狂暴冲杀移动距离', 'Rampage movement distance'),
            (value) => setState(() => movement = value),
            initial: movement,
            numeric: true,
            limit: 4,
            enabled: !disabled,
          ),
          note(
            l('本次移动上限 $limit 尺。', 'Maximum movement this time: $limit ft.'),
            color: canMove ? muted : danger,
          ),
          actionButton(
            l('发动狂暴冲杀', 'Use Rampage'),
            ready
                ? () => _send('wild-shape-rampage', {
                    'hitId': selected,
                    'reducedToZero': true,
                    'movement': distance,
                  }, accepted: () => confirmedHit = null)
                : null,
            primary: true,
          ),
        ],
        if (rejected == 'wild-shape-rampage')
          note(
            l(
              '结算未保存。请核对触发伤害、移动距离和附赠动作。',
              'Not saved. Check the damage trigger, movement and bonus action.',
            ),
            color: danger,
          ),
      ],
    );
  }
}
