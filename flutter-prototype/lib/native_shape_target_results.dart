import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_shape_attack.dart';
import 'native_shape_special_actions.dart';
import 'native_shape_special_results.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _targetNames = {
  'prone': ('击倒', 'Knockdown'),
  'web': ('蛛网束缚', 'Web restraint'),
  'grapple': ('抓抱', 'Grapple'),
};
const _targetStatuses = {
  'pending': ('待力量豁免', 'Awaiting Strength save'),
  'pending-hit': ('待命中确认', 'Awaiting hit confirmation'),
  'active': ('效果生效', 'Effect active'),
  'saved': ('豁免成功', 'Save passed'),
  'immune': ('目标免疫', 'Target immune'),
  'ended': ('效果已结束', 'Effect ended'),
};
const _endReasons = {
  'swallowed': ('已吞入，原抓抱结束', 'Swallowed. Original grapple ended.'),
  'escaped': ('目标已挣脱', 'Target escaped'),
  'form-ended': ('原形态已结束', 'Original form ended'),
  'incapacitated': ('抓抱者失能', 'Grappler incapacitated'),
  'web-destroyed': ('蛛网已被摧毁，束缚解除', 'Webbing destroyed. Restraint ended.'),
  'stood-up': ('目标已起身', 'Target stood up'),
  'released': ('释放抓抱', 'Release grapple'),
  'out-of-reach': ('目标已离开触及范围', 'Target moved out of reach'),
  'external': ('其他效果解除', 'Ended externally'),
  'cancelled': ('取消此待结算效果', 'Cancel pending effect'),
  'missed': ('未命中', 'Missed'),
};

typedef BuildFormBonusDamage =
    Widget Function(Json bonus, Json binding, Json profile, bool ready);

class NativeShapeTargetResults extends StatelessWidget {
  const NativeShapeTargetResults({
    super.key,
    required this.druid,
    required this.controls,
    required this.combat,
    required this.history,
    required this.busy,
    required this.command,
    required this.buildBonusDamage,
  });

  final Json druid, controls, combat;
  final List<Json> history;
  final BuildFormBonusDamage buildBonusDamage;
  final bool busy;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    final targets = records(druid['targets']), venoms = records(druid['venom']);
    if (targets.isEmpty && venoms.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 7,
      children: [
        if (venoms.isNotEmpty) ...[
          PanelTitle(
            Icons.science_outlined,
            context.l(
              '形态攻击 · 毒素豁免与伤害',
              'Form attacks · venom saves and damage',
            ),
          ),
          for (final rider in venoms)
            _ShapeVenom(
              key: ValueKey(('venom', rider['id'])),
              rider: rider,
              history: history,
              busy: busy,
              command: command,
            ),
        ],
        if (targets.isNotEmpty) ...[
          PanelTitle(
            Icons.gps_fixed,
            context.l('形态攻击 · 目标效果', 'Form attacks · target effects'),
          ),
          for (final effect in targets)
            _ShapeTarget(
              key: ValueKey(('target', effect['id'])),
              effect: effect,
              druid: druid,
              controls: controls,
              buildBonusDamage: buildBonusDamage,
              combat: combat,
              history: history,
              busy: busy,
              command: command,
            ),
        ],
      ],
    );
  }
}

class _ShapeTarget extends StatefulWidget {
  const _ShapeTarget({
    super.key,
    required this.effect,
    required this.druid,
    required this.controls,
    required this.combat,
    required this.history,
    required this.busy,
    required this.command,
    required this.buildBonusDamage,
  });

  final Json effect, druid, controls, combat;
  final List<Json> history;
  final BuildFormBonusDamage buildBonusDamage;
  final bool busy;
  final SettleSpell command;

  @override
  State<_ShapeTarget> createState() => _ShapeTargetState();
}

class _ShapeTargetState extends State<_ShapeTarget> {
  final _save = FormCheckDraft(outcome: '');
  final _escape = FormCheckDraft(outcome: '');
  final _attack = NaturalAttackDraft();
  var _immune = false, _alreadyProne = false, _escapeAction = false;
  var _method = 'athletics', _damageType = 'slashing', _webDamage = '1';
  var _sending = false, _failed = false;

  Json get effect => widget.effect;
  bool get busy => widget.busy || _sending;
  bool get web => effect['kind'] == 'web';
  bool get grapple => effect['kind'] == 'grapple';
  bool get applied => effect['applied'] == true;

  @override
  void dispose() {
    _attack.dispose();
    super.dispose();
  }

