import 'dart:convert';

import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'theme.dart';

class Profile extends StatefulWidget {
  const Profile({
    super.key,
    required this.character,
    required this.catalog,
    this.onRollSkill,
    this.onChoosePortrait,
    this.onRemovePortrait,
    this.portraitBusy = false,
    this.managementControls,
    this.overrideControls,
    this.loadAbilityHistory,
    this.projection = const {},
  });

  final Character character;
  final RulesCatalog catalog;
  final ValueChanged<String>? onRollSkill;
  final VoidCallback? onChoosePortrait, onRemovePortrait;
  final bool portraitBusy;
  final Widget? managementControls, overrideControls;
  final Future<Json> Function()? loadAbilityHistory;
  final Json projection;

  @override
  State<Profile> createState() => _ProfileState();
}

class _ProfileState extends State<Profile> {
  static const skillAbilities = {
    'athletics': 'str',
    'acrobatics': 'dex',
    'sleight-of-hand': 'dex',
    'stealth': 'dex',
    'arcana': 'int',
    'history': 'int',
    'investigation': 'int',
    'nature': 'int',
    'religion': 'int',
    'animal-handling': 'wis',
    'insight': 'wis',
    'medicine': 'wis',
    'perception': 'wis',
    'survival': 'wis',
    'deception': 'cha',
    'intimidation': 'cha',
    'performance': 'cha',
    'persuasion': 'cha',
  };
  String? selected;
  Future<Json>? history;
  Character get character => widget.character;
  List<dynamic> get _skillProficiencies =>
      widget.projection['skillProficiencies'] == null
      ? character.skills
      : jsonList(widget.projection['skillProficiencies']);

  int _score(String key) =>
      jsonMap(widget.projection['abilityScores'])[key] as int? ??
      character.score(key);

  @override
  void didUpdateWidget(Profile oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (history != null &&
        oldWidget.character.data['revision'] != character.data['revision']) {
      history = widget.loadAbilityHistory?.call();
    }
  }

  String l(String zh, String en) => context.l(zh, en);
  String _label(String category, Object? id) =>
      widget.catalog.label(category, id, language: context.language);

