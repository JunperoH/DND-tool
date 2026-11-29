import 'package:flutter/material.dart';

import 'character.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'native_weapon_strike.dart';
import 'native_bard_weapon_riders.dart' show bardFlourishNames;
import 'theme.dart';

class NativeBardWeapon extends StatefulWidget {
  const NativeBardWeapon({
    super.key,
    required this.ability,
    required this.view,
    required this.command,
    required this.busy,
  });
  static bool supports(Object? ability) =>
      const {'blade-flourish', 'psychic-blades'}.contains(ability);
  final String ability;
  final Json view;
  final SettleSpell command;
  final bool busy;

  @override
  State<NativeBardWeapon> createState() => _NativeBardWeaponState();
}

class _NativeBardWeaponState extends State<NativeBardWeapon> {
  String? selected;

  @override
  Widget build(BuildContext context) {
    final combat = jsonMap(widget.view['classActions']);
    final bard = jsonMap(combat['bard']);
    final college = jsonMap(combat['bardColleges']);
    final flourish = widget.ability == 'blade-flourish';
    final weapons = records(
      jsonMap(combat['attackActions'])['weapons'],
    ).where((row) => !flourish || row['sourceId'] != 'unarmed-strike').toList();
    final current =
        weapons.where((row) => row['id'] == selected).firstOrNull ??
        weapons
            .where((row) => row['equipped'] == true && row['preset'] == null)
            .firstOrNull ??
        weapons.firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PanelTitle(
          Icons.sports_martial_arts,
          flourish ? '剑舞' : '心灵之刃',
          color: arcane,
        ),
        if (flourish) ...[
          note('开始攻击动作后步行速度 +10 尺。自己回合的攻击动作命中后，可在该击伤害中使用一次剑舞。'),
          actionButton(
            '登记攻击动作 · 步行速度 +10 尺',
            widget.busy ||
                    combat['ownTurn'] != true ||
                    combat['cannotAct'] == true ||
                    bard['flourishSpeed'] == true
                ? null
                : () => widget.command('swords-attack-action', {
                    'attackAction': true,
                  }),
          ),
        ] else
          note(
            '自己回合命中后可追加 ${college['psychicDice']}d6 心灵伤害。每轮一次，消耗 1 次激励，重击时骰数翻倍。',
          ),
        note('诗人激励剩余 ${college['inspiration'] ?? 0} 次'),
        if (current != null) ...[
          selector('武器或预设', '${current['id']}', {
            for (final row in weapons) '${row['id']}': ruleName(row),
          }, (value) => setState(() => selected = value)),
          NativeWeaponStrike(
            key: ValueKey(current['id']),
            row: current,
            view: widget.view,
            command: widget.command,
            busy: widget.busy,
            bardAbility: widget.ability,
          ),
        ] else
          note('没有可用的武器。'),
      ],
    );
  }
}

class NativeBardWeaponEffects extends StatelessWidget {
  const NativeBardWeaponEffects({super.key, required this.view});
  final Json view;

  @override
  Widget build(BuildContext context) {
    final combat = jsonMap(view['classActions']);
    final bard = jsonMap(combat['bard']);
    final stats = jsonMap(jsonMap(combat['bardColleges'])['combatStats']);
    final last = jsonMap(bard['lastFlourish']);
    final ac = integer(bard['flourishAc']);
    if (ac == 0 &&
        bard['flourishSpeed'] != true &&
        last.isEmpty &&
        bard['psychicUsed'] != true)
      return const SizedBox.shrink();
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const PanelTitle(Icons.sports_martial_arts, '学院武器效果', color: arcane),
          if (ac > 0)
            note('防御剑舞 · AC +$ac（当前 ${stats['armorClass'] ?? '—'}），至自己下回合开始。'),
          if (bard['flourishSpeed'] == true)
            note('步行速度 +10 尺（当前 ${stats['speed'] ?? '—'} 尺），至本回合结束。'),
          if (last.isNotEmpty) ...[
            note(
              '${last['target']} · ${bardFlourishNames[last['kind']] ?? '剑舞'} · 效果骰 ${last['roll']}',
            ),
            if (last['kind'] == 'mobile')
              note(
                '可推离至多 ${5 + integer(last['roll'])} 尺。${last['moved'] == true ? '已使用反应移动。' : ''}',
              ),
            if (last['kind'] == 'slashing' &&
                jsonList(last['nearby']).isNotEmpty)
              note(
                '${jsonList(last['nearby']).join('、')} 各受到 ${last['roll']} 点同类型伤害。',
              ),
          ],
          if (bard['psychicUsed'] == true) note('本轮已使用心灵之刃。'),
        ],
      ),
    );
  }
}
