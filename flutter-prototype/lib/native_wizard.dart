import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_proficiencies.dart';
import 'native_ui.dart';
import 'rules_client.dart';
import 'starting_equipment.dart';
import 'theme.dart';

class NativeWizard extends StatefulWidget {
  const NativeWizard({
    super.key,
    required this.engine,
    required this.onSaved,
    required this.onCancel,
    this.character,
    this.advancing = false,
    this.initialStep,
  });
  final RulesClient engine;
  final ValueChanged<Json> onSaved;
  final VoidCallback onCancel;
  final Json? character;
  final bool advancing;
  final int? initialStep;
  @override
  State<NativeWizard> createState() => _NativeWizardState();
}

class _NativeWizardState extends State<NativeWizard> {
  static const steps = [
    ('规则设定', 'Rules'),
    ('种族', 'Race'),
    ('职业', 'Class'),
    ('背景', 'Background'),
    ('属性', 'Abilities'),
    ('技能', 'Skills'),
    ('特性', 'Features'),
    ('专长', 'Feats'),
    ('法术', 'Spells'),
    ('装备', 'Equipment'),
    ('确认', 'Review'),
  ];

  String l(String zh, String en) => context.l(zh, en);
  String name(Json row) => ruleName(row, language: context.language);
  String ring(Object? level) => circle(level, language: context.language);
  String ability(Object? id) => abilityName('$id', context.language);
  Json draft = {}, catalog = {};
  Future<dynamic>? choices;
  int optionsRequest = 0;
  int? buildRevision;
  int get firstStep => (widget.initialStep ?? (widget.advancing ? 2 : 0)).clamp(
    0,
    steps.length - 1,
  );
  late int step = firstStep;
  String? error;
  bool saving = false;
  Timer? saveDraft;
  bool resumed = false;
  bool draftUnavailable = false;
  final selected = <String, String>{};
  Future<dynamic>? equipment;
  int get level => records(
    draft['classes'],
  ).fold(0, (sum, row) => sum + integer(row['level']));
  bool get editing => widget.character != null;
  int? get id => widget.character?['id'] as int?;
  File get draftFile => File(
    '${widget.engine.dataDirectory}/wizard-${id ?? 'new'}${widget.advancing ? '-advance' : ''}.json',
  );

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    saveDraft?.cancel();
    super.dispose();
  }

  void _remember() {
    saveDraft?.cancel();
    saveDraft = Timer(const Duration(milliseconds: 300), _writeDraft);
  }

  void _writeDraft() {
    final file = draftFile;
    try {
      File('${file.path}.tmp').writeAsStringSync(
        jsonEncode({
          'buildRevision': buildRevision,
          'step': step,
          'draft': draft,
        }),
        flush: true,
      );
      File('${file.path}.tmp').renameSync(file.path);
    } on FileSystemException {
      if (mounted) setState(() => draftUnavailable = true);
    }
  }

  void _discard() {
    saveDraft?.cancel();
    try {
      if (draftFile.existsSync()) draftFile.deleteSync();
    } on FileSystemException {
      if (mounted) setState(() => draftUnavailable = true);
    }
  }

  Future<void> _load() async {
    try {
      final response = jsonMap(
        await widget.engine.call('/desktop/wizard${id == null ? '' : '/$id'}'),
      );
      if (!mounted) return;
      setState(() {
        draft = jsonMap(response['draft']);
        catalog = jsonMap(response['catalogue']);
        buildRevision = response['buildRevision'] as int?;
        try {
          if (draftFile.existsSync()) {
            final saved = jsonMap(draftFile.readAsStringSync());
            if (saved['buildRevision'] == buildRevision &&
                jsonMap(saved['draft']).isNotEmpty) {
              draft = jsonMap(saved['draft']);
              step = integer(saved['step']).clamp(0, steps.length - 1);
              resumed = true;
            }
          }
        } catch (_) {
          draftUnavailable = true;
        }
        choices = _getChoices();
      });
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    }
  }

  Future<dynamic> _getChoices() async {
    final serial = ++optionsRequest;
    final response = await widget.engine.call(
      '/desktop/wizard/options${id == null ? '' : '?id=$id'}',
      method: 'POST',
      body: draft,
    );
    if (!mounted || serial != optionsRequest) return response;
    final rules = jsonMap(response);
    final changes = jsonMap(rules['proficiencyChanges']);
    final normalizedSkills = rules['skillProficiencies'];
    if (changes.isNotEmpty ||
        normalizedSkills is List &&
            jsonEncode(normalizedSkills) !=
                jsonEncode(draft['skillProficiencies'])) {
      final kept = {...jsonMap(draft['featureChoices'])};
      for (final entry in changes.entries) {
        if (entry.value == null) {
          kept.remove(entry.key);
        } else {
          kept[entry.key] = entry.value;
        }
      }
      draft['featureChoices'] = kept;
      if (normalizedSkills is List)
        draft['skillProficiencies'] = normalizedSkills;
      _remember();
    }
    final bonusIds = jsonList(rules['automaticSpellIds']).toSet();
    final chosen = jsonList(draft['selectedSpells']);
    if (chosen.any(bonusIds.contains)) {
      draft['selectedSpells'] = chosen
          .where((spell) => !bonusIds.contains(spell))
          .toList();
      _remember();
    }
    return response;
  }

  void refresh() {
    choices = _getChoices();
    _remember();
  }

  void change(String key, Object? value, {bool update = true}) => setState(() {
    draft[key] = value;
    if (update) {
      refresh();
    } else {
      _remember();
    }
  });

  bool enabled(Json item) =>
      item['source'] == null ||
      item['source'] == 'phb2014' ||
      item['source'] == 'srd2014' ||
      jsonList(draft['enabledExpansionSources']).contains(item['source']);

  void _goto(int next) {
    setState(() {
      step = next;
      error = null;
      _remember();
    });
  }

  Future<void> save() async {
    if (saving) return;
    setState(() {
      saving = true;
      error = null;
    });
    try {
      if (widget.advancing &&
          level != integer(widget.character?['level']) + 1) {
        throw StateError(
          l('升级需要增加一级职业等级。', 'Level up by increasing one class level.'),
        );
      }
      final options = jsonMap(await choices);
      if (!mounted) return;
      if (options['skillStepReady'] != true) {
        setState(() {
          step = 5;
          error = l(
            '请完成职业技能、工具、重复熟练替代和专精选择。',
            'Finish choosing class skills, tools, proficiency replacements, and expertise.',
          );
        });
        _remember();
        return;
      }
      final payload = await widget.engine.call(
        '/desktop/wizard/payload',
        method: 'POST',
        body: {
          'draft': draft,
          'id': id,
          'language': context.language.locale.languageCode,
        },
      );
      final response = jsonMap(
        await widget.engine.call(
          '/characters${id == null ? '' : '/$id'}',
          method: editing ? 'PUT' : 'POST',
          body: payload,
          buildRevision: buildRevision,
        ),
      );
      _discard();
      if (mounted) widget.onSaved(response);
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final title = widget.advancing
        ? l('升级角色', 'Level up character')
        : editing
        ? l('编辑角色', 'Edit character')
        : l('创建角色', 'Create character');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              heading(
                title,
                subtitle:
                    '${l('构筑摘要', 'Build summary')} · ${draft['characterName'] ?? ''} · Lv.$level',
                trailing: actionButton(l('返回', 'Back'), () async {
                  if (draft.isEmpty ||
                      await confirm(
                        context,
                        l('离开角色向导', 'Leave the character builder'),
                        l('本次修改将作为草稿保存。', 'Save these changes as a draft.'),
                        action: l('离开', 'Leave'),
                      )) {
                    if (mounted) {
                      if (draft.isNotEmpty) _writeDraft();
                      widget.onCancel();
                    }
                  }
                }),
              ),
              if (resumed || draftUnavailable)
                Wrap(
                  spacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    note(
                      draftUnavailable
                          ? l('本机草稿读写失败。', 'Unable to access the local draft.')
                          : l('已恢复本机草稿。', 'Local draft restored.'),
                    ),
                    if (resumed)
                      actionButton(l('丢弃草稿', 'Discard draft'), () async {
                        if (await confirm(
                              context,
                              l('丢弃草稿', 'Discard draft'),
                              l(
                                '恢复到最近一次保存的角色。',
                                'Restore the most recently saved character.',
                              ),
                              action: l('丢弃', 'Discard'),
                            ) &&
                            mounted) {
                          _discard();
                          setState(() {
                            resumed = false;
                            step = firstStep;
                            draft = {};
                          });
                          _load();
                        }
                      }),
                  ],
                ),
              const SizedBox(height: 12),
              LinearProgressIndicator(
                value: (step + 1) / steps.length,
                color: context.v4Color(brass),
                backgroundColor: context.v4Color(hairline),
              ),
              const SizedBox(height: 12),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Wrap(
                  spacing: 7,
                  children: [
                    for (var index = 0; index < steps.length; index++)
                      ChoiceChip(
                        label: Text(
                          '${index + 1} ${l(steps[index].$1, steps[index].$2)}',
                        ),
                        selected: step == index,
                        onSelected: draft.isEmpty || saving
                            ? null
                            : (_) => _goto(index),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        if (error != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: V4Panel(child: note(error!, color: danger)),
          ),
        if (draft.isEmpty)
          if (error == null)
            const Center(child: CircularProgressIndicator())
          else
            actionButton(l('重新加载', 'Reload'), _load)
        else
          FutureBuilder(
            future: choices,
            builder: (context, snapshot) {
              if (snapshot.hasError)
                return V4Panel(
                  child: note(
                    l(
                      '规则内容加载失败：${snapshot.error}',
                      'Unable to load rules: ${snapshot.error}',
                    ),
                    color: danger,
                  ),
                );
              if (!snapshot.hasData)
                return const Center(child: LinearProgressIndicator());
              final data = jsonMap(snapshot.data);
              return step == 5
                  ? _skills(
                      data,
                      busy:
                          saving ||
                          snapshot.connectionState != ConnectionState.done,
                    )
                  : _step(data);
            },
          ),
        if (draft.isNotEmpty) ...[
          const SizedBox(height: 12),
          V4Panel(
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                actionButton(
                  l('上一步', 'Previous'),
                  step > 0 && !saving ? () => _goto(step - 1) : null,
                ),
                if (step == 5)
                  FutureBuilder(
                    future: choices,
                    builder: (context, snapshot) {
                      final ready =
                          snapshot.connectionState == ConnectionState.done &&
                          snapshot.hasData &&
                          jsonMap(snapshot.data)['skillStepReady'] == true;
                      return actionButton(
                        l('下一步', 'Next'),
                        ready && !saving ? () => _goto(step + 1) : null,
                        primary: true,
                      );
                    },
                  )
                else if (step + 1 < steps.length)
                  actionButton(
                    l('下一步', 'Next'),
                    () => _goto(step + 1),
                    primary: true,
                  )
                else
                  actionButton(
                    saving ? l('正在保存', 'Saving') : l('保存角色', 'Save character'),
                    saving ? null : save,
                    primary: true,
                  ),
              ],
            ),
          ),
        ],
      ],
    );
  }

  Widget _step(Json options) => switch (step) {
    0 => _sources(),
    1 => _race(options),
    2 => _classes(options),
    3 => _background(options),
    4 => _abilities(options),
    5 => _skills(options),
    6 => _features(options),
    7 => _feats(options),
    8 => _spells(options),
    9 => _equipment(),
    _ => _review(),
  };

  Widget _sources() => V4Panel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        heading(l('规则设定', 'Rules')),
        const SizedBox(height: 10),
        Tag(l('玩家手册 2014', 'Player’s Handbook 2014'), color: success),
        const SizedBox(height: 10),
        Wrap(
          spacing: 8,
          runSpacing: 5,
          children: [
            for (final source in records(catalog['sources']))
              FilterChip(
                label: Text(name(source)),
                selected: jsonList(
                  draft['enabledExpansionSources'],
                ).contains(source['id']),
                onSelected: (checked) => _toggle(
                  'enabledExpansionSources',
                  source['id'] as String,
                  checked,
                ),
              ),
          ],
        ),
      ],
    ),
  );

  Widget _race(Json options) {
    final race = jsonMap(options['race']);
    final ancestryChoices = records(options['groups']).where(
      (group) =>
          const [
            'race',
            'subrace',
            'race_trait',
          ].contains(group['owner_type']) &&
          const ['Proficiency', 'Language'].contains(group['choice_type']),
    );
    return NativeList(
      key: const ValueKey('race'),
      title: l('种族', 'Race'),
      items: records(catalog['races']).where(enabled).toList(),
      itemBuilder: name,
      selectedOnly: (row) => row['id'] == draft['raceId'],
      detail: (row) => ruleDetail(
        row,
        tags: [
          if (row['speed'] != null)
            Tag(l('${row['speed']} 尺', '${row['speed']} ft.')),
        ],
        footer: row['id'] != draft['raceId']
            ? actionButton(
                l('选择种族', 'Choose race'),
                () => setState(() {
                  draft['raceId'] = row['id'];
                  draft['subraceId'] = '';
                  refresh();
                }),
                primary: true,
              )
            : Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Tag(l('已选', 'Selected'), color: success),
                  if (records(race['subraces']).any(enabled)) ...[
                    const SizedBox(height: 12),
                    selector(
                      l('亚种', 'Subrace'),
                      draft['subraceId'] as String?,
                      {
                        if (options['raceNeedsSubrace'] != true)
                          '': l('基础种族', 'Base race'),
                        for (final sub in records(
                          race['subraces'],
                        ).where(enabled))
                          sub['id'] as String: name(sub),
                      },
                      (value) => change('subraceId', value ?? ''),
                    ),
                  ],
                  for (final group in ancestryChoices) _choiceGroup(group),
                ],
              ),
      ),
    );
  }

  Widget _classes(Json options) {
    final classes = {
      for (final row in records(options['classes']))
        row['id'] as String: name(row),
    };
    final current = records(draft['classes']);
    final sections = records(options['sections']);
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          heading(
            l('职业', 'Class'),
            subtitle: l('总等级 $level / 20', 'Total level $level / 20'),
          ),
          const SizedBox(height: 12),
          for (final (index, row) in current.indexed) ...[
            _classRow(
              index,
              row,
              sections.length > index ? sections[index] : {},
              classes,
            ),
            const Divider(),
          ],
          SizedBox(
            width: 280,
            child: selector<String>(
              l('添加职业', 'Add class'),
              null,
              Map.fromEntries(
                classes.entries.where(
                  (entry) => !current.any((row) => row['classId'] == entry.key),
                ),
              ),
              level < 20
                  ? (value) {
                      if (value != null)
                        change('classes', [
                          ...current,
                          {
                            'classId': value,
                            'level': 1,
                            'hitDieRolls': <int>[],
                          },
                        ]);
                    }
                  : (_) {},
            ),
          ),
        ],
      ),
    );
  }

  Widget _classRow(
    int index,
    Json row,
    Json section,
    Map<String, String> classNames,
  ) {
    final current = records(draft['classes']);
    final currentLevel = integer(row['level'], 1);
    final hitDie = integer(section['hitDie'], 8);
    final subs = records(
      section['subclasses'],
    ).where((item) => integer(item['unlock_level']) <= currentLevel);
    final rows = jsonList(row['hitDieRolls']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        heading(
          classNames[row['classId']] ?? '${row['classId']}',
          subtitle: l('生命骰 d$hitDie', 'Hit Die d$hitDie'),
          trailing: actionButton(
            l('移除职业', 'Remove class'),
            () => change('classes', [...current]..removeAt(index)),
          ),
        ),
        const SizedBox(height: 9),
        Wrap(
          spacing: 12,
          runSpacing: 10,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            SizedBox(
              width: 170,
              child: selector<int>(
                l('职业等级', 'Class level'),
                currentLevel,
                {
                  for (var n = 1; n <= 20 - level + currentLevel; n++)
                    n: 'Lv.$n',
                },
                (value) {
                  if (value == null) return;
                  final next = {...row, 'level': value};
                  final valid = records(section['subclasses']).any(
                    (sub) =>
                        sub['id'] == next['subclassId'] &&
                        integer(sub['unlock_level']) <= value,
                  );
                  if (!valid) next.remove('subclassId');
                  current[index] = next;
                  change('classes', current);
                },
              ),
            ),
            if (subs.isNotEmpty)
              SizedBox(
                width: 276,
                child: selector<String>(
                  l('子职', 'Subclass'),
                  row['subclassId'] as String?,
                  {for (final item in subs) item['id'] as String: name(item)},
                  (value) {
                    current[index] = {...row, 'subclassId': value};
                    change('classes', current);
                  },
                ),
              ),
          ],
        ),
        if (currentLevel > 1 || index > 0)
          ExpansionTile(
            title: Text(l('各等级生命骰', 'Hit Dice by level')),
            children: [
              for (var n = index == 0 ? 2 : 1; n <= currentLevel; n++)
                ListTile(
                  title: Text('Lv.$n'),
                  subtitle: Text(
                    n <= rows.length && integer(rows[n - 1]) > 0
                        ? '${rows[n - 1]}'
                        : l('固定值', 'Fixed value'),
                  ),
                  trailing: Wrap(
                    spacing: 6,
                    children: [
                      actionButton(
                        l('掷 d$hitDie', 'Roll d$hitDie'),
                        () => _hitDie(
                          index,
                          row,
                          n,
                          Random.secure().nextInt(hitDie) + 1,
                        ),
                      ),
                      actionButton(
                        l('固定', 'Fixed'),
                        () => _hitDie(index, row, n, 0),
                      ),
                    ],
                  ),
                ),
            ],
          ),
      ],
    );
  }

  void _hitDie(int index, Json row, int level, int value) {
    final current = records(draft['classes']);
    final previous = jsonList(row['hitDieRolls']);
    final rolls = List.generate(
      max(level, previous.length),
      (i) => i < previous.length ? integer(previous[i]) : 0,
    );
    rolls[level - 1] = value;
    current[index] = {
      ...row,
      'hitDieRolls': rolls,
      'hitPointMethods': [
        for (final roll in rolls) roll == 0 ? 'fixed' : 'roll',
      ],
    };
    change('classes', current);
  }

  Widget _background(Json options) => NativeList(
    key: const ValueKey('background'),
    title: l('背景', 'Background'),
    items: [
      ...records(catalog['backgrounds']).where(enabled),
      {'id': 'custom', 'name_zh': '自设背景', 'name_en': 'Custom background'},
    ],
    itemBuilder: name,
    selectedOnly: (row) => row['id'] == draft['backgroundId'],
    detail: (row) => row['id'] == 'custom'
        ? _customBackground()
        : ruleDetail(
            row,
            footer: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                actionButton(
                  row['id'] == draft['backgroundId']
                      ? l('已选', 'Selected')
                      : l('选择背景', 'Choose background'),
                  row['id'] == draft['backgroundId']
                      ? null
                      : () => change('backgroundId', row['id']),
                  primary: true,
                ),
                if (row['id'] == draft['backgroundId'])
                  for (final group in records(options['groups']))
                    if (group['owner_type'] == 'background' &&
                        const [
                          'Proficiency',
                          'Language',
                        ].contains(group['choice_type']))
                      _choiceGroup(group),
              ],
            ),
          ),
  );

  Widget _customBackground() {
    final custom = jsonMap(draft['customBackground']);
    final backgrounds = {
      for (final row in records(catalog['backgrounds']).where(enabled))
        row['id'] as String: name(row),
    };
    void save(String key, Object? value) => change(
      'customBackground',
      {...custom, key: value},
      update: const ['skillProficiencies', 'toolProficiencies'].contains(key),
    );
    Widget pick(String field, String key, {required int max}) {
      final picked = jsonList(custom[field]);
      return Wrap(
        spacing: 7,
        runSpacing: 5,
        children: [
          for (final entry in records(catalog[key]))
            FilterChip(
              label: Text(name(entry)),
              selected: picked.contains(entry['id']),
              onSelected: (enabled) {
                if (enabled && picked.length >= max) return;
                save(field, [
                  ...picked.where((it) => it != entry['id']),
                  if (enabled) entry['id'],
                ]);
              },
            ),
        ],
      );
    }

    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          heading(l('自设背景', 'Custom background')),
          if (draft['backgroundId'] != 'custom')
            actionButton(
              l('选择自设背景', 'Choose custom background'),
              () => setState(() {
                draft['backgroundId'] = 'custom';
                draft['customBackground'] ??= {
                  'name': '',
                  'skillProficiencies': <String>[],
                  'toolProficiencies': <String>[],
                  'languages': <String>[],
                  'featureBackgroundId': '',
                  'equipmentBackgroundId': '',
                };
                refresh();
              }),
              primary: true,
            )
          else ...[
            const Divider(),
            TextFormField(
              initialValue: custom['name'] as String?,
              decoration: InputDecoration(
                labelText: l('背景名称', 'Background name'),
              ),
              onChanged: (value) => save('name', value),
            ),
            const Divider(),
            note(l('选择两个技能熟练', 'Choose two skill proficiencies')),
            pick('skillProficiencies', 'skills', max: 2),
            const Divider(),
            note(
              l(
                '工具熟练与语言合计选择两个',
                'Choose two tool proficiencies or languages in total',
              ),
            ),
            ExpansionTile(
              title: Text(l('工具熟练', 'Tool proficiencies')),
              children: [
                pick(
                  'toolProficiencies',
                  'tools',
                  max: max(0, 2 - jsonList(custom['languages']).length),
                ),
              ],
            ),
            ExpansionTile(
              title: Text(l('额外语言', 'Additional languages')),
              children: [
                pick(
                  'languages',
                  'languages',
                  max: max(0, 2 - jsonList(custom['toolProficiencies']).length),
                ),
              ],
            ),
            selector(
              l('背景特性', 'Background feature'),
              custom['featureBackgroundId'] as String?,
              backgrounds,
              (value) => save('featureBackgroundId', value),
            ),
            const SizedBox(height: 9),
            selector(
              l('背景装备包', 'Background equipment package'),
              custom['equipmentBackgroundId'] as String?,
              backgrounds,
              (value) => save('equipmentBackgroundId', value),
            ),
          ],
        ],
      ),
    );
  }

  Widget _abilities(Json options) {
    final scores = jsonMap(draft['baseAbilityScores']);
    const price = {8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9};
    final used = scores.values.fold<int>(
      0,
      (total, score) => total + (price[score] ?? 0),
    );
    final buy = draft['abilityMode'] == 'pointbuy';
    final tasha = draft['racialBonusMode'] == 'tasha';
    final amounts = jsonList(options['racialAmounts']);
    final allocated = records(draft['customRacialBonuses']);
    return V4Panel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          heading(
            l('属性值', 'Ability scores'),
            subtitle: buy
                ? l('购点 $used / 27', 'Point buy $used / 27')
                : l('录入六项基础属性', 'Enter six base ability scores'),
          ),
          if (amounts.isNotEmpty) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 7,
              runSpacing: 6,
              children: [
                ChoiceChip(
                  label: Text(l('默认种族加值', 'Default racial bonuses')),
                  selected: !tasha,
                  onSelected: (_) => change('racialBonusMode', 'default'),
                ),
                ChoiceChip(
                  label: Text(l('自定义种族加值', 'Custom racial bonuses')),
                  selected: tasha,
                  onSelected: (_) => change('racialBonusMode', 'tasha'),
                ),
                if (!tasha)
                  for (final bonus in records(options['racialBonuses']))
                    Tag('${ability(bonus['ability'])} +${bonus['bonus']}'),
              ],
            ),
            if (tasha)
              Wrap(
                spacing: 8,
                runSpacing: 7,
                children: [
                  for (final (index, amount) in amounts.indexed)
                    SizedBox(
                      width: 170,
                      child: selector<String>(
                        l('分配 +$amount', 'Assign +$amount'),
                        index < allocated.length
                            ? allocated[index]['ability'] as String?
                            : null,
                        index <= allocated.length
                            ? {for (final id in abilities.keys) id: ability(id)}
                            : const {},
                        (value) {
                          if (value == null) return;
                          final next = List.generate(
                            amounts.length,
                            (i) => i < allocated.length
                                ? allocated[i]
                                : <String, dynamic>{},
                          );
                          next[index] = {'ability': value, 'bonus': amount};
                          change(
                            'customRacialBonuses',
                            next.where((row) => row.isNotEmpty).toList(),
                          );
                        },
                      ),
                    ),
                ],
              ),
          ],
          const SizedBox(height: 12),
          Wrap(
            spacing: 7,
            children: [
              for (final entry in {
                'pointbuy': l('购点', 'Point buy'),
                'dice': l('掷骰', 'Roll dice'),
                'manual': l('手动', 'Manual'),
              }.entries)
                ChoiceChip(
                  label: Text(entry.value),
                  selected: draft['abilityMode'] == entry.key,
                  onSelected: (_) => change('abilityMode', entry.key),
                ),
              if (draft['abilityMode'] == 'dice')
                actionButton(
                  l('为六项掷骰', 'Roll all six scores'),
                  () => change('baseAbilityScores', {
                    for (final key in abilities.keys) key: _rolledAbility(),
                  }),
                ),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 9,
            runSpacing: 9,
            children: [
              for (final entry in abilities.entries)
                SizedBox(
                  width: 137,
                  child: selector<int>(
                    ability(entry.key),
                    integer(scores[entry.key]),
                    {
                      for (
                        var value = buy ? 8 : 1;
                        value <= (buy ? 15 : 30);
                        value++
                      )
                        value: '$value',
                    },
                    (value) {
                      if (value != null)
                        change('baseAbilityScores', {
                          ...scores,
                          entry.key: value,
                        });
                    },
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }

  int _rolledAbility() {
    final dice = List.generate(4, (_) => Random.secure().nextInt(6) + 1)
      ..sort();
    return dice.skip(1).reduce((a, b) => a + b);
  }

  Widget _skills(Json options, {bool busy = false}) =>
      NativeWizardProficiencies(
        options: options,
        catalog: catalog,
        choices: jsonMap(draft['featureChoices']),
        busy: busy,
        onChange: (next) => change('featureChoices', next),
      );

  Widget _features(Json options) {
    final entries = records(
      options['sections'],
    ).expand((row) => records(row['features'])).toList();
    final groups = records(options['groups']).where((group) {
      final type = group['choice_type'];
      final owner = group['owner_type'];
      return type != 'Spell' &&
          type != 'Archetype' &&
          type != 'Ability Score Improvement' &&
          group['owner_type'] != 'feat' &&
          !(const [
                'race',
                'subrace',
                'race_trait',
                'background',
              ].contains(owner) &&
              const ['Proficiency', 'Language'].contains(type)) &&
          !(group['owner_type'] == 'class' && type == 'Proficiency');
    }).toList();
    return Column(
      children: [
        NativeList(
          key: const ValueKey('features'),
          title: l('职业特性', 'Class features'),
          items: entries,
          itemBuilder: name,
          selectedOnly: (row) =>
              row['feature_type'] != 'class_option' &&
                  row['feature_type'] != 'subclass_option' ||
              jsonMap(draft['featureChoices']).values
                  .expand(records)
                  .any((choice) => choice['id'] == row['id']),
          detail: (row) => ruleDetail(row, tags: [Tag('Lv.${row['level']}')]),
        ),
        if (groups.isNotEmpty)
          V4Panel(
            child: Column(
              children: [for (final group in groups) _choiceGroup(group)],
            ),
          ),
      ],
    );
  }

  Widget _choiceGroup(Json group) {
    final choices = jsonMap(draft['featureChoices']);
    final groupId = '${group['id']}';
    final picked = records(choices[groupId]);
    final cap = integer(group['choose_count'], 1);
    return ExpansionTile(
      initiallyExpanded: picked.isEmpty,
      title: Text(name(group)),
      subtitle: Text('${picked.length} / $cap'),
      children: [
        for (final item in records(group['options']))
          CheckboxListTile(
            title: Text(name({...item, 'id': item['option_id']})),
            value: picked.any((row) => row['id'] == item['option_id']),
            onChanged: (checked) {
              if (checked == true && picked.length >= cap) return;
              picked.removeWhere((row) => row['id'] == item['option_id']);
              if (checked == true)
                picked.add({
                  'id': item['option_id'],
                  'choiceId': groupId,
                  'ownerType': group['owner_type'],
                  'ownerId': group['owner_id'],
                  'optionType': item['option_type'],
                  'classId': group['classId'],
                  'level': integer(group['level']),
                  'name_en': item['name_en'] ?? '${item['option_id']}',
                  'name_zh': item['name_zh'],
                  'metadata_json': item['metadata_json'],
                });
              change('featureChoices', {...choices, groupId: picked});
            },
          ),
      ],
    );
  }

  Widget _feats(Json options) {
    final chances = [
      for (final cls in records(options['sections']))
        for (final item in records(cls['asi']))
          (c: cls['classId'] as String, level: integer(item['level'])),
    ];
    final current = records(draft['levelChoices']);
    final key = selected['feat-level'];
    final chance =
        chances.where((it) => '${it.c}:${it.level}' == key).firstOrNull ??
        chances.firstOrNull;
    if (chance == null)
      return V4Panel(
        child: Text(
          l(
            '当前等级没有职业属性提升或专长选择。',
            'No Ability Score Improvement or feat choice at this level.',
          ),
        ),
      );
    final picked = current
        .where(
          (row) => row['classId'] == chance.c && row['level'] == chance.level,
        )
        .firstOrNull;
    final choices = records(catalog['feats']).where(enabled).toList();
    void setChoice(Json body) => change('levelChoices', [
      ...current.where(
        (row) => row['classId'] != chance.c || row['level'] != chance.level,
      ),
      {'classId': chance.c, 'level': chance.level, ...body},
    ]);
    final increases = jsonMap(picked?['abilityIncreases']);
    return Column(
      children: [
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              heading(l('属性提升与专长', 'Ability Score Improvements and feats')),
              const SizedBox(height: 10),
              SizedBox(
                width: 300,
                child: selector<String>(
                  l('职业等级', 'Class level'),
                  '${chance.c}:${chance.level}',
                  {
                    for (final item in chances)
                      '${item.c}:${item.level}':
                          '${name(records(catalog['classes']).where((row) => row['id'] == item.c).firstOrNull ?? {'id': item.c})} Lv.${item.level}',
                  },
                  (value) => setState(() => selected['feat-level'] = value!),
                ),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 7,
                children: [
                  for (final entry in abilities.entries)
                    SizedBox(
                      width: 130,
                      child: selector<int>(
                        l(
                          '${ability(entry.key)}提升',
                          'Increase ${ability(entry.key)}',
                        ),
                        integer(increases[entry.key]),
                        {0: '0', 1: '+1', 2: '+2'},
                        (value) {
                          final next = {...increases, entry.key: value ?? 0};
                          if (next.values.fold<int>(
                                0,
                                (sum, n) => sum + integer(n),
                              ) <=
                              2)
                            setChoice({
                              'type': 'asi',
                              'abilityIncreases': next,
                            });
                        },
                      ),
                    ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        NativeList(
          key: const ValueKey('feats'),
          title: l('专长', 'Feats'),
          items: choices,
          itemBuilder: name,
          selectedOnly: (row) =>
              current.any((choice) => choice['featId'] == row['id']),
          detail: (row) => ruleDetail(
            row,
            footer: actionButton(
              picked?['featId'] == row['id']
                  ? l('已选', 'Selected')
                  : l('选择专长', 'Choose feat'),
              picked?['featId'] == row['id']
                  ? null
                  : () => setChoice({'type': 'feat', 'featId': row['id']}),
              primary: true,
            ),
          ),
        ),
        for (final group in records(
          options['groups'],
        ).where((row) => row['owner_type'] == 'feat'))
          V4Panel(child: _choiceGroup(group)),
      ],
    );
  }

  Widget _spells(Json options) {
    final casters = records(options['casters']);
    final currentCaster =
        casters
            .where((row) => row['classId'] == selected['caster'])
            .firstOrNull ??
        casters.firstOrNull;
    final known = jsonList(draft['selectedSpells']);
    final picks = <String, Json>{};
    for (final caster in casters) {
      for (final spell in records(caster['spells'])) {
        picks[spell['id'] as String] = spell;
      }
    }
    final powers = records(currentCaster?['spells']);
    final bonus = records(options['bonusSpells']);
    final groupChoices = records(
      options['groups'],
    ).where((row) => row['choice_type'] == 'Spell');
    return Column(
      children: [
        if (currentCaster != null)
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                heading(
                  l('职业法术', 'Class spells'),
                  subtitle: l(
                    '戏法额度 ${currentCaster['cantrips']} · 已知或准备法术额度 ${currentCaster['known']} · 最高 ${currentCaster['maxLevel']} 环',
                    'Cantrips ${currentCaster['cantrips']} · Known or prepared spells ${currentCaster['known']} · Up to level ${currentCaster['maxLevel']}',
                  ),
                ),
                const SizedBox(height: 10),
                SizedBox(
                  width: 255,
                  child: selector(
                    l('施法职业', 'Spellcasting class'),
                    currentCaster['classId'] as String?,
                    {
                      for (final row in casters)
                        row['classId'] as String: name(row),
                    },
                    (value) => setState(() => selected['caster'] = value!),
                  ),
                ),
              ],
            ),
          ),
        if (bonus.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: V4Panel(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  heading(l('子职业赠法', 'Subclass spells')),
                  note(
                    l(
                      '自动获得，独立于职业法术额度。',
                      'Granted automatically and counted separately from class spells.',
                    ),
                  ),
                  if (bonus.any((row) => row['replaceable'] == true))
                    note(
                      l(
                        '灵能法术与时钟魔法可在升级后通过角色法术簿替换。',
                        'Psionic Spells and Clockwork Magic can be replaced in the spellbook after leveling up.',
                      ),
                    ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      for (final row in bonus)
                        Tag('${name(row)} · ${ring(row['level'])}'),
                    ],
                  ),
                ],
              ),
            ),
          ),
        const SizedBox(height: 10),
        NativeList(
          key: ValueKey(currentCaster?['classId']),
          title: l('法术', 'Spells'),
          items: powers.isEmpty ? picks.values.toList() : powers,
          itemBuilder: (row) => '${ring(row['level'])} · ${name(row)}',
          selectedOnly: (row) => known.contains(row['id']),
          detail: (row) => _spellDetails(row, known.contains(row['id'])),
        ),
        for (final group in groupChoices) V4Panel(child: _choiceGroup(group)),
      ],
    );
  }

  final spellDetails = <String, Future<dynamic>>{};
  Widget _spellDetails(Json row, bool picked) => FutureBuilder(
    future: spellDetails.putIfAbsent(
      row['id'] as String,
      () => widget.engine.call('/spells/${row['id']}'),
    ),
    builder: (context, value) => ruleDetail(
      value.hasData ? jsonMap(value.data) : row,
      tags: [
        Tag(ring(row['level']), color: arcane),
        if (row['range'] != null) Tag('${row['range']}'),
      ],
      footer: actionButton(
        picked ? l('取消选择', 'Deselect') : l('选择法术', 'Choose spell'),
        () => _toggle('selectedSpells', row['id'] as String, !picked),
        primary: !picked,
      ),
    ),
  );

  Widget _equipment() {
    if (editing)
      return V4Panel(
        child: heading(
          l('装备', 'Equipment'),
          subtitle: l(
            '已有装备随角色保留，可在角色背包中管理。',
            'Your existing equipment stays with the character. Manage it in the inventory.',
          ),
        ),
      );
    equipment ??= widget.engine.call('/equipment');
    final inventory = records(draft['inventory']);
    return FutureBuilder(
      future: equipment,
      builder: (context, data) {
        if (data.hasError)
          return V4Panel(child: note('${data.error}', color: danger));
        if (!data.hasData) return const LinearProgressIndicator();
        final package = draft['equipmentMode'] == 'package';
        final main = records(draft['classes']).firstOrNull;
        final backgroundId = draft['backgroundId'] == 'custom'
            ? jsonMap(draft['customBackground'])['equipmentBackgroundId']
            : draft['backgroundId'];
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            V4Panel(
              child: Wrap(
                spacing: 8,
                children: [
                  ChoiceChip(
                    label: Text(l('起始装备包', 'Starting equipment package')),
                    selected: package,
                    onSelected: (_) =>
                        change('equipmentMode', 'package', update: false),
                  ),
                  ChoiceChip(
                    label: Text(l('自由选购', 'Buy equipment')),
                    selected: !package,
                    onSelected: (_) =>
                        change('equipmentMode', 'free', update: false),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),
            if (package)
              StartingEquipment(
                choices: jsonMap(draft['nativeEquipmentChoices']),
                inventory: inventory,
                classes: records(
                  catalog['classes'],
                ).where((row) => row['id'] == main?['classId']).toList(),
                background:
                    records(
                      catalog['backgrounds'],
                    ).where((row) => row['id'] == backgroundId).firstOrNull ??
                    {},
                catalogue: records(data.data),
                categories: records(catalog['equipment_categories']),
                onChange: (items, inventory) => setState(() {
                  draft['nativeEquipmentChoices'] = items;
                  draft['inventory'] = inventory;
                  _remember();
                }),
              )
            else
              NativeList(
                key: const ValueKey('equipment'),
                title: l('装备', 'Equipment'),
                items: records(data.data),
                itemBuilder: name,
                selectedOnly: (row) =>
                    inventory.any((item) => item['equipmentId'] == row['id']),
                detail: (row) => ruleDetail(
                  row,
                  footer: Wrap(
                    spacing: 7,
                    children: [
                      actionButton(
                        l('添加装备', 'Add equipment'),
                        () => change('inventory', [
                          ...inventory,
                          {
                            'equipmentId': row['id'],
                            'quantity': 1,
                            'isEquipped': false,
                          },
                        ], update: false),
                        primary: true,
                      ),
                      if (inventory.any(
                        (item) => item['equipmentId'] == row['id'],
                      ))
                        actionButton(
                          l('移除', 'Remove'),
                          () => change(
                            'inventory',
                            inventory
                                .where(
                                  (item) => item['equipmentId'] != row['id'],
                                )
                                .toList(),
                            update: false,
                          ),
                        ),
                    ],
                  ),
                ),
              ),
          ],
        );
      },
    );
  }

  Widget _review() => V4Panel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        heading(l('确认角色', 'Review character'), subtitle: 'Lv.$level'),
        const SizedBox(height: 14),
        TextFormField(
          initialValue: '${draft['characterName']}',
          maxLength: 100,
          decoration: InputDecoration(labelText: l('角色姓名', 'Character name')),
          onChanged: (value) => change('characterName', value, update: false),
        ),
        TextFormField(
          initialValue: '${draft['playerName']}',
          maxLength: 100,
          decoration: InputDecoration(labelText: l('玩家姓名', 'Player name')),
          onChanged: (value) => change('playerName', value, update: false),
        ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 7,
          runSpacing: 7,
          children: [
            Tag('${records(draft['classes']).length} ${l('个职业', 'classes')}'),
            Tag(
              '${jsonList(draft['selectedSpells']).length} ${l('个选择法术', 'selected spells')}',
            ),
            Tag(
              '${records(draft['inventory']).length} ${l('项装备', 'equipment entries')}',
            ),
          ],
        ),
      ],
    ),
  );

  void _toggle(String field, String id, bool checked) {
    final values = jsonList(draft[field]);
    change(field, [...values.where((item) => item != id), if (checked) id]);
  }
}
