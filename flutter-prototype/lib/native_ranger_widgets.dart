import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ranger_choices.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'theme.dart';

Future<Json?> chooseRangerDamage(
  BuildContext context,
  Json ranger, {
  required Object? attackId,
  required String target,
  bool natural = false,
}) async {
  final options = jsonMap(jsonMap(ranger['damage'])[attackId]);
  final language = context.language, l = language.text;
  final favored = FavoredFoeDraft(
    jsonMap(options['favored']),
    language: language,
  );
  final slayer = FoeSlayerDraft(
    natural ? const {} : jsonMap(options['slayer']),
    language: language,
  );
  if (favored.options.isEmpty && slayer.options.isEmpty) return {};
  return settlementDialog(
    context,
    title: l('游侠 · 命中附加效果', 'Ranger · effects on hit'),
    submit: l('继续结算', 'Continue'),
    fields: (refresh) => [
      note(target),
      ...favored.fields(() {
        if (slayer.source == 'mark' && !slayer.canMark(target, favored.marking))
          slayer.clear();
        refresh();
      }),
      ...slayer.fields(
        target,
        refresh,
        marking: favored.marking,
        bonusKind: l('伤害', 'damage'),
      ),
    ],
    selection: () {
      if (!favored.ready || !slayer.ready(target, favored.marking)) return null;
      return {
        if (favored.choice case final Json choice) 'favoredFoe': choice,
        if (slayer.choice(target, favored.marking) case final Json choice)
          'foeSlayer': choice,
      };
    },
  );
}

class NativeFoeSlayerWindow extends StatelessWidget {
  const NativeFoeSlayerWindow({
    super.key,
    required this.window,
    required this.command,
    required this.busy,
  });

  final Json window;
  final SettleSpell command;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final target = '${window['target']}';
    final kind = window['kind'] == 'attack'
        ? l('命中', 'Attack')
        : l('伤害', 'Damage');
    final adjustment = jsonMap(window['adjustment']);
    final options = jsonMap(window['options']);
    final open = window['closed'] != true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note('${l('屠灭众敌', 'Foe Slayer')} · $target · $kind ${window['total']}'),
        if (adjustment.isNotEmpty)
          Tag(
            l(
              '调整后 ${adjustment['total']}',
              'Adjusted total ${adjustment['total']}',
            ),
            color: brass,
          ),
        if (open)
          Wrap(
            spacing: 7,
            runSpacing: 7,
            children: [
              actionButton(
                l('加上感知调整', 'Add Wisdom modifier'),
                busy || options.isEmpty
                    ? null
                    : () => _adjust(context, options, target, kind),
              ),
              actionButton(
                l('结算完毕', 'Effects applied'),
                busy
                    ? null
                    : () => command('close-foe-slayer-roll', {
                        'rollId': window['rollId'],
                        'effectsApplied': true,
                      }),
              ),
            ],
          ),
      ],
    );
  }

  Future<void> _adjust(
    BuildContext context,
    Json options,
    String target,
    String kind,
  ) async {
    final language = context.language, l = language.text;
    final draft = FoeSlayerDraft(options, required: true, language: language);
    final choice = await settlementDialog(
      context,
      title: l('屠灭众敌', 'Foe Slayer'),
      submit: l('加入感知调整', 'Apply Wisdom modifier'),
      fields: (refresh) => [
        note('$target · $kind ${window['total']}'),
        ...draft.fields(target, refresh, bonusKind: kind),
      ],
      selection: () => draft.choice(target, false),
    );
    if (choice != null && context.mounted) {
      await command('foe-slayer-after', {
        'rollId': window['rollId'],
        'choice': choice,
      });
    }
  }
}
