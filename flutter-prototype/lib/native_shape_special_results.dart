import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_shape_special_actions.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class FormCheckDraft {
  FormCheckDraft({this.outcome = 'roll'});

  String outcome;
  var mode = 'normal', bonus = '0';

  Json? get choice {
    if (outcome.isEmpty) return null;
    if (outcome != 'roll') return {'outcome': outcome};
    final modifier = int.tryParse(bonus.trim());
    return modifier == null || modifier.abs() > 100
        ? null
        : {'bonus': modifier, 'mode': mode};
  }

  List<Widget> fields(
    VoidCallback refresh, {
    DesktopLanguage language = DesktopLanguage.chinese,
    bool enabled = true,
  }) {
    final l = language.text;
    return [
      selector<String>(
        l('目标结算方式', 'Target resolution'),
        outcome,
        {
          'roll': l('应用内掷骰', 'Roll in the app'),
          'passed': l('桌上已判定成功', 'Passed at the table'),
          'failed': l('桌上已判定失败', 'Failed at the table'),
        },
        !enabled
            ? null
            : (value) {
                outcome = value ?? 'roll';
                refresh();
              },
      ),
      if (outcome == 'roll') ...[
        selector<String>(
          l('目标投掷方式', 'Target roll mode'),
          mode,
          settlementModeLabels(language),
          !enabled
              ? null
              : (value) {
                  mode = value ?? 'normal';
                  refresh();
                },
        ),
        settlementInput(
          l('目标加值', 'Target modifier'),
          (value) {
            bonus = value;
            refresh();
          },
          initial: bonus,
          enabled: enabled,
          numeric: true,
          signed: true,
          limit: 4,
        ),
      ],
    ];
  }
}

const _specialNames = {
  'swallow': ('吞咽', 'Swallow'),
  'whelm': ('淹没', 'Whelm'),
  'whirlwind': ('旋风', 'Whirlwind'),
  'burn': ('燃烧', 'Burning'),
};
const _specialStatus = {
  'pending-save': ('待力量豁免', 'Strength save pending'),
  'choose-capture': ('待确认卷入', 'Containment pending'),
  'awaiting-impact': ('待抛飞与碰撞', 'Fling and collision pending'),
  'active': ('效果生效', 'Effect active'),
  'needs-release': ('形态已结束 · 待裁定脱离', 'Form ended · exit pending'),
  'ended': ('效果已结束', 'Effect ended'),
};

const _reasons = {
  'pushed-out': (
    '豁免成功，被推出元素空间',
    'Save passed. Pushed out of the elemental’s space.',
  ),
  'saved': ('豁免成功', 'Save passed'),
  'not-contained': ('未被抓抱或形态已结束', 'Not grappled, or the form ended'),
  'capacity': ('容量由其他目标占用', 'Other targets occupy the capacity'),
  'contact-only': (
    '仅造成接触伤害，目标未点燃',
    'Contact damage only. Target was not ignited.',
  ),
  'form-ended': ('原形态已结束', 'Original form ended'),
  'incapacitated': (
    '形态失能，抓抱结束',
    'The grapple ended when the form became incapacitated',
  ),
  'escaped': ('目标已挣脱', 'Target escaped'),
  'pulled-out': ('援助者已拉出目标', 'The helper pulled out the target'),
  'doused': ('已使用动作扑灭火焰', 'A creature used an action to douse the fire'),
  'released': ('已释放目标', 'Target released'),
  'external': ('外部效果解除', 'Ended by an external effect'),
  'source-ended': ('已按裁定脱离形态', 'Target exited the form as adjudicated'),
  'flung': ('抛飞及碰撞已记录', 'Fling and collision recorded'),
};

class NativeShapeSpecialResults extends StatelessWidget {
  const NativeShapeSpecialResults({
    super.key,
    required this.effects,
    required this.busy,
    required this.command,
  });

