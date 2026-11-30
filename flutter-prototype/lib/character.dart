import 'dart:convert';
import 'dart:math' as math;

import 'desktop_language.dart';

typedef Json = Map<String, dynamic>;

const abilities = <String, String>{
  'str': '力量',
  'dex': '敏捷',
  'con': '体质',
  'int': '智力',
  'wis': '感知',
  'cha': '魅力',
};

const _englishAbilities = {
  'str': 'Strength',
  'dex': 'Dexterity',
  'con': 'Constitution',
  'int': 'Intelligence',
  'wis': 'Wisdom',
  'cha': 'Charisma',
};

String abilityName(String id, DesktopLanguage language) =>
    (language.isEnglish ? _englishAbilities[id] : abilities[id]) ?? id;

Json jsonMap(Object? value) => switch (value) {
  final Json object => object,
  final String encoded => jsonMap(jsonDecode(encoded)),
  _ => <String, dynamic>{},
};

List<dynamic> jsonList(Object? value) => switch (value) {
  final List<dynamic> items => items,
  final String encoded => jsonList(jsonDecode(encoded)),
  _ => const [],
};

String signed(int value) => value >= 0 ? '+$value' : '$value';
int abilityModifier(int score) => ((score - 10) / 2).floor();

class RulesCatalog {
  RulesCatalog(this.data);
  final Json data;

  String label(
    String category,
    Object? key, {
    DesktopLanguage language = DesktopLanguage.chinese,
  }) {
    if (key == null || key == '') return '—';
    final translated = language.isEnglish
        ? jsonMap(jsonMap(data['labels_en'])[category])[key]
        : null;
    return (translated ?? jsonMap(data[category])[key]) as String? ??
        key.toString();
  }

  Json spell(String edition, String id) => jsonMap(
    jsonMap(data[edition.contains('2024') ? 'spells2024' : 'spells'])[id],
  );
}

String? characterRuleName(Json row, String field, DesktopLanguage language) {
  final preferred = language.isEnglish ? 'en' : 'zh';
  final fallback = language.isEnglish ? 'zh' : 'en';
  for (final code in [preferred, fallback]) {
    final name = row['${field}_name_$code'];
    if (name is String && name.trim().isNotEmpty) return name;
  }
  return null;
}

String _formatClassId(String id) => id
    .replaceAll('-', ' ')
    .replaceAllMapped(RegExp(r'\b\w'), (match) => match[0]!.toUpperCase());

String characterClassLabel(
  Character character,
  RulesCatalog catalog,
  DesktopLanguage language,
) {
  final classes = character.classes.isEmpty
      ? [character.data]
      : character.classes;
  final labels = [
    for (final row in classes)
      if (row['class_id'] case final String id when id.isNotEmpty)
        [
          characterRuleName(row, 'class', language) ??
              catalog.label('classes', id, language: language),
          if (row['subclass_id'] case final String subclass
              when subclass.isNotEmpty)
            '/ ${characterRuleName(row, 'subclass', language) ?? _formatClassId(subclass)}',
          'Lv.${row['level'] ?? character.level}',
        ].join(' '),
  ];
  return labels.isEmpty ? '—' : labels.join(' · ');
}

class Character {
  Character.parse(String source) : envelope = jsonMap(jsonDecode(source)) {
    if (envelope['format'] != 'dnd5e-character' ||
        ![1, 2].contains(envelope['version'])) {
      throw const FormatException('请选择 V4 导出的角色 JSON 文件。');
    }
    data = jsonMap(envelope['character']);
    if (data['name'] is! String || name.trim().isEmpty || level < 1) {
      throw const FormatException('角色姓名或等级无效。');
    }
    snapshot = jsonMap(data['computed_snapshot_json']);
    input = jsonMap(data['input_json']);
    base = jsonMap(input['baseAbilityScores']);
    storedScores = jsonMap(data['ability_scores_json']);
    overrides = jsonMap(data['custom_ability_scores_json']);
    customStats = jsonMap(data['custom_overrides_json']);
    classes = jsonList(data['_classes']).map(jsonMap).toList();
    spellRows = jsonList(data['_spells']).map(jsonMap).toList();
    slots = _counters(data['spell_slots_total_json'] ?? snapshot['spellSlots']);
    usedSlots = _counters(data['spell_slots_used_json']);
    pactUsed = _integer(data['pact_slots_used']);
    tempHp = math.max(0, _integer(data['temp_hp']));
    hp = _integer(data['current_hp'], maxHp).clamp(0, maxHp);
    for (final row in levelChoices) {
      jsonMap(row['ability_scores_json']);
    }
  }