  void _refresh() => setState(() {});

  Future<void> _run(String ability, Json fields) async {
    if (busy) return;
    setState(() {
      _sending = true;
      _failed = false;
    });
    var saved = false;
    try {
      saved = await widget.command(ability, fields);
    } finally {
      if (mounted) {
        setState(() {
          _sending = false;
          _failed = !saved;
          if (saved && ability == 'wild-shape-target-escape') {
            _escapeAction = false;
          }
        });
      }
    }
  }

  Future<void> _send(String ability, [Json fields = const {}]) =>
      _run(ability, {'id': effect['id'], ...fields});

  @override
  void didUpdateWidget(covariant _ShapeTarget oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.effect['status'] != effect['status']) {
      _escapeAction = false;
      _failed = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final kind = effect['kind'], status = effect['status'];
    final active = status == 'active';
    final pending = status == 'pending' || status == 'pending-hit';
    final check = jsonMap(effect['check']), bonus = jsonMap(effect['bonus']);
    final dc = effect['dc'];
    final label = _targetNames[kind];
    final name =
        (context.language.isEnglish ? effect['nameEn'] : effect['name']) ??
        effect['name'] ??
        (label == null ? kind : l(label.$1, label.$2));
    final phase = _targetStatuses[status];
    final reason = effect['reason'];
    final sameTurn =
        effect['shapeId'] == jsonMap(widget.druid['shape'])['id'] &&
        bonus['turn'] == widget.combat['turn'];
    final paid =
        sameTurn && bonus['attackId'] != null && bonus['damageId'] == null;
    final canAct =
        widget.combat['ownTurn'] == true && widget.combat['cannotAct'] != true;
    final bonusAvailable =
        sameTurn &&
        bonus['eligible'] == true &&
        applied &&
        status != 'ended' &&
        (widget.controls['active'] == true || paid);
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 7,
        children: [
          PanelTitle(Icons.adjust_outlined, '${effect['target']} · $name'),
          Tag(phase == null ? '$status' : l(phase.$1, phase.$2), color: arcane),
          if (kind == 'prone' && active) note(l('目标倒地', 'Target is prone')),
          if (grapple)
            note(
              l(
                '${effect['restrained'] == true ? '抓抱并束缚' : '抓抱'} · 挣脱 DC $dc · 此攻击最多抓抱 ${effect['capacity']} 个目标',
                '${effect['restrained'] == true ? 'Grappled and restrained' : 'Grappled'} · Escape DC $dc · This attack can hold ${effect['capacity']} targets',
              ),
            ),
          if (web)
            note(
              l(
                '蛛网 AC 10 · 生命 ${effect['webHp']}/5 · 力量挣脱 DC $dc',
                'Webbing AC 10 · HP ${effect['webHp']}/5 · Strength escape DC $dc',
              ),
            ),
          if (status == 'pending') ..._saveFields(context, bonus.isNotEmpty),
          if (status == 'pending-hit') ..._webHitFields(context),
          if (check.isNotEmpty) _checkResult(context, check),
          if (!pending)
            actionButton(
              applied
                  ? l('目标状态已同步', 'Target record updated')
                  : l('同步目标状态', 'Confirm target record updated'),
              busy || applied ? null : () => _send('wild-shape-target-apply'),
            ),
          if (bonus.isNotEmpty)
            _bonusSection(
              context,
              bonus,
              pending: pending,
              available: bonusAvailable,
              canAct: canAct,
              paid: paid,
              sameTurn: sameTurn,
            ),
          if (active && kind != 'prone') ..._escapeFields(context),
          if (active && web) ..._webDamageFields(context),
          if (reason is String && reason.isNotEmpty)
            note(l('结束原因', 'End reason') + ' · ' + _endLabel(context, reason)),
          _endActions(context, pending: pending, active: active, paid: paid),
          if (_failed)
            note(
              l(
                '目标结果未保存，请检查当前状态后重试。',
                'Could not save the target result. Check the current stage and retry.',
              ),
              color: danger,
            ),
        ],
      ),
    );
  }

  Widget _checkResult(BuildContext context, Json check) {
    final l = context.l;
    final bonus = integer(check['bonus']);
    final dice = jsonList(check['dice']).join(', ');
    final result = check['reported'] == true || check['total'] == null
        ? l('已记录桌上结果', 'Reported outcome')
        : '[$dice] ${bonus >= 0 ? '+' : '−'} ${bonus.abs()} = ${check['total']}';
    return note(
      '${check['purpose'] == 'save' ? l('力量豁免', 'Strength save') : l('挣脱检定', 'Escape check')} · $result · DC ${effect['dc']} · ${check['passed'] == true ? l('成功', 'Passed') : l('失败', 'Failed')}',
    );
  }

  List<Widget> _saveFields(BuildContext context, bool hasBonus) {
    final l = context.l;
    final choice = _immune
        ? {'immune': true}
        : _save.choice == null
        ? null
        : {..._save.choice!, 'alreadyProne': _alreadyProne};
    return [
      settlementCheck(
        l('目标免疫倒地', 'Target is immune to prone'),
        _immune,
        busy ? null : (value) => setState(() => _immune = value),
      ),
      if (!_immune && hasBonus)
        settlementCheck(
          l('目标原先已倒地', 'The target was already prone'),
          _alreadyProne,
          busy ? null : (value) => setState(() => _alreadyProne = value),
        ),
      if (!_immune)
        ..._save.fields(_refresh, language: context.language, enabled: !busy),
      actionButton(
        _immune
            ? l('记录免疫', 'Record immunity')
            : l('结算力量豁免', 'Resolve Strength save'),
        busy || choice == null
            ? null
            : () => _send('wild-shape-target-save', choice),
        primary: true,
      ),
    ];
  }

  List<Widget> _webHitFields(BuildContext context) {
    final l = context.l;
    return [
      settlementCheck(
        l('目标免疫束缚', 'Target is immune to restrained'),
        _immune,
        busy ? null : (value) => setState(() => _immune = value),
      ),
      Wrap(
        spacing: 8,
        runSpacing: 7,
        children: [
          actionButton(
            l('确认蛛网命中', 'Confirm web hit'),
            busy
                ? null
                : () => _send('wild-shape-web-hit', {
                    'hit': true,
                    'immune': _immune,
                  }),
            primary: true,
          ),
          actionButton(
            l('蛛网未命中', 'Web missed'),
            busy || effect['natural'] == 20
                ? null
                : () => _send('wild-shape-web-hit', {'hit': false}),
          ),
        ],
      ),
    ];
  }

  List<Widget> _escapeFields(BuildContext context) {
    final l = context.l;
    final choice = _escape.choice;
    return [
      const Divider(height: 14),
      if (web) note(l('力量检定', 'Strength check')),
      settlementCheck(
        l('目标已使用动作尝试挣脱', 'The target used an action to attempt escape'),
        _escapeAction,
        busy ? null : (value) => setState(() => _escapeAction = value),
      ),
      if (grapple)
        selector<String>(
          l('抓抱挣脱检定', 'Grapple escape skill'),
          _method,
          {
            'athletics': l('力量（运动）', 'Strength (Athletics)'),
            'acrobatics': l('敏捷（体操）', 'Dexterity (Acrobatics)'),
          },
          busy
              ? null
              : (value) => setState(() {
                  _method = value ?? 'athletics';
                  _escapeAction = false;
                }),
        ),
      ..._escape.fields(_refresh, language: context.language, enabled: !busy),
      actionButton(
        l('结算挣脱', 'Resolve escape'),
        busy || !_escapeAction || choice == null
            ? null
            : () => _send('wild-shape-target-escape', {
                ...choice,
                'method': web ? 'strength' : _method,
                'actionConfirmed': true,
              }),
        primary: true,
      ),
    ];
  }

  List<Widget> _webDamageFields(BuildContext context) {
    final l = context.l;
    final amount = int.tryParse(_webDamage);
    final valid = amount != null && amount >= 1 && amount <= 10000;
    final adjusted =
        !valid ||
            const {'bludgeoning', 'poison', 'psychic'}.contains(_damageType)
        ? 0
        : amount * (_damageType == 'fire' ? 2 : 1);
    return [
      const Divider(height: 14),
      note(
        l(
          '蛛网易伤火焰，免疫钝击、毒素和心灵伤害。',
          'Webbing is vulnerable to fire and immune to bludgeoning, poison and psychic damage.',
        ),
      ),
      settlementInput(
        l('蛛网原始伤害', 'Raw webbing damage'),
        (value) => setState(() => _webDamage = value),
        numeric: true,
        limit: 5,
        initial: _webDamage,
        enabled: !busy,
      ),
      selector<String>(
        l('蛛网所受伤害类型', 'Webbing damage type'),
        _damageType,
        {
          for (final type in damageNames.keys)
            if (type != 'healing') type: damageName(type, context.language),
        },
        busy
            ? null
            : (value) => setState(() => _damageType = value ?? 'slashing'),
      ),
      if (valid) note(l('调整后伤害 $adjusted', 'Adjusted damage $adjusted')),
      actionButton(
        l('记录蛛网伤害', 'Record webbing damage'),
        busy || !valid
            ? null
            : () => _send('wild-shape-web-damage', {
                'amount': amount,
                'damageType': _damageType,
              }),
      ),
    ];
  }

  String _endLabel(BuildContext context, String reason) {
    final labels = _endReasons[reason];
    return labels == null ? reason : context.l(labels.$1, labels.$2);
  }

  Widget _endActions(
    BuildContext context, {
    required bool pending,
    required bool active,
    required bool paid,
  }) {
    final l = context.l;
    if (!pending && !active) {
      return actionButton(
        l('关闭目标记录', 'Close resolved record'),
        busy || paid ? null : () => _send('close-wild-shape-target'),
      );
    }
    final reason = pending
        ? 'cancelled'
        : grapple
        ? 'released'
        : web
        ? 'external'
        : 'stood-up';
    return Wrap(
      spacing: 8,
      runSpacing: 7,
      children: [
        actionButton(
          web && active
              ? l('束缚被其他效果解除', 'Restraint ended externally')
              : _endLabel(context, reason),
          busy
              ? null
              : () => _send('wild-shape-target-end', {'reason': reason}),
        ),
        if (grapple && active)
          actionButton(
            _endLabel(context, 'out-of-reach'),
            busy
                ? null
                : () => _send('wild-shape-target-end', {
                    'reason': 'out-of-reach',
                  }),
          ),
      ],
    );
  }

  Widget _bonusSection(
    BuildContext context,
    Json bonus, {
    required bool pending,
    required bool available,
    required bool canAct,
    required bool paid,
    required bool sameTurn,
  }) {
    final l = context.l;
    if (pending)
      return note(
        l(
          '豁免结算后确认目标倒地，可使用一次附赠攻击。',
          'Resolve the save and confirm the prone target before using the bonus attack.',
        ),
      );
    if (bonus['damageId'] != null) {
      final missed = bonus['outcome'] == 'miss';
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 6,
        children: [
          note(
            missed
                ? l('附赠攻击未命中／已放弃', 'Bonus attack missed or forgone')
                : l('附赠攻击伤害已记录', 'Bonus attack damage recorded'),
          ),
          ..._rollDetails(context, widget.history, bonus['damageId']),
        ],
      );
    }
    if (paid && !available)
      return actionButton(
        l('放弃已掷的附赠攻击', 'Forgo the recorded bonus attack'),
        busy || !canAct ? null : _forgoBonus,
      );
    if (bonus['eligible'] != true)
      return note(
        l('此次没有可用的附赠攻击。', 'This hit grants no available bonus attack.'),
      );
    if (!sameTurn || effect['status'] == 'ended')
      return note(
        l('附赠攻击机会已过期或形态已结束。', 'The bonus attack expired or the form ended.'),
      );
    if (!applied)
      return note(
        l(
          '同步目标状态后可结算附赠攻击。',
          'Confirm the target’s state to settle the bonus attack.',
        ),
      );
    if (!available)
      return note(
        l('当前形态无法进行附赠攻击。', 'The current form cannot make the bonus attack.'),
      );
    return _bonusAttack(context, bonus, canAct);
  }

  Widget _bonusAttack(BuildContext context, Json bonus, bool canAct) {
    final profile = records(
      widget.controls['formActions'],
    ).where((row) => row['id'] == bonus['actionId']).firstOrNull;
    if (profile == null) return const SizedBox.shrink();
    final l = context.l;
    final target = '${bonus['target'] ?? effect['target']}';
    final name =
        (context.language.isEnglish ? profile['nameEn'] : profile['name']) ??
        profile['name'];
    final rolled = bonus['attackId'] != null;
    final recorded = jsonMap(bonus['hitOptions']);
    if (_attack.target.text != target) _attack.target.text = target;
    final input = _attack.selection(
      profile,
      widget.controls,
      widget.druid,
      effect['shapeId'],
    );
    final binding = {
      if (!rolled) ...?input,
      'shapeId': effect['shapeId'],
      'bonusId': effect['id'],
      'actionId': bonus['actionId'],
      'target': target,
      'creature': true,
      'targetProne': true,
    };
    final canPay = rolled || widget.controls['bonusReady'] == true;
    final ready =
        !busy &&
        canAct &&
        canPay &&
        _attack.has('targetProne') &&
        (rolled
            ? widget.controls['charmed'] != true ||
                  recorded['targetNotCharmer'] == true ||
                  input != null
            : input != null);
    return V4Panel(
      padding: const EdgeInsets.all(9),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 5,
        children: [
          note('${l('附赠攻击', 'Bonus attack')} · $name · $target', color: arcane),
          if (!rolled || bonus['natural'] != 1)
            _attackCheck(
              l('确认同一目标当前仍倒地', 'Confirm the same target is still prone'),
              'targetProne',
              canAct,
            ),
          if (!rolled) ...[
            _attackCheck(
              l('目标在 5 尺内', 'Target is within 5 ft.'),
              'within5',
              canAct,
            ),
            if (widget.controls['packTactics'] == true)
              _attackCheck(
                l(
                  '集群战术 · 有未失能盟友在目标 5 尺内',
                  'Pack Tactics · an able ally is within 5 ft. of the target',
                ),
                'packTactics',
                canAct,
              ),
            if (widget.controls['bloodFrenzy'] == true &&
                profile['melee'] == true)
              _attackCheck(
                l('血腥狂热 · 目标已损失生命值', 'Blood Frenzy · the target is missing HP'),
                'bloodFrenzy',
                canAct,
              ),
            if (widget.controls['charmed'] == true)
              _attackCheck(
                l('目标并未魅惑我', 'The target is not charming me'),
                'targetNotCharmer',
                canAct,
              ),
            if (widget.controls['frightened'] == true)
              _attackCheck(
                l('恐惧来源在视线内', 'The source of fear is visible'),
                'fearSourceVisible',
                canAct,
              ),
            selector<String>(
              l('附赠形态攻击模式', 'Bonus form attack mode'),
              _attack.mode,
              settlementModeLabels(context.language),
              busy || !canAct
                  ? null
                  : (value) => setState(() => _attack.mode = value ?? 'normal'),
            ),
          ],
          if (rolled) ...[
            note('d20 = ${bonus['natural']}'),
            ..._rollDetails(context, widget.history, bonus['attackId']),
          ],
          Wrap(
            spacing: 8,
            runSpacing: 7,
            children: [
              if (!rolled)
                actionButton(
                  l('掷附赠攻击', 'Roll bonus attack'),
                  !ready
                      ? null
                      : () => _run('wild-shape-roll', {
                          ...binding,
                          'kind': 'attack',
                        }),
                  primary: true,
                ),
              actionButton(
                l('未命中／放弃附赠攻击', 'Miss / forgo bonus attack'),
                busy || !canAct ? null : _forgoBonus,
              ),
            ],
          ),
          if (bonus['natural'] != 1)
            widget.buildBonusDamage(bonus, binding, profile, ready),
        ],
      ),
    );
  }

  Widget _attackCheck(String label, String key, bool canAct) => settlementCheck(
    label,
    _attack.has(key),
    busy || !canAct ? null : (value) => setState(() => _attack.set(key, value)),
  );

  Future<void> _forgoBonus() => _run('wild-shape-bonus-miss', {
    'shapeId': effect['shapeId'],
    'bonusId': effect['id'],
  });
}

