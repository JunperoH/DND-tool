import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart' show mapEquals;
import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ranger_choices.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

typedef LoadNaturalDamage = Future<Json> Function(Json);

class NaturalDamageDraft {
  String? target, smiteSlot, divineFeature, divineType, flourish, graveId;
  String slashingTargets = '';
  bool undead = false,
      stun = false,
      psychic = false,
      master = false,
      move = false,
      maximize = false,
      firstHit = false,
      notCharmer = false,
      strength = false;
  final protection = <String, String>{};
  FavoredFoeDraft? favored;

  void useTarget(String value) {
    if (value == target) return;
    target = value;
    undead = false;
    notCharmer = false;
    graveId = null;
    firstHit = false;
    protection.clear();
    favored = null;
  }

  void useFavored(Json options, DesktopLanguage language) {
    final old = favored;
    if (old != null &&
        old.language == language &&
        mapEquals(old.options, options))
      return;
    favored = FavoredFoeDraft(options, language: language);
    if (old == null) return;
    final stillAvailable = switch (old.mode) {
      'mark' => options['mark'] == true,
      'damage' =>
        options['add'] == true && options['markId'] == old.options['markId'],
      _ => false,
    };
    if (stillAvailable) {
      favored!
        ..mode = old.mode
        ..firstHit = old.firstHit
        ..replace = old.replace
        ..addNewDamage = old.addNewDamage && options['markDamage'] == true;
    }
  }
}

class NativeShapeDamage extends StatefulWidget {
  const NativeShapeDamage({
    super.key,
    required this.action,
    required this.profile,
    required this.attack,
    required this.ready,
    required this.attackAction,
    required this.view,
    required this.draft,
    required this.command,
    this.loadPreview,
    this.revision,
    this.strike = const {},
    this.charmed = false,
    this.busy = false,
    this.showDamageActions = true,
  });

  final Json action, profile, attack, strike, view;
  final Object? revision;
  final bool ready, attackAction, charmed, busy, showDamageActions;
  final NaturalDamageDraft draft;
  final SettleSpell command;
  final LoadNaturalDamage? loadPreview;

  @override
  State<NativeShapeDamage> createState() => _NativeShapeDamageState();
}

class _NativeShapeDamageState extends State<NativeShapeDamage> {
  Timer? timer;
  String? requestKey, responseKey;
  Json plan = const {};
  List<Json> lastParts = const [];
  bool failed = false, rolling = false;

  NaturalDamageDraft get draft => widget.draft;
  Json get combat => jsonMap(widget.view['classActions']);
  Json get clinch => jsonMap(widget.strike['hitOptions']);
  String get target => '${widget.attack['target'] ?? ''}'.trim();
  bool get creature =>
      (clinch['creature'] ?? widget.attack['creature']) != false;
  bool get critical => widget.strike['natural'] == 20;
  bool get naturalMiss => widget.strike['natural'] == 1;
  bool get melee => widget.profile['melee'] == true;
  bool get ownTurn => combat['ownTurn'] == true;
  Json get weapon => jsonMap(combat['weaponHitFeatures']);
  Json get cleric => jsonMap(combat['clericFeatures']);
  Json get bard => jsonMap(combat['bardColleges']);
  List<Json> get slots => records(
    widget.view['resources'],
  ).where((row) => integer(row['level']) > 0 && row['id'] is String).toList();
  List<Json> get strikes => records(cleric['divineStrikes']);
  Json? get slot =>
      slots.where((row) => row['id'] == draft.smiteSlot).firstOrNull;
  Json? get divine => strikes
      .where((row) => row['featureId'] == draft.divineFeature)
      .firstOrNull;
  bool get flourishReady =>
      ownTurn &&
      widget.attackAction &&
      !jsonList(combat['usedThisTurn']).contains('blade-flourish');
  bool get psychicReady =>
      ownTurn && jsonMap(combat['bard'])['psychicUsed'] != true;

