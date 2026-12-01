import 'dart:math';

import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'native_dice_overlay.dart';
import 'theme.dart';

class NativeMirrorImage extends StatelessWidget {
  const NativeMirrorImage({
    super.key,
    required this.state,
    required this.busy,
    required this.command,
  });
  final Json state;
  final bool busy;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    final active = state['defending'] == true;
    final addedActions = records(state['wildActions']);
    final defense = {
      if (state['normalAction'] == true) 'normal': '普通动作',
      if (state['surgeAction'] == true) 'surge': '动作如潮',
      for (final row in addedActions) '${row['sourceId']}': '狂野浪涌的立即动作',
    };
    final casts = records(state['ongoing']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const PanelTitle(Icons.flip_outlined, '镜影术防御', color: arcane),
        if (state['current'] == true)
          note(
            '${state['duplicates']} 个镜像 · 剩余 ${state['seconds']} 秒${active ? ' · 正在保护本卡' : ' · 当前由另一道镜影术保护'}',
          )
        else
          note('这次镜影术已经结束。${jsonMap(state['ending'])['note'] ?? ''}'),
        if (casts.length > 1) note('各次施放单独计时。镜像较多的一组优先，数量相同时以较新的一组为准。'),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (active) ...[
              actionButton(
                '结算针对本卡的攻击',
                busy ? null : () => _attack(context),
                primary: true,
              ),
              actionButton(
                '使用动作解除镜影',
                busy || defense.isEmpty
                    ? null
                    : () => _dismiss(context, defense),
              ),
            ],
            if (state['current'] == true)
              actionButton(
                '记录外部效果结束镜影',
                busy ? null : () => _external(context, casts),
              ),
            if (active)
              actionButton('推进镜影术剩余时间', busy ? null : () => _time(context)),
          ],
        ),
        for (final attack in records(state['attacks']).take(8))
          note(
            '${attack['attackKey']} · 镜影转移骰 ${attack['redirectRoll'] ?? '—'} · 攻击骰 ${attack['attackRoll']}，加值 ${attack['attackBonus']} · '
            '${attack['redirected'] == true
                ? attack['destroyed'] == true
                      ? '摧毁镜像'
                      : '未命中镜像'
                : '目标仍为本体'}',
          ),
      ],
    );
  }

  Future<void> _attack(BuildContext context) async {
    String key = '', bypass = 'none';
    int? bonus = 0;
    bool confirmed = false;
    final choice = await settlementDialog(
      context,
      title: '结算镜影转移',
      submit: '掷攻击骰并结算镜影',
      fields: (refresh) => [
        settlementInput('本次攻击的场景名称或编号', (value) {
          key = value.trim();
          confirmed = false;
          refresh();
        }, limit: 60),
        selector(
          '攻击者感知',
          bypass,
          const {
            'none': '攻击者可以看见并受镜像影响',
            'cannot-see': '攻击者无法看见',
            'other-senses': '攻击者依赖非视觉感官',
            'true-sight': '攻击者能够看穿幻象',
          },
          (value) {
            bypass = value ?? 'none';
            confirmed = false;
            refresh();
          },
        ),
        settlementInput(
          '对方攻击加值',
          (value) {
            bonus = int.tryParse(value.trim());
            confirmed = false;
            refresh();
          },
          numeric: true,
          signed: true,
          initial: '0',
          limit: 4,
        ),
        settlementCheck('这次是以本体为目标的攻击，已经核对攻击者感知', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () =>
          confirmed &&
              key.isNotEmpty &&
              bonus != null &&
              bonus!.abs() <= 100 &&
              !records(
                state['attacks'],
              ).any((entry) => entry['attackKey'] == key)
          ? {
              'castId': state['castId'],
              'attackKey': key,
              'attackAgainstYou': true,
              'bypass': bypass,
              'attackBonus': bonus,
            }
          : null,
    );
    if (choice != null && context.mounted) {
      final roll = Random.secure().nextInt(20) + 1;
      final saved = await command('wild-surge-mirror-attack', {
        ...choice,
        'attackRoll': roll,
      });
      if (saved && context.mounted) showNativeDice(context, 20, [roll]);
    }
  }

  Future<void> _dismiss(
    BuildContext context,
    Map<String, String> choices,
  ) async {
    String source = choices.keys.first;
    bool confirmed = false;
    final choice = await settlementDialog(
      context,
      title: '使用动作解除镜影',
      submit: '消耗动作并解除',
      fields: (refresh) => [
        selector('动作来源', source, choices, (value) {
          source = value ?? source;
          confirmed = false;
          refresh();
        }),
        settlementCheck('确认该动作可用于解除镜影', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () => confirmed
          ? {
              'castId': state['castId'],
              'actionAvailable': true,
              'source': source == 'surge' ? 'surge' : 'normal',
              if (source != 'normal' && source != 'surge')
                'wildActionId': source,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('wild-surge-mirror-dismiss', choice);
  }

  Future<void> _external(BuildContext context, List<Json> casts) async {
    String target = '${state['castId']}', reason = 'dispelled', detail = '';
    bool confirmed = false;
    final choice = await settlementDialog(
      context,
      title: '记录外部效果结束镜影',
      submit: '登记镜影已结束',
      fields: (refresh) => [
        selector(
          '已经结束的施放',
          target,
          {
            for (final (i, row) in casts.indexed)
              '${row['castId']}':
                  '第 ${i + 1} 组 · ${row['duplicates']} 个镜像 / ${row['seconds']} 秒',
            if (casts.length > 1) 'all': '全部尚未结束的镜影',
          },
          (value) {
            target = value ?? target;
            confirmed = false;
            refresh();
          },
        ),
        selector(
          '结束原因',
          reason,
          const {'dispelled': '被解除', 'other': '其他规则效果'},
          (value) {
            reason = value ?? reason;
            confirmed = false;
            refresh();
          },
        ),
        settlementInput('结算依据', (value) {
          detail = value.trim();
          confirmed = false;
          refresh();
        }, limit: 300),
        settlementCheck('场景中已解除所选镜影', confirmed, (value) {
          confirmed = value;
          refresh();
        }),
      ],
      selection: () => confirmed && detail.isNotEmpty
          ? {
              'castIds': target == 'all'
                  ? casts.map((row) => row['castId']).toList()
                  : [target],
              'reason': reason,
              'note': detail,
              'resolvedAtTable': true,
            }
          : null,
    );
    if (choice != null && context.mounted)
      await command('mirror-image-ended', choice);
  }

  Future<void> _time(BuildContext context) async {
    final seconds = integer(state['seconds']);
    if (seconds > 0 &&
        await confirm(
          context,
          '镜影术时间',
          '确认场景已经推进 $seconds 秒。同一时段内的其他效果也会计时。',
          action: '确认经过 $seconds 秒',
        ) &&
        context.mounted) {
      await command('wild-surge-time', {
        'seconds': seconds,
        'elapsedInGame': true,
      });
    }
  }
}
