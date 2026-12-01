import 'dart:convert';
import 'dart:math';

import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_arcane_recovery.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'native_dice_overlay.dart';
import 'rules_client.dart';
import 'theme.dart';

enum _RestKind { short, long }

class NativeRest extends StatefulWidget {
  const NativeRest({
    super.key,
    required this.plan,
    required this.tracked,
    required this.busy,
    required this.action,
    this.prepare,
    this.showHeading = true,
  });

  final Json plan;
  final bool tracked, busy, showHeading;
  final Future<bool> Function(Json) action;
  final VoidCallback? prepare;

  @override
  State<NativeRest> createState() => _NativeRestState();
}

class _NativeRestState extends State<NativeRest> {
  _RestKind? preview, finished;
  Json? beforeRest, afterRest, queued;
  String? intent;
  bool running = false, song = false, arcane = false;
  ArcaneRecoveryDraft? draft;
  final allocation = <String, int>{}, recovery = <String, int>{};
  String? hitDieReceipt;

  Json get plan => widget.plan;
  Json get current => jsonMap(plan['current']);
  Json get recoveryPlan => jsonMap(plan['recovery']);
  bool get locked => running || widget.busy;
  bool get dead => plan['life'] == 'dead';
  bool get unallocated => current['unallocated'] == true;
  bool get needsAllocation =>
      unallocated || recoveryPlan['unallocated'] == true;
  bool get mayLongRest => plan['life'] == 'alive' && !needsAllocation;
  int get budget => integer(plan['budget']);

  Map<String, int> _defaultRecovery() {
    var capacity = budget;
    final result = <String, int>{};
    for (final pool in records(recoveryPlan['pools'])) {
      final amount = min(integer(pool['used']), capacity);
      result['${pool['id']}'] = amount;
      capacity -= amount;
    }
    return result;
  }

