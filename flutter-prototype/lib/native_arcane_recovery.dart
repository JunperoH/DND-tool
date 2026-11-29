import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_spell_settlement.dart';
import 'native_ui.dart';

List<Json> recoverableArcaneSlots(Object? slots) => records(slots)
    .where(
      (row) =>
          row['pact'] != true &&
          integer(row['level']) >= 1 &&
          integer(row['level']) <= 5 &&
          integer(row['remaining']) < integer(row['total']),
    )
    .toList();

class ArcaneRecoveryDraft {
  ArcaneRecoveryDraft(this.slots, this.budget);

  final List<Json> slots;
  final int budget;
  final _quantities = <Object?, int>{};
  bool _studied = false;

  int get spent =>
      slots.fold(0, (sum, row) => sum + integer(row['level']) * _quantity(row));

  int _quantity(Json row) => _quantities[row['id']] ?? 0;

  Json? get selection => _studied && spent > 0 && spent <= budget
      ? {
          'studiedSpellbook': true,
          'slots': [
            for (final row in slots)
              if (_quantity(row) > 0)
                {
                  'pool': row['created'] == true ? 'created' : 'regular',
                  'level': row['level'],
                  'count': _quantity(row),
                },
          ],
        }
      : null;

  List<Widget> fields(
    VoidCallback refresh, {
    bool busy = false,
    DesktopLanguage language = DesktopLanguage.chinese,
  }) {
    final l = language.text;
    return [
      note(
        l(
          '所选法术位共占 ${spent} / $budget 个环级。',
          'Selected $spent / $budget spell levels.',
        ),
      ),
      for (final row in slots)
        Row(
          children: [
            Expanded(
              child: Text(
                '${(language.isEnglish ? row['labelEn'] : null) ?? row['label']} · ${circle(row['level'], language: language)}',
              ),
            ),
            IconButton(
              tooltip: l('少恢复一个', 'Recover one fewer'),
              onPressed: busy || _quantity(row) == 0
                  ? null
                  : () {
                      _quantities[row['id']] = _quantity(row) - 1;
                      refresh();
                    },
              icon: const Icon(Icons.remove),
            ),
            Text('${_quantity(row)}'),
            IconButton(
              tooltip: l('多恢复一个', 'Recover one more'),
              onPressed:
                  busy ||
                      spent + integer(row['level']) > budget ||
                      _quantity(row) >=
                          integer(row['total']) - integer(row['remaining'])
                  ? null
                  : () {
                      _quantities[row['id']] = _quantity(row) + 1;
                      refresh();
                    },
              icon: const Icon(Icons.add),
            ),
          ],
        ),
      settlementCheck(
        l('短休期间已研读法术书', 'I studied my spellbook during the short rest'),
        _studied,
        (value) {
          if (busy) return;
          _studied = value;
          refresh();
        },
      ),
    ];
  }
}
