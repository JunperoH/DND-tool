import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

const _light = {'dim': '微光', 'darkness': '黑暗'};

class NativeShadowTransform extends StatelessWidget {
  const NativeShadowTransform({
    super.key,
    required this.ability,
    required this.view,
    required this.command,
    required this.busy,
  });
  static const supported = {'shadow-walk', 'umbral-form'};
  final String ability;
  final Json view;
  final SettleSpell command;
  final bool busy;

  Json get sorcerer => jsonMap(jsonMap(view['classActions'])['sorcerer']);
  Json get shadow => jsonMap(sorcerer['shadowTransform']);
  bool get canUseBonus => !busy && shadow['bonusReady'] == true;

  @override
  Widget build(BuildContext context) =>
      ability == 'shadow-walk' ? _walkPanel(context) : _formPanel(context);

  Widget _walkPanel(BuildContext context) {
    final last = jsonMap(shadow['walk']);
    final plane = jsonMap(
      jsonMap(sorcerer['surge'])['planarPosition'],
    )['plane'];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.dark_mode_outlined, '幽影漫步', color: arcane),
        note('使用附赠动作传送至 120 尺内可见且未被占据的空位。起点和目的地均须为微光或黑暗。'),
        if (plane != null) note('当前位面 · $plane'),
        actionButton(
          '登记幽影传送',
          canUseBonus ? () => _walk(context, plane) : null,
          primary: true,
        ),
        if (last.isNotEmpty)
          Tag(
            '${last['from']}（${_light[last['originLight']]}）→ ${last['to']}（${_light[last['destinationLight']]}） · ${last['feet']} 尺',
            color: arcane,
          ),
      ],
    );
  }

  Widget _formPanel(BuildContext context) {
    final form = jsonMap(shadow['form']);
    final move = jsonMap(form['move']);
    final active = shadow['active'] == true;
    final inside = form['insideObject'] == true;
    final points = integer(sorcerer['availablePoints']);
    final reason = const {
      'expired': '时间到期',
      'incapacitated': '失能',
      'source-lost': '能力来源失效',
      'dismissed': '主动解除',
    }[form['ended']];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.blur_on_outlined, '幽暗形态', color: arcane),
        note('持续 1 分钟。获得力场和光耀以外的伤害抗性，可以穿越生物和物体。'),
        Tag(active ? '剩余 ${form['remaining']} 秒' : '形态未生效', color: arcane),
        if (reason != null) note('结束原因 · $reason'),
        if (inside)
          note(
            active ? '仍在物体内。自己的回合结束时会受到 5 点力场伤害。' : '形态结束时仍在物体内。按实际位置更新状态。',
            color: danger,
          ),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            actionButton(
              active ? '重新变化 · 6 术法点' : '进入幽暗形态 · 6 术法点',
              canUseBonus && points >= 6
                  ? () => _transform(context, points)
                  : null,
              primary: true,
            ),
            if (active) ...[
              actionButton(
                '解除形态 · 附赠动作',
                canUseBonus
                    ? () => command('umbral-form', {'manifest': false})
                    : null,
              ),
              actionButton(
                '穿越生物或物体',
                !busy &&
                        shadow['canMove'] == true &&
                        records(
                          shadow['passage'],
                        ).any((row) => (row['remaining'] as num? ?? 0) > 0)
                    ? () => _move(context)
                    : null,
              ),
            ],
            if (form.isNotEmpty) ...[
              actionButton(
                '更新实际位置',
                busy ? null : () => _position(context, inside),
              ),
              actionButton('推进游戏时间', busy ? null : () => _time(context)),
            ],
          ],
        ),
        if (move.isNotEmpty)
          note(
            '上次穿越 ${move['feet']} 尺 · 消耗 ${move['cost']} 尺移动 · ${move['route']}',
          ),
      ],
    );
  }

  Future<void> _transform(BuildContext context, int points) async {
    if (await confirm(
          context,
          '进入幽暗形态',
          '消耗 6 术法点（剩余 $points），持续 60 秒。',
          action: '变化',
        ) &&
        context.mounted)
      await command('umbral-form', {'manifest': true});
  }

  Future<void> _walk(BuildContext context, Object? plane) async {
    var from = '', to = '', origin = 'dim', destination = 'dim';
    var visible = false;
    double? feet = 30;
    final data = await settlementDialog(
      context,
      title: '幽影漫步 · 环境与落点',
      submit: '使用附赠动作传送',
      fields: (refresh) => [
        settlementInput('传送起点', (value) {
          from = value.trim();
          refresh();
        }, limit: 160),
        selector('起点光照', origin, _light, (value) {
          origin = value ?? 'dim';
          refresh();
        }),
        settlementInput('传送落点', (value) {
          to = value.trim();
          visible = false;
          refresh();
        }, limit: 160),
        selector('落点光照', destination, _light, (value) {
          destination = value ?? 'dim';
          refresh();
        }),
        settlementInput(
          '传送距离（尺）',
          (value) {
            feet = double.tryParse(value);
            refresh();
          },
          numeric: true,
          decimal: true,
          initial: '30',
          limit: 8,
        ),
        if (plane != null) note('落点位于同一位面 · $plane'),
        settlementCheck('落点可见且未被占据', visible, (value) {
          visible = value;
          refresh();
        }),
      ],
      selection: () {
        final distance = feet;
        if (!visible ||
            from.isEmpty ||
            to.isEmpty ||
            distance == null ||
            !distance.isFinite ||
            distance < 0 ||
            distance > 120)
          return null;
        return {
          'from': from,
          'to': to,
          'feet': distance,
          'originLight': origin,
          'destinationLight': destination,
          'destinationVisibleUnoccupied': true,
          if (plane != null) 'destinationPlane': plane,
        };
      },
    );
    if (context.mounted && data != null) await command('shadow-walk', data);
  }

  Future<void> _move(BuildContext context) async {
    double? feet = 5;
    var route = '',
        inside = false,
        available = false,
        support = false,
        walking = false;
    final lifted = shadow['levitating'] == true;
    final options = records(shadow['passage']);
    Json pace() =>
        options.where((row) => row['walking'] == walking).firstOrNull ??
        const {};
    final data = await settlementDialog(
      context,
      title: '幽暗形态 · 穿越移动',
      submit: '记录穿越并扣除移动',
      fields: (refresh) => [
        settlementInput('穿越路线', (value) {
          route = value.trim();
          refresh();
        }, limit: 160),
        settlementInput(
          '穿越距离（尺）',
          (value) {
            feet = double.tryParse(value);
            available = false;
            refresh();
          },
          numeric: true,
          decimal: true,
          initial: '5',
          limit: 10,
        ),
        if (lifted) ...[
          settlementCheck('用步行速度攀行', walking, (value) {
            walking = value;
            available = false;
            refresh();
          }),
          settlementCheck('可触及固定表面并借力推拉', support, (value) {
            support = value;
            refresh();
          }),
        ],
        note(
          '本次消耗 ${(feet ?? 0) * integer(pace()['costPerFoot'])} 尺移动 · 剩余 ${pace()['remaining'] ?? '未知'} 尺',
          color: arcane,
        ),
        settlementCheck('本回合有足够的剩余移动', available, (value) {
          available = value;
          refresh();
        }),
        settlementCheck('移动结束时仍在物体内', inside, (value) {
          inside = value;
          refresh();
        }),
      ],
      selection: () {
        final distance = feet;
        final allowance = pace()['remaining'];
        if (!available ||
            !support && lifted ||
            route.isEmpty ||
            distance == null ||
            !distance.isFinite ||
            distance <= 0 ||
            distance > 10000 ||
            allowance is! num ||
            distance * integer(pace()['costPerFoot']) > allowance)
          return null;
        return {
          'feet': distance,
          'route': route,
          'movementAvailable': true,
          'endsInsideObject': inside,
          if (lifted) ...{'fixedSupport': support, 'walkingSpeed': walking},
        };
      },
    );
    if (context.mounted && data != null) await command('umbral-move', data);
  }

  Future<void> _position(BuildContext context, bool inside) async {
    final label = inside ? '物体外' : '物体内';
    if (await confirm(context, '更新实际位置', '确认当前位于$label。', action: '确认位置') &&
        context.mounted)
      await command('umbral-position', {
        'insideObject': !inside,
        'positionConfirmed': true,
      });
  }

  Future<void> _time(BuildContext context) async {
    final data = await settleElapsedTime(context, '幽暗形态 · 游戏时间');
    if (context.mounted && data != null) await command('umbral-time', data);
  }
}
