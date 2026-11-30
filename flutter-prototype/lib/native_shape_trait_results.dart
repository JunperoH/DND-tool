import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _drainReasons = {
  'self': ('已花 5 尺移动脱离', 'Detached using 5 ft. of movement'),
  'creature-action': ('已由生物用动作移除', 'Removed by a creature using its action'),
  'target-dead': ('目标已死亡', 'The target died'),
  'form-ended': ('形态结束，附着解除', 'The form ended and attachment ended'),
};

class NativeShapeTraitResults extends StatelessWidget {
  const NativeShapeTraitResults({
    super.key,
    required this.traits,
    required this.busy,
    required this.command,
  });

  final Json traits;
  final bool busy;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final clouds = records(traits['inkClouds']);
    final drains = records(traits['bloodDrains']);
    final waterDamage = jsonMap(traits['waterDamage']);
    if (clouds.isEmpty && drains.isEmpty && waterDamage.isEmpty) {
      return const SizedBox.shrink();
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        PanelTitle(Icons.grain, l('形态区域与失血', 'Form areas and Blood Drain')),
        for (final cloud in clouds)
          _ShapeTraitRecord(
            key: ValueKey(('ink', cloud['id'])),
            kind: 'ink',
            record: cloud,
            busy: busy,
            command: command,
          ),
        for (final drain in drains)
          _ShapeTraitRecord(
            key: ValueKey(('drain', drain['id'])),
            kind: 'drain',
            record: drain,
            busy: busy,
            command: command,
          ),
        if (waterDamage.isNotEmpty)
          note(
            l(
              '最近一次遇水伤害 · ${waterDamage['total']} 点寒冷伤害',
              'Latest water exposure · ${waterDamage['total']} cold damage',
            ),
          ),
      ],
    );
  }
}

class _ShapeTraitRecord extends StatefulWidget {
  const _ShapeTraitRecord({
    super.key,
    required this.kind,
    required this.record,
    required this.busy,
    required this.command,
  });

  final String kind;
  final Json record;
  final bool busy;
  final SettleSpell command;

  @override
  State<_ShapeTraitRecord> createState() => _ShapeTraitRecordState();
}

class _ShapeTraitRecordState extends State<_ShapeTraitRecord> {
  var _seconds = '6', _method = 'self';
  var _current = false, _detachConfirmed = false;
  var _sending = false, _failed = false;

  Json get record => widget.record;
  bool get busy => widget.busy || _sending;
  bool get applied => record['applied'] == true;
  bool get selfReady => record['selfReady'] == true;

