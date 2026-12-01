import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

List<Json> glimmerRecords(Json view) => records(
  jsonMap(
    jsonMap(jsonMap(view['classActions'])['armorer'])['state'],
  )['glimmer'],
);

class NativeGlimmer extends StatelessWidget {
  const NativeGlimmer({
    super.key,
    required this.view,
    required this.command,
    required this.busy,
  });
  final Json view;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final log = glimmerRecords(view);
    final visible = log.where((row) {
      final claim = jsonMap(row['claim']);
      return row['closed'] != true ||
          claim.isNotEmpty &&
              claim['outcome'] != 'miss' &&
              (claim['damageId'] == null || claim['applied'] != true);
    }).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(
          Icons.electric_bolt_outlined,
          '完美装甲 · 渗透者',
          color: arcane,
        ),
        note(
          '闪电发射器造成实际闪电伤害后，目标发出 5 尺微光，攻击你时具有劣势，持续至自己下回合开始。下一次攻击该目标时具有优势，命中额外掷 1d6 闪电。',
        ),
        if (visible.isEmpty) note('请先结算闪电发射器对生物的伤害。'),
        for (final row in visible) V4Panel(child: _entry(context, row)),
        for (final row in log.where((row) => row['closed'] == true).take(3))
          note(
            '${row['target']} · 效果已结束 · 实际闪电伤害 ${row['actualLightning'] ?? '—'}',
          ),
      ],
    );
  }

  Widget _entry(BuildContext context, Json row) {
    if (row['actualLightning'] == null && row['closed'] != true)
      return GlimmerDamageReceipt(row: row, command: command, busy: busy);
    final claim = jsonMap(row['claim']);
    final active = row['active'] == true;
    final hitOpen =
        claim.isNotEmpty &&
        claim['damageId'] == null &&
        claim['outcome'] != 'miss';
    final pendingApplication =
        claim['damageId'] != null &&
        claim['outcome'] != 'miss' &&
        claim['declined'] != true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Tag('${row['target']} · ${active ? '发光中' : '微光已结束'}', color: arcane),
        note('实际闪电伤害 ${row['actualLightning'] ?? '—'}'),
        if (claim.isNotEmpty)
          note(
            [
              claim['external'] == true ? '${claim['attacker']}' : '自己',
              '命中检定 ${claim['total']}',
              if (claim['outcome'] == 'miss') '未命中',
              if (claim['bonus'] != null) '闪电附伤 ${claim['bonus']}',
              if (claim['declined'] == true) '已放弃附伤',
            ].join(' · '),
          ),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (active && claim.isEmpty)
              actionButton(
                '投掷队友的下一击',
                busy ? null : () => _attack(context, row),
                primary: true,
              ),
            if (active)
              actionButton(
                '投掷发光目标对我的攻击',
                busy ? null : () => _attack(context, row, incoming: true),
              ),
            if (hitOpen && claim['external'] == true)
              actionButton(
                '登记命中并掷闪电附伤',
                busy ? null : () => _outcome(context, row, claim),
                primary: true,
              ),
            if (hitOpen && claim['external'] != true)
              note('在原武器、形态或施法记录中结算这次命中的附伤。'),
            if (hitOpen)
              actionButton(
                '未命中或放弃附伤',
                busy
                    ? null
                    : () async {
                        if (await confirm(
                              context,
                              '结束微光附伤',
                              '确认该次攻击未命中或自愿放弃附伤。',
                              action: '结束',
                            ) &&
                            context.mounted)
                          await command('glimmer-decline-bonus', {
                            'effectId': row['id'],
                            'attackId': claim['attackId'],
                            'declinedOrMissed': true,
                          });
                      },
              ),
            if (pendingApplication)
              claim['applied'] == true
                  ? note('附伤已在目标卡应用。', color: success)
                  : actionButton(
                      '伤害已应用到目标卡',
                      busy
                          ? null
                          : () async {
                              if (await confirm(
                                    context,
                                    '应用微光附伤',
                                    '确认已合并攻击伤害，并在目标卡处理减免。',
                                    action: '登记',
                                  ) &&
                                  context.mounted)
                                await command('glimmer-bonus-applied', {
                                  'effectId': row['id'],
                                  'damageId': claim['damageId'],
                                  'appliedOnTargetSheet': true,
                                });
                            },
                    ),
          ],
        ),
      ],
    );
  }

  Future<void> _attack(
    BuildContext context,
    Json row, {
    bool incoming = false,
  }) async {
    final armorer = jsonMap(jsonMap(view['classActions'])['armorer']);
    final modes = records(armorer['glimmerModes']);
    var attacker = '', other = 'normal', confirmed = false;
    int? modifier = 0;
    final data = await settlementDialog(
      context,
      title: incoming ? '发光目标 · 攻击我' : '微光 · 队友的下一次攻击',
      submit: '掷命中骰',
      fields: (refresh) {
        final mode = modes
            .where((row) => row['id'] == other)
            .firstOrNull?[incoming ? 'incoming' : 'outgoing'];
        return [
          note(
            incoming ? '攻击者 · ${row['target']}' : '被攻击目标 · ${row['target']}',
          ),
          if (!incoming)
            settlementInput('攻击者', (value) {
              attacker = value.trim();
              confirmed = false;
              refresh();
            }),
          settlementInput(
            '命中调整值',
            (value) {
              modifier = value.trim().isEmpty ? 0 : int.tryParse(value);
              refresh();
            },
            numeric: true,
            signed: true,
            initial: '0',
            limit: 5,
          ),
          selector(
            '其他优势或劣势来源',
            other,
            const {
              'normal': '无',
              'advantage': '优势',
              'disadvantage': '劣势',
              'both': '两者都有',
            },
            (value) {
              other = value ?? 'normal';
              refresh();
            },
          ),
          note(switch (mode) {
            'advantage' => '2d20 · 取高',
            'disadvantage' => '2d20 · 取低',
            _ => '1d20',
          }, color: arcane),
          settlementCheck(
            incoming ? '发光生物正在攻击护甲持有者' : '这是对发光目标的下一次攻击，尚未登记',
            confirmed,
            (value) {
              confirmed = value;
              refresh();
            },
          ),
        ];
      },
      selection: () {
        final bonus = modifier;
        if (!confirmed ||
            !incoming && attacker.isEmpty ||
            bonus == null ||
            bonus.abs() > 1000)
          return null;
        return {
          'effectId': row['id'],
          'modifier': bonus,
          'otherMode': other,
          if (incoming)
            'attackingArmorOwner': true
          else ...{
            'attacker': attacker,
            'nextAttackInScene': true,
          },
        };
      },
    );
    if (context.mounted && data != null)
      await command(
        incoming ? 'glimmer-incoming' : 'glimmer-external-attack',
        data,
      );
  }

  Future<void> _outcome(BuildContext context, Json row, Json claim) async {
    final natural = claim['natural'];
    var outcome = natural == 20 ? 'critical' : 'hit';
    final data = await settlementDialog(
      context,
      title: '${row['target']} · 微光附伤',
      submit: '结算结果',
      fields: (refresh) => [
        note('${claim['attacker']} · 本击命中检定 ${claim['total']}'),
        if (natural == 20)
          note('自然 20 · 重击')
        else
          selector(
            '攻击结果',
            outcome,
            const {'hit': '命中', 'miss': '未命中', 'critical': '重击'},
            (value) {
              outcome = value ?? 'hit';
              refresh();
            },
          ),
        note(
          outcome == 'miss'
              ? '本击无微光附伤。'
              : '本击掷 ${outcome == 'critical' ? 2 : 1}d6 闪电附伤。',
        ),
      ],
      selection: () => {
        'effectId': row['id'],
        'attackId': claim['attackId'],
        'outcome': outcome,
      },
    );
    if (context.mounted && data != null)
      await command('glimmer-external-result', data);
  }
}

