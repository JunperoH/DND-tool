import 'package:flutter/material.dart';

import 'character.dart';
import 'native_shape_attack.dart';
import 'native_shape_special_actions.dart';
import 'native_shape_special_results.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _targetNames = {'prone': '击倒', 'web': '蛛网', 'grapple': '抓抱'};
const _targetStatuses = {
  'pending': '待力量豁免',
  'pending-hit': '待命中确认',
  'active': '效果生效',
  'saved': '豁免成功',
  'immune': '目标免疫',
  'ended': '效果已结束',
};

class NativeShapeTargetResults extends StatelessWidget {
  const NativeShapeTargetResults({
    super.key,
    required this.druid,
    required this.controls,
    required this.combat,
    required this.busy,
    required this.command,
  });

  final Json druid, controls, combat;
  final bool busy;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    final targets = records(druid['targets']), venoms = records(druid['venom']);
    if (targets.isEmpty && venoms.isEmpty) return const SizedBox.shrink();
    final shapeId = jsonMap(druid['shape'])['id'];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const PanelTitle(Icons.gps_fixed, '形态攻击附效'),
        for (final effect in targets)
          Padding(
            padding: const EdgeInsets.only(bottom: 7),
            child: _ShapeTarget(
              key: ValueKey(effect['id']),
              effect: effect,
              controls: controls,
              sameForm: effect['shapeId'] == shapeId,
              combat: combat,
              busy: busy,
              command: command,
            ),
          ),
        for (final rider in venoms)
          Padding(
            padding: const EdgeInsets.only(bottom: 7),
            child: _ShapeVenom(
              key: ValueKey(rider['id']),
              rider: rider,
              busy: busy,
              command: command,
            ),
          ),
      ],
    );
  }
}

class _ShapeTarget extends StatelessWidget {
  const _ShapeTarget({
    super.key,
    required this.effect,
    required this.controls,
    required this.sameForm,
    required this.combat,
    required this.busy,
    required this.command,
  });

  final Json effect, controls, combat;
  final bool sameForm, busy;
  final SettleSpell command;

  Future<bool> _send(String ability, [Json fields = const {}]) =>
      command(ability, {'id': effect['id'], ...fields});