  @override
  Widget build(BuildContext context) {
    final snapshot = character.snapshot;
    final diagnostics = jsonList(snapshot['warnings'])
        .whereType<String>()
        .where((message) => message.trim().isNotEmpty)
        .toList();
    final proficiencies = [
      (l('护甲', 'Armor'), 'armorProficiencies', 'armor_prof_json'),
      (l('武器', 'Weapons'), 'weaponProficiencies', 'weapon_prof_json'),
      (l('工具', 'Tools'), 'toolProficiencies', 'tool_prof_json'),
      (l('语言', 'Languages'), 'languages', 'language_json'),
    ];
    final capabilities = [
      (l('抗性', 'Resistances'), 'resistances', ''),
      (l('视觉', 'Senses'), 'visions', ''),
      (l('能力标签', 'Capabilities'), 'capabilities', ''),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _identity(),
        const SizedBox(height: 14),
        _abilities(),
        const SizedBox(height: 14),
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [_skills(), const Divider(), _tagSections(proficiencies)],
          ),
        ),
        if (capabilities.any(
          (entry) => jsonList(
            widget.projection[entry.$2] ?? snapshot[entry.$2],
          ).isNotEmpty,
        )) ...[
          const SizedBox(height: 14),
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                PanelTitle(
                  Icons.auto_stories_outlined,
                  l('规则能力', 'Rule capabilities'),
                ),
                const Divider(),
                _tagSections(capabilities),
              ],
            ),
          ),
        ],
        if (widget.overrideControls case final controls?) ...[
          const SizedBox(height: 14),
          controls,
        ],
        if (character.data['notes'] case final String notes
            when notes.trim().isNotEmpty) ...[
          const SizedBox(height: 14),
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                PanelTitle(Icons.notes, l('笔记', 'Notes')),
                const SizedBox(height: 8),
                Text(notes),
              ],
            ),
          ),
        ],
        if (diagnostics.isNotEmpty) ...[
          const SizedBox(height: 14),
          V4Panel(
            key: const ValueKey('profile-rule-diagnostics'),
            borderColor: warningEdge,
            surfaceColor: warningSurface,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                PanelTitle(
                  Icons.warning_amber_outlined,
                  l('规则诊断', 'Rule diagnostics'),
                  color: warning,
                ),
                for (final message in diagnostics)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: V4Text(message, color: warning),
                  ),
              ],
            ),
          ),
        ],
      ],
    );
  }

  Widget _identity() {
    final data = character.data;
    final language = context.language;
    final custom = jsonMap(character.input['customBackground']);
    final classes = characterClassLabel(
      character,
      widget.catalog,
      context.language,
    );
    final summary = [
      [
        characterRuleName(data, 'race', language) ??
            _label('races', data['race_id']),
        if (data['subrace_id'] case final String subrace
            when subrace.isNotEmpty)
          characterRuleName(data, 'subrace', language) ??
              _label('subraces', subrace),
      ].join(' / '),
      classes,
      if (data['background_id'] != null)
        data['background_id'] == 'custom' && custom['name'] is String
            ? custom['name'] as String
            : characterRuleName(data, 'background', language) ??
                  _label('backgrounds', data['background_id']),
    ].join(' · ');
    final compact = MediaQuery.sizeOf(context).width < 640;
    return V4Panel(
      padding: EdgeInsets.all(compact ? 16 : 20),
      child: LayoutBuilder(
        builder: (context, size) => Wrap(
          spacing: 16,
          runSpacing: 12,
          crossAxisAlignment: WrapCrossAlignment.center,
          alignment: WrapAlignment.spaceBetween,
          children: [
            SizedBox(
              width: size.maxWidth >= 850 ? size.maxWidth * .62 : size.maxWidth,
              child: Flex(
                direction: compact ? Axis.vertical : Axis.horizontal,
                crossAxisAlignment: compact
                    ? CrossAxisAlignment.start
                    : CrossAxisAlignment.center,
                children: [
                  CharacterPortrait(
                    character: character,
                    size: compact ? 96 : 112,
                    bottomAction: widget.onChoosePortrait == null
                        ? null
                        : SizedBox(
                            height: 32,
                            child: TextButton.icon(
                              style: TextButton.styleFrom(
                                shape: const RoundedRectangleBorder(),
                                minimumSize: Size.zero,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 4,
                                ),
                                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                foregroundColor: context.v4Color(ink),
                                backgroundColor: context
                                    .v4Color(background)
                                    .withValues(alpha: .87),
                                disabledBackgroundColor: context
                                    .v4Color(background)
                                    .withValues(alpha: .87),
                                textStyle: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                ),
                                iconSize: 13,
                              ),
                              icon: const Icon(Icons.photo_camera_outlined),
                              label: Text(l('更换头像', 'Portrait')),
                              onPressed: widget.portraitBusy
                                  ? null
                                  : widget.onChoosePortrait,
                            ),
                          ),
                  ),
                  SizedBox(width: compact ? 0 : 16, height: compact ? 16 : 0),
                  Flexible(
                    flex: compact ? 0 : 1,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Wrap(
                          spacing: 7,
                          runSpacing: 5,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            if (widget.loadAbilityHistory != null)
                              Text(character.name, style: v4HeadingStyle(25)),
                            Tag(
                              'Lv.${character.level}',
                              color: brass,
                              numeric: true,
                            ),
                            Tag(
                              "${l('熟练加值', 'PB')} ${signed(character.proficiency)}",
                              numeric: true,
                            ),
                          ],
                        ),
                        const SizedBox(height: 5),
                        Text(summary),
                        Wrap(
                          spacing: 10,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            if (data['player_name'] case final String player
                                when player.isNotEmpty)
                              V4Text(
                                l('玩家 · $player', 'Player · $player'),
                                color: muted,
                              ),
                            if (widget.onRemovePortrait case final remove?)
                              TextButton(
                                style: TextButton.styleFrom(
                                  foregroundColor: context.v4Color(muted),
                                  padding: EdgeInsets.zero,
                                  minimumSize: const Size(0, 32),
                                  tapTargetSize:
                                      MaterialTapTargetSize.shrinkWrap,
                                  alignment: Alignment.centerLeft,
                                  textStyle: const TextStyle(
                                    fontSize: 12,
                                    decoration: TextDecoration.underline,
                                  ),
                                ),
                                onPressed: widget.portraitBusy ? null : remove,
                                child: Text(l('移除头像', 'Remove portrait')),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            if (widget.managementControls case final controls?) controls,
          ],
        ),
      ),
    );
  }

  Widget _abilities() {
    final casting = jsonList(
      widget.projection['spellcasting'] ??
          character.snapshot['spellcastingStats'],
    ).map(jsonMap).toList();
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            runSpacing: 5,
            children: [
              PanelTitle(Icons.person_outline, l('属性值', 'Ability scores')),
              V4Text(
                l('点击属性查看来源构成', 'Click an ability to inspect its breakdown'),
                color: muted,
                style: const TextStyle(fontSize: 12),
              ),
            ],
          ),
          const Divider(),
          _grid(
            [
              for (final key in abilities.keys)
                OutlinedButton(
                  key: ValueKey('profile-ability-$key'),
                  style: OutlinedButton.styleFrom(
                    backgroundColor: context.v4Color(
                      selected == key ? selection : recess,
                    ),
                    padding: const EdgeInsets.symmetric(
                      vertical: 10,
                      horizontal: 4,
                    ),
                  ),
                  onPressed: () => setState(() {
                    selected = selected == key ? null : key;
                    history ??= widget.loadAbilityHistory?.call();
                  }),
                  child: Column(
                    children: [
                      V4Text(
                        abilityName(key, context.language),
                        color: muted,
                        style: const TextStyle(fontSize: 12),
                      ),
                      const SizedBox(height: 4),
                      V4Text(
                        '${_score(key)}',
                        color: ink,
                        style: v4NumericStyle(26, weight: FontWeight.w700),
                      ),
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(signed(abilityModifier(_score(key)))),
                          Icon(
                            selected == key
                                ? Icons.expand_less
                                : Icons.expand_more,
                            size: 14,
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
            ],
            compact: 3,
            medium: 3,
            wide: 6,
          ),
          if (selected case final key?) ...[
            const SizedBox(height: 10),
            _abilityHistory(key),
          ],
          const SizedBox(height: 11),
          _passiveChecks(),
          if (casting.isNotEmpty) ...[
            const SizedBox(height: 10),
            DecoratedBox(
              decoration: BoxDecoration(
                color: context.v4Color(arcaneSurface),
                border: Border.all(color: context.v4Color(arcaneEdge)),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 9,
                ),
                child: Wrap(
                  spacing: 8,
                  runSpacing: 5,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    const V4Icon(
                      Icons.auto_awesome_outlined,
                      color: arcane,
                      size: 14,
                    ),
                    for (final caster in casting) _spellcastingBadge(caster),
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _spellcastingBadge(Json caster) {
    final ability = caster['castingAbility'] ?? caster['ability'];
    final label = ability is String
        ? abilityName(ability, context.language)
        : _label('classes', caster['classId']);
    final attack = caster['attackBonus'];
    final bonus = caster['equipmentBonus'];
    final dc = caster['dc'] ?? caster['saveDC'] ?? '—';
    final suffix = bonus is int && bonus > 0 ? ' (${signed(bonus)})' : '';
    return Tag(
      '$label · ${l('攻', 'Atk')} ${attack is int ? signed(attack) : '—'} · DC $dc$suffix',
      color: arcane,
      numeric: true,
    );
  }

  Widget _abilityHistory(String key) => FutureBuilder<Json>(
    future: history,
    builder: (context, snapshot) {
      final data = snapshot.data;
      final local = data == null;
      final base = data == null
          ? (character.input['abilityScoresAreFinal'] == true
                ? null
                : character.base[key])
          : jsonMap(data['initial'])[key];
      final calculated = jsonMap(data?['calculated'])[key];
      final stored = character.storedScores[key];
      final form = widget.projection['form'];
      final formChangesAbility =
          form == 'polymorph' ||
          form == 'wild-shape' && const {'str', 'dex', 'con'}.contains(key);
      final rows = <Widget>[];
      var localIncreases = 0;
      if (data == null) {
        for (final choice in character.levelChoices) {
          final amount = jsonMap(choice['ability_scores_json'])[key];
          if (amount is! int || amount == 0) continue;
          localIncreases += amount;
          final className = _label('classes', choice['class_id']);
          final level = choice['level'];
          rows.add(
            _line(
              l('$className Lv.$level 提升', '$className level $level increase'),
              signed(amount),
            ),
          );
        }
      } else {
        for (final change in jsonList(data['changes']).map(jsonMap)) {
          final amount = jsonMap(change['amounts'])[key];
          if (amount is! int || amount == 0) continue;
          final source = switch (change['kind']) {
            'ancestry' => l('种族加值', 'Ancestry bonus'),
            'asi' => l('属性值提升', 'Ability Score Improvement'),
            _ => l(
              '${jsonMap(change['name'])['zh']}',
              '${jsonMap(change['name'])['en']}',
            ),
          };
          final advancement = change['kind'] == 'asi'
              ? change
              : jsonMap(change['advancement']);
          final label = advancement.isEmpty
              ? source
              : '${_label('classes', advancement['classId'])} Lv.${advancement['level']} · $source';
          rows.add(_line(label, signed(amount)));
        }
      }
      final expected = calculated is int
          ? calculated
          : local && base is int
          ? base + localIncreases
          : null;
      final adjustment = stored is int && expected != null
          ? stored - expected
          : 0;
      return V4Panel(
        key: const ValueKey('ability-score-breakdown'),
        padding: const EdgeInsets.all(10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              header: true,
              child: V4Text(
                l(
                  '${abilityName(key, context.language)}构成',
                  '${abilityName(key, context.language)} breakdown',
                ),
                color: brass,
              ),
            ),
            _line(
              l('初始分配', 'Initial allocation'),
              base?.toString() ?? l('未记录', 'Not recorded'),
            ),
            ...rows,
            if (adjustment != 0)
              _line(l('其他存档调整', 'Other saved adjustments'), signed(adjustment)),
            if (character.overrides.containsKey(key))
              _line(l('自定义属性值', 'Custom score'), '${character.overrides[key]}'),
            if (formChangesAbility)
              _line(
                form == 'polymorph'
                    ? l('变形术形态属性值', 'Polymorph form score')
                    : l('荒野形态属性值', 'Wild Shape form score'),
                '${_score(key)}',
              ),
            const Divider(height: 9),
            _line(l('当前属性值', 'Current score'), '${_score(key)}'),
            if (snapshot.connectionState == ConnectionState.waiting)
              const LinearProgressIndicator(minHeight: 2)
            else if (snapshot.hasError || data?['missingRules'] == true)
              V4Text(
                l(
                  '部分规则来源暂不可用，以上显示已有记录。',
                  'Some rule sources are unavailable. The available records are shown.',
                ),
                color: muted,
              ),
            if (data?['verified'] == false && rows.isNotEmpty)
              V4Text(
                l(
                  '加值按档案记录显示，实际生效数值可能受属性上限影响。',
                  'Increases reflect the recorded choices. Ability caps may affect applied values.',
                ),
                color: muted,
              ),
          ],
        ),
      );
    },
  );

  Widget _passiveChecks() {
    final passive = {
      'perception': l('被动察觉', 'Passive Perception'),
      'investigation': l('被动调查', 'Passive Investigation'),
      'insight': l('被动洞悉', 'Passive Insight'),
    };
    return _grid([
      for (final item in passive.entries)
        _statButton(
          leading: const V4Icon(
            Icons.visibility_outlined,
            color: brass,
            size: 16,
          ),
          title: item.value,
          value: '${10 + _skillBonus(item.key)}',
          onPressed: widget.onRollSkill == null
              ? null
              : () => widget.onRollSkill!(item.key),
        ),
    ]);
  }

  int _skillBonus(String id) {
    final stored = jsonMap(
      widget.projection['skillBonuses'] ?? character.snapshot['skillBonuses'],
    )[id];
    if (stored is int) return stored;
    final ability = skillAbilities[id];
    if (ability == null) return 0;
    return abilityModifier(_score(ability)) +
        (_skillProficiencies.contains(id) ? character.proficiency : 0);
  }

  Widget _skills() {
    final snapshot = character.snapshot;
    final ids = {
      ...jsonMap(
        widget.projection['skillBonuses'] ?? snapshot['skillBonuses'],
      ).keys,
      ...skillAbilities.keys,
      ..._skillProficiencies.whereType<String>(),
    };
    final expertise = jsonList(snapshot['skillExpertise']).toSet();
    final half = jsonMap(snapshot['skillHalfProficiency']);
    (String pip, Color color) mode(String id) => expertise.contains(id)
        ? ('◆', success)
        : _skillProficiencies.contains(id)
        ? ('●', brass)
        : half[id] != null
        ? ('◐', arcane)
        : ('○', muted);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 5,
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            PanelTitle(
              Icons.shield_outlined,
              l('技能与熟练', 'Skills and proficiencies'),
            ),
            Wrap(
              spacing: 10,
              runSpacing: 4,
              children: [
                V4Text(l('○ 未熟练', '○ None'), color: muted),
                V4Text(l('◐ 半熟练', '◐ Half'), color: arcane),
                V4Text(l('● 熟练', '● Proficient'), color: brass),
                V4Text(l('◆ 专精', '◆ Expertise'), color: success),
              ],
            ),
          ],
        ),
        const Divider(),
        _grid([for (final id in ids) _skillButton(id, mode(id))]),
      ],
    );
  }

  Widget _skillButton(String id, (String, Color) proficiency) {
    final ability = skillAbilities[id];
    final trained = proficiency.$2 == brass || proficiency.$2 == success;
    final roll = widget.onRollSkill;
    return _statButton(
      key: ValueKey('profile-skill-$id'),
      leading: V4Text(
        proficiency.$1,
        color: proficiency.$2,
        style: const TextStyle(fontSize: 12),
      ),
      title: _label('skills', id),
      subtitle: ability == null ? null : abilityName(ability, context.language),
      emphasizeTitle: trained,
      value: signed(_skillBonus(id)),
      color: trained ? proficiency.$2 : ink,
      trailing: ability == null
          ? null
          : V4Icon(
              Icons.casino_outlined,
              color: roll == null ? hairline : muted,
              size: 14,
            ),
      onPressed: roll != null && ability != null ? () => roll(id) : null,
    );
  }

  Widget _statButton({
    Key? key,
    required Widget leading,
    required String title,
    String? subtitle,
    bool emphasizeTitle = false,
    required String value,
    Widget? trailing,
    Color color = ink,
    VoidCallback? onPressed,
  }) => OutlinedButton(
    key: key,
    style: OutlinedButton.styleFrom(
      backgroundColor: context.v4Color(recess),
      minimumSize: const Size(0, 40),
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      side: BorderSide(color: context.v4Color(hairline)),
    ),
    onPressed: onPressed,
    child: Row(
      children: [
        leading,
        const SizedBox(width: 6),
        Expanded(
          child: Row(
            children: [
              Flexible(
                child: Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: context.v4Color(emphasizeTitle ? ink : muted),
                    fontWeight: emphasizeTitle
                        ? FontWeight.w600
                        : FontWeight.w400,
                  ),
                ),
              ),
              if (subtitle != null) ...[
                const SizedBox(width: 5),
                V4Text(
                  subtitle,
                  color: muted,
                  style: const TextStyle(fontSize: 10),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(width: 6),
        V4Text(
          value,
          color: color,
          style: v4NumericStyle(14, weight: FontWeight.w700),
        ),
        if (trailing != null) ...[const SizedBox(width: 6), trailing],
      ],
    ),
  );

  Widget _tagSections(List<(String, String, String)> values) {
    final snapshot = character.snapshot;
    final expertTools = jsonList(snapshot['toolExpertise']).toSet();
    return _grid([
      for (final (section, key, legacy) in values)
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            V4Text(
              section,
              color: muted,
              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 5),
            Wrap(
              spacing: 5,
              runSpacing: 4,
              children: [
                for (final id in jsonList(
                  widget.projection[key] ??
                      snapshot[key] ??
                      character.data[legacy],
                ))
                  Tag(
                    '${key == 'toolProficiencies' && expertTools.contains(id) ? '◆ ' : ''}${_label(key, id)}',
                    color:
                        key == 'toolProficiencies' && expertTools.contains(id)
                        ? success
                        : muted,
                  ),
                if (jsonList(
                  widget.projection[key] ??
                      snapshot[key] ??
                      character.data[legacy],
                ).isEmpty)
                  V4Text(l('无', 'None'), color: muted),
              ],
            ),
          ],
        ),
    ], wide: values.length);
  }

  Widget _grid(
    List<Widget> children, {
    int compact = 1,
    int medium = 2,
    int wide = 3,
  }) => LayoutBuilder(
    builder: (context, size) {
      final columns = size.maxWidth >= 760
          ? wide
          : size.maxWidth >= 470
          ? medium
          : compact;
      const gap = 8.0;
      final width = (size.maxWidth - (columns - 1) * gap) / columns;
      return Wrap(
        spacing: gap,
        runSpacing: gap,
        children: [
          for (final child in children) SizedBox(width: width, child: child),
        ],
      );
    },
  );
}

Widget _line(String label, String value) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 5),
  child: Row(
    children: [
      Expanded(child: V4Text(label, color: muted)),
      Flexible(
        child: Text(
          value,
          textAlign: TextAlign.end,
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
      ),
    ],
  ),
);

class CharacterPortrait extends StatelessWidget {
  const CharacterPortrait({
    super.key,
    required this.character,
    required this.size,
    this.bottomAction,
  });

  final Character character;
  final double size;
  final Widget? bottomAction;

  Widget _portrait() {
    final url = character.data['portrait_data_url'];
    if (url is String && url.startsWith('data:image/')) {
      try {
        final bytes = base64Decode(url.substring(url.indexOf(',') + 1));
        return Image.memory(
          bytes,
          width: size,
          height: size,
          fit: BoxFit.cover,
          errorBuilder: (_, _, _) => _initials(),
        );
      } on FormatException {
        return _initials();
      }
    }
    return _initials();
  }

  Widget _initials() {
    final name = character.name.trim();
    final words = name.split(RegExp(r'\s+'));
    final letters = words.length > 1
        ? [words.first.runes.first, words.last.runes.first]
        : name.runes.take(2);
    return Padding(
      padding: EdgeInsets.only(bottom: bottomAction == null ? 0 : 24),
      child: Center(
        child: V4Text(
          name.isEmpty ? '?' : String.fromCharCodes(letters).toUpperCase(),
          color: brass,
          style: v4HeadingStyle(
            size < 50 ? 13 : (bottomAction == null ? 19 : 30),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    clipBehavior: Clip.antiAlias,
    decoration: BoxDecoration(
      color: context.v4Color(panel),
      borderRadius: BorderRadius.circular(7),
      border: Border.all(color: context.v4Color(frame)),
    ),
    child: bottomAction == null
        ? _portrait()
        : Stack(
            fit: StackFit.expand,
            children: [
              _portrait(),
              Positioned(left: 0, right: 0, bottom: 0, child: bottomAction!),
            ],
          ),
  );
}

class CharacterBanner extends StatelessWidget {
  const CharacterBanner({
    super.key,
    required this.character,
    required this.catalog,
  });
  final Character character;
  final RulesCatalog catalog;

  @override
  Widget build(BuildContext context) => V4ArtworkPanel(
    padding: const EdgeInsets.symmetric(vertical: 22, horizontal: 22),
    child: Row(
      children: [
        CharacterPortrait(character: character, size: 66),
        const SizedBox(width: 15),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 10,
                runSpacing: 7,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text(
                    character.name,
                    style: const TextStyle(
                      fontSize: 30,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  Tag('Lv.${character.level}'),
                ],
              ),
              const SizedBox(height: 5),
              V4Text(
                [
                  catalog.label(
                    'races',
                    character.data['race_id'],
                    language: context.language,
                  ),
                  if (character.classes.isEmpty)
                    catalog.label(
                      'classes',
                      character.data['class_id'],
                      language: context.language,
                    ),
                  for (final row in character.classes)
                    '${catalog.label('classes', row['class_id'], language: context.language)} ${row['level']}',
                  if (character.data['background_id'] != null)
                    catalog.label(
                      'backgrounds',
                      character.data['background_id'],
                      language: context.language,
                    ),
                ].join(' · '),
                color: muted,
              ),
            ],
          ),
        ),
      ],
    ),
  );
}