  final Json envelope;
  late final Json data,
      snapshot,
      input,
      base,
      storedScores,
      overrides,
      customStats;
  late final List<Json> classes, spellRows;
  late final List<int> slots, usedSlots;
  late int hp, tempHp, pactUsed;

  static int _integer(Object? value, [int fallback = 0]) =>
      value is int ? value : fallback;
  static List<int> _counters(Object? raw) {
    final list = jsonList(raw);
    return List.generate(
      9,
      (index) => index < list.length ? math.max(0, _integer(list[index])) : 0,
    );
  }

  String get name => data['name'] as String;
  String get edition => data['rule_version'] as String? ?? 'phb2014';
  bool get legacyRules => ['2014', 'phb2014'].contains(edition);
  int get level => _integer(data['level'], 1);
  int get maxHp => math.max(
    0,
    _integer(customStats['maxHp'] ?? data['max_hp'] ?? snapshot['maxHp'], 1),
  );
  int get armor => _integer(
    customStats['armorClass'] ?? snapshot['armorClass'],
    10 + modifier('dex'),
  );
  int get initiative => _integer(
    customStats['initiative'] ?? snapshot['initiative'],
    modifier('dex'),
  );
  int get speed => _integer(customStats['speed'] ?? snapshot['speed'], 30);
  int get proficiency => _integer(
    customStats['proficiencyBonus'] ??
        data['custom_proficiency_bonus'] ??
        snapshot['proficiencyBonus'] ??
        data['proficiency_bonus'],
    2 + (level - 1) ~/ 4,
  );
  List<Json> get levelChoices =>
      jsonList(data['_level_choices']).map(jsonMap).toList();
  List<dynamic> get saves => jsonList(
    data['saving_throw_prof_json'] ?? snapshot['savingThrowProficiencies'],
  );
  List<dynamic> get skills =>
      jsonList(data['skill_prof_json'] ?? snapshot['skillProficiencies']);
  List<dynamic> get features => jsonList(data['_features']);

  int score(String ability) => _integer(
    overrides[ability] ??
        jsonMap(snapshot['abilityScores'])[ability] ??
        storedScores[ability],
    10,
  );
  int modifier(String ability) => abilityModifier(score(ability));

  int classLevel(String id) {
    for (final row in classes) {
      if (row['class_id'] == id) return _integer(row['level']);
    }
    return classes.isEmpty && data['class_id'] == id ? level : 0;
  }

  int get pactLevel {
    final warlock = classLevel('warlock');
    return _integer(
      snapshot['pactLevel'],
      warlock == 0 ? 0 : math.min(5, (warlock + 1) ~/ 2),
    );
  }

  int get pactTotal {
    final warlock = classLevel('warlock');
    return _integer(snapshot['pactSlots'], switch (warlock) {
      0 => 0,
      1 => 1,
      >= 17 => 4,
      >= 11 => 3,
      _ => 2,
    });
  }

  String spellAbility(Json spellRow) {
    final key = spellRow['spellcasting_source'];
    if (key is String && abilities.containsKey(key)) return key;
    for (final row in classes) {
      if (row['class_id'] == key) {
        final ability = row['spellcasting_ability'];
        if (ability is String && abilities.containsKey(ability)) return ability;
      }
    }
    final defaultAbility = switch (key) {
      'sorcerer' || 'warlock' || 'bard' || 'paladin' => 'cha',
      'wizard' || 'artificer' => 'int',
      'cleric' || 'druid' || 'ranger' => 'wis',
      _ => data['spellcasting_ability_id'],
    };
    return abilities.containsKey(defaultAbility)
        ? defaultAbility as String
        : 'cha';
  }

  bool get agonizingBlast =>
      features
          .map(jsonMap)
          .any(
            (row) => row['feature_id'] == 'eldritch-invocation-agonizing-blast',
          ) ||
      jsonList(data['_rule_choices'])
          .map(jsonMap)
          .any(
            (row) => row['option_id'] == 'eldritch-invocation-agonizing-blast',
          );

  String exportJson(DateTime time) =>
      const JsonEncoder.withIndent('  ').convert({
        ...envelope,
        'exportedAt': time.toUtc().toIso8601String(),
        'character': {
          ...data,
          'current_hp': hp,
          'temp_hp': tempHp,
          'spell_slots_used_json': jsonEncode(usedSlots),
          'pact_slots_used': pactUsed,
        },
      });
}