  @override
  Widget build(BuildContext context) {
    final kind = effect['kind'], status = effect['status'];
    final pending = status == 'pending' || status == 'pending-hit';
    final active = status == 'active', applied = effect['applied'] == true;
    final check = jsonMap(effect['check']), bonus = jsonMap(effect['bonus']);
    final dc = effect['dc'];
    final sameTurn = sameForm && bonus['turn'] == combat['turn'];
    final paid =
        sameTurn && bonus['attackId'] != null && bonus['damageId'] == null;
    final bonusAvailable =
        sameTurn &&
        combat['ownTurn'] == true &&
        combat['cannotAct'] != true &&
        bonus['eligible'] == true &&
        applied &&
        status != 'ended' &&
        bonus['damageId'] == null &&
        (controls['active'] == true || paid);
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          PanelTitle(
            Icons.adjust_outlined,
            '${effect['target']} · ${_targetNames[kind]}',
          ),
          if (effect['name'] != null) note('${effect['name']}'),
          Tag('${_targetStatuses[status]}', color: arcane),
          if (kind == 'prone' && active) note('目标倒地'),
          if (kind == 'grapple')
            note(
              '${effect['restrained'] == true ? '抓抱并束缚' : '抓抱'} · 挣脱 DC $dc · 可抓抱 ${effect['capacity']} 个目标',
            ),
          if (kind == 'web')
            note('蛛网 AC 10 · 生命 ${effect['webHp']}/5 · 力量挣脱 DC $dc'),
          if (check.isNotEmpty)
            note(
              '${check['purpose'] == 'save' ? '力量豁免' : '挣脱检定'} · ${check['reported'] == true ? '已记录桌上结果' : '${jsonList(check['dice']).join('、')} · 总值 ${check['total']}'} · DC $dc · ${check['passed'] == true ? '成功' : '失败'}',
            ),
          if (effect['reason'] == 'web-destroyed') note('蛛网已被摧毁，束缚解除。'),
          if (effect['reason'] == 'escaped') note('目标已挣脱。'),
          Wrap(
            spacing: 8,
            runSpacing: 7,
            children: [
              if (status == 'pending')
                actionButton(
                  '结算击倒豁免',
                  busy ? null : () => _proneSave(context, bonus.isNotEmpty),
                  primary: true,
                ),
              if (status == 'pending-hit') ...[
                actionButton(
                  '确认蛛网命中',
                  busy ? null : () => _webHit(context),
                  primary: true,
                ),
                actionButton(
                  '蛛网未命中',
                  busy || effect['natural'] == 20
                      ? null
                      : () => _send('wild-shape-web-hit', {'hit': false}),
                ),
              ],
              if (!pending)
                actionButton(
                  applied ? '目标状态已同步' : '同步目标状态',
                  busy || applied
                      ? null
                      : () => _send('wild-shape-target-apply'),
                ),
              if (active && kind != 'prone')
                actionButton('目标尝试挣脱', busy ? null : () => _escape(context)),
              if (active && kind == 'web')
                actionButton(
                  '对蛛网造成伤害',
                  busy ? null : () => _damageWeb(context),
                ),
              if (pending || active)
                actionButton('结束目标效果', busy ? null : () => _end(context)),
              if (!active && !pending)
                actionButton(
                  '关闭目标记录',
                  busy || paid ? null : () => _send('close-wild-shape-target'),
                ),
            ],
          ),
          if (bonus['damageId'] != null)
            note(bonus['outcome'] == 'miss' ? '附赠攻击未命中／已放弃' : '附赠攻击伤害已记录')
          else if (bonusAvailable)
            _bonusAttack(context, bonus)
          else if (sameTurn && bonus['eligible'] == true && !applied)
            note('同步目标状态后可结算附赠攻击。'),
          if (paid &&
              !bonusAvailable &&
              combat['ownTurn'] == true &&
              combat['cannotAct'] != true)
            actionButton('放弃已掷的附赠攻击', busy ? null : () => _forgoBonus()),
        ],
      ),
    );
  }

  Widget _bonusAttack(BuildContext context, Json bonus) {
    final profile = records(
      controls['formActions'],
    ).where((row) => row['id'] == bonus['actionId']).firstOrNull;
    if (profile == null) return const SizedBox.shrink();
    final binding = {
      'shapeId': effect['shapeId'],
      'bonusId': effect['id'],
      'actionId': bonus['actionId'],
      'target': bonus['target'],
      'creature': true,
      'targetProne': true,
    };
    final rolled = bonus['attackId'] != null;
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          note(
            '附赠攻击 · ${profile['name']} · ${bonus['target']}${rolled ? ' · d20 ${bonus['natural']}' : ''}',
          ),
          Wrap(
            spacing: 8,
            runSpacing: 7,
            children: [
              if (!rolled)
                actionButton(
                  '掷附赠攻击',
                  busy || controls['bonusReady'] != true
                      ? null
                      : () async {
                          final input = await naturalAttackChoice(
                            context,
                            name: '${profile['name']}',
                            controls: controls,
                            profile: profile,
                            fixedTarget: '${bonus['target']}',
                            sources: const {},
                          );
                          if (context.mounted && input != null)
                            await command('wild-shape-roll', {
                              ...binding,
                              ...input,
                              'kind': 'attack',
                            });
                        },
                  primary: true,
                ),
              if (rolled && bonus['natural'] != 1)
                for (final critical in const [false, true])
                  if (bonus['natural'] != 20 || critical)
                    actionButton(
                      critical ? '附赠攻击重击伤害' : '附赠攻击命中伤害',
                      busy
                          ? null
                          : () => settleNaturalAttackDamage(
                              context,
                              command,
                              controls,
                              bonus,
                              binding,
                              critical,
                              ranger: jsonMap(combat['ranger']),
                            ),
                    ),
              if (controls['active'] == true || rolled)
                actionButton('未命中／放弃附赠攻击', busy ? null : () => _forgoBonus()),
            ],
          ),
        ],
      ),
    );
  }

  Future<bool> _forgoBonus() => command('wild-shape-bonus-miss', {
    'shapeId': effect['shapeId'],
    'bonusId': effect['id'],
  });

  Future<void> _proneSave(BuildContext context, bool bonus) async {
    var immune = false, alreadyProne = false;
    final draft = FormCheckDraft();
    final fields = await settlementDialog(
      context,
      title: '${effect['target']} · 力量豁免 DC ${effect['dc']}',
      submit: '结算力量豁免',
      fields: (refresh) => [
        settlementCheck('目标免疫倒地', immune, (value) {
          immune = value;
          refresh();
        }),
        if (!immune && bonus)
          settlementCheck('目标原先已倒地', alreadyProne, (value) {
            alreadyProne = value;
            refresh();
          }),
        if (!immune) ...draft.fields(refresh),
      ],
      selection: () => immune
          ? {'immune': true}
          : draft.choice == null
          ? null
          : {...draft.choice!, 'alreadyProne': alreadyProne},
    );
    if (context.mounted && fields != null)
      await _send('wild-shape-target-save', fields);
  }

  Future<void> _webHit(BuildContext context) async {
    var immune = false;
    final fields = await settlementDialog(
      context,
      title: '${effect['target']} · 蛛网命中',
      submit: '结算蛛网束缚',
      fields: (refresh) => [
        note('命中后受蛛网束缚。目标可用动作尝试挣脱（力量 DC ${effect['dc']}）。'),
        settlementCheck('目标免疫束缚', immune, (value) {
          immune = value;
          refresh();
        }),
      ],
      selection: () => {'hit': true, 'immune': immune},
    );
    if (context.mounted && fields != null)
      await _send('wild-shape-web-hit', fields);
  }

  Future<void> _escape(BuildContext context) async {
    final web = effect['kind'] == 'web';
    var method = web ? 'strength' : 'athletics';
    var confirmed = false;
    final draft = FormCheckDraft();
    final fields = await settlementDialog(
      context,
      title: '${effect['target']} · 挣脱 DC ${effect['dc']}',
      submit: '结算挣脱',
      fields: (refresh) => [
        settlementCheck('目标已使用动作尝试挣脱', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
        if (web)
          note('力量检定')
        else
          selector(
            '抓抱挣脱检定',
            method,
            const {'athletics': '力量（运动）', 'acrobatics': '敏捷（体操）'},
            (value) {
              method = value ?? 'athletics';
              refresh();
            },
          ),
        ...draft.fields(refresh),
      ],
      selection: () => !confirmed || draft.choice == null
          ? null
          : {...draft.choice!, 'method': method, 'actionConfirmed': true},
    );
    if (context.mounted && fields != null)
      await _send('wild-shape-target-escape', fields);
  }

  Future<void> _damageWeb(BuildContext context) async {
    var type = 'slashing';
    int? amount;
    const immunities = ['bludgeoning', 'poison', 'psychic'];
    final fields = await settlementDialog(
      context,
      title: '${effect['target']} · 蛛网受伤',
      submit: '记录蛛网伤害',
      fields: (refresh) => [
        note('蛛网易伤火焰，免疫钝击、毒素和心灵伤害。'),
        selector(
          '蛛网所受伤害类型',
          type,
          {
            for (final entry in damageNames.entries)
              if (entry.key != 'healing') entry.key: entry.value,
          },
          (value) {
            type = value ?? 'slashing';
            refresh();
          },
        ),
        settlementInput(
          '蛛网原始伤害',
          (value) {
            amount = int.tryParse(value);
            refresh();
          },
          numeric: true,
          limit: 5,
        ),
        if (amount != null && amount! > 0)
          note(
            '调整后伤害 ${immunities.contains(type) ? 0 : amount! * (type == 'fire' ? 2 : 1)}',
          ),
      ],
      selection: () => amount == null || amount! < 1 || amount! > 10000
          ? null
          : {'amount': amount, 'damageType': type},
    );
    if (context.mounted && fields != null)
      await _send('wild-shape-web-damage', fields);
  }

  Future<void> _end(BuildContext context) async {
    var reason = effect['status'] == 'active' ? 'external' : 'cancelled';
    final options = {
      if (effect['status'] == 'active' && effect['kind'] == 'prone')
        'stood-up': '目标起身',
      if (effect['status'] == 'active' && effect['kind'] == 'grapple') ...{
        'released': '主动释放',
        'out-of-reach': '目标离开触及范围',
      },
      if (effect['status'] != 'active') 'cancelled': '取消待结算效果',
      'external': '桌上其他原因',
    };
    final fields = await settlementDialog(
      context,
      title: '${effect['target']} · 结束${_targetNames[effect['kind']]}',
      submit: '确认效果结束',
      fields: (refresh) => [
        selector('效果结束原因', reason, options, (value) {
          reason = value ?? reason;
          refresh();
        }),
      ],
      selection: () => {'reason': reason},
    );
    if (context.mounted && fields != null)
      await _send('wild-shape-target-end', fields);
  }
}

