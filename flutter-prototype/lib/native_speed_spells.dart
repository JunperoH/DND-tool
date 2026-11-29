import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeSpeedSpell extends StatelessWidget {
  const NativeSpeedSpell({
    super.key,
    required this.kind,
    required this.plan,
    required this.busy,
    required this.command,
    this.external = false,
  });

  final String kind;
  final Json plan;
  final SettleSpell command;
  final bool busy, external;
  bool get _haste => kind == 'haste';
  String get _name => _haste ? '加速术' : '大步奔行';

  @override
  Widget build(BuildContext context) {
    final casts = records(plan['casts']);
    final receipts = records(plan['receipts']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Divider(),
        PanelTitle(Icons.directions_run, _name, color: arcane),
        if (external || casts.isNotEmpty)
          actionButton(
            external ? '记录自身受到的$_name' : '应用给自身',
            busy ? null : () => _receive(context, casts),
          ),
        for (final receipt in receipts) _effect(context, receipt),
        if (_haste && plan['actionReady'] == true)
          actionButton(
            '使用加速额外动作',
            busy ? null : () => _hasteAction(context),
            primary: true,
          ),
      ],
    );
  }

  Widget _effect(BuildContext context, Json receipt) {
    final seconds = integer(receipt['seconds']);
    final caster = receipt['caster'];
    return Padding(
      padding: const EdgeInsets.only(bottom: 5),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (seconds > 0) ...[
            note(
              '${caster == null ? '' : '$caster · '}剩余 $seconds 秒 · ${_haste ? '速度翻倍，AC +2，敏捷豁免优势' : '速度 +10 尺'}',
            ),
            Wrap(
              spacing: 6,
              runSpacing: 5,
              children: [
                actionButton(
                  '推进${_name}时间',
                  busy ? null : () => _time(context),
                ),
                actionButton(
                  '${_name}已驱散',
                  busy ? null : () => _end(context, receipt, 'dispelled'),
                ),
                if (_haste)
                  actionButton(
                    '施法者专注已结束',
                    busy
                        ? null
                        : () => _end(context, receipt, 'concentration-ended'),
                  ),
              ],
            ),
          ] else
            note(switch (receipt['ended']) {
              'dispelled' => '效果已驱散。',
              'concentration-ended' => '施法者专注已结束。',
              _ => '效果已到期。',
            }),
          if (jsonMap(receipt['lethargy']).isNotEmpty)
            note('疲惫 · 暂时无法行动或移动，持续至自身下回合结束。', color: brass),
        ],
      ),
    );
  }

  Future<void> _time(BuildContext context) async {
    final fields = await settleElapsedTime(
      context,
      '$_name · 游戏时间',
      maximum: 86400,
    );
    if (context.mounted && fields != null) await command('$kind-time', fields);
  }

  Future<void> _end(BuildContext context, Json receipt, String reason) async {
    final dispelled = reason == 'dispelled';
    if (await confirm(
          context,
          _name,
          dispelled ? '确认该次法术已成功驱散。' : '确认该次施法的专注已经结束。',
          action: '登记结束',
        ) &&
        context.mounted) {
      await command('$kind-end', {
        'id': receipt['id'],
        if (_haste) ...{
          'reason': reason,
          'resolvedAtTable': true,
        } else
          'dispelResolved': true,
      });
    }
  }

  Future<void> _receive(BuildContext context, List<Json> casts) async {
    var source = external ? '' : '${casts.first['id']}', caster = '';
    var extended = false, confirmed = false;
    Json? own() => casts.where((entry) => entry['id'] == source).firstOrNull;
    int maximum() => own() == null
        ? (_haste ? 60 : 3600) * (extended ? 2 : 1)
        : integer(own()!['available']);
    var seconds = '${maximum()}';
    final entry = await settlementDialog(
      context,
      title: '记录自身$_name',
      submit: '应用效果',
      fields: (refresh) => [
        if (external || casts.length > 1)
          selector(
            '施法来源',
            source,
            {
              if (external) '': '场景中的其他施法者',
              for (final cast in casts) '${cast['id']}': '自身施法 · ${cast['at']}',
            },
            (value) {
              if (value == null) return;
              source = value;
              seconds = '${maximum()}';
              confirmed = false;
              refresh();
            },
          ),
        if (own() == null) ...[
          settlementInput(
            '施法者',
            (value) {
              caster = value;
              confirmed = false;
              refresh();
            },
            initial: caster,
            key: ValueKey(source),
          ),
          settlementCheck('此施法已使用延长法术', extended, (value) {
            extended = value;
            seconds = '${maximum()}';
            confirmed = false;
            refresh();
          }),
        ],
        settlementInput(
          '效果剩余秒数',
          (value) {
            seconds = value;
            confirmed = false;
            refresh();
          },
          key: ValueKey((source, extended)),
          initial: seconds,
          numeric: true,
          limit: 4,
        ),
        note('此来源最多可登记 ${maximum()} 秒。'),
        settlementCheck(
          _haste ? '我是自愿目标，法术已结算且仍维持专注' : '我是本次已结算的法术目标',
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      selection: () {
        final count = int.tryParse(seconds);
        final casting = own();
        if (!confirmed ||
            count == null ||
            count < 1 ||
            count > maximum() ||
            (casting == null && caster.trim().isEmpty))
          return null;
        return {
          if (casting != null) 'castId': casting['id'],
          'caster': casting?['caster'] ?? caster.trim(),
          'remainingSeconds': count,
          'extended': casting == null ? extended : casting['extended'] == true,
          if (_haste) ...{
            'willingSelfAndSpellResolved': true,
            'concentrationMaintained': true,
          } else
            'selfTargetAndSpellResolved': true,
        };
      },
    );
    if (context.mounted && entry != null) await command('$kind-receive', entry);
  }

  Future<void> _hasteAction(BuildContext context) async {
    var action = 'dash', result = '', done = false, ordinary = false;
    final choice = await settlementDialog(
      context,
      title: '加速术额外动作',
      submit: '记录使用',
      fields: (refresh) => [
        selector(
          '动作',
          action,
          const {
            'attack': '攻击 · 单独结算一击',
            'dash': '疾走',
            'disengage': '撤离',
            'hide': '躲藏',
            'object': '使用物件',
          },
          (value) {
            action = value ?? 'dash';
            done = false;
            ordinary = false;
            refresh();
          },
        ),
        if (action == 'hide' || action == 'object')
          settlementInput(
            '实际采取的行动',
            (value) {
              result = value.trim();
              refresh();
            },
            key: ValueKey(action),
            limit: 300,
          ),
        if (action == 'object')
          settlementCheck('此次使用的是普通物件', ordinary, (value) {
            ordinary = value;
            refresh();
          }),
        settlementCheck(
          action == 'attack' ? '本次加速术额外动作可用于攻击' : '此次动作已按规则完成',
          done,
          (value) {
            done = value;
            refresh();
          },
        ),
      ],
      selection: () {
        if (!done ||
            ((action == 'hide' || action == 'object') && result.isEmpty) ||
            (action == 'object' && !ordinary))
          return null;
        return {
          'action': action,
          'note': switch (action) {
            'dash' => '使用加速术额外动作疾走',
            'disengage' => '使用加速术额外动作撤离',
            _ => result,
          },
          'legalActionResolved': true,
          'notMagicItemActivation': true,
        };
      },
    );
    if (!context.mounted || choice == null) return;
    if (choice['action'] == 'attack') {
      await command('start-attack-action', {
        'source': 'haste',
        'actionAvailable': true,
      });
    } else {
      await command('haste-utility', choice);
    }
  }
}