class _ShapeVenom extends StatefulWidget {
  const _ShapeVenom({
    super.key,
    required this.rider,
    required this.history,
    required this.busy,
    required this.command,
  });

  final Json rider;
  final List<Json> history;
  final bool busy;
  final SettleSpell command;

  @override
  State<_ShapeVenom> createState() => _ShapeVenomState();
}

class _ShapeVenomState extends State<_ShapeVenom> {
  final _flags = FormDamageFlags();
  String? _outcome;
  var _zero = false, _sending = false, _failed = false, _discard = false;

  Json get rider => widget.rider;
  bool get busy => widget.busy || _sending;

  Future<void> _send(String ability, [Json fields = const {}]) async {
    if (busy) return;
    setState(() {
      _sending = true;
      _failed = false;
    });
    var saved = false;
    try {
      saved = await widget.command(ability, {'id': rider['id'], ...fields});
    } finally {
      if (mounted) {
        setState(() {
          _sending = false;
          _failed = !saved;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final result = jsonMap(rider['result']);
    final applied = rider['applied'] == true;
    final half = rider['half'] == true;
    final prevented = _outcome == 'passed' && !half;
    final canZero = rider['zero'] == true && integer(result['damage']) > 0;
    final name =
        (context.language.isEnglish ? rider['nameEn'] : rider['name']) ??
        rider['name'] ??
        l('毒素', 'Venom');
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 7,
        children: [
          PanelTitle(Icons.science_outlined, '${rider['target']} · $name'),
          note(
            l(
              '体质豁免 DC ${rider['dc']} · ${rider['formula']} 毒素 · ${half ? '成功减半' : '成功免伤'}',
              'Constitution save DC ${rider['dc']} · ${rider['formula']} poison · ${half ? 'Half on success' : 'None on success'}',
            ),
          ),
          if (result.isEmpty) ...[
            selector<String>(
              l('毒素豁免结果', 'Venom save outcome'),
              _outcome,
              {
                'failed': l('桌上已判定失败', 'Failed at the table'),
                'passed': l('桌上已判定成功', 'Passed at the table'),
              },
              busy ? null : (value) => setState(() => _outcome = value),
            ),
            _flags.fields(
              () => setState(() {}),
              label: l('毒素', 'Poison'),
              language: context.language,
              enabled: !busy && !prevented,
            ),
            actionButton(
              prevented
                  ? l('记录豁免免伤', 'Record no damage')
                  : l('结算毒伤', 'Resolve venom damage'),
              busy || _outcome == null
                  ? null
                  : () => _send('wild-shape-venom', {
                      'outcome': _outcome,
                      if (!prevented) ..._flags.choice,
                    }),
              primary: true,
            ),
          ] else ...[
            note(
              l(
                '豁免${result['outcome'] == 'passed' ? '成功' : '失败'} · 原始毒伤 ${result['rolled']} → 实际毒伤 ${result['damage']}',
                'Save ${result['outcome'] == 'passed' ? 'passed' : 'failed'} · Rolled poison ${result['rolled']} → adjusted ${result['damage']}',
              ),
              color: applied ? muted : arcane,
            ),
            ..._rollDetails(context, widget.history, result['rollId']),
            if (canZero && !applied)
              settlementCheck(
                l('此次毒伤使目标降至 0 生命', 'This poison reduced the target to 0 HP'),
                _zero,
                busy ? null : (value) => setState(() => _zero = value),
              ),
            actionButton(
              applied
                  ? l('毒伤已落实', 'Target damage applied')
                  : l('确认已落实毒伤', 'Confirm damage on the target'),
              busy || applied
                  ? null
                  : () => _send('wild-shape-venom-applied', {
                      if (canZero) 'reducedToZero': _zero,
                    }),
            ),
            if (rider['reducedToZero'] == true)
              note(
                l(
                  '目标稳定，中毒 1 小时，期间麻痹。恢复生命后该中毒效果仍持续。',
                  'The target is stable, poisoned for one hour, and paralyzed while poisoned this way, even after regaining HP.',
                ),
              ),
          ],
          if (_discard && !applied) ...[
            note(
              l(
                '此毒素仍待结算或落实。关闭会移除这条记录。',
                'This venom is still pending. Closing will remove this record.',
              ),
            ),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                actionButton(
                  l('关闭此记录', 'Close this record'),
                  busy ? null : () => _send('close-wild-shape-venom'),
                ),
                TextButton(
                  onPressed: busy
                      ? null
                      : () => setState(() => _discard = false),
                  child: Text(l('保留记录', 'Keep record')),
                ),
              ],
            ),
          ] else
            actionButton(
              l('关闭毒素记录', 'Close venom record'),
              busy
                  ? null
                  : () {
                      if (applied) {
                        _send('close-wild-shape-venom');
                      } else {
                        setState(() => _discard = true);
                      }
                    },
            ),
          if (_failed)
            note(
              l(
                '毒素结果未保存，请检查记录状态后重试。',
                'Could not save the venom result. Check the record and retry.',
              ),
              color: danger,
            ),
        ],
      ),
    );
  }
}

List<Widget> _rollDetails(
  BuildContext context,
  List<Json> history,
  Object? id,
) {
  if (id == null) return const [];
  final roll = history.where((row) => row['id'] == id).firstOrNull;
  if (roll == null) return const [];
  return [
    for (final row in records(roll['rows']))
      if (jsonList(row['dice']).isNotEmpty)
        note(
          '${context.language.isEnglish ? row['nameEn'] ?? row['name'] : row['name']} · [${jsonList(row['dice']).join(', ')}] · ${row['total']}',
          color: arcane,
        ),
  ];
}
