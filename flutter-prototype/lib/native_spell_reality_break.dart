import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeRealityBreakTurn extends StatelessWidget {
  const NativeRealityBreakTurn({
    super.key,
    required this.flow,
    required this.language,
    required this.busy,
    required this.command,
  });

  final Json flow;
  final DesktopLanguage language;
  final bool busy;
  final SettleSpell command;

  @override
  Widget build(BuildContext context) {
    final l = language.text;
    final turn = jsonMap(flow['turn']);
    final outcome = jsonMap(flow['outcome']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (flow['active'] == true)
          note(
            l('受影响期间，目标无法执行反应。', 'The affected target cannot take reactions.'),
          ),
        if (turn.isNotEmpty && outcome.isNotEmpty) ...[
          V4Text(
            '${l('目标回合', 'Target turn')} ${turn['number']} · d10 = ${turn['face']} · '
            '${pairedRuleText(outcome['label'], language)}',
            color: arcane,
            style: const TextStyle(fontWeight: FontWeight.bold),
          ),
          note(
            '${outcome['count']}d12 ${damageName(outcome['type'], language)} · ${pairedRuleText(outcome['effect'], language)}',
          ),
          if (turn['destination'] case final String space)
            note('${l('虫洞落点', 'Wormhole destination')} · $space'),
          if (flow['canPlace'] == true)
            actionButton(
              l('选择虫洞落点', 'Choose wormhole destination'),
              busy ? null : () => _place(context, turn['id']),
            ),
        ],
        if (flow['canRoll'] == true)
          actionButton(
            l('目标回合开始 · 掷 d10', 'Target turn starts · Roll d10'),
            busy
                ? null
                : () => command('spell-reality-break-turn', {
                    'number': flow['nextTurn'],
                    'turnStarted': true,
                  }),
            primary: true,
          ),
        if (flow['canSkipSave'] == true)
          actionButton(
            l('回合结束 · 跳过感知豁免', 'End turn · Skip Wisdom save'),
            busy
                ? null
                : () => command('spell-reality-break-skip-save', {
                    'turnId': turn['id'],
                    'turnEnded': true,
                  }),
          ),
      ],
    );
  }

  Future<void> _place(BuildContext context, Object? turnId) async {
    final l = language.text;
    var space = '', confirmed = false;
    final result = await settlementDialog(
      context,
      title: l('选择虫洞落点', 'Choose wormhole destination'),
      submit: l('记录虫洞落点', 'Record wormhole destination'),
      fields: (refresh) => [
        settlementInput(l('虫洞落点', 'Wormhole destination'), (value) {
          space = value.trim();
          confirmed = false;
          refresh();
        }, limit: 120),
        settlementCheck(
          l(
            '确认落点是可见的空位，且距目标至多 30 尺',
            'Confirm the space is visible, unoccupied and within 30 ft of the target',
          ),
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      selection: () => space.isNotEmpty && confirmed
          ? {'turnId': turnId, 'destination': space, 'eligibleSpace': true}
          : null,
    );
    if (context.mounted && result != null) {
      await command('spell-reality-break-destination', result);
    }
  }
}