  final List<Json> effects;
  final bool busy;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    if (effects.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        PanelTitle(
          Icons.bolt_outlined,
          context.l('形态特殊效果与持续伤害', 'Form effects and ongoing damage'),
        ),
        for (final effect in effects)
          Padding(
            padding: const EdgeInsets.only(bottom: 7),
            child: _ShapeSpecialResult(
              key: ValueKey(effect['id']),
              effect: effect,
              busy: busy,
              command: command,
            ),
          ),
      ],
    );
  }
}

class _ShapeSpecialResult extends StatefulWidget {
  const _ShapeSpecialResult({
    super.key,
    required this.effect,
    required this.busy,
    required this.command,
  });

  final Json effect;
  final bool busy;
  final SettleSpell command;

  @override
  State<_ShapeSpecialResult> createState() => _ShapeSpecialResultState();
}

class _ShapeSpecialResultState extends State<_ShapeSpecialResult> {
  final _save = FormCheckDraft();
  final _impactCheck = FormCheckDraft();
  final _escape = FormCheckDraft();
  final _saveFlags = FormDamageFlags();
  final _impactFlags = FormDamageFlags();
  var _tickFlags = FormDamageFlags();
  var _grappleImmune = false, _restrainedImmune = false;
  var _proneImmune = false, _waterBreathing = false;
  var _distance = '20', _direction = '', _collision = 'none', _struck = '';
  var _collisionProneImmune = false;
  var _method = 'athletics', _action = false, _helper = false;
  var _confirmTurn = false, _confirmDouse = false, _confirmExit = false;
  var _sending = false, _failed = false;

  Json get effect => widget.effect;
  bool get busy => widget.busy || _sending;
  bool get applied => effect['applied'] == true;
  bool get burn => effect['kind'] == 'burn';
  bool get whelm => effect['kind'] == 'whelm';
  bool get swallowing => effect['kind'] == 'swallow';

  @override
  void didUpdateWidget(covariant _ShapeSpecialResult oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (effect['tickTurn'] != oldWidget.effect['tickTurn']) {
      _confirmTurn = false;
      _tickFlags = FormDamageFlags();
    }
    if (effect['status'] != oldWidget.effect['status']) {
      _confirmExit = false;
      _confirmDouse = false;
      _failed = false;
    }
  }

  void _refresh() => setState(() {});

