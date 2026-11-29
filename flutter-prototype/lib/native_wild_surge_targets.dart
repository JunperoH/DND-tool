import 'package:flutter/material.dart';

import 'character.dart';
import 'native_damage_defense.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeWildSurgeTargets extends StatelessWidget {
  const NativeWildSurgeTargets({
    super.key,
    required this.surge,
    required this.defenses,
    required this.dead,
    required this.busy,
    required this.command,
  });

  final Json surge, defenses;
  final bool dead, busy;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    final lightning = records(surge['lightning']).where(
      (row) =>
          records(row['targets']).any((target) => target['applied'] != true),
    );
    final necrotic = records(
      surge['necrotic'],
    ).where((row) => row['healing'] == null);
    final poison = records(
      surge['poison'],
    ).where((row) => row['applied'] != true || integer(row['seconds']) > 0);
    final piercing = records(surge['piercing']).where(
      (row) =>
          integer(row['seconds']) > 0 ||
          records(row['others']).any((target) => target['applied'] != true),
    );
    final veils = records(surge['veils']).where(
      (row) =>
          integer(row['seconds']) > 0 ||
          records(row['targets']).any(
            (target) =>
                target['self'] != true &&
                (target['applied'] != true || target['removed'] != true),
          ),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final row in lightning) _lightning(context, row),
        for (final row in necrotic) _necrotic(context, row),
        for (final row in poison) _poison(context, row),
        for (final row in piercing) _piercing(context, row),
        for (final row in veils) _veil(context, row),
      ],
    );
  }

  Widget _section(String title, List<Widget> children) => Padding(
    padding: const EdgeInsets.only(top: 12),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(Icons.auto_awesome_outlined, title, color: arcane),
        ...children,
      ],
    ),
  );

  Widget _lightning(BuildContext context, Json row) => _section('浪涌闪电', [
    note('共用 4d10 · ${jsonList(row['rolls']).join(' + ')} = ${row['base']}'),
    for (final (index, target) in records(row['targets']).indexed)
      if (target['applied'] == true)
        note('${target['name']} · 已落实 ${target['finalDamage']} 闪电伤害')
      else
        actionButton(
          '结算闪电 · ${target['name']}',
          busy ? null : () => _settleLightning(context, row, index, target),
        ),
  ]);

  Future<void> _settleLightning(
    BuildContext context,
    Json row,
    int index,
    Json target,
  ) async {
    String mode = 'calculated', reason = '';
    final base = integer(row['base']);
    int? actual = base;
    bool resistant = false, vulnerable = false, immune = false, applied = false;
    final choice = await settlementDialog(
      context,
      title: '${target['name']} · 浪涌闪电',
      submit: '登记目标伤害',
      fields: (refresh) => [
        note('共用掷骰的基础伤害为 $base 点闪电。'),
        selector(
          '伤害结算',
          mode,
          const {'calculated': '按抗性、易伤或免疫计算', 'final': '登记桌上裁定的实际伤害'},
          (value) {
            mode = value ?? 'calculated';
            applied = false;
            refresh();
          },
        ),
        if (mode == 'calculated') ...[
          settlementCheck('闪电抗性', resistant, (value) {
            resistant = value;
            applied = false;
            refresh();
          }),
          settlementCheck('闪电易伤', vulnerable, (value) {
            vulnerable = value;
            applied = false;
            refresh();
          }),
          settlementCheck('闪电免疫', immune, (value) {
            immune = value;
            applied = false;
            refresh();
          }),
          note(
            '目标应受 ${immune ? 0 : base ~/ (resistant ? 2 : 1) * (vulnerable ? 2 : 1)} 点闪电伤害。',
          ),
        ] else ...[
          settlementInput(
            '实际闪电伤害',
            (value) {
              actual = int.tryParse(value);
              applied = false;
              refresh();
            },
            numeric: true,
            limit: 6,
            initial: actual?.toString() ?? '',
          ),
          settlementInput(
            '伤害调整依据',
            (value) {
              reason = value.trim();
              applied = false;
              refresh();
            },
            initial: reason,
            limit: 300,
          ),
        ],
        settlementCheck('已在目标卡落实上述伤害', applied, (value) {
          applied = value;
          refresh();
        }),
      ],
      selection: () =>
          !applied ||
              (mode == 'final' &&
                  (actual == null || actual! > 100000 || reason.isEmpty))
          ? null
          : {
              'id': row['id'],
              'index': index,
              'mode': mode,
              'appliedOnTarget': true,
              if (mode == 'final') ...{
                'finalAmount': actual,
                'adjustmentNote': reason,
              } else ...{
                'resistant': resistant,
                'vulnerable': vulnerable,
                'immune': immune,
              },
            },
    );
    if (choice != null && context.mounted)
      await command('wild-surge-lightning-applied', choice);
  }

  Widget _necrotic(BuildContext context, Json row) {
    final targets = records(row['others']);
    return _section('浪涌黯蚀', [
      note('共用 1d10 · ${row['roll']} 点黯蚀伤害，含自身及 ${targets.length} 个其他生物。'),
      if (row['selfDamage'] != null)
        note('本卡实际受到 ${row['selfDamage']} 点黯蚀伤害')
      else
        actionButton(
          dead ? '补录自身伤害' : '结算本卡黯蚀伤害',
          busy ? null : () => _necroticSelf(context, row),
        ),
      for (final (index, target) in targets.indexed)
        if (target['damage'] != null)
          note('${target['name']} · ${target['damage']} 点黯蚀伤害')
        else
          actionButton(
            '结算黯蚀 · ${target['name']}',
            busy ? null : () => _necroticOther(context, row, index, target),
          ),
      actionButton(
        '按实际伤害总和治疗本卡',
        busy ||
                row['selfDamage'] == null ||
                targets.any((target) => target['damage'] == null)
            ? null
            : () => command('wild-surge-necrotic-heal', {'id': row['id']}),
        primary: true,
      ),
    ]);
  }

  Future<void> _necroticSelf(BuildContext context, Json row) async {
    final draft = SpellDamageDefenseDraft(
      defenses,
      damageLabel: '黯蚀',
      requireSource: false,
    );
    bool relentless = false;
    if (!dead) {
      final choice = await settlementDialog(
        context,
        title: '本卡黯蚀承伤',
        submit: '应用本卡伤害',
        fields: (refresh) => [
          note('基础伤害 · ${row['roll']} 点黯蚀'),
          ...draft.fields(refresh),
          if (defenses['relentless'] == true)
            settlementCheck('生命降到 0 时尝试坚韧狂暴', relentless, (value) {
              relentless = value;
              refresh();
            }),
        ],
        selection: () => draft.valid
            ? {
                'id': row['id'],
                'options': {
                  ...?draft.defense,
                  if (relentless) 'relentless': true,
                },
              }
            : null,
      );
      if (choice != null && context.mounted)
        await command('wild-surge-necrotic-self', choice);
    } else {
      final choice = await _actualNecrotic(
        context,
        title: '补录本卡实际黯蚀伤害',
        maximum: 200000,
      );
      if (choice != null && context.mounted)
        await command('wild-surge-necrotic-self-record', {
          ...choice,
          'id': row['id'],
          'resolvedAtTable': true,
        });
    }
  }

  Future<void> _necroticOther(
    BuildContext context,
    Json row,
    int index,
    Json target,
  ) async {
    final choice = await _actualNecrotic(
      context,
      title: '${target['name']} · 实际黯蚀伤害',
      base: integer(row['roll']),
    );
    if (choice != null && context.mounted)
      await command('wild-surge-necrotic-target', {
        ...choice,
        'id': row['id'],
        'index': index,
        'appliedOnTarget': true,
      });
  }

  Future<Json?> _actualNecrotic(
    BuildContext context, {
    required String title,
    int? base,
    int maximum = 100000,
  }) {
    int? damage = base;
    String reason = '';
    bool applied = false;
    return settlementDialog(
      context,
      title: title,
      submit: '登记实际伤害',
      fields: (refresh) => [
        if (base != null) note('共用掷骰的基础伤害为 $base 点黯蚀。'),
        settlementInput(
          '实际黯蚀伤害',
          (value) {
            damage = int.tryParse(value);
            applied = false;
            refresh();
          },
          numeric: true,
          limit: 6,
          initial: base?.toString() ?? '',
        ),
        settlementInput('伤害结算依据', (value) {
          reason = value.trim();
          applied = false;
          refresh();
        }, limit: 300),
        settlementCheck(base == null ? '这些伤害已在桌上结算' : '已在目标卡落实上述伤害', applied, (
          value,
        ) {
          applied = value;
          refresh();
        }),
      ],
      selection: () =>
          applied &&
              damage != null &&
              damage! <= maximum &&
              (damage == base || reason.isNotEmpty)
          ? {'finalDamage': damage, 'note': reason}
          : null,
    );
  }

  Widget _poison(BuildContext context, Json row) {
    final candidates = records(row['candidates']);
    final index = integer(row['targetRoll']) - 1;
    if (index < 0 || index >= candidates.length) return const SizedBox.shrink();
    final target = candidates[index];
    return _section('浪涌中毒', [
      note(
        '随机命中 ${row['targetRoll']}/${candidates.length} · ${target['name']} · 1d4 得 ${row['hours']} 小时',
      ),
      if (row['applied'] == true)
        note(row['immune'] == true ? '目标免疫中毒' : '剩余 ${row['seconds']} 秒')
      else
        actionButton(
          '同步中毒 · ${target['name']}',
          busy ? null : () => _syncPoison(context, row, target),
        ),
    ]);
  }

  Future<void> _syncPoison(BuildContext context, Json row, Json target) async {
    bool immune = false, applied = false;
    final choice = await settlementDialog(
      context,
      title: '${target['name']} · 浪涌中毒',
      submit: '同步目标状态',
      fields: (refresh) => [
        note('中毒持续 ${row['hours']} 小时。'),
        settlementCheck('目标免疫中毒', immune, (value) {
          immune = value;
          applied = false;
          refresh();
        }),
        settlementCheck(immune ? '已核实目标的免疫状态' : '已在目标卡登记中毒及持续时间', applied, (
          value,
        ) {
          applied = value;
          refresh();
        }),
      ],
      selection: () => applied
          ? {'id': row['id'], 'immune': immune, 'appliedOnTarget': true}
          : null,
    );
    if (choice != null && context.mounted)
      await command('wild-surge-poison-applied', choice);
  }

  Widget _piercing(BuildContext context, Json row) => _section('浪涌穿刺易伤', [
    note('持续时间剩余 ${row['seconds']} 秒。'),
    for (final (index, target) in records(row['others']).indexed)
      if (target['applied'] == true)
        note('${target['name']} · 已同步')
      else
        actionButton(
          '同步穿刺易伤 · ${target['name']}',
          busy
              ? null
              : () => _confirmed(
                  context,
                  '同步穿刺易伤',
                  '确认已在 ${target['name']} 的角色卡登记穿刺易伤及到期时间。',
                  'wild-surge-piercing-applied',
                  {'id': row['id'], 'index': index, 'appliedOnTarget': true},
                ),
        ),
  ]);

  Widget _veil(BuildContext context, Json row) => _section('浪涌范围隐形', [
    note('持续时间剩余 ${row['seconds']} 秒。每个生物在自己攻击或施法时结束隐形。'),
    for (final (index, target) in records(row['targets']).indexed) ...[
      note('${target['name']} · ${target['ended'] != null ? '隐形已结束' : '隐形'}'),
      if (target['self'] != true)
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (target['applied'] != true ||
                (target['ended'] != null && target['removed'] != true))
              actionButton(
                '同步隐形 · ${target['name']}',
                busy
                    ? null
                    : () => _confirmed(
                        context,
                        '同步隐形',
                        '确认 ${target['name']} 的角色卡已更新当前隐形状态。',
                        'wild-surge-veil-sync',
                        {
                          'id': row['id'],
                          'index': index,
                          'currentStateOnTarget': true,
                        },
                      ),
              ),
            if (integer(row['seconds']) > 0 && target['ended'] == null)
              for (final (reason, label) in [('attack', '攻击'), ('spell', '施法')])
                actionButton(
                  '$label结束隐形',
                  busy
                      ? null
                      : () => _confirmed(
                          context,
                          '结束隐形',
                          '确认 ${target['name']} 已$label，且隐形已从目标卡移除。',
                          'wild-surge-veil-ended',
                          {
                            'id': row['id'],
                            'index': index,
                            'reason': reason,
                            'actionResolvedInScene': true,
                          },
                        ),
                ),
          ],
        ),
    ],
  ]);

  Future<void> _confirmed(
    BuildContext context,
    String title,
    String detail,
    String action,
    Json payload,
  ) async {
    if (await confirm(context, title, detail, action: '确认') &&
        context.mounted) {
      await command(action, payload);
    }
  }
}
