import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_arcane_recovery.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';
import 'rules_client.dart';
import 'theme.dart';

class NativeWizardCombat extends StatelessWidget {
  const NativeWizardCombat({
    super.key,
    required this.ability,
    required this.view,
    required this.revision,
    required this.command,
    required this.action,
    required this.busy,
  });
  final String ability;
  final Json view;
  final Object? revision;
  final SettleSpell command;
  final Future<bool> Function(Json) action;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final language = context.language;
    final l = language.text;
    final data = jsonMap(view['classActions']);
    if (ability == 'arcane-recovery')
      return _recoveryPanel(context, jsonMap(data['wizardDay']));
    final mastery = ability == 'spell-mastery';
    final mode = mastery ? 'mastery' : 'signature';
    final state = jsonMap(data['wizard']);
    final selected = jsonList(
      jsonMap(state[mode])['spells'],
    ).whereType<String>().toList();
    final book = records(data['wizardBook']);
    final used = jsonList(state['signatureUsed']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        note(
          mastery
              ? l(
                  '各选择一个一环与二环的法术书法术。准备后可按原环位不限次免位施放。换选需研读八小时。',
                  'Choose one level 1 and one level 2 spell from your spellbook. While prepared, cast each at its lowest level without a slot. Changing a spell takes 8 hours of study.',
                )
              : l(
                  '永久选择两个三环法术，始终准备且不占准备数量。每个法术的三环免位施放机会在短休或长休后恢复。',
                  'Permanently choose two level 3 spells. They are always prepared without counting against your limit. Each has one level 3 slot-free cast per short or long rest.',
                ),
        ),
        if (selected.isNotEmpty)
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final id in selected)
                _spellBadge(
                  book.where((row) => row['spell_id'] == id).firstOrNull ??
                      {'id': id},
                  mastery,
                  used.contains(id),
                  language,
                ),
            ],
          ),
        if (selected.isNotEmpty)
          note(
            l(
              '在对应法术的施法方式里选择本能力。升环仍会消耗法术位。',
              'Select this feature as the casting method in the spell’s row. Upcasting still spends a slot.',
            ),
          ),
        if (mastery || selected.isEmpty)
          actionButton(
            mastery && selected.isNotEmpty
                ? l('研读并更换精通法术', 'Change mastered spells')
                : l('选择法术', 'Choose spells'),
            busy ? null : () => _choose(context, book, mode, selected),
            primary: true,
          ),
      ],
    );
  }

  Widget _spellBadge(
    Json spell,
    bool mastery,
    bool used,
    DesktopLanguage language,
  ) {
    final l = language.text;
    final String status;
    if (mastery) {
      status = spell['prepared'] == true
          ? l('已准备 · 可免位施放', 'Prepared · slot-free casting')
          : l('准备后可免位施放', 'Prepare to cast without a slot');
    } else {
      status = used ? '0/1' : '1/1';
    }
    return Tag(
      '${ruleName(spell, language: language)} · $status',
      color: mastery && spell['prepared'] != true || !mastery && used
          ? muted
          : arcane,
    );
  }

  Future<void> _choose(
    BuildContext context,
    List<Json> book,
    String mode,
    List<String> selected,
  ) async {
    final language = context.language;
    final l = language.text;
    final mastery = mode == 'mastery';
    final levels = mastery ? const [1, 2] : const [3, 3];
    final choices = [for (var i = 0; i < 2; i++) selected.elementAtOrNull(i)];
    final changing = mastery && selected.isNotEmpty;
    var studied = false, inBook = false;
    final result = await settlementDialog(
      context,
      title: mastery
          ? l('法术精通', 'Spell Mastery')
          : l('招牌法术', 'Signature Spells'),
      submit: l('保存法术', 'Save selected spells'),
      fields: (refresh) => [
        for (final (i, level) in levels.indexed)
          selector(
            l(
              '第 ${i + 1} 个法术 · $level 环',
              'Choose level $level spell ${i + 1}',
            ),
            choices[i],
            {
              for (final row in book)
                if (row['level'] == level)
                  '${row['spell_id']}': ruleName(row, language: language),
            },
            (value) {
              choices[i] = value;
              inBook = false;
              refresh();
            },
          ),
        settlementCheck(
          l('这些法术已在我的法术书中', 'These spells are in my spellbook'),
          inBook,
          (value) {
            inBook = value;
            refresh();
          },
        ),
        if (changing)
          settlementCheck(
            l('已完成换选所需的八小时研读', 'I completed 8 hours of study to change spells'),
            studied,
            (value) {
              studied = value;
              refresh();
            },
          ),
      ],
      selection: () =>
          !inBook ||
              choices.contains(null) ||
              choices[0] == choices[1] ||
              changing &&
                  (!studied ||
                      (selected.firstOrNull == choices[0] &&
                          selected.elementAtOrNull(1) == choices[1]))
          ? null
          : {
              'mode': mode,
              'spells': List<String>.of(choices.cast<String>()),
              'inSpellbook': true,
              if (studied) 'studiedEightHours': true,
            },
    );
    if (result != null && context.mounted)
      await command('configure-wizard-spells', result);
  }

  Widget _recoveryPanel(BuildContext context, Json day) {
    final language = context.language;
    final l = language.text;
    final rest = jsonMap(view['rest']);
    final plan = jsonMap(rest['arcane']);
    final budget = integer(plan['budget']);
    final used =
        day['arcaneUsedDay'] != null && day['day'] == day['arcaneUsedDay'];
    final available = plan['available'] == true;
    final slots = recoverableArcaneSlots(rest['slots']);
    final latest = records(day['recoveries']).firstOrNull;
    final dayNumber = integer(day['day'], 1);
    final status = used
        ? l('已使用', 'Used')
        : available
        ? l('可用', 'Available')
        : l('当前不可用', 'Unavailable');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Tag(
          l('第 $dayNumber 游戏日 · $status', 'Game day $dayNumber · $status'),
          color: arcane,
        ),
        note(
          l(
            '短休时恢复至多 $budget 个环级的法术位。需要同时结算生命骰或休憩曲时，可前往休息区。',
            'Recover up to $budget spell levels during a short rest. Use the rest section to include Hit Dice or Song of Rest.',
          ),
        ),
        if (latest != null) note(_recoveryReceipt(latest, language)),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            actionButton(
              l('短休并奥术回想', 'Short rest and Arcane Recovery'),
              busy || !available || slots.isEmpty
                  ? null
                  : () => _recover(context, slots, budget),
              primary: true,
            ),
            actionButton(
              l('开始新的游戏日', 'Start a new game day'),
              busy
                  ? null
                  : () async {
                      if (await confirm(
                            context,
                            l('新游戏日', 'New game day'),
                            l(
                              '确认桌上游戏已进入新的一天。记录日期不会恢复生命或法术位。',
                              'Confirm that a new day has begun in the game. Recording the date does not restore HP or slots.',
                            ),
                          ) &&
                          context.mounted) {
                        await command('wizard-new-day', {
                          'expectedDay': dayNumber,
                          'newDayStarted': true,
                        });
                      }
                    },
            ),
          ],
        ),
      ],
    );
  }

  String _recoveryReceipt(Json record, DesktopLanguage language) {
    final l = language.text;
    final slots = records(record['slots'])
        .map((slot) {
          final pool = slot['pool'] == 'created' ? l('（临时）', ' (created)') : '';
          return '${circle(slot['level'], language: language)} × ${slot['count']}$pool';
        })
        .join(', ');
    final day = record['day'];
    return '${l('第 $day 游戏日已恢复', 'Recovered on game day $day')} · $slots · ${record['spent']}/${record['budget']}';
  }

  Future<void> _recover(
    BuildContext context,
    List<Json> slots,
    int budget,
  ) async {
    final l = context.l;
    final draft = ArcaneRecoveryDraft(slots, budget);
    final result = await settlementDialog(
      context,
      title: l('奥术回想', 'Arcane Recovery'),
      submit: l('短休并恢复法术位', 'Short rest and recover slots'),
      fields: (refresh) => draft.fields(refresh, language: context.language),
      selection: () => draft.selection,
    );
    if (result == null || !context.mounted) return;
    await action({
      'type': 'shortRest',
      'arcaneRecovery': result,
      'expectedRevision': revision,
      'requestId': requestId(),
    });
  }
}