  @override
  void didUpdateWidget(NativeRest oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.plan['revision'] == plan['revision']) return;
    if (beforeRest != null &&
        afterRest == null &&
        beforeRest!['revision'] != plan['revision']) {
      afterRest = plan;
    }
    if (preview == _RestKind.long &&
        jsonEncode(oldWidget.plan['recovery']) !=
            jsonEncode(plan['recovery'])) {
      recovery
        ..clear()
        ..addAll(_defaultRecovery());
    }
    if (preview == _RestKind.short &&
        jsonEncode(oldWidget.plan['slots']) != jsonEncode(plan['slots'])) {
      arcane = false;
      draft = ArcaneRecoveryDraft(
        recoverableArcaneSlots(plan['slots']),
        integer(jsonMap(plan['arcane'])['budget']),
      );
    }
    if (jsonMap(plan['song'])['eligible'] != true) song = false;
    if (jsonMap(plan['arcane'])['available'] != true) arcane = false;
  }

  void _preview(_RestKind kind) => setState(() {
    preview = kind;
    finished = null;
    hitDieReceipt = null;
    song = false;
    arcane = false;
    final details = jsonMap(plan['arcane']);
    draft = ArcaneRecoveryDraft(
      recoverableArcaneSlots(plan['slots']),
      integer(details['budget']),
    );
    recovery
      ..clear()
      ..addAll(_defaultRecovery());
  });

  Future<Json?> _submit(
    String key,
    Json Function() create, {
    bool versioned = true,
  }) async {
    if (locked) return null;
    final version = jsonEncode([plan['revision'], key]);
    if (version != intent || queued == null) {
      intent = version;
      queued = {
        ...create(),
        if (versioned) ...{
          'requestId': requestId(),
          'expectedRevision': plan['revision'],
        },
      };
    }
    final action = queued!;
    setState(() => running = true);
    try {
      if (!await widget.action(action)) return null;
      queued = null;
      return action;
    } finally {
      if (mounted) setState(() => running = false);
    }
  }

  Future<void> _hitDie(int die, String? pool) async {
    final con = integer(plan['con']);
    final action = await _submit('hit-die:$pool:$die', () {
      final roll = Random.secure().nextInt(die) + 1;
      showNativeDice(context, die, [roll]);
      return {
        'type': 'spendHitDie',
        if (pool == null) 'healing': max(0, roll + con),
        if (pool != null) ...{'classId': pool, 'roll': roll},
      };
    });
    if (action == null || !mounted) return;
    final roll = action['roll'];
    setState(() {
      finished = null;
      hitDieReceipt = roll is int
          ? '生命骰 d$die 掷出 $roll，体质调整 ${signed(con)}，治疗 ${max(0, roll + con)}'
          : '生命骰 d$die · 治疗 ${action['healing']}';
    });
  }

  Future<void> _finish(_RestKind kind, Map<String, int> recovery) async {
    final prior = plan;
    final action = kind == _RestKind.long
        ? {
            'type': 'longRest',
            'endConcentration': true,
            'recoverHitDice': recovery,
          }
        : {
            'type': 'shortRest',
            if (arcane) 'arcaneRecovery': draft?.selection,
            if (song) 'songOfRest': <String, dynamic>{},
          };
    if (await _submit(jsonEncode(action), () => action) == null || !mounted) {
      return;
    }
    setState(() {
      beforeRest = prior;
      afterRest = prior['revision'] != plan['revision'] ? plan : null;
      finished = kind;
      preview = null;
      hitDieReceipt = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (plan.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.showHeading)
          const PanelTitle(Icons.hotel_outlined, '休息与生命骰', color: brass),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            actionButton(
              '短休',
              locked || dead ? null : () => _preview(_RestKind.short),
            ),
            actionButton(
              '长休',
              locked || !mayLongRest
                  ? null
                  : widget.tracked
                  ? () => _preview(_RestKind.long)
                  : () => _finish(_RestKind.long, _defaultRecovery()),
              primary: true,
            ),
          ],
        ),
        if (hitDieReceipt case final String receipt)
          note(receipt, color: success),
        if (finished != null) _receipt(beforeRest!),
        if (recoveryPlan['unallocated'] == true && !unallocated)
          note('本体旧档的生命骰尚未分配。恢复原形并完成分配后可结算长休。', color: danger),
        ExpansionTile(
          key: ValueKey(unallocated),
          initiallyExpanded: unallocated,
          tilePadding: EdgeInsets.zero,
          title: Text(unallocated ? '分配旧档生命骰' : '生命骰与休息选项'),
          childrenPadding: const EdgeInsets.only(bottom: 8),
          expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (unallocated) _allocate(),
            ..._hitDice(),
            if (!widget.tracked)
              Align(
                alignment: Alignment.centerLeft,
                child: actionButton(
                  '调整生命骰恢复',
                  locked || !mayLongRest
                      ? null
                      : () => _preview(_RestKind.long),
                ),
              ),
          ],
        ),
        if (preview case final _RestKind kind)
          V4Panel(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: _previewFields(kind),
            ),
          ),
      ],
    );
  }

  List<Widget> _hitDice() {
    final pools = records(current['pools']);
    final legacy = integer(plan['legacyDie']);
    final canSpend = !locked && !dead && !unallocated;
    return [
      note('体质调整 ${signed(integer(plan['con']))}'),
      for (final row in pools)
        ListTile(
          contentPadding: EdgeInsets.zero,
          dense: true,
          title: Text(
            '${row['name']} · d${row['die']} · ${max(0, integer(row['total']) - integer(row['used']))} / ${row['total']}',
          ),
          subtitle:
              row['inactive'] == true ||
                  integer(row['used']) > integer(row['total'])
              ? Text('已用 ${row['used']} 枚，保留该职业的历史消耗。')
              : null,
          trailing: actionButton(
            '掷生命骰',
            !canSpend ||
                    row['inactive'] == true ||
                    integer(row['used']) >= integer(row['total'])
                ? null
                : () => _hitDie(integer(row['die']), '${row['id']}'),
          ),
        ),
      if (pools.isEmpty)
        ListTile(
          contentPadding: EdgeInsets.zero,
          dense: true,
          title: Text('生命骰 ${current['remaining']} / ${current['total']}'),
          subtitle: legacy == 0
              ? const Text('此档案缺少职业生命骰数据。')
              : Text('d$legacy'),
          trailing: legacy == 0
              ? null
              : actionButton(
                  '掷生命骰',
                  canSpend && integer(current['remaining']) > 0
                      ? () => _hitDie(legacy, null)
                      : null,
                ),
        ),
    ];
  }

  Widget _allocate() {
    final pools = records(current['pools']);
    final required = integer(current['used']);
    final used = {
      for (final row in pools)
        '${row['id']}': allocation['${row['id']}'] ?? integer(row['used']),
    };
    final allocated = used.values.fold(0, (sum, amount) => sum + amount);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note('保留已有的职业消耗记录，并把旧档已消耗的生命骰补齐至 $required 枚。已分配 $allocated 枚。'),
        for (final row in pools)
          _quantity(
            '${row['name']} d${row['die']}',
            used[row['id']]!,
            min: integer(row['used']),
            max: min(20, used[row['id']]! + required - allocated),
            onChange: (value) =>
                setState(() => allocation['${row['id']}'] = value),
          ),
        actionButton(
          '保存分配',
          locked || allocated != required
              ? null
              : () async {
                  final saved = await _submit(
                    jsonEncode(used),
                    () => {'type': 'allocateHitDice', 'used': used},
                    versioned: false,
                  );
                  if (saved != null && mounted) setState(allocation.clear);
                },
        ),
      ],
    );
  }

  List<Widget> _previewFields(_RestKind kind) {
    final long = kind == _RestKind.long;
    final chosen = recovery.values.fold(0, (sum, amount) => sum + amount);
    final songPlan = jsonMap(plan['song']);
    final arcanePlan = jsonMap(plan['arcane']);
    final slots = records(plan['slots']);
    final resources = records(plan['resources']).where(
      (row) => (long || row['reset'] == 'short') && integer(row['used']) > 0,
    );
    return [
      PanelTitle(
        long ? Icons.dark_mode_outlined : Icons.wb_sunny_outlined,
        long ? '长休恢复预览' : '短休恢复预览',
        color: brass,
      ),
      note(long ? '恢复生命、普通法术位和契约位，结束专注并清除临时生命。' : '恢复契约位和短休资源。先掷生命骰，再结算本次休息。'),
      if (!long && arcanePlan.isNotEmpty) ...[
        if (arcanePlan['available'] == true && draft!.slots.isNotEmpty)
          settlementCheck('本次短休使用奥术回想', arcane, (value) {
            if (!locked) setState(() => arcane = value);
          })
        else
          note(
            arcanePlan['available'] == true ? '当前没有可恢复的法术位。' : '当前无法使用奥术回想。',
          ),
        if (arcane)
          ...draft!.fields(
            () => setState(() {}),
            busy: locked,
            language: context.language,
          ),
      ],
      if (!long && songPlan.isNotEmpty)
        if (songPlan['eligible'] == true)
          settlementCheck('我完成并听见休憩曲，额外恢复 1d${songPlan['die']}', song, (value) {
            if (!locked) setState(() => song = value);
          })
        else
          note('休憩曲 · 需要先用生命骰恢复生命，且能够表演并听见。'),
      if (plan['defensiveField'] case final int uses)
        note(long ? '防护场恢复至 $uses 次。' : '防护场次数在长休恢复。'),
      if (plan['signature'] == true) note('恢复两个招牌法术各自一次免位施放。'),
      if (!long && integer(plan['sorceryRecovery']) > 0)
        note('术法恢复 · 恢复 ${plan['sorceryRecovery']} 术法点。'),
      if (slots.any((slot) => slot['created'] == true))
        note(long ? '临时创造的法术位在长休后消失。' : '短休保留临时创造的法术位。'),
      for (final row in resources) note('${ruleName(row)} · 恢复 ${row['used']}'),
      if (long) ...[
        if (plan['form'] case final String form)
          note(switch (form) {
            'remains' => '长休后仍处于荒野形态，恢复该形态的生命和生命骰。',
            'underlying' => '变形术在长休中结束，恢复其下方荒野形态的生命和生命骰。',
            _ => '形态在长休中结束，恢复本体的生命和生命骰。',
          }),
        note('恢复生命骰 · 已选 $chosen / $budget 枚。'),
        if (records(recoveryPlan['pools']).isEmpty)
          note('聚合骰池恢复 ${min(budget, integer(recoveryPlan['used']))} 枚。'),
        for (final row in records(recoveryPlan['pools']))
          _quantity(
            '${row['name']} d${row['die']}',
            recovery[row['id']] ?? 0,
            min: 0,
            max: min(
              integer(row['used']),
              (recovery[row['id']] ?? 0) + budget - chosen,
            ),
            onChange: (value) =>
                setState(() => recovery['${row['id']}'] = value),
          ),
      ],
      Wrap(
        spacing: 8,
        children: [
          actionButton(
            '休息已完成，应用恢复',
            locked ||
                    dead ||
                    (long && !mayLongRest) ||
                    (!long &&
                        ((arcane &&
                                (draft?.selection == null ||
                                    arcanePlan['available'] != true)) ||
                            (song && songPlan['eligible'] != true)))
                ? null
                : () => _finish(kind, Map.of(recovery)),
            primary: true,
          ),
          actionButton(
            '取消',
            locked ? null : () => setState(() => preview = null),
          ),
        ],
      ),
    ];
  }

  Widget _quantity(
    String label,
    int value, {
    required int min,
    required int max,
    required ValueChanged<int> onChange,
  }) => Row(
    children: [
      Expanded(child: Text(label)),
      IconButton(
        tooltip: '减少 $label',
        onPressed: locked || value <= min ? null : () => onChange(value - 1),
        icon: const Icon(Icons.remove),
      ),
      Text('$value'),
      IconButton(
        tooltip: '增加 $label',
        onPressed: locked || value >= max ? null : () => onChange(value + 1),
        icon: const Icon(Icons.add),
      ),
    ],
  );

  Widget _receipt(Json before) {
    final plan = afterRest ?? before;
    final long = finished == _RestKind.long;
    final latest = jsonMap(plan['latestSong']);
    final songChanged =
        !long &&
        latest.isNotEmpty &&
        latest['id'] != jsonMap(before['latestSong'])['id'];
    final rows = <(String, Object?, Object?)>[
      (
        '生命',
        '${before['hp']} / ${before['maxHp']}',
        '${plan['hp']} / ${plan['maxHp']}',
      ),
      ('临时生命', before['tempHp'], plan['tempHp']),
      (
        '剩余生命骰',
        jsonMap(before['current'])['remaining'],
        jsonMap(plan['current'])['remaining'],
      ),
    ];
    final newSlots = {for (final row in records(plan['slots'])) row['id']: row};
    for (final row in records(before['slots'])) {
      final next = newSlots[row['id']];
      rows.add((
        '${row['label']} · ${circle(row['level'])}',
        '${row['remaining']} / ${row['total']}',
        next == null ? '已结束' : '${next['remaining']} / ${next['total']}',
      ));
    }
    final newResources = {
      for (final row in records(plan['resources'])) row['id']: row,
    };
    for (final row in records(before['resources'])) {
      final next = newResources[row['id']];
      if (next != null)
        rows.add((
          ruleName(row),
          integer(row['max']) - integer(row['used']),
          integer(next['max']) - integer(next['used']),
        ));
    }
    final currentEffects = jsonList(plan['effects']).toSet();
    final ended = jsonList(
      before['effects'],
    ).where((id) => !currentEffects.contains(id)).length;
    return V4Panel(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(long ? '长休已完成' : '短休已完成', color: success),
          for (final (name, old, next) in rows)
            if (old != next) note('$name · $old → $next'),
          if (before['focus'] != null && before['focus'] != plan['focus'])
            note('专注已结束。'),
          if (ended > 0) note('结束了 $ended 项持续效果。'),
          if (songChanged) note('${latest['summary']}', color: success),
          if (long && widget.prepare != null)
            actionButton('准备法术', widget.prepare),
        ],
      ),
    );
  }
}