  Future<void> _send(String ability, [Json fields = const {}]) async {
    if (busy) return;
    setState(() {
      _sending = true;
      _failed = false;
    });
    var saved = false;
    try {
      saved = await widget.command(ability, {'id': effect['id'], ...fields});
    } finally {
      if (mounted) {
        setState(() {
          _sending = false;
          _failed = !saved;
          if (saved && ability == 'wild-shape-whelm-escape') {
            _action = false;
            _helper = false;
          }
          if (saved && ability == 'wild-shape-special-tick') {
            _confirmTurn = false;
            _tickFlags = FormDamageFlags();
          }
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final status = effect['status'], active = status == 'active';
    final label = _specialNames[effect['kind']];
    final name = label == null ? '${effect['kind']}' : l(label.$1, label.$2);
    final phase = _specialStatus[status];
    final check = jsonMap(effect['check']);
    final result = jsonMap(effect['result']);
    final impact = jsonMap(effect['impact']);
    final reason = _reasons[effect['reason']];
    final damageType = damageName(effect['damageType'], context.language);
    final tick = effect['tickTurn'];
    final pending = jsonList(effect['pendingTurns']);
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          PanelTitle(Icons.adjust_outlined, '${effect['target']} · $name'),
          Align(
            alignment: Alignment.centerLeft,
            child: Tag(
              phase == null ? '$status' : l(phase.$1, phase.$2),
              color: arcane,
            ),
          ),
          if (swallowing && active)
            note(
              l(
                '目标已被吞入，对来自形态外的攻击和效果具有全身掩护。${effect['blinded'] == true ? ' 目标目盲。' : ''}${effect['restrained'] == true ? ' 目标被束缚。' : ''} ${effect['formula']} 强酸伤害在形态每个回合开始时触发。',
                'The swallowed target has total cover from attacks and effects outside the form.${effect['blinded'] == true ? ' It is blinded.' : ''}${effect['restrained'] == true ? ' It is restrained.' : ''} ${effect['formula']} acid damage triggers at the start of each of the form’s turns.',
              ),
            ),
          if (whelm && active)
            note(
              l(
                '目标被抓抱${effect['restrained'] == true ? '并束缚' : ''}。${effect['waterBreathing'] == true ? '可水下呼吸。' : '无法呼吸，单独跟踪窒息。'} 挣脱 DC 14。',
                'Target is grappled${effect['restrained'] == true ? ' and restrained' : ''}. ${effect['waterBreathing'] == true ? 'It can breathe water.' : 'It cannot breathe. Track suffocation separately.'} Escape DC 14.',
              ),
            ),
          if (status == 'needs-release')
            note(
              l(
                '形态结束后停止触发新酸伤。请裁定目标脱离的位置，已有待结算伤害保留。',
                'The form no longer triggers acid damage. Adjudicate where the target exits. Already triggered damage remains due.',
              ),
            ),
          if (effect['prone'] == true)
            note(
              l(
                '主目标倒地，在倒地记录中跟踪起身。',
                'The primary target is prone. Track standing up in its knockdown record.',
              ),
            ),
          if (check.isNotEmpty)
            _checkResult(
              context,
              check,
              check['purpose'] == 'check'
                  ? l('挣脱检定', 'Escape check')
                  : l('力量豁免', 'Strength save'),
            ),
          if (result.isNotEmpty) _damageResult(context, result),
          if (impact.isNotEmpty) ..._impactResult(context, impact),
          if (status == 'pending-save')
            _saveFields(context, damageType)
          else
            Align(
              alignment: Alignment.centerLeft,
              child: actionButton(
                applied
                    ? l('伤害及状态已落实', 'Target record updated')
                    : l('确认伤害及状态已落实', 'Confirm pending damage and state'),
                busy || applied
                    ? null
                    : () => _send('wild-shape-special-apply'),
              ),
            ),
          if (status == 'choose-capture') _capture(context),
          if (status == 'awaiting-impact') _impactFields(context),
          if (tick != null || pending.isNotEmpty || burn && active)
            _tickFields(context, tick, pending.length, damageType),
          if (whelm && active) _escapeFields(context),
          if (reason != null) note(l(reason.$1, reason.$2)),
          if (active || status == 'needs-release') _endFields(context),
          if (status == 'ended')
            Align(
              alignment: Alignment.centerLeft,
              child: actionButton(
                l('关闭$name记录', 'Close $name record'),
                busy || !applied || pending.isNotEmpty
                    ? null
                    : () => _send('close-wild-shape-special'),
              ),
            ),
          if (_failed)
            note(
              l(
                '保存失败。请查看当前阶段、待落实结果和回合。',
                'Could not save. Check the current stage, unapplied results and turn.',
              ),
              color: danger,
            ),
        ],
      ),
    );
  }

  Widget _checkResult(BuildContext context, Json check, String label) {
    final l = context.l;
    final bonus = check['bonus'];
    final dice = jsonList(check['dice']).join('、');
    final details = check['total'] == null || bonus is! num
        ? l('桌上结果', 'Reported result')
        : '${dice.isEmpty ? '' : '[$dice] ${bonus >= 0 ? '+' : ''}$bonus = '}${check['total']}';
    return note(
      '$label · $details · ${check['passed'] == true ? l('成功', 'Passed') : l('失败', 'Failed')}',
    );
  }

  Widget _damageResult(BuildContext context, Json result) {
    final l = context.l;
    final done = result['applied'] == true;
    final half = result['half'] == true ? l(' · 豁免减半', ' · Half on save') : '';
    return V4Panel(
      padding: const EdgeInsets.all(8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(
            '${result['formula']} [${jsonList(result['dice']).join(', ')}] · ${result['raw']} → ${result['total']} ${damageName(result['damageType'], context.language)}',
            color: done ? muted : arcane,
          ),
          note(
            '${done ? l('此伤害已落实', 'Damage applied') : l('此伤害待落实', 'Damage pending')}$half',
          ),
        ],
      ),
    );
  }