class GlimmerDamageReceipt extends StatelessWidget {
  const GlimmerDamageReceipt({
    super.key,
    required this.row,
    required this.command,
    required this.busy,
  });
  final Json row;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      note('${row['target']} · 已掷出 ${row['rolledLightning']} 点闪电伤害。'),
      actionButton(
        '登记实际闪电伤害',
        busy ? null : () => _record(context),
        primary: true,
      ),
    ],
  );

  Future<void> _record(BuildContext context) async {
    int? amount;
    var confirmed = false;
    final data = await settlementDialog(
      context,
      title: '${row['target']} · 闪电伤害回执',
      submit: '保存实际伤害',
      fields: (refresh) => [
        note('掷出 ${row['rolledLightning']} 点闪电。受到免疫或完全减免时填 0。'),
        settlementInput(
          '减免后的实际闪电伤害',
          (value) {
            amount = int.tryParse(value);
            confirmed = false;
            refresh();
          },
          numeric: true,
          limit: 6,
        ),
        settlementCheck('已在目标卡应用上述伤害', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () {
        final damage = amount;
        if (!confirmed || damage == null || damage < 0 || damage > 100000)
          return null;
        return {
          'effectId': row['id'],
          'actualLightning': damage,
          'appliedInScene': true,
        };
      },
    );
    if (context.mounted && data != null)
      await command('glimmer-actual-damage', data);
  }
}
