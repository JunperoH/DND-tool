import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ui.dart';
import 'theme.dart';

class FoeSlayerDraft {
  FoeSlayerDraft(
    this.options, {
    this.required = false,
    this.language = DesktopLanguage.chinese,
  });

  final Json options;
  final bool required;
  final DesktopLanguage language;
  var source = 'none', confirmed = false;
  String? enemy;

  Map<String, Json> get _enemies => {
    for (final row in records(options['enemies']))
      if (row['choice'] case final Map choice)
        if (choice['kind'] == 'humanoids')
          for (final race in jsonList(choice['races']))
            'race:$race': {'type': 'humanoid', 'race': race}
        else if (choice['type'] case final String type)
          'type:$type': {'type': type},
  };

  bool canMark(String target, bool marking) =>
      (target.isNotEmpty && target == options['markTarget']) ||
      (marking && options['newMark'] == true);

  bool ready(String target, bool marking) =>
      !required && source == 'none' || choice(target, marking) != null;

  Json? choice(String target, bool marking) {
    if (!confirmed || target.isEmpty) return null;
    if (source == 'mark' && canMark(target, marking)) {
      return {'source': 'mark', 'beforeEffects': true};
    }
    final selected = _enemies[enemy];
    return source == 'enemy' && selected != null
        ? {
            'source': 'enemy',
            'beforeEffects': true,
            'enemy': {...selected, 'target': target, 'confirmed': true},
          }
        : null;
  }

  void clear() {
    source = 'none';
    confirmed = false;
    enemy = null;
  }

  List<Widget> fields(
    String target,
    VoidCallback refresh, {
    bool marking = false,
    String? bonusKind,
  }) {
    final l = language.text;
    final kind = bonusKind ?? l('命中', 'attack');
    final enemies = _enemies;
    final mark = canMark(target, marking);
    final types = jsonMap(options['types']);
    if (options.isEmpty || target.isEmpty) return [];
    if (enemies.isEmpty && !mark && source == 'none') return [];
    return [
      note(
        l(
          '屠灭众敌 · $kind ${signed(integer(options['wisdom']))} · 每回合一次',
          'Foe Slayer · $kind ${signed(integer(options['wisdom']))} · once on your turn',
        ),
        color: arcane,
      ),
      selector(
        l('屠灭众敌的目标资格', 'Foe Slayer eligibility'),
        source,
        {
          if (!required) 'none': l('这次保留次数', 'Keep this turn’s use'),
          if (enemies.isNotEmpty) 'enemy': l('已选宿敌', 'Chosen Favored Enemy'),
          if (mark) 'mark': l('宿怨标记', 'Favored Foe mark'),
        },
        (value) {
          source = value ?? 'none';
          confirmed = false;
          refresh();
        },
      ),
      if (source == 'enemy')
        selector(
          l('目标所属宿敌', 'Matching Favored Enemy'),
          enemy,
          {
            for (final row in enemies.entries)
              row.key:
                  '${row.value['race'] ?? pairedRuleText(types[row.value['type']], language) ?? row.value['type']}',
          },
          (value) {
            enemy = value;
            confirmed = false;
            refresh();
          },
        ),
      if (source != 'none')
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          title: Text(
            l(
              '确认目标符合所选资格，且本次结果尚未应用',
              'The target qualifies and the result has not been applied',
            ),
          ),
          value: confirmed,
          onChanged: (value) {
            confirmed = value == true;
            refresh();
          },
        ),
    ];
  }
}

class FavoredFoeDraft {
  FavoredFoeDraft(this.options, {this.language = DesktopLanguage.chinese});

  final Json options;
  final DesktopLanguage language;
  var mode = 'none', firstHit = false, replace = false, addNewDamage = false;

  bool get marking => mode == 'mark';
  bool get ready =>
      mode == 'none' ||
      (marking
          ? (options['concentration'] != true || replace) &&
                (!addNewDamage || firstHit)
          : firstHit);

  Json? get choice => mode == 'none' || !ready
      ? null
      : {
          'mode': mode,
          if (mode == 'damage') 'markId': options['markId'],
          'addDamage': mode == 'damage' || addNewDamage,
          if (firstHit) 'firstHitThisTurn': true,
          if (marking && replace) 'replaceConcentration': true,
        };

  List<Widget> fields(VoidCallback refresh) {
    if (options.isEmpty) return [];
    final l = language.text;
    Widget check(String label, bool value, ValueChanged<bool> change) =>
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          title: Text(label),
          value: value,
          onChanged: (value) {
            change(value == true);
            refresh();
          },
        );
    return [
      selector(
        l('宿怨 · 本次伤害', 'Favored Foe · this hit'),
        mode,
        {
          'none': l('本次不用宿怨', 'Do not use Favored Foe'),
          if (options['mark'] == true)
            'mark': l('标记本次命中的目标', 'Mark this hit target'),
          if (options['add'] == true)
            'damage': l(
              '对已标记目标追加 1d${options['die']}',
              'Add 1d${options['die']} to the marked target',
            ),
        },
        (value) {
          mode = value ?? 'none';
          firstHit = false;
          addNewDamage = false;
          replace = false;
          refresh();
        },
      ),
      if (marking && options['concentration'] == true)
        check(
          l(
            '结束当前专注，改为维持宿怨',
            'End current concentration and concentrate on Favored Foe',
          ),
          replace,
          (value) => replace = value,
        ),
      if (marking && options['markDamage'] == true)
        check(
          l(
            '这次命中也追加 1d${options['die']}',
            'Add 1d${options['die']} damage to this hit',
          ),
          addNewDamage,
          (value) => addNewDamage = value,
        ),
      if (mode == 'damage' || marking && addNewDamage)
        check(
          l(
            '确认是本人回合首次对该目标造成命中伤害',
            'This is my first damaging hit against this target on my turn',
          ),
          firstHit,
          (value) => firstHit = value,
        ),
    ];
  }
}