  List<Widget> _impactResult(BuildContext context, Json impact) {
    final l = context.l;
    final check = jsonMap(impact['check']);
    final damage = jsonMap(impact['result']);
    final contact = switch (impact['kind']) {
      'none' => l('无碰撞', 'No collision'),
      'object' => l('撞上物件或地面', 'Struck an object or surface'),
      _ => l('撞向 ${impact['target']}', 'Struck ${impact['target']}'),
    };
    return [
      note(
        '${l('抛飞', 'Flung')} ${impact['distance']} ${l('尺', 'ft.')} · ${impact['direction']} · $contact',
      ),
      if (check.isNotEmpty)
        _checkResult(
          context,
          check,
          l('被撞生物的敏捷豁免', 'Creature struck · Dexterity save'),
        ),
      if (impact['prone'] == true)
        note(l('${impact['target']} 倒地。', '${impact['target']} is prone.')),
      if (damage.isNotEmpty) _damageResult(context, damage),
    ];
  }

  Widget _saveFields(BuildContext context, String damageType) {
    final l = context.l;
    final choice = _save.choice;
    return _stage([
      note(
        l(
          '共用伤害 ${effect['formula']} = ${jsonMap(effect['initial'])['raw']} · DC ${effect['dc']} 力量豁免',
          'Shared damage ${effect['formula']} = ${jsonMap(effect['initial'])['raw']} · DC ${effect['dc']} Strength save',
        ),
      ),
      _saveFlags.fields(
        _refresh,
        label: damageType,
        language: context.language,
        enabled: !busy,
      ),
      if (whelm) ...[
        settlementCheck(
          l('目标免疫抓抱', 'Target is immune to grappled'),
          _grappleImmune,
          busy ? null : (value) => setState(() => _grappleImmune = value),
        ),
        settlementCheck(
          l('目标免疫束缚', 'Target is immune to restrained'),
          _restrainedImmune,
          busy ? null : (value) => setState(() => _restrainedImmune = value),
        ),
        settlementCheck(
          l('目标能水下呼吸', 'Target can breathe underwater'),
          _waterBreathing,
          busy ? null : (value) => setState(() => _waterBreathing = value),
        ),
      ] else
        settlementCheck(
          l('目标免疫倒地', 'Target is immune to prone'),
          _proneImmune,
          busy ? null : (value) => setState(() => _proneImmune = value),
        ),
      ..._save.fields(_refresh, language: context.language, enabled: !busy),
      actionButton(
        l('结算豁免与伤害', 'Resolve save and damage'),
        busy || choice == null
            ? null
            : () => _send('wild-shape-special-save', {
                ...choice,
                ..._saveFlags.choice,
                if (whelm) ...{
                  'grappleImmune': _grappleImmune,
                  'restrainedImmune': _restrainedImmune,
                  'waterBreathing': _waterBreathing,
                } else
                  'proneImmune': _proneImmune,
              }),
        primary: true,
      ),
    ]);
  }

  Widget _capture(BuildContext context) {
    final l = context.l;
    final capacity = effect['capacity'] == true;
    return _stage([
      note(
        l(
          '最多卷入一个大型生物，或两个中型及以下生物。多个目标失败时，先选占用容量的目标。',
          'Contain one Large creature or up to two Medium or smaller creatures. If several saves fail, choose which targets fill the capacity.',
        ),
      ),
      Wrap(
        spacing: 8,
        runSpacing: 6,
        children: [
          actionButton(
            l('卷入此目标', 'Contain this target'),
            busy || !applied || effect['canContain'] != true
                ? null
                : () => _send('wild-shape-whelm-capture', {'capture': true}),
            primary: true,
          ),
          actionButton(
            l('容量已满，留在外面', 'Capacity occupied. Leave this target out.'),
            busy || !applied || capacity
                ? null
                : () => _send('wild-shape-whelm-capture', {'capture': false}),
          ),
        ],
      ),
    ]);
  }