  List<Json> get parts {
    final exact = records(
      jsonMap(plan[critical ? 'critical' : 'normal'])['parts'],
    );
    return exact.isEmpty ? lastParts : exact;
  }

  Set<String> get damageTypes => {
    if (parts.isEmpty)
      for (final part in records(widget.action['damage'])) '${part['type']}'
    else
      for (final part in parts) '${part['damageType']}',
  };

  Json _classOptions() => {
    if (draft.smiteSlot != null && slot != null)
      'smite': {
        'pool': draft.smiteSlot!.split(':').first,
        'level': slot!['level'],
        'undeadOrFiend': draft.undead,
      },
    if (draft.divineFeature != null && draft.divineType != null)
      'divineStrike': {
        'featureId': draft.divineFeature,
        'damageType': draft.divineType,
      },
    if (draft.stun) 'stunning': true,
    if (draft.psychic) 'psychic': true,
    if (draft.flourish != null)
      'flourish': {'kind': draft.flourish, 'master': draft.master},
    if (draft.favored?.choice case final Json choice) 'favoredFoe': choice,
  };

  Json _domainChoice() => {
    if (draft.maximize) 'maximize': true,
    if (draft.graveId != null) ...{
      'graveId': draft.graveId,
      if (draft.firstHit) 'firstHit': true,
      'modifiers': [
        for (final type in damageTypes)
          if (draft.protection[type] case final String choice)
            if (choice != 'normal')
              {
                'type': type,
                'resistant': choice == 'resistant',
                'immune': choice == 'immune',
              },
      ],
    },
  };

  Json _selection() {
    final classOptions = _classOptions(), domain = _domainChoice();
    return {
      ...widget.attack,
      'target': target,
      if (classOptions.isNotEmpty) 'classOptions': classOptions,
      if (domain.isNotEmpty) 'cleric': domain,
      if (draft.flourish != null)
        'bard': {
          'slashingTargets': draft.flourish == 'slashing'
              ? _flourishTargets
              : <String>[],
          'move': draft.flourish == 'mobile' && draft.move,
        },
      if (clinch['targetNotCharmer'] == true || draft.notCharmer)
        'targetNotCharmer': true,
      if (clinch['fearSourceVisible'] == true) 'fearSourceVisible': true,
    };
  }