class _ShapeVenom extends StatelessWidget {
  const _ShapeVenom({
    super.key,
    required this.rider,
    required this.busy,
    required this.command,
  });

  final Json rider;
  final bool busy;
  final SettleSpell command;

  Future<bool> _send(String ability, [Json fields = const {}]) =>
      command(ability, {'id': rider['id'], ...fields});

  @override
  Widget build(BuildContext context) {
    final result = jsonMap(rider['result']);
    final applied = rider['applied'] == true;
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          PanelTitle(Icons.science_outlined, '${rider['target']} · 毒素'),
          if (rider['name'] != null) note('${rider['name']}'),
          note(
            '体质豁免 DC ${rider['dc']} · ${rider['formula']} 毒素 · ${rider['half'] == true ? '成功减半' : '成功免伤'}',
          ),
          if (result.isNotEmpty) ...[
            note(
              '豁免${result['outcome'] == 'passed' ? '成功' : '失败'} · 原始毒伤 ${result['rolled']} → 实际毒伤 ${result['damage']}',
              color: success,
            ),
            if (rider['reducedToZero'] == true)
              note('目标稳定，中毒 1 小时，期间麻痹。恢复生命后该中毒效果仍持续。'),
          ],
          Wrap(
            spacing: 8,
            runSpacing: 7,
            children: [
              if (result.isEmpty)
                actionButton(
                  '结算毒素豁免与伤害',
                  busy ? null : () => _resolve(context),
                  primary: true,
                )
              else
                actionButton(
                  applied ? '毒伤已落实' : '确认已落实毒伤',
                  busy || applied ? null : () => _apply(context, result),
                ),
              actionButton('关闭毒素记录', busy ? null : () => _close(context)),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _resolve(BuildContext context) async {
    String? outcome;
    final flags = FormDamageFlags();
    final fields = await settlementDialog(
      context,
      title: '${rider['target']} · 体质豁免 DC ${rider['dc']}',
      submit: '结算毒伤',
      fields: (refresh) => [
        selector(
          '毒素豁免结果',
          outcome,
          const {'failed': '桌上已判定失败', 'passed': '桌上已判定成功'},
          (value) {
            outcome = value;
            refresh();
          },
        ),
        if (outcome == 'passed' && rider['half'] != true)
          note('豁免成功，记录免伤。')
        else ...[
          note('毒素伤害在应用内掷 ${rider['formula']}。'),
          flags.fields(refresh, label: '毒素'),
        ],
      ],
      selection: () =>
          outcome == null ? null : {'outcome': outcome, ...flags.choice},
    );
    if (context.mounted && fields != null)
      await _send('wild-shape-venom', fields);
  }

  Future<void> _apply(BuildContext context, Json result) async {
    if (rider['zero'] != true || integer(result['damage']) <= 0) {
      await _send('wild-shape-venom-applied');
      return;
    }
    var zero = false;
    final fields = await settlementDialog(
      context,
      title: '${rider['target']} · 落实 ${result['damage']} 点毒伤',
      submit: '确认毒伤结果',
      fields: (refresh) => [
        settlementCheck('此次毒伤使目标降至 0 生命', zero, (value) {
          zero = value;
          refresh();
        }),
      ],
      selection: () => {'reducedToZero': zero},
    );
    if (context.mounted && fields != null)
      await _send('wild-shape-venom-applied', fields);
  }

  Future<void> _close(BuildContext context) async {
    if (rider['applied'] == true) {
      await _send('close-wild-shape-venom');
      return;
    }
    final choice = await settlementDialog(
      context,
      title: '${rider['target']} · 关闭毒素记录',
      submit: '关闭此记录',
      fields: (_) => [note('此毒素仍待结算或同步。关闭后会移除此条记录。')],
      selection: () => {},
    );
    if (context.mounted && choice != null)
      await _send('close-wild-shape-venom');
  }
}