  Widget _impactFields(BuildContext context) {
    final l = context.l;
    final available = !busy && applied;
    final creature = _collision == 'creature', collision = _collision != 'none';
    final feet = int.tryParse(_distance);
    final direction = _direction.trim(), struck = _struck.trim();
    final check = creature ? _impactCheck.choice : const <String, dynamic>{};
    final valid =
        available &&
        feet != null &&
        feet >= 0 &&
        feet <= 20 &&
        direction.isNotEmpty &&
        check != null &&
        (!creature ||
            struck.isNotEmpty &&
                struck.toLowerCase() != '${effect['target']}'.toLowerCase());
    return _stage([
      note(
        l(
          '记录桌上实际抛飞的距离和随机方向，最多 20 尺。碰撞每抛飞 10 尺增加 1d6 钝击伤害。',
          'Record the actual distance and random direction, up to 20 ft. A collision adds 1d6 bludgeoning per 10 ft. thrown.',
        ),
      ),
      if (!applied)
        note(
          l(
            '先确认主目标的伤害及状态。',
            'Confirm the primary target’s damage and state first.',
          ),
        ),
      settlementInput(
        l('实际抛飞距离（尺）', 'Actual fling distance (ft.)'),
        (value) => setState(() => _distance = value),
        initial: _distance,
        enabled: available,
        numeric: true,
        limit: 2,
      ),
      settlementInput(
        l('实际抛飞方向', 'Actual random direction'),
        (value) => setState(() => _direction = value),
        initial: _direction,
        enabled: available,
      ),
      selector<String>(
        l('碰撞类型', 'Collision type'),
        _collision,
        {
          'none': l('无碰撞', 'No collision'),
          'object': l('撞上物件或地面', 'Struck an object or surface'),
          'creature': l('撞向另一个生物', 'Thrown at another creature'),
        },
        !available
            ? null
            : (value) => setState(() => _collision = value ?? 'none'),
      ),
      if (collision)
        _impactFlags.fields(
          _refresh,
          label: l('钝击', 'Bludgeoning'),
          language: context.language,
          enabled: available,
        ),
      if (creature) ...[
        settlementInput(
          l('被撞生物', 'Creature struck'),
          (value) => setState(() => _struck = value),
          initial: _struck,
          enabled: available,
        ),
        note(l('被撞生物 · DC 13 敏捷豁免', 'Creature struck · DC 13 Dexterity save')),
        ..._impactCheck.fields(
          _refresh,
          language: context.language,
          enabled: available,
        ),
        settlementCheck(
          l('被撞生物免疫倒地', 'Creature struck is immune to prone'),
          _collisionProneImmune,
          !available
              ? null
              : (value) => setState(() => _collisionProneImmune = value),
        ),
      ],
      actionButton(
        l('结算抛飞', 'Resolve fling'),
        !valid
            ? null
            : () => _send('wild-shape-whirlwind-impact', {
                'distance': feet,
                'direction': direction,
                'kind': _collision,
                if (collision) ..._impactFlags.choice,
                if (creature) ...{
                  'target': struck,
                  'proneImmune': _collisionProneImmune,
                  ...check,
                },
              }),
        primary: true,
      ),
    ]);
  }

  Widget _tickFields(
    BuildContext context,
    Object? turn,
    int pending,
    String damageType,
  ) {
    final l = context.l;
    final available = !busy && applied && turn != null;
    return _stage([
      if (burn)
        note(
          l(
            '目标回合开始 · ${effect['formula']} $damageType',
            'Target turn start · ${effect['formula']} $damageType',
          ),
        )
      else
        note(
          l(
            '待结算 $pending 次形态回合开始伤害。先结算第 $turn 回合 · ${effect['formula']} $damageType。',
            '$pending source-turn triggers are pending. Resolve turn $turn first · ${effect['formula']} $damageType.',
          ),
        ),
      if (burn && turn == null)
        note(
          l(
            '切换到目标下一次回合开始时，再确认并掷骰。',
            'Advance to the start of the target’s next turn before confirming and rolling.',
          ),
        ),
      if (!applied)
        note(l('先落实上一次伤害及状态。', 'Confirm the previous damage and state first.')),
      if (burn)
        settlementCheck(
          l('目标已开始本回合', 'The target has started this turn'),
          _confirmTurn,
          !available ? null : (value) => setState(() => _confirmTurn = value),
        ),
      _tickFlags.fields(
        _refresh,
        label: damageType,
        language: context.language,
        enabled: available,
      ),
      actionButton(
        l('掷持续伤害', 'Roll ongoing damage'),
        !available || burn && !_confirmTurn
            ? null
            : () => _send('wild-shape-special-tick', {
                'triggerTurn': turn,
                ..._tickFlags.choice,
                if (burn) 'targetTurnConfirmed': true,
              }),
        primary: true,
      ),
    ]);
  }

