import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'native_weapon_strike.dart';
import 'theme.dart';

class NativeGuardian extends StatefulWidget {
  const NativeGuardian({
    super.key,
    required this.view,
    required this.command,
    required this.busy,
  });
  final Json view;
  final SettleSpell command;
  final bool busy;

  @override
  State<NativeGuardian> createState() => _NativeGuardianState();
}

class _NativeGuardianState extends State<NativeGuardian> {
  String? weaponId;

  Json get armorer => jsonMap(jsonMap(widget.view['classActions'])['armorer']);
  Json get settings => jsonMap(armorer['perfectedGuardian']);

  @override
  Widget build(BuildContext context) {
    final state = jsonMap(jsonMap(armorer['state'])['guardian']);
    final log = records(state['records']);
    final pending = log
        .where((row) => ['pull', 'attack'].contains(row['status']))
        .firstOrNull;
    final limit = integer(settings['limit']);
    final left = math.max(0, limit - integer(state['used']));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.shield_outlined, '完美装甲 · 守护者', color: arcane),
        Tag(
          '剩余 $left / $limit · 力量豁免 DC ${settings['dc'] ?? '—'}',
          color: arcane,
        ),
        note(
          '可见的巨型或更小生物在 30 尺内结束回合时，可消耗反应。目标豁免失败后可拉动至多 25 尺。实际拉到 5 尺内时，同一次反应可追加一击近战武器攻击。',
        ),
        if (pending == null)
          actionButton(
            '反应 · 掷目标力量豁免',
            widget.busy || settings['ready'] != true
                ? null
                : () => _save(context),
            primary: true,
          )
        else ...[
          const Divider(),
          Tag('${pending['target']} · 同一次反应', color: brass),
          if (pending['status'] == 'pull')
            actionButton(
              '登记实际拉拽',
              widget.busy ? null : () => _pull(context, pending),
              primary: true,
            )
          else
            _strike(pending),
          actionButton(
            '中止后续',
            widget.busy
                ? null
                : () async {
                    if (await confirm(
                          context,
                          '中止守护者反应',
                          '确认结束后续结算，已消耗的次数会保留。',
                          action: '中止',
                        ) &&
                        context.mounted)
                      await widget.command('close-guardian', {
                        'pullId': pending['id'],
                        'declinedOrInterrupted': true,
                      });
                  },
          ),
        ],
        for (final row in log.take(3)) _receipt(row),
      ],
    );
  }

  Widget _strike(Json record) {
    final weapons = records(settings['weapons']);
    final chosen =
        record['weaponId'] ?? weaponId ?? 'armorer:thunder-gauntlets';
    final weapon =
        weapons.where((row) => row['sourceId'] == chosen).firstOrNull ??
        (record['weaponId'] == null ? weapons.firstOrNull : null);
    if (weapon == null) return note('本次反应所用的武器暂不可用。', color: danger);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (record['attackId'] == null)
          selector(
            '反应近战武器',
            '${weapon['sourceId']}',
            {for (final row in weapons) '${row['sourceId']}': ruleName(row)},
            (value) => setState(() => weaponId = value),
          )
        else
          note('本击武器 · ${ruleName(weapon)}'),
        NativeWeaponStrike(
          key: ValueKey((record['id'], weapon['id'])),
          row: weapon,
          view: widget.view,
          command: widget.command,
          guardian: record,
          busy: widget.busy,
        ),
      ],
    );
  }

  Widget _receipt(Json row) {
    final save = jsonMap(row['save']);
    final movement = jsonMap(row['movement']);
    return note(
      [
        '${row['target']} · 力量豁免 ${save['total']} / DC ${row['dc']} · ${save['passed'] == true ? '成功' : '失败'}',
        if (movement.isNotEmpty)
          '拉拽 ${movement['distance']} 尺至 ${movement['destination']}',
        if (row['attackTotal'] != null) '命中 ${row['attackTotal']}',
        if (row['damageTotal'] != null) '伤害 ${row['damageTotal']}',
        if (row['outcome'] == 'miss') '未命中',
        if (row['status'] == 'closed') '后续已关闭',
      ].join(' · '),
    );
  }

  Future<void> _save(BuildContext context) async {
    const sizes = {
      'Tiny': '微型',
      'Small': '小型',
      'Medium': '中型',
      'Large': '大型',
      'Huge': '巨型',
    };
    var target = '', size = 'Medium', mode = 'normal';
    double? distance = 30;
    int? modifier = 0;
    var confirmed = false;
    final data = await settlementDialog(
      context,
      title: '守护者反应 · 力量豁免',
      submit: '消耗反应并掷骰',
      fields: (refresh) => [
        settlementInput('结束回合的生物名称（选填）', (value) {
          target = value.trim();
          confirmed = false;
          refresh();
        }),
        selector('目标体型', size, sizes, (value) {
          size = value ?? 'Medium';
          refresh();
        }),
        settlementInput(
          '触发时距离（尺）',
          (value) {
            distance = double.tryParse(value);
            refresh();
          },
          initial: '30',
          numeric: true,
          decimal: true,
          limit: 8,
        ),
        settlementInput(
          '目标力量豁免调整值',
          (value) {
            modifier = value.trim().isEmpty ? 0 : int.tryParse(value);
            refresh();
          },
          initial: '0',
          numeric: true,
          signed: true,
          limit: 5,
        ),
        selector('目标豁免方式', mode, settlementModes, (value) {
          mode = value ?? 'normal';
          refresh();
        }),
        note('力量豁免 DC ${settings['dc']}'),
        settlementCheck('可以看见目标，且目标刚结束自己的回合', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () {
        final feet = distance, bonus = modifier;
        if (!confirmed ||
            feet == null ||
            !feet.isFinite ||
            feet < 0 ||
            feet > 30 ||
            bonus == null ||
            bonus.abs() > 1000)
          return null;
        return {
          'armorId': jsonMap(armorer['armor'])['id'],
          'target': tableTargetName(target, context.language),
          'size': size,
          'distance': feet,
          'visible': true,
          'targetTurnEnded': true,
          'saveModifier': bonus,
          'saveMode': mode,
        };
      },
    );
    if (context.mounted && data != null)
      await widget.command('perfected-guardian', data);
  }

  Future<void> _pull(BuildContext context, Json record) async {
    final start = (record['distance'] as num).toDouble();
    double? distance = math.min(25, start), remaining = math.max(0, start - 25);
    var destination = '', confirmed = false;
    final data = await settlementDialog(
      context,
      title: '${record['target']} · 守护者拉拽',
      submit: '记录实际拉拽',
      fields: (refresh) => [
        note('触发时距离 $start 尺。拉拽后距你不超过 5 尺才会开启近战攻击。'),
        settlementInput(
          '实际拉拽距离（尺）',
          (value) {
            distance = double.tryParse(value);
            refresh();
          },
          initial: '$distance',
          numeric: true,
          decimal: true,
          limit: 8,
        ),
        settlementInput(
          '拉拽后距离（尺）',
          (value) {
            remaining = double.tryParse(value);
            refresh();
          },
          initial: '$remaining',
          numeric: true,
          decimal: true,
          limit: 8,
        ),
        settlementInput('目的地', (value) {
          destination = value.trim();
          refresh();
        }),
        settlementCheck('目标已沿合法直线移入未占据的位置', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () {
        final moved = distance, end = remaining;
        if (!confirmed ||
            destination.isEmpty ||
            moved == null ||
            end == null ||
            !moved.isFinite ||
            !end.isFinite ||
            moved < 0 ||
            moved > 25 ||
            end < 0 ||
            end > start + 0.001 ||
            (start - end).abs() > moved + 0.001 ||
            moved > start + end + 0.001)
          return null;
        return {
          'pullId': record['id'],
          'distance': moved,
          'remaining': end,
          'destination': destination,
          'straightUnoccupied': true,
          'appliedInScene': true,
        };
      },
    );
    if (context.mounted && data != null)
      await widget.command('guardian-pull', data);
  }
}
