import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const formSizes = {
  'Tiny': '微型',
  'Small': '小型',
  'Medium': '中型',
  'Large': '大型',
  'Huge': '巨型',
  'Gargantuan': '超巨型',
};

class FormDamageFlags {
  final selected = <String>{};

  Json get choice => {for (final flag in selected) flag: true};

  Widget fields(
    VoidCallback refresh, {
    String label = '伤害',
    DesktopLanguage language = DesktopLanguage.chinese,
    bool enabled = true,
  }) => Wrap(
    spacing: 7,
    runSpacing: 4,
    children: [
      for (final (type, zh, en) in const [
        ('resistant', '抗性', 'resistance'),
        ('vulnerable', '易伤', 'vulnerability'),
        ('immune', '免疫', 'immunity'),
      ])
        FilterChip(
          label: Text(language.text('$label$zh', '$label $en')),
          selected: selected.contains(type),
          onSelected: !enabled
              ? null
              : (value) {
                  if (value) {
                    selected.add(type);
                  } else {
                    selected.remove(type);
                  }
                  refresh();
                },
        ),
    ],
  );
}

Widget formActionSourcePicker(
  BuildContext context,
  String label,
  String value,
  Set<String> available,
  ValueChanged<String?>? onChanged,
) {
  final l = context.l;
  final options = {
    'normal': l('本回合动作', 'Normal action'),
    if (available.contains('surge') || value == 'surge')
      'surge': l('动作如潮', 'Action Surge'),
  };
  return selector<String>(
    label,
    value,
    options,
    onChanged,
    disabled: options.keys
        .where((source) => !available.contains(source))
        .toSet(),
  );
}

class _AreaTarget {
  String name = '', size = 'Medium';
}

typedef BuildSwallowDamage =
    Widget Function(Json action, Json attack, Json strike, bool ready);

class NativeShapeSpecialActions extends StatefulWidget {
  const NativeShapeSpecialActions({
    super.key,
    required this.controls,
    required this.druid,
    required this.turn,
    required this.ownTurn,
    required this.canAct,
    required this.busy,
    required this.command,
    required this.buildSwallowDamage,
  });

  final Json controls, druid;
  final int turn;
  final bool ownTurn, canAct, busy;
  final SettleSpell command;
  final BuildSwallowDamage buildSwallowDamage;

  @override
  State<NativeShapeSpecialActions> createState() =>
      _NativeShapeSpecialActionsState();
}

class _NativeShapeSpecialActionsState extends State<NativeShapeSpecialActions> {
  final targets = [_AreaTarget()];
  final fireFlags = FormDamageFlags();
  String areaSource = 'normal', fireCause = 'entered-space', fireTarget = '';
  String swallowSource = 'normal',
      swallowSize = 'Small',
      swallowMode = 'normal';
  String? grapple;
  bool? swallowRestrainedImmune;
  bool areaConfirmed = false, fireConfirmed = false, swallowBlindImmune = false;
  bool swallowNotCharmer = false, swallowFearVisible = false;
  bool submitting = false, rejected = false;

  bool get disabled => widget.busy || submitting;
  bool get canUseAction => !disabled && widget.ownTurn && widget.canAct;
  Json get controls => widget.controls;
  Json get druid => widget.druid;
  Set<String> get sources =>
      jsonList(controls['formActionSources']).whereType<String>().toSet();