  Widget _escapeFields(BuildContext context) {
    final l = context.l;
    final available = !busy && applied;
    final choice = _escape.choice;
    final assisted = _method == 'pull-strength';
    return _stage([
      note(l('淹没挣脱 · DC 14', 'Escape Whelm · DC 14')),
      selector<String>(
        l('挣脱方式', 'Escape method'),
        _method,
        {
          'athletics': l('目标运动检定', 'Target Athletics'),
          'acrobatics': l('目标体操检定', 'Target Acrobatics'),
          'pull-strength': l('援助者力量检定拉出', 'Helper Strength check to pull out'),
        },
        !available
            ? null
            : (value) => setState(() {
                _method = value ?? 'athletics';
                _action = false;
                _helper = false;
              }),
      ),
      settlementCheck(
        l('目标或援助者已使用动作', 'The target or helper used an action'),
        _action,
        !available ? null : (value) => setState(() => _action = value),
      ),
      if (assisted)
        settlementCheck(
          l('援助者在水元素 5 尺内', 'Helper is within 5 ft. of the elemental'),
          _helper,
          !available ? null : (value) => setState(() => _helper = value),
        ),
      ..._escape.fields(
        _refresh,
        language: context.language,
        enabled: available,
      ),
      actionButton(
        l('结算挣脱', 'Resolve escape'),
        !available || !_action || assisted && !_helper || choice == null
            ? null
            : () => _send('wild-shape-whelm-escape', {
                ...choice,
                'method': _method,
                'actionConfirmed': true,
                if (_helper) 'helperWithin5': true,
              }),
        primary: true,
      ),
    ]);
  }

  Widget _endFields(BuildContext context) {
    final l = context.l;
    final released = effect['status'] == 'needs-release';
    final (reason, label) = switch ((released, burn, whelm)) {
      (true, _, _) => (
        'source-ended',
        l('确认目标已脱离原形态', 'Record exit from the form'),
      ),
      (_, true, _) => ('doused', l('记录火焰已扑灭', 'Record fire doused')),
      (_, _, true) => ('released', l('释放淹没目标', 'Release Whelm target')),
      _ => (
        'external',
        l('记录目标因外部效果脱离', 'Record escape via an external effect'),
      ),
    };
    return _stage([
      if (burn)
        settlementCheck(
          l('一名生物已使用动作扑灭火焰', 'A creature used an action to douse the fire'),
          _confirmDouse,
          busy ? null : (value) => setState(() => _confirmDouse = value),
        )
      else
        settlementCheck(
          l(
            '已裁定目标脱离，保留已触发的伤害',
            'The target exits as adjudicated. Keep damage already triggered.',
          ),
          _confirmExit,
          busy ? null : (value) => setState(() => _confirmExit = value),
        ),
      actionButton(
        label,
        busy || !(burn ? _confirmDouse : _confirmExit)
            ? null
            : () => _send('wild-shape-special-end', {
                'reason': reason,
                if (burn) 'actionConfirmed': true,
              }),
      ),
    ]);
  }
}

Widget _stage(List<Widget> fields) => Column(
  crossAxisAlignment: CrossAxisAlignment.start,
  children: [
    const Divider(height: 19),
    for (final field in fields)
      Padding(padding: const EdgeInsets.only(bottom: 6), child: field),
  ],
);