  List<String> get _flourishTargets => draft.slashingTargets
      .split(RegExp(r'[,，]'))
      .map((label) => label.trim())
      .where((label) => label.isNotEmpty)
      .toList();

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync();
  }

  @override
  void didUpdateWidget(NativeShapeDamage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.attack['target'] != widget.attack['target'] ||
        oldWidget.strike['attackId'] != widget.strike['attackId']) {
      plan = const {};
      lastParts = const [];
    }
    _sync();
  }

  void _sync() {
    draft.useTarget(target);
    final ranger = jsonMap(combat['ranger']);
    final fallback = jsonMap(
      jsonMap(jsonMap(ranger['damage'])[widget.strike['attackId']])['favored'],
    );
    final favored = plan.isEmpty ? fallback : jsonMap(plan['favored']);
    if (!creature || target.isEmpty) {
      draft.useFavored(const {}, context.language);
    } else if (plan.isNotEmpty ||
        fallback.isNotEmpty ||
        draft.favored == null) {
      draft.useFavored(favored, context.language);
    }
    _schedule();
  }

  void _schedule({bool retry = false}) {
    final loader = widget.loadPreview;
    if (loader == null || naturalMiss) return;
    final request = {
      ..._selection(),
      'creature': creature,
      'charge': clinch['charge'] ?? widget.attack['charge'] ?? false,
      'strengthAttack':
          clinch['strengthAttack'] ?? widget.attack['strengthAttack'] ?? false,
      'expectedRevision': widget.revision,
    };
    final key = jsonEncode(request);
    if (requestKey == key && !retry) return;
    timer?.cancel();
    requestKey = key;
    responseKey = null;
    failed = false;
    timer = Timer(const Duration(milliseconds: 120), () async {
      try {
        final result = await loader(request);
        if (!mounted || requestKey != key) return;
        setState(() {
          plan = result;
          final current = records(
            jsonMap(result[critical ? 'critical' : 'normal'])['parts'],
          );
          if (current.isNotEmpty) lastParts = current;
          responseKey = key;
          draft.useFavored(jsonMap(result['favored']), context.language);
          _schedule();
        });
      } catch (_) {
        if (!mounted || requestKey != key) return;
        setState(() => failed = true);
      }
    });
  }

  void _change(VoidCallback apply) {
    setState(() {
      apply();
      _schedule();
    });
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  bool get _flourishTargetReady {
    final targets = _flourishTargets;
    final keys = targets.map((label) => label.toLowerCase()).toSet();
    return targets.length <= 20 &&
        targets.every((label) => label.length <= 100) &&
        keys.length == targets.length &&
        !keys.contains(target.toLowerCase());
  }

  bool get _flourishMovementReady =>
      combat['reactionUsed'] != true &&
      jsonMap(bard['combatStats'])['speed'] != 0;

  bool get _costReady {
    final inspiration = integer(bard['inspiration']);
    return (draft.smiteSlot == null ||
            melee && integer(slot?['remaining']) > 0) &&
        (draft.divineFeature == null ||
            divine != null && cleric['divineStrikeReady'] == true) &&
        (!draft.stun ||
            melee && integer(jsonMap(weapon['stunning'])['remaining']) > 0) &&
        (!draft.psychic || psychicReady && inspiration > 0) &&
        (draft.flourish == null ||
            flourishReady &&
                (inspiration > 0 || draft.master) &&
                (draft.flourish != 'slashing' || _flourishTargetReady) &&
                (!draft.move || _flourishMovementReady)) &&
        (draft.favored?.ready ?? true) &&
        (creature || _classOptions().isEmpty);
  }

  bool _ready(bool isCritical) =>
      widget.ready &&
      !widget.busy &&
      !rolling &&
      _costReady &&
      (!widget.charmed ||
          clinch['targetNotCharmer'] == true ||
          draft.notCharmer) &&
      (widget.loadPreview == null ||
          responseKey != null &&
              responseKey == requestKey &&
              jsonMap(plan[isCritical ? 'critical' : 'normal'])['ready'] ==
                  true);

  Future<void> _roll(bool critical) async {
    if (!_ready(critical)) return;
    setState(() => rolling = true);
    try {
      final saved = await widget.command('wild-shape-roll', {
        ..._selection(),
        'kind': 'damage',
        'hit': true,
        'critical': critical,
      });
      if (saved && mounted) _change(() => draft.favored = null);
    } finally {
      if (mounted) setState(() => rolling = false);
    }
  }

  Widget _check(
    String label,
    bool value,
    ValueChanged<bool> change, {
    bool enabled = true,
  }) => CheckboxListTile(
    dense: true,
    visualDensity: VisualDensity.compact,
    contentPadding: EdgeInsets.zero,
    controlAffinity: ListTileControlAffinity.leading,
    title: Text(label),
    value: value,
    onChanged: !enabled || widget.busy
        ? null
        : (value) => _change(() => change(value == true)),
  );

  List<Widget> _classFields(BuildContext context) {
    final l = context.l, language = context.language;
    final smite = melee && weapon['smite'] == true;
    final stun = jsonMap(weapon['stunning']);
    final inspiration = integer(bard['inspiration']);
    final selected = divine;
    final types = jsonList(selected?['types']).whereType<String>().toList();
    final favored = draft.favored;
    final canEdit = !widget.busy;
    return [
      if (creature && favored != null)
        for (final field in favored.fields(() => _change(() {})))
          IgnorePointer(ignoring: widget.busy, child: field),
      if (smite || draft.smiteSlot != null) ...[
        selector<String>(
          l('至圣斩法术位', 'Divine Smite slot'),
          draft.smiteSlot ?? '',
          {
            '': l('不加入至圣斩', 'No Divine Smite'),
            for (final row in slots)
              row['id'] as String: spellSlotLabel(row, language),
          },
          canEdit
              ? (id) => _change(() {
                  draft.smiteSlot = id == null || id.isEmpty ? null : id;
                  draft.undead = false;
                })
              : null,
          disabled: slots
              .where((row) => !creature || integer(row['remaining']) == 0)
              .map((row) => row['id'] as String)
              .toSet(),
        ),
        if (draft.smiteSlot != null)
          _check(
            l('目标是不死生物或邪魔（额外 1d8）', 'Target is undead or a fiend (+1d8)'),
            draft.undead,
            (value) => draft.undead = value,
            enabled: creature,
          ),
      ],
      if (strikes.isNotEmpty || draft.divineFeature != null)
        selector<String>(
          l('神圣打击', 'Divine Strike'),
          draft.divineFeature ?? '',
          {
            '': l('不加入神圣打击', 'No Divine Strike'),
            for (final row in strikes)
              '${row['featureId']}': ruleName(row, language: language),
          },
          canEdit
              ? (id) => _change(() {
                  draft.divineFeature = id == null || id.isEmpty ? null : id;
                  draft.divineType = jsonList(
                    divine?['types'],
                  ).whereType<String>().firstOrNull;
                })
              : null,
          disabled: creature && cleric['divineStrikeReady'] == true
              ? const {}
              : strikes.map((row) => '${row['featureId']}').toSet(),
        ),
      if (types.length > 1)
        selector<String>(
          l('神圣打击伤害类型', 'Divine Strike damage type'),
          draft.divineType,
          {for (final type in types) type: damageName(type, language)},
          canEdit && creature
              ? (type) => _change(() => draft.divineType = type)
              : null,
        ),
      if (melee && stun.isNotEmpty || draft.stun)
        _check(
          l(
            '震慑拳：消耗 1 气，记录目标体质豁免',
            'Stunning Strike: spend 1 ki and record the target CON save',
          ),
          draft.stun,
          (value) => draft.stun = value,
          enabled: draft.stun || creature && integer(stun['remaining']) > 0,
        ),
      if (bard['psychicBlades'] == true || draft.psychic)
        _check(
          l('心灵之刃：消耗 1 次激励', 'Psychic Blades: spend 1 inspiration use'),
          draft.psychic,
          (value) => draft.psychic = value,
          enabled: draft.psychic || creature && psychicReady && inspiration > 0,
        ),
      if (bard['flourish'] == true || draft.flourish != null) ...[
        selector<String>(
          l('剑舞', 'Blade Flourish'),
          draft.flourish ?? '',
          {
            '': l('不加入剑舞', 'No Flourish'),
            'defensive': l('防御 · AC 加值', 'Defensive · AC'),
            'slashing': l('挥砍 · 附近目标', 'Slashing · nearby targets'),
            'mobile': l('机动 · 推离与移动', 'Mobile · push and move'),
          },
          canEdit
              ? (choice) => _change(() {
                  draft.flourish = choice == null || choice.isEmpty
                      ? null
                      : choice;
                  draft.master = false;
                  draft.slashingTargets = '';
                  draft.move = false;
                })
              : null,
          disabled:
              creature &&
                  flourishReady &&
                  (inspiration > 0 || bard['masterFlourish'] == true)
              ? const {}
              : const {'defensive', 'slashing', 'mobile'},
        ),
        if (!widget.attackAction)
          note(
            l(
              '剑舞需要攻击动作。多重攻击、吞咽、附赠攻击和机会攻击不满足条件。',
              'Flourish needs the Attack action. Multiattack, Swallow, bonus attacks and opportunity attacks do not qualify.',
            ),
          ),
        if (draft.flourish != null) ...[
          if (bard['masterFlourish'] == true)
            _check(
              l('大师剑舞：d6，不消耗激励', 'Master’s Flourish: d6, no inspiration cost'),
              draft.master,
              (value) => draft.master = value,
            ),
          if (draft.flourish == 'slashing') ...[
            TextFormField(
              enabled: !widget.busy,
              decoration: InputDecoration(
                labelText: l(
                  '其他可见且在自身 5 尺内的目标（逗号分隔）',
                  'Other visible targets within 5 ft of you (comma separated)',
                ),
              ),
              onChanged: (value) =>
                  _change(() => draft.slashingTargets = value),
              initialValue: draft.slashingTargets,
            ),
            if (!_flourishTargetReady)
              note(
                l(
                  '最多输入 20 个不同的附近目标，排除本击主目标。每个名称最多 100 字。',
                  'Enter up to 20 distinct nearby targets, excluding the primary target. Limit each name to 100 characters.',
                ),
                color: danger,
              ),
          ],
          if (draft.flourish == 'mobile')
            _check(
              l(
                '消耗反应，按步行速度移至目标 5 尺内的空位',
                'Spend reaction now to move up to walking speed to an unoccupied space within 5 ft of target',
              ),
              draft.move,
              (value) => draft.move = value,
              enabled: draft.move || _flourishMovementReady,
            ),
          note(
            l(
              '暴击附伤与效果分骰，AC、推离距离和附近目标伤害使用第一颗剑舞骰。',
              'Critical damage rolls separately. AC, push distance and nearby damage use the first Flourish die.',
            ),
          ),
        ],
      ],
    ];
  }

  List<Widget> _domainFields(BuildContext context) {
    final l = context.l;
    final uses = integer(cleric['channel']);
    final canMaximize =
        jsonMap(plan[critical ? 'critical' : 'normal'])['canMaximize'] == true;
    final graves = {
      for (final row in records(plan['graves'])) '${row['id']}': row,
    };
    final grave = graves[draft.graveId];
    return [
      if (canMaximize || draft.maximize) ...[
        _check(
          l(
            '毁灭狂怒：雷鸣／闪电取最大值 · $uses 次',
            'Destructive Wrath: maximize thunder / lightning · $uses left',
          ),
          draft.maximize,
          (value) => draft.maximize = value,
          enabled: draft.maximize || canMaximize && uses > 0,
        ),
        if (draft.maximize)
          note(
            l(
              '本次伤害消耗 1 次引导神力，其他类型照常掷骰。',
              'This roll spends 1 Channel Divinity. Other damage types roll normally.',
            ),
          ),
      ],
      if (graves.isNotEmpty || draft.graveId != null)
        selector<String>(
          l('往墓之途目标', 'Path to the Grave target'),
          draft.graveId ?? '',
          {
            '': l('本击不使用诅咒', 'No curse for this attack'),
            if (draft.graveId != null && grave == null)
              draft.graveId!: l('当前诅咒无法使用', 'The current curse is unavailable'),
            for (final row in graves.entries)
              row.key:
                  "${row.value['target']} · ${row.value['status'] == 'hit' ? l('已绑定命中', 'hit recorded') : l('等待首次命中', 'awaiting first hit')}",
          },
          widget.busy
              ? null
              : (id) => _change(() {
                  draft.graveId = id == null || id.isEmpty ? null : id;
                  draft.firstHit = false;
                  draft.protection.clear();
                }),
          disabled: draft.graveId != null && grave == null
              ? {draft.graveId!}
              : const {},
        ),
      if (grave != null) ...[
        if (grave['status'] == 'active')
          _check(
            l(
              '本击是诅咒后你或盟友对该目标的首次命中',
              'This is the next hit on this target by you or an ally after the curse',
            ),
            draft.firstHit,
            (value) => draft.firstHit = value,
          ),
        note(
          l(
            '按目标当前抗性或免疫选择，易伤只计算一次。',
            'Select the target’s current resistance or immunity. Vulnerability applies once.',
          ),
        ),
        for (final type in damageTypes)
          selector<String>(
            l(
              '目标 · ${damageName(type, context.language)}',
              'Target · ${damageName(type, context.language)}',
            ),
            draft.protection[type] ?? 'normal',
            {
              'normal': l('无抗性／已有易伤', 'No resistance / already vulnerable'),
              'resistant': l('抗性', 'Resistance'),
              'immune': l('免疫', 'Immunity'),
            },
            widget.busy
                ? null
                : (choice) => _change(
                    () => draft.protection[type] = choice ?? 'normal',
                  ),
          ),
      ],
    ];
  }

  String _partLabel(BuildContext context, Json part) {
    final count = integer(part['count']), bonus = integer(part['bonus']);
    final dice = count > 0
        ? "${count}d${part['die']}${bonus == 0 ? '' : signed(bonus)}"
        : '$bonus';
    final damage = damageName(part['damageType'], context.language);
    final maximized = part['maximized'] == true
        ? context.l('（最大）', ' (maximum)')
        : '';
    return "${ruleName(part, language: context.language)} $dice $damage$maximized";
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    if (naturalMiss) return const SizedBox.shrink();
    final fields = _classFields(context);
    final domain = _domainFields(context);
    final exact = records(
      jsonMap(plan[critical ? 'critical' : 'normal'])['parts'],
    );
    final recorded = widget.strike['attackId'] != null;
    final followUp = widget.attack['bonusId'] != null;
    final swallow = widget.strike['swallow'] != null;
    return Column(
      key: const ValueKey('natural-damage'),
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 6,
      children: [
        if (recorded && widget.charmed && clinch['targetNotCharmer'] != true)
          _check(
            l('$target 并未魅惑我', '$target is not charming me'),
            draft.notCharmer,
            (value) => draft.notCharmer = value,
          ),
        if (widget.showDamageActions)
          Wrap(
            spacing: 7,
            runSpacing: 5,
            children: [
              if (!critical)
                actionButton(
                  followUp
                      ? l('附赠攻击命中伤害', 'Bonus attack hit damage')
                      : swallow
                      ? l('吞咽命中伤害', 'Swallow hit damage')
                      : recorded
                      ? l('形态命中伤害', 'Hit damage')
                      : l('命中伤害', 'Hit damage'),
                  _ready(false) ? () => _roll(false) : null,
                  primary: true,
                ),
              actionButton(
                followUp
                    ? l('附赠攻击重击伤害', 'Bonus attack critical damage')
                    : swallow
                    ? l('吞咽暴击伤害', 'Swallow critical damage')
                    : recorded
                    ? l('形态重击伤害', 'Critical damage')
                    : l('暴击伤害', 'Critical damage'),
                _ready(true) ? () => _roll(true) : null,
              ),
            ],
          ),
        if (fields.isNotEmpty)
          V4Panel(
            padding: const EdgeInsets.all(9),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 6,
              children: [
                PanelTitle(
                  Icons.auto_awesome_outlined,
                  l('随此击结算', 'Resolve with this hit'),
                ),
                ...fields,
                note(l('确认命中后随伤害一起扣费。', 'Costs are paid with hit damage.')),
              ],
            ),
          ),
        if (domain.isNotEmpty)
          V4Panel(
            padding: const EdgeInsets.all(9),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 6,
              children: domain,
            ),
          ),
        if (exact.isNotEmpty)
          note(
            "${l('本次伤害骰组', 'Damage groups')} · ${exact.map((part) => _partLabel(context, part)).join(' + ')}",
            color: arcane,
          ),
        if (failed)
          actionButton(
            l('预览加载失败，重试', 'Preview unavailable, retry'),
            widget.busy ? null : () => setState(() => _schedule(retry: true)),
          )
        else if (widget.loadPreview != null && responseKey == null)
          note(l('正在计算伤害骰组…', 'Calculating damage groups…'))
        else if (widget.loadPreview != null &&
            jsonMap(plan[critical ? 'critical' : 'normal'])['ready'] != true)
          note(
            l(
              '附伤选项需要确认或不适用于此击。',
              'Confirm the damage options or adjust them for this hit.',
            ),
            color: danger,
          ),
      ],
    );
  }
}