  @override
  void didUpdateWidget(NativeShapeSpecialActions oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.turn != widget.turn) {
      areaConfirmed = false;
      fireConfirmed = false;
      rejected = false;
    }
  }

  Future<void> _send(
    String ability,
    Json fields, {
    VoidCallback? accepted,
  }) async {
    if (disabled) return;
    setState(() {
      submitting = true;
      rejected = false;
    });
    try {
      final saved = await widget.command(ability, fields);
      if (!mounted) return;
      setState(() {
        rejected = !saved;
        if (saved) accepted?.call();
      });
    } finally {
      if (mounted) setState(() => submitting = false);
    }
  }

  Widget _panel(
    String key,
    IconData icon,
    String title,
    List<Widget> children,
    String error,
  ) => V4Panel(
    key: ValueKey(key),
    padding: const EdgeInsets.all(10),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 8,
      children: [
        PanelTitle(icon, title),
        ...children,
        if (rejected) note(error, color: danger),
      ],
    ),
  );

  Map<String, String> get sizeOptions => context.language.isEnglish
      ? {for (final size in formSizes.keys) size: size}
      : formSizes;

  @override
  Widget build(BuildContext context) {
    final shape = jsonMap(druid['shape']);
    final form = jsonMap(shape['form']);
    final swallow = jsonMap(controls['swallow']);
    final actions = records(form['actions']);
    final area = switch (form['id']) {
      'air-elemental' => 'whirlwind',
      'water-elemental' => 'whelm',
      _ => null,
    };
    final bite = actions.where((row) => row['nameEn'] == 'Bite').firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 8,
      children: [
        if (area != null) _area(shape, actions, area),
        if (form['id'] == 'fire-elemental') _fire(shape),
        if (swallow.isNotEmpty && bite != null) _swallow(shape, bite, swallow),
      ],
    );
  }

  void _editArea(VoidCallback edit) => setState(() {
    edit();
    areaConfirmed = false;
  });

  Widget _area(Json shape, List<Json> actions, String kind) {
    final l = context.l;
    final wind = kind == 'whirlwind';
    final name = wind ? l('旋风', 'Whirlwind') : l('淹没', 'Whelm');
    final formula = wind ? '3d8+2' : '2d8+4';
    final dc = wind ? 13 : 15;
    final action = actions
        .where((row) => row['nameEn'] == (wind ? 'Whirlwind' : 'Whelm'))
        .firstOrNull;
    if (action == null) return const SizedBox.shrink();
    final spent = jsonMap(jsonMap(shape['spentActions'])[action['id']]);
    final canRecharge =
        !disabled &&
        widget.ownTurn &&
        widget.turn > integer(spent['spentTurn']) &&
        widget.turn != spent['rechargeTurn'];
    final labels = [
      for (final (index, target) in targets.indexed)
        tableTargetName(target.name, context.language, number: index + 1),
    ];
    final names = labels.map((label) => label.toLowerCase()).toList();
    final named = names.every((name) => name.isNotEmpty && name.length <= 100);
    final distinct = names.toSet().length == names.length;
    final canSubmit =
        canUseAction &&
        spent.isEmpty &&
        sources.contains(areaSource) &&
        named &&
        distinct &&
        areaConfirmed;
    return _panel(
      'druid-$kind',
      Icons.waves_outlined,
      '$name · ${l('动作', 'Action')} · $formula',
      [
        note(
          l(
            '空间内所有生物分别作力量豁免 DC $dc。共同掷一次基础伤害，再逐个结算目标。',
            'Each creature in your space makes a STR save DC $dc. Roll base damage once, then resolve each target separately.',
          ),
        ),
        for (final (index, target) in targets.indexed)
          _areaTarget(index, target),
        actionButton(
          l('添加范围目标', 'Add area target'),
          disabled || spent.isNotEmpty || targets.length >= 20
              ? null
              : () => _editArea(() => targets.add(_AreaTarget())),
        ),
        if (named && !distinct)
          note(
            l(
              '为每个生物填写不同的名称或编号。',
              'Use a different name or number for each creature.',
            ),
            color: danger,
          ),
        settlementCheck(
          l(
            '已列出当前处于形态空间内的所有生物',
            'All creatures currently in this form’s space are listed',
          ),
          areaConfirmed,
          disabled ? null : (value) => setState(() => areaConfirmed = value),
        ),
        formActionSourcePicker(
          context,
          l('范围动作来源', 'Area action source'),
          areaSource,
          sources,
          disabled
              ? null
              : (value) => setState(() => areaSource = value ?? 'normal'),
        ),
        actionButton(
          wind ? l('施展旋风', 'Use Whirlwind') : l('施展淹没', 'Use Whelm'),
          canSubmit
              ? () => _send('wild-shape-area', {
                  'shapeId': shape['id'],
                  'kind': kind,
                  'source': areaSource,
                  'targets': [
                    for (final (index, target) in targets.indexed)
                      {
                        'target': labels[index],
                        'size': target.size,
                        'inSpace': true,
                      },
                  ],
                }, accepted: () => areaConfirmed = false)
              : null,
          primary: true,
        ),
        note(
          '${l('充能 4–6', 'Recharge 4–6')} · ${spent.isEmpty ? l('可用', 'Ready') : l('已用，后续自身回合开始时检查', 'Spent; check at the start of a later turn')}',
        ),
        if (spent.isNotEmpty)
          actionButton(
            l('检查范围行动充能', 'Check area action recharge'),
            canRecharge
                ? () => _send('wild-shape-recharge', {
                    'shapeId': shape['id'],
                    'actionId': action['id'],
                  })
                : null,
          ),
      ],
      l(
        '结算未保存。请检查目标、动作来源和充能状态。',
        'Not saved. Check the targets, action source and recharge state.',
      ),
    );
  }

  Widget _areaTarget(int index, _AreaTarget target) {
    final l = context.l, number = index + 1;
    final name = TextFormField(
      initialValue: target.name,
      enabled: !disabled,
      maxLength: 100,
      decoration: InputDecoration(
        labelText: l(
          '范围目标 $number 名称（选填）',
          'Area target $number name (optional)',
        ),
        hintText: l('不同生物使用不同编号', 'Use distinct target labels'),
        counterText: '',
      ),
      onChanged: (value) => _editArea(() => target.name = value),
    );
    final size = selector<String>(
      l('目标体型 $number', 'Target size $number'),
      target.size,
      sizeOptions,
      disabled
          ? null
          : (value) => _editArea(() => target.size = value ?? 'Medium'),
    );
    final remove = targets.length > 1
        ? IconButton(
            icon: const Icon(Icons.close),
            tooltip: l('移除目标 $number', 'Remove target $number'),
            onPressed: disabled
                ? null
                : () => _editArea(() => targets.remove(target)),
          )
        : null;
    return LayoutBuilder(
      key: ObjectKey(target),
      builder: (context, constraints) {
        if (constraints.maxWidth >= 420) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 8,
            children: [
              Expanded(child: name),
              SizedBox(width: 136, child: size),
              ?remove,
            ],
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 8,
          children: [
            name,
            Row(
              children: [
                Expanded(child: size),
                ?remove,
              ],
            ),
          ],
        );
      },
    );
  }

  Widget _fire(Json shape) {
    final l = context.l;
    final target = tableTargetName(
      fireTarget,
      context.language,
      number: 1,
      existing: records(druid['fireEntries'])
          .where((row) => row['turn'] == widget.turn)
          .map((row) => '${row['target']}'),
    );
    final key = target.toLowerCase();
    final entering = fireCause == 'entered-space';
    final used =
        entering &&
        records(druid['fireEntries']).any(
          (entry) =>
              entry['turn'] == widget.turn &&
              '${entry['target']}'.trim().toLowerCase() == key,
        );
    final pending =
        entering &&
        records(druid['specials']).any(
          (row) =>
              row['kind'] == 'burn' &&
              row['status'] == 'active' &&
              row['result'] != null &&
              row['applied'] != true &&
              '${row['target']}'.trim().toLowerCase() == key,
        );
    return _panel(
      'druid-fire-form',
      Icons.local_fire_department_outlined,
      l('火焰形态 · 触发伤害 1d10', 'Fire Form · triggered 1d10 damage'),
      [
        note(
          l(
            '触碰或 5 尺内近战命中会受伤。每回合首次进入某生物的空间还会点燃它。触发不消耗动作或反应。',
            'Touching or a melee hit within 5 ft. causes damage. First entry into each creature’s space on a turn also ignites it. This trigger uses no action or reaction.',
          ),
        ),
        TextFormField(
          initialValue: fireTarget,
          enabled: !disabled,
          maxLength: 100,
          decoration: InputDecoration(
            labelText: l('火焰形态目标名称（选填）', 'Fire Form target name (optional)'),
            hintText: l('生物的唯一名称或编号', 'Unique creature name or number'),
            counterText: '',
          ),
          onChanged: (value) => setState(() {
            if (fireTarget.trim().toLowerCase() != value.trim().toLowerCase()) {
              fireFlags.selected.clear();
            }
            fireTarget = value;
            fireConfirmed = false;
          }),
        ),
        selector<String>(
          l('火焰触发原因', 'Fire trigger cause'),
          fireCause,
          {
            'entered-space': l(
              '本回合首次进入此生物空间',
              'First entry into this creature’s space this turn',
            ),
            'touched': l('该生物触碰了形态', 'The creature touched the elemental'),
            'melee-within5': l(
              '该生物在 5 尺内近战命中形态',
              'The creature hit the elemental in melee within 5 ft.',
            ),
          },
          disabled
              ? null
              : (value) => setState(() {
                  fireCause = value ?? 'entered-space';
                  fireConfirmed = false;
                }),
        ),
        settlementCheck(
          l('上述触发实际发生', 'This trigger actually occurred'),
          fireConfirmed,
          disabled ? null : (value) => setState(() => fireConfirmed = value),
        ),
        fireFlags.fields(
          () => setState(() {}),
          label: l('火焰', 'Fire'),
          language: context.language,
          enabled: !disabled,
        ),
        actionButton(
          l('记录火焰触发', 'Record Fire Form trigger'),
          disabled || !fireConfirmed || target.length > 100 || used || pending
              ? null
              : () => _send('wild-shape-fire-contact', {
                  'shapeId': shape['id'],
                  'target': target,
                  'cause': fireCause,
                  'confirmed': true,
                  ...fireFlags.choice,
                }, accepted: () => fireConfirmed = false),
          primary: true,
        ),
        if (used)
          note(
            l(
              '本回合已对该目标触发进入空间伤害。',
              'Entry damage has already triggered for this target on this turn.',
            ),
            color: danger,
          ),
        if (pending)
          note(
            l(
              '请先确认该目标上一条未落实的燃烧伤害。',
              'Confirm the previous burn damage for this target first.',
            ),
            color: danger,
          ),
      ],
      l(
        '结算未保存。请检查本回合的触发记录与上一条伤害结果。',
        'Not saved. Check this turn’s triggers and the previous damage result.',
      ),
    );
  }

  void _selectGrapple(String? id) {
    if (id == grapple) return;
    grapple = id;
    swallowBlindImmune = false;
    swallowRestrainedImmune = null;
    swallowNotCharmer = false;
    swallowFearVisible = false;
  }

  Widget _swallow(Json shape, Json bite, Json profile) {
    final l = context.l;
    final held = records(profile['targets']);
    final pending = records(druid['singleAttacks'])
        .where(
          (row) =>
              row['shapeId'] == shape['id'] &&
              row['turn'] == widget.turn &&
              row['swallow'] != null &&
              row['damageId'] == null,
        )
        .firstOrNull;
    final link = jsonMap(pending?['swallow']);
    final captured = pending != null;
    final chosen = captured
        ? held
              .where(
                (row) => link['grappleId'] != null
                    ? row['id'] == link['grappleId']
                    : row['target'] == pending['target'],
              )
              .firstOrNull
        : held.where((row) => row['id'] == grapple).firstOrNull ??
              held.firstOrNull;
    final id = chosen?['id'] as String?;
    final matchingDraft = id != null && grapple == id;
    final target = '${pending?['target'] ?? chosen?['target'] ?? ''}';
    final targetSize = '${link['size'] ?? swallowSize}';
    final maximum = '${profile['size']}';
    final sizes = formSizes.keys.toList();
    final targetRank = sizes.indexOf(targetSize);
    final validSize = targetRank >= 0 && targetRank <= sizes.indexOf(maximum);
    final occupied = profile['used'] == true;
    final canEdit = !disabled && !captured;
    final restrained =
        link['restrainedImmune'] as bool? ??
        (matchingDraft ? swallowRestrainedImmune : null) ??
        chosen?['restrained'] != true;
    final blind =
        link['blindImmune'] as bool? ?? matchingDraft && swallowBlindImmune;
    final canAttack =
        canUseAction &&
        !captured &&
        !occupied &&
        target.isNotEmpty &&
        validSize &&
        sources.contains(swallowSource) &&
        (controls['charmed'] != true || matchingDraft && swallowNotCharmer);
    final binding = {
      'shapeId': shape['id'],
      'actionId': bite['id'],
      'target': target,
    };
    return _panel(
      'druid-swallow',
      Icons.pets_outlined,
      l('吞咽 · 动作', 'Swallow · action'),
      [
        note(
          l(
            '对已抓抱的${formSizes[maximum] ?? maximum}或更小目标作一次啮咬。命中后结束抓抱，吞入目标。',
            'Make one Bite against a grappled $maximum or smaller target. A hit ends the grapple and swallows the target.',
          ),
        ),
        selector<String>(
          l('吞咽目标', 'Swallow target'),
          captured ? 'recorded' : id ?? '',
          captured
              ? {'recorded': target}
              : {
                  '': l('先用啮咬抓抱目标', 'Grapple a target with Bite first'),
                  for (final row in held) '${row['id']}': '${row['target']}',
                },
          canEdit && held.isNotEmpty
              ? (value) => setState(() => _selectGrapple(value))
              : null,
        ),
        selector<String>(
          l('吞咽目标体型', 'Swallow target size'),
          targetSize,
          sizeOptions,
          canEdit
              ? (value) => setState(() => swallowSize = value ?? 'Small')
              : null,
        ),
        if (!validSize)
          note(
            l(
              '该目标体型超出此形态的吞咽上限。',
              'This target is too large for this form to swallow.',
            ),
            color: danger,
          ),
        settlementCheck(
          l('吞咽目标免疫目盲', 'Swallow target is immune to blinded'),
          blind,
          canEdit && id != null
              ? (value) => setState(() {
                  _selectGrapple(id);
                  swallowBlindImmune = value;
                })
              : null,
        ),
        settlementCheck(
          l('吞咽目标免疫束缚', 'Swallow target is immune to restrained'),
          restrained,
          canEdit && id != null
              ? (value) => setState(() {
                  _selectGrapple(id);
                  swallowRestrainedImmune = value;
                })
              : null,
        ),
        if (!captured) ...[
          formActionSourcePicker(
            context,
            l('吞咽动作来源', 'Swallow action source'),
            swallowSource,
            sources,
            disabled
                ? null
                : (value) => setState(() => swallowSource = value ?? 'normal'),
          ),
          selector<String>(
            l('吞咽攻击模式', 'Swallow attack mode'),
            swallowMode,
            settlementModeLabels(context.language),
            canEdit
                ? (value) => setState(() => swallowMode = value ?? 'normal')
                : null,
          ),
          if (controls['charmed'] == true)
            settlementCheck(
              l('此目标未魅惑我', 'This target is not charming me'),
              matchingDraft && swallowNotCharmer,
              canEdit && id != null
                  ? (value) => setState(() {
                      _selectGrapple(id);
                      swallowNotCharmer = value;
                    })
                  : null,
            ),
          if (controls['frightened'] == true)
            settlementCheck(
              l('恐惧来源在视线内', 'The source of fear is visible'),
              matchingDraft && swallowFearVisible,
              canEdit && id != null
                  ? (value) => setState(() {
                      _selectGrapple(id);
                      swallowFearVisible = value;
                    })
                  : null,
            ),
          actionButton(
            "${l('吞咽命中', 'Swallow attack')} ${signed(integer(bite['attackBonus']))}",
            canAttack
                ? () => _send('wild-shape-roll', {
                    ...binding,
                    'mode': swallowMode,
                    'source': swallowSource,
                    'kind': 'attack',
                    'swallow': true,
                    'swallowSize': targetSize,
                    'swallowBlindImmune': blind,
                    'swallowRestrainedImmune': restrained,
                    if (matchingDraft && swallowNotCharmer)
                      'targetNotCharmer': true,
                    if (matchingDraft && swallowFearVisible)
                      'fearSourceVisible': true,
                  })
                : null,
            primary: true,
          ),
        ] else ...[
          note(
            "${pending['target']} · d20 = ${pending['natural']} · ${l('动作已支付，等待伤害或未命中确认', 'Action paid; resolve damage or confirm a miss')}",
          ),
          if (chosen == null)
            note(
              l(
                '该目标已脱离原抓抱。可以放弃这次吞咽。',
                'The target is no longer held by the original grapple. You can forgo this swallow.',
              ),
              color: danger,
            ),
          actionButton(
            l('吞咽未命中／放弃', 'Swallow missed / forgone'),
            canUseAction
                ? () => _send('wild-shape-single-miss', {
                    'shapeId': shape['id'],
                    'id': pending['id'],
                  })
                : null,
          ),
        ],
        if (occupied)
          note(
            l(
              '已有一个吞入目标，仍可用普通啮咬抓抱另一目标。',
              'One target is already swallowed. An ordinary Bite can still grapple another target.',
            ),
          ),
        if (target.isNotEmpty || captured)
          widget.buildSwallowDamage(
            bite,
            {...binding, if (captured) 'singleId': pending['id']},
            pending ?? const {},
            canUseAction && captured && chosen != null && !occupied,
          ),
      ],
      l(
        '结算未保存。请检查抓抱、目标体型和行动来源。',
        'Not saved. Check the grapple, target size and action source.',
      ),
    );
  }
}