  @override
  void didUpdateWidget(covariant _ShapeTraitRecord oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.record['selfReady'] != record['selfReady'] ||
        oldWidget.record['attached'] != record['attached']) {
      _detachConfirmed = false;
    }
    if (oldWidget.record['active'] != record['active']) {
      _current = false;
    }
  }

  Future<void> _send(String ability, Json input) async {
    if (busy) return;
    setState(() {
      _sending = true;
      _failed = false;
    });
    var saved = false;
    try {
      saved = await widget.command(ability, input);
    } finally {
      if (mounted) {
        setState(() {
          _sending = false;
          _failed = !saved;
          if (saved && ability == 'wild-shape-ink-dispersed') _current = false;
          if (saved && ability == 'wild-shape-drain-detach')
            _detachConfirmed = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => V4Panel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 7,
      children: [
        if (widget.kind == 'ink') ..._ink(context) else ..._drain(context),
        if (_failed)
          note(
            context.l(
              '未能保存，请核对触发时机和上一次结果。',
              'Could not save. Check the trigger and the previous result.',
            ),
            color: danger,
          ),
      ],
    ),
  );

  List<Widget> _ink(BuildContext context) {
    final l = context.l;
    final active = record['active'] == true;
    final seconds = int.tryParse(_seconds);
    final canAdvance = seconds != null && seconds >= 1 && seconds <= 86400;
    return [
      PanelTitle(
        Icons.blur_on,
        '${record['location']} · ${l('墨云', 'Ink Cloud')}',
      ),
      note(
        active
            ? l(
                '半径 ${record['radius']} 尺 · 重度遮蔽 · 剩余 ${record['remainingSeconds']} 秒',
                '${record['radius']} ft. radius · Heavily obscured · ${record['remainingSeconds']} seconds left',
              )
            : record['reason'] == 'current'
            ? l('强水流已驱散', 'Dispersed by a significant current')
            : l('一分钟时限已到', 'One-minute duration expired'),
        color: arcane,
      ),
      note(
        l(
          '区域固定在释放位置。按生物的位置和感官判断视线与隐匿。',
          'The cloud stays where released. Resolve sight and hiding from creature positions and senses.',
        ),
      ),
      actionButton(
        record['dashUsed'] == true
            ? l('附赠疾走已用', 'Bonus Dash used')
            : l('墨云后附赠疾走', 'Bonus Dash after ink'),
        busy || record['dashReady'] != true
            ? null
            : () => _send('wild-shape-ink-dash', {'id': record['id']}),
      ),
      if (active) ...[
        Wrap(
          spacing: 8,
          runSpacing: 6,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            SizedBox(
              width: 200,
              child: settlementInput(
                l('墨云经过秒数', 'Seconds elapsed for ink'),
                (value) => setState(() => _seconds = value),
                initial: _seconds,
                numeric: true,
                limit: 5,
                enabled: !busy,
              ),
            ),
            actionButton(
              l('推进墨云时间', 'Advance time'),
              busy || !canAdvance
                  ? null
                  : () => _send('wild-shape-ink-time', {'seconds': seconds}),
            ),
          ],
        ),
        settlementCheck(
          l('强水流实际驱散了此墨云', 'A significant current dispersed this cloud'),
          _current,
          busy ? null : (value) => setState(() => _current = value),
        ),
        actionButton(
          l('记录水流驱散', 'Record dispersal'),
          busy || !_current
              ? null
              : () => _send('wild-shape-ink-dispersed', {
                  'id': record['id'],
                  'currentConfirmed': true,
                }),
        ),
      ],
      _apply(
        l('同步区域记录', 'Confirm area record'),
        l('区域记录已同步', 'Area record confirmed'),
      ),
      if (!active) _close(l('关闭墨云记录', 'Close Ink Cloud'), applied),
    ];
  }

  List<Widget> _drain(BuildContext context) {
    final l = context.l;
    final attached = record['attached'] == true;
    final turns = jsonList(record['pendingTurns']);
    final result = jsonMap(record['result']);
    final reason = _drainReasons[record['reason']];
    return [
      PanelTitle(
        Icons.water_drop_outlined,
        '${record['target']} · ${l('吸血', 'Blood Drain')}',
      ),
      note(
        attached
            ? l('已附着，期间无法攻击', 'Attached. Cannot attack.')
            : reason == null
            ? l('已脱离', 'Detached')
            : l(reason.$1, reason.$2),
        color: arcane,
      ),
      note(
        l(
          '累计后续失血 ${record['drained']} 点。达到 10 点或目标死亡时，按规则花 5 尺移动脱离。',
          'Ongoing blood loss: ${record['drained']} HP. Spend 5 ft. of movement to detach after draining 10 HP or when the target dies.',
        ),
      ),
      note(
        l(
          '后续失血为 1d4+3 点直接生命流失，跳过临时生命、伤害抗性和重击倍率。',
          'Ongoing 1d4+3 is direct HP loss, without damage resistance, temporary HP or critical dice. Apply it on the target’s sheet.',
        ),
      ),
      if (result.isNotEmpty)
        note(
          l(
            '最近一次失血 · ${result['die']} + 3 = ${result['total']} 点 · ${result['applied'] == true ? '已落实' : '待落实'}',
            'Latest blood loss · ${result['die']} + 3 = ${result['total']} HP · ${result['applied'] == true ? 'Applied' : 'Pending'}',
          ),
          color: result['applied'] == true ? muted : arcane,
        ),
      if (turns.isNotEmpty) ...[
        note(
          l(
            '有 ${turns.length} 次回合开始失血待结算。',
            '${turns.length} turn-start blood loss results pending.',
          ),
        ),
        actionButton(
          l('掷回合开始失血', 'Resolve turn-start blood loss'),
          busy || !applied
              ? null
              : () => _send('wild-shape-drain-tick', {
                  'id': record['id'],
                  'triggerTurn': turns.first,
                }),
          primary: true,
        ),
      ],
      _apply(
        l('同步目标记录', 'Confirm target record'),
        l('目标记录已同步', 'Target record confirmed'),
      ),
      if (attached)
        ..._detach(context)
      else
        _close(l('关闭吸血记录', 'Close Blood Drain'), applied && turns.isEmpty),
    ];
  }

  List<Widget> _detach(BuildContext context) {
    final l = context.l;
    final reason = switch (_method) {
      'self' => l(
        '确认脱离，应用会扣除 5 尺移动',
        'Confirm detachment uses 5 ft. of movement',
      ),
      'creature-action' => l(
        '已确认生物用动作移除吸血者',
        'Confirm a creature used its action to detach it',
      ),
      _ => l('已确认目标死亡', 'Confirm the target died'),
    };
    return [
      const Divider(height: 14),
      selector<String>(
        l('吸血脱离方式', 'Blood Drain detachment'),
        _method,
        {
          'self': l('自身花费 5 尺移动', 'Spend 5 ft. of movement'),
          'creature-action': l('生物使用动作移除', 'A creature uses its action'),
          'target-dead': l('目标已死亡', 'The target died'),
        },
        busy
            ? null
            : (value) => setState(() {
                _method = value ?? 'self';
                _detachConfirmed = false;
              }),
      ),
      if (_method == 'self' && !selfReady)
        note(
          l(
            '当前无法自行移动脱离。',
            'Self-detachment using movement is currently unavailable.',
          ),
        ),
      settlementCheck(
        reason,
        _detachConfirmed,
        busy || _method == 'self' && !selfReady
            ? null
            : (value) => setState(() => _detachConfirmed = value),
      ),
      actionButton(
        l('记录脱离', 'Record detachment'),
        busy || !_detachConfirmed || _method == 'self' && !selfReady
            ? null
            : () => _send('wild-shape-drain-detach', {
                'id': record['id'],
                'method': _method,
                'confirmed': true,
              }),
      ),
    ];
  }

  Widget _apply(String available, String done) => actionButton(
    applied ? done : available,
    busy || applied
        ? null
        : () => _send('wild-shape-trait-apply', {
            'id': record['id'],
            'kind': widget.kind,
          }),
  );

  Widget _close(String label, bool eligible) => actionButton(
    label,
    busy || !eligible
        ? null
        : () => _send('close-wild-shape-trait', {
            'id': record['id'],
            'kind': widget.kind,
          }),
  );
}
