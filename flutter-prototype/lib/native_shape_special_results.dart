import 'package:flutter/material.dart';

import 'character.dart';
import 'native_shape_special_actions.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class FormCheckDraft {
  var outcome = 'roll', mode = 'normal', bonus = '0';

  Json? get choice {
    if (outcome != 'roll') return {'outcome': outcome};
    final modifier = int.tryParse(bonus.trim().isEmpty ? '0' : bonus.trim());
    return modifier == null || modifier.abs() > 100
        ? null
        : {'bonus': modifier, 'mode': mode};
  }

  List<Widget> fields(VoidCallback refresh) => [
    selector(
      '目标结算方式',
      outcome,
      const {'roll': '应用内掷骰', 'passed': '桌上已判定成功', 'failed': '桌上已判定失败'},
      (value) {
        outcome = value ?? 'roll';
        refresh();
      },
    ),
    if (outcome == 'roll') ...[
      selector('目标投掷方式', mode, settlementModes, (value) {
        mode = value ?? 'normal';
        refresh();
      }),
      settlementInput(
        '目标加值',
        (value) {
          bonus = value;
          refresh();
        },
        initial: bonus,
        numeric: true,
        signed: true,
        limit: 4,
      ),
    ],
  ];
}

const _specialNames = {
  'swallow': '吞咽',
  'whelm': '淹没',
  'whirlwind': '旋风',
  'burn': '燃烧',
};
const _specialStatus = {
  'pending-save': '待力量豁免',
  'choose-capture': '待确认卷入',
  'awaiting-impact': '待抛飞与碰撞',
  'active': '效果生效',
  'needs-release': '形态已结束 · 待裁定脱离',
  'ended': '效果已结束',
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
        const PanelTitle(Icons.bolt_outlined, '形态特殊效果与持续伤害'),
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

class _ShapeSpecialResult extends StatelessWidget {
  const _ShapeSpecialResult({
    super.key,
    required this.effect,
    required this.busy,
    required this.command,
  });

  final Json effect;
  final bool busy;
  final SettleSpell command;

  String get name => '${_specialNames[effect['kind']]}';

  Future<bool> _send(String ability, [Json fields = const {}]) =>
      command(ability, {'id': effect['id'], ...fields});

  @override
  Widget build(BuildContext context) {
    final kind = effect['kind'], status = effect['status'];
    final applied = effect['applied'] == true;
    final check = jsonMap(effect['check']);
    final result = jsonMap(effect['result']);
    final impact = jsonMap(effect['impact']);
    final damageType = damageNames[effect['damageType']] ?? '伤害';
    final tick = effect['tickTurn'];
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          PanelTitle(Icons.adjust_outlined, '${effect['target']} · $name'),
          Tag('${_specialStatus[status]}', color: arcane),
          if (kind == 'swallow' && status == 'active')
            note(
              '目标已被吞入，对来自形态外的攻击和效果具有全身掩护。${effect['blinded'] == true ? ' 目标目盲。' : ''}${effect['restrained'] == true ? ' 目标被束缚。' : ''}',
            ),
          if (kind == 'whelm' && status == 'active')
            note(
              '目标被抓抱${effect['restrained'] == true ? '并束缚' : ''}。${effect['waterBreathing'] == true ? '可水下呼吸。' : '无法呼吸，单独跟踪窒息。'}',
            ),
          if (status == 'needs-release') note('请裁定目标脱离的位置。已触发的酸伤仍可逐次结算。'),
          if (effect['prone'] == true) note('主目标倒地。'),
          if (check.isNotEmpty)
            note(
              '${check['purpose'] == 'check' ? '挣脱检定' : '力量豁免'} · ${check['passed'] == true ? '成功' : '失败'}${check['total'] == null ? ' · 桌上结果' : ' · ${check['total']}'}',
            ),
          if (status == 'pending-save') ...[
            note(
              '共用伤害 ${effect['formula']} = ${jsonMap(effect['initial'])['raw']} · DC ${effect['dc']} 力量豁免',
            ),
            actionButton(
              '结算${name}力量豁免',
              busy ? null : () => _save(context, damageType),
              primary: true,
            ),
          ],
          if (result.isNotEmpty) _damageResult(result),
          if (impact.isNotEmpty) ...[
            note(
              '抛飞 ${impact['distance']} 尺 · ${impact['direction']} · ${switch (impact['kind']) {
                'none' => '无碰撞',
                'object' => '撞上物件或地面',
                _ => '撞向 ${impact['target']}',
              }}',
            ),
            if (impact['prone'] == true) note('${impact['target']} 倒地。'),
            if (jsonMap(impact['check']).isNotEmpty)
              note(
                '被撞生物的敏捷豁免 · ${jsonMap(impact['check'])['passed'] == true ? '成功' : '失败'}',
              ),
            if (jsonMap(impact['result']).isNotEmpty)
              _damageResult(jsonMap(impact['result'])),
          ],
          Wrap(
            spacing: 7,
            runSpacing: 7,
            children: [
              if (status != 'pending-save')
                actionButton(
                  applied ? '伤害及状态已落实' : '确认伤害及状态已落实',
                  busy || applied
                      ? null
                      : () => _send('wild-shape-special-apply'),
                ),
              if (status == 'choose-capture')
                actionButton(
                  effect['capacity'] == true ? '卷入此目标' : '容量已满，留在外面',
                  busy ||
                          !applied ||
                          (effect['capacity'] == true &&
                              effect['canContain'] != true)
                      ? null
                      : () => _send('wild-shape-whelm-capture', {
                          'capture': effect['canContain'] == true,
                        }),
                ),
              if (status == 'awaiting-impact')
                actionButton(
                  '记录旋风抛飞与碰撞',
                  busy || !applied ? null : () => _impact(context),
                  primary: true,
                ),
              if (tick != null)
                actionButton(
                  '掷第 $tick 回合持续伤害',
                  busy || !applied ? null : () => _tick(context, damageType),
                  primary: true,
                ),
              if (kind == 'whelm' && status == 'active')
                actionButton('处理淹没挣脱', busy ? null : () => _escape(context)),
              if (status == 'active' || status == 'needs-release')
                actionButton(_endLabel(), busy ? null : () => _end(context)),
              if (status == 'ended')
                actionButton(
                  '关闭${name}记录',
                  busy ||
                          !applied ||
                          jsonList(effect['pendingTurns']).isNotEmpty
                      ? null
                      : () => _send('close-wild-shape-special'),
                ),
            ],
          ),
          if (status == 'choose-capture') note('最多卷入一个大型生物，或两个中型及以下生物。'),
          if (kind == 'burn' && status == 'active' && tick == null)
            note('持续火焰在目标回合开始时触发，以战斗回合记录核对。'),
        ],
      ),
    );
  }

  Widget _damageResult(Json result) => note(
    '${result['formula']}［${jsonList(result['dice']).join('、')}］ · ${result['raw']} → ${result['total']} 点${damageNames[result['damageType']]}${result['half'] == true ? ' · 豁免减半' : ''}',
    color: result['applied'] == true ? muted : arcane,
  );

  Future<void> _save(BuildContext context, String damageType) async {
    final draft = FormCheckDraft(), flags = FormDamageFlags();
    var grapple = false, restrained = false, prone = false, breathing = false;
    final whelm = effect['kind'] == 'whelm';
    final choice = await settlementDialog(
      context,
      title: '${effect['target']} · ${name}力量豁免 DC ${effect['dc']}',
      submit: '结算豁免与伤害',
      fields: (refresh) => [
        ...draft.fields(refresh),
        flags.fields(refresh, label: damageType),
        if (whelm) ...[
          settlementCheck('目标免疫抓抱', grapple, (value) {
            grapple = value;
            refresh();
          }),
          settlementCheck('目标免疫束缚', restrained, (value) {
            restrained = value;
            refresh();
          }),
          settlementCheck('目标能水下呼吸', breathing, (value) {
            breathing = value;
            refresh();
          }),
        ] else
          settlementCheck('目标免疫倒地', prone, (value) {
            prone = value;
            refresh();
          }),
      ],
      selection: () {
        final result = draft.choice;
        return result == null
            ? null
            : {
                ...result,
                ...flags.choice,
                if (whelm) ...{
                  'grappleImmune': grapple,
                  'restrainedImmune': restrained,
                  'waterBreathing': breathing,
                } else
                  'proneImmune': prone,
              };
      },
    );
    if (context.mounted && choice != null)
      await _send('wild-shape-special-save', choice);
  }

  Future<void> _impact(BuildContext context) async {
    final draft = FormCheckDraft(), flags = FormDamageFlags();
    var distance = '20', direction = '', kind = 'none', struck = '';
    var immuneToProne = false;
    final choice = await settlementDialog(
      context,
      title: '旋风 · 记录抛飞',
      submit: '结算抛飞',
      fields: (refresh) => [
        settlementInput(
          '实际抛飞距离（尺）',
          (value) {
            distance = value;
            refresh();
          },
          initial: distance,
          numeric: true,
          limit: 2,
        ),
        settlementInput('实际抛飞方向', (value) {
          direction = value.trim();
          refresh();
        }),
        selector(
          '碰撞类型',
          kind,
          const {'none': '无碰撞', 'object': '撞上物件或地面', 'creature': '撞向另一个生物'},
          (value) {
            kind = value ?? 'none';
            refresh();
          },
        ),
        if (kind != 'none') ...[
          note('碰撞每抛飞 10 尺增加 1d6 钝击伤害。'),
          flags.fields(refresh, label: '钝击'),
        ],
        if (kind == 'creature') ...[
          settlementInput('被撞生物', (value) {
            struck = value.trim();
            refresh();
          }, initial: struck),
          note('被撞生物 · DC 13 敏捷豁免'),
          ...draft.fields(refresh),
          settlementCheck('被撞生物免疫倒地', immuneToProne, (value) {
            immuneToProne = value;
            refresh();
          }),
        ],
      ],
      selection: () {
        final feet = int.tryParse(distance);
        final result = kind == 'creature'
            ? draft.choice
            : const <String, dynamic>{};
        if (feet == null ||
            feet < 0 ||
            feet > 20 ||
            direction.isEmpty ||
            result == null ||
            kind == 'creature' &&
                (struck.isEmpty ||
                    struck.toLowerCase() ==
                        '${effect['target']}'.toLowerCase()))
          return null;
        return {
          'distance': feet,
          'direction': direction,
          'kind': kind,
          if (kind != 'none') ...flags.choice,
          if (kind == 'creature') ...{
            'target': struck,
            'proneImmune': immuneToProne,
            ...result,
          },
        };
      },
    );
    if (context.mounted && choice != null)
      await _send('wild-shape-whirlwind-impact', choice);
  }

  Future<void> _tick(BuildContext context, String damageType) async {
    final flags = FormDamageFlags();
    final burn = effect['kind'] == 'burn';
    var confirmed = false;
    final choice = await settlementDialog(
      context,
      title: '${effect['target']} · ${name}持续伤害',
      submit: '掷持续伤害',
      fields: (refresh) => [
        note('第 ${effect['tickTurn']} 回合 · ${effect['formula']} $damageType'),
        flags.fields(refresh, label: damageType),
        if (burn)
          settlementCheck('目标已开始本回合', confirmed, (value) {
            confirmed = value;
            refresh();
          }),
      ],
      selection: () => burn && !confirmed
          ? null
          : {
              'triggerTurn': effect['tickTurn'],
              ...flags.choice,
              if (burn) 'targetTurnConfirmed': true,
            },
    );
    if (context.mounted && choice != null)
      await _send('wild-shape-special-tick', choice);
  }

  Future<void> _escape(BuildContext context) async {
    final draft = FormCheckDraft();
    var method = 'athletics', action = false, helper = false;
    final choice = await settlementDialog(
      context,
      title: '${effect['target']} · 挣脱淹没 DC 14',
      submit: '结算挣脱',
      fields: (refresh) => [
        selector(
          '挣脱方式',
          method,
          const {
            'athletics': '目标运动检定',
            'acrobatics': '目标体操检定',
            'pull-strength': '援助者力量检定拉出',
          },
          (value) {
            method = value ?? 'athletics';
            action = false;
            helper = false;
            refresh();
          },
        ),
        settlementCheck('目标或援助者已使用动作', action, (value) {
          action = value;
          refresh();
        }),
        if (method == 'pull-strength')
          settlementCheck('援助者在水元素 5 尺内', helper, (value) {
            helper = value;
            refresh();
          }),
        ...draft.fields(refresh),
      ],
      selection: () {
        final result = draft.choice;
        return !action || method == 'pull-strength' && !helper || result == null
            ? null
            : {
                ...result,
                'method': method,
                'actionConfirmed': true,
                if (helper) 'helperWithin5': true,
              };
      },
    );
    if (context.mounted && choice != null)
      await _send('wild-shape-whelm-escape', choice);
  }

  String _endLabel() => effect['status'] == 'needs-release'
      ? '确认目标已脱离原形态'
      : switch (effect['kind']) {
          'burn' => '记录火焰已扑灭',
          'whelm' => '释放淹没目标',
          _ => '记录目标因外部效果脱离',
        };

  Future<void> _end(BuildContext context) async {
    final kind = effect['kind'];
    final reason = effect['status'] == 'needs-release'
        ? 'source-ended'
        : switch (kind) {
            'burn' => 'doused',
            'whelm' => 'released',
            _ => 'external',
          };
    final label = _endLabel();
    if (await confirm(
          context,
          label,
          kind == 'burn' ? '确认有生物已使用动作扑灭火焰。' : '确认此目标已按桌上裁定脱离，保留已经触发的伤害。',
          action: '确认',
        ) &&
        context.mounted) {
      await _send('wild-shape-special-end', {
        'reason': reason,
        if (kind == 'burn') 'actionConfirmed': true,
      });
    }
  }
}
