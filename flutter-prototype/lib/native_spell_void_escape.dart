import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

class NativeSpellVoidEscape extends StatelessWidget {
  const NativeSpellVoidEscape({
    super.key,
    required this.target,
    required this.dc,
    required this.busy,
    required this.language,
    required this.onRoll,
  });

  final Json target;
  final int dc;
  final bool busy;
  final DesktopLanguage language;
  final Future<bool> Function(Json) onRoll;

  @override
  Widget build(BuildContext context) {
    final l = language.text;
    final last = jsonMap(target['voidEscape']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (last.isNotEmpty)
          note(
            '${last['helper']} · ${l('力量检定', 'Strength check')} '
            '${last['total']} / DC $dc · ${last['passed'] == true ? l('解除束缚', 'Restraint removed') : l('仍受束缚', 'Still restrained')}',
            color: last['passed'] == true ? success : brass,
          ),
        if (target['voidEscapeAvailable'] == true)
          actionButton(
            l('挣脱束缚 · 力量检定', 'Escape restraint · Strength check'),
            busy ? null : () => _roll(context, integer(last['attempt']) + 1),
          ),
      ],
    );
  }

  Future<void> _roll(BuildContext context, int attempt) async {
    final l = language.text;
    var helper = '', mode = 'normal', confirmed = false;
    int? bonus = 0;
    final fields = await settlementDialog(
      context,
      title: l('挣脱束缚 · 力量检定', 'Escape restraint · Strength check'),
      submit: '${l('掷力量检定', 'Roll Strength check')} · DC $dc',
      fields: (refresh) => [
        note(
          l(
            '目标受球体束缚时，可由自己或能触及它的生物花费一个动作检定。',
            'A creature restrained by the sphere can use its action to escape, or a creature within reach can use its action to help.',
          ),
        ),
        settlementInput(
          l('协助者（目标自行挣脱时留空）', 'Helper (leave blank if the target acts)'),
          (value) {
            helper = value;
            confirmed = false;
            refresh();
          },
        ),
        selector(l('掷骰方式', 'Roll mode'), mode, settlementModeLabels(language), (
          value,
        ) {
          mode = value ?? 'normal';
          refresh();
        }),
        settlementInput(
          l('力量检定加值', 'Strength check modifier'),
          (value) {
            bonus = int.tryParse(value.trim());
            refresh();
          },
          initial: '0',
          numeric: true,
          signed: true,
        ),
        settlementCheck(
          l(
            '确认目标受球体束缚，检定者符合条件并使用了动作',
            'Confirm the target is restrained by the sphere and the eligible creature used its action',
          ),
          confirmed,
          (value) {
            confirmed = value;
            refresh();
          },
        ),
      ],
      selection: () => confirmed && bonus != null && bonus!.abs() <= 100
          ? {
              'attempt': attempt,
              'helper': helper.trim(),
              'mode': mode,
              'bonus': bonus,
              'actionConfirmed': true,
            }
          : null,
    );
    if (context.mounted && fields != null) await onRoll(fields);
  }
}
