import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeDeathSaves extends StatelessWidget {
  const NativeDeathSaves({
    super.key,
    required this.view,
    required this.command,
    required this.action,
    required this.busy,
  });
  final Json view;
  final SettleSpell command;
  final Future<bool> Function(Json) action;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final vitals = jsonMap(view['vitals']);
    final panel = jsonMap(view['deathSaves']);
    if (panel.isEmpty || vitals['life'] == 'alive')
      return const SizedBox.shrink();
    final dead = vitals['life'] == 'dead';
    final dying = vitals['life'] == 'dying';
    final save = jsonMap(panel['record']);
    final pending = save['status'] == 'pending';
    final enabled = !busy && !pending && dying;
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            PanelTitle(
              Icons.heart_broken_outlined,
              dead
                  ? '角色已死亡'
                  : dying
                  ? '死亡豁免'
                  : '生命状态稳定',
              color: danger,
            ),
            if (dead)
              actionButton(
                '按桌上裁定复活',
                busy || panel['blockedByReincarnation'] == true
                    ? null
                    : () => _revive(context, integer(vitals['maxHp'])),
              )
            else ...[
              note(
                '成功 ${panel['successes'] ?? 0} / 3 · 失败 ${panel['failures'] ?? 0} / 3',
              ),
              if (save.isNotEmpty)
                note(
                  'd20 ${jsonList(save['dice']).isEmpty ? save['roll'] : jsonList(save['dice']).join(' / ')} · 总计 ${save['total']}${pending ? ' · 失败待结算' : ''}',
                ),
              if (pending)
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    actionButton(
                      '追加众神眷恩并结算',
                      busy || panel['favored'] != true
                          ? null
                          : () => _complete(save, true),
                      primary: true,
                    ),
                    actionButton(
                      '采用原结果',
                      busy ? null : () => _complete(save, false),
                    ),
                  ],
                )
              else if (dying && panel['enhanced'] == true)
                actionButton(
                  '掷死亡豁免',
                  enabled ? () => _roll(context, panel) : null,
                  primary: true,
                ),
              if (dying && !pending && integer(panel['diamondSoul']) > 0)
                actionButton(
                  '金刚魂 · 重掷死亡豁免',
                  busy
                      ? null
                      : () => _diamondSoul(
                          context,
                          integer(panel['diamondSoul']),
                        ),
                ),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final (outcome, label) in [
                    ('success', '成功'),
                    ('failure', '失败'),
                    ('criticalSuccess', '自然 20'),
                    ('criticalFailure', '自然 1'),
                  ])
                    actionButton(
                      '记录$label',
                      enabled
                          ? () => action({
                              'type': 'recordDeathSave',
                              'outcome': outcome,
                            })
                          : null,
                    ),
                  actionButton(
                    '稳定生命',
                    enabled ? () => action({'type': 'stabilize'}) : null,
                  ),
                  actionButton(
                    '重置次数',
                    busy || pending ? null : () => _reset(context),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  Future<void> _diamondSoul(BuildContext context, int remaining) async {
    if (await confirm(
          context,
          '金刚魂 · 重掷死亡豁免',
          '确认桌上的死亡豁免已失败，且尚未登记。花费 1 气并采用新结果。剩余 $remaining 气。',
          action: '消耗 1 气并重掷',
        ) &&
        context.mounted) {
      await command('diamond-soul', {'save': 'death', 'failedSave': true});
    }
  }

  Future<void> _roll(BuildContext context, Json panel) async {
    String mode = 'normal', reason = '';
    int? bonus = 0;
    bool tides = panel['armed'] == true && panel['tides'] == true;
    bool minimum = integer(panel['minimum']) > 1;
    final choice = await settlementDialog(
      context,
      title: '掷死亡豁免',
      submit: '投掷并登记',
      fields: (refresh) => [
        selector(
          '其他优势或劣势',
          mode,
          const {...settlementModes, 'both': '优势与劣势均有'},
          (value) {
            mode = value ?? 'normal';
            refresh();
          },
        ),
        if (panel['tides'] == true)
          settlementCheck('消耗混乱之潮获得优势', tides, (value) {
            tides = value;
            refresh();
          }),
        if (integer(panel['minimum']) > 1)
          settlementCheck('以秩序恍惚将低于 10 的骰面按 10 处理', minimum, (value) {
            minimum = value;
            refresh();
          }),
        settlementInput(
          '其他调整（不含属性调整）',
          (value) {
            bonus = int.tryParse(value.trim());
            refresh();
          },
          initial: '0',
          numeric: true,
          signed: true,
          limit: 4,
        ),
        if (bonus != 0)
          settlementInput('调整来源', (value) {
            reason = value.trim();
            refresh();
          }, limit: 120),
      ],
      selection: () =>
          bonus != null &&
              bonus!.abs() <= 100 &&
              (bonus == 0 || reason.isNotEmpty)
          ? {
              'otherMode': mode,
              'bonus': bonus,
              'modifierReason': reason,
              'useTides': tides,
              'applyMinimum': minimum,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('roll-favored-death-save', choice);
  }

  Future<bool> _complete(Json save, bool favored) => command(
    'resolve-favored-death-save',
    {'saveId': save['id'], 'useFavored': favored, 'stillResolving': true},
  );

  Future<void> _revive(BuildContext context, int maxHp) async {
    int? hp;
    final choice = await settlementDialog(
      context,
      title: '确认复活',
      submit: '保存复活结果',
      fields: (refresh) => [
        settlementInput(
          '复活后的生命（1–$maxHp）',
          (value) {
            hp = int.tryParse(value);
            refresh();
          },
          numeric: true,
          limit: 5,
        ),
      ],
      selection: () => hp != null && hp! > 0 && hp! <= maxHp
          ? {'type': 'revive', 'hitPoints': hp}
          : null,
    );
    if (choice != null && context.mounted) await action(choice);
  }

  Future<void> _reset(BuildContext context) async {
    if (await confirm(context, '重置死亡豁免', '将已登记的成功与失败次数清零。', action: '重置') &&
        context.mounted) {
      await action({'type': 'resetDeathSaves'});
    }
  }
}
