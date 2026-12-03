import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_ability_scores.dart';
import 'native_background_selection.dart';
import 'native_class_selection.dart';
import 'native_features.dart' show NativeRuleBlocks;
import 'native_proficiencies.dart';
import 'native_race_overview.dart';
import 'native_ui.dart';
import 'native_wizard_review.dart';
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
    this.mobile = false,
  });
  final RulesClient engine;
  final ValueChanged<Json> onSaved;
  final VoidCallback onCancel;
  final Json? character;
  final bool advancing;
  final int? initialStep;
  final bool mobile;
  @override
  NativeWizardState createState() => NativeWizardState();
}

class NativeWizardState extends State<NativeWizard> {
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
  Json draft = {}, catalog = {}, openingDraft = {};
  Future<dynamic>? choices;
  int optionsRequest = 0;
  int? buildRevision;
  int get firstStep => (widget.initialStep ?? (widget.advancing ? 2 : 0)).clamp(
    0,
    steps.length - 1,
  );
  late int step = firstStep;
  late int furthestStep = editing ? steps.length - 1 : firstStep;
  String? error;
  bool saving = false;
  bool _leaving = false;
  Timer? saveDraft;
  bool resumed = false;
  bool storedDraft = false;
  bool staleDraft = false;
  bool draftUnavailable = false;
  bool draftDirty = false;
  final selected = <String, String>{};
  final spellSearch = TextEditingController();
  final scroll = ScrollController();
  bool onlySelections = false;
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
    _writeDraft(notify: false);
    spellSearch.dispose();
    scroll.dispose();
    super.dispose();
  }

  void _remember() {
    draftDirty = true;
    saveDraft?.cancel();
    saveDraft = Timer(const Duration(milliseconds: 300), _writeDraft);
  }

  void _writeDraft({bool notify = true}) {
    if (!draftDirty) return;
    final file = draftFile;
    try {
      File('${file.path}.tmp').writeAsStringSync(
        jsonEncode({
          'buildRevision': buildRevision,
          'step': step,
          'furthestStep': furthestStep,
          'draft': draft,
        }),
        flush: true,
      );
      File('${file.path}.tmp').renameSync(file.path);
      draftDirty = false;
      if (notify &&
          mounted &&
          (!storedDraft || staleDraft || draftUnavailable)) {
        setState(() {
          storedDraft = true;
          staleDraft = false;
          draftUnavailable = false;
        });
      }
    } on FileSystemException {
      if (notify && mounted) setState(() => draftUnavailable = true);
    }
  }

  bool _discard() {
    saveDraft?.cancel();
    try {
      if (draftFile.existsSync()) draftFile.deleteSync();
      draftDirty = false;
      return true;
    } on FileSystemException {
      if (mounted) setState(() => draftUnavailable = true);
      return false;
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
        if (!editing && records(draft['classes']).isEmpty) {
          draft['equipmentMode'] = 'package';
        }
        openingDraft = jsonMap(jsonEncode(draft));
        catalog = jsonMap(response['catalogue']);
        buildRevision = response['buildRevision'] as int?;
        try {
          if (draftFile.existsSync()) {
            final saved = jsonMap(draftFile.readAsStringSync());
            if (jsonMap(saved['draft']).isNotEmpty) {
              staleDraft = saved['buildRevision'] != buildRevision;
              if (!staleDraft) {
                draft = jsonMap(saved['draft']);
                step = integer(saved['step']).clamp(0, steps.length - 1);
                furthestStep = integer(
                  saved['furthestStep'],
                  editing ? steps.length - 1 : step,
                ).clamp(step, steps.length - 1);
                resumed = true;
              }
            }
          }
        } catch (_) {
          draftUnavailable = true;
        }
        if (!editing && draft['equipmentMode'] == 'package') {
          draft['nativeEquipmentChoices'] ??= <String, dynamic>{};
        }
        choices = _getChoices();
      });
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    }
  }

  Future<dynamic> _getChoices() async {
    final serial = ++optionsRequest;
    final query = [
      if (id != null) 'id=$id',
      if (step == steps.length - 1) 'review=1',
    ].join('&');
    final response = await widget.engine.call(
      '/desktop/wizard/options${query.isEmpty ? '' : '?$query'}',
      method: 'POST',
      body: draft,
    );
    if (!mounted || serial != optionsRequest) return response;
    final rules = jsonMap(response);
    if (draft['nativeSeedRacialBonuses'] == true &&
        jsonMap(rules['race'])['id'] == draft['raceId']) {
      draft.remove('nativeSeedRacialBonuses');
      draft['customRacialBonuses'] = records(rules['defaultRacialBonuses']);
      _remember();
      return _getChoices();
    }
    final changes = {
      ...jsonMap(rules['proficiencyChanges']),
      ...jsonMap(rules['spellChoiceChanges']),
    };
    final normalizedSkills = rules['skillProficiencies'];
    final inactiveCompanions = jsonList(
      rules['inactiveCompanionChoices'],
    ).whereType<String>();
    if (changes.isNotEmpty ||
        inactiveCompanions.isNotEmpty ||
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
      for (final id in inactiveCompanions) {
        kept.remove(id);
      }
      draft['featureChoices'] = kept;
      if (normalizedSkills is List)
        draft['skillProficiencies'] = normalizedSkills;
      if (draftDirty || resumed || storedDraft) _remember();
    }
    final bonusIds = jsonList(rules['automaticSpellIds']).toSet();
    final chosen = jsonList(draft['selectedSpells']);
    if (chosen.any(bonusIds.contains)) {
      draft['selectedSpells'] = chosen
          .where((spell) => !bonusIds.contains(spell))
          .toList();
      if (draftDirty || resumed || storedDraft) _remember();
    }
    return response;
  }

  void refresh() {
    furthestStep = min(furthestStep, step);
    choices = _getChoices();
    _remember();
  }

  void change(String key, Object? value, {bool update = true}) => setState(() {
    final previousFeats =
        ['classes', 'levelChoices', 'featureChoices'].contains(key)
        ? _chosenFeatIds()
        : const <String>{};
    final before = key == 'classes' ? records(draft['classes']) : <Json>[];
    final after = key == 'classes' ? records(value) : <Json>[];
    final primaryChanged =
        !editing &&
        before.firstOrNull?['classId'] != after.firstOrNull?['classId'];
    draft[key] = value;
    if (before.isNotEmpty) {
      final nextLevels = {
        for (final row in after) row['classId']: integer(row['level']),
      };
      final reduced = {
        for (final row in before)
          if ((nextLevels[row['classId']] ?? 0) < integer(row['level']))
            row['classId']: nextLevels[row['classId']] ?? 0,
      };
      if (reduced.isNotEmpty) {
        bool retained(Json pick) {
          final cap = reduced[pick['classId']];
          return cap == null || (cap > 0 && integer(pick['level']) <= cap);
        }

        draft['levelChoices'] = records(
          draft['levelChoices'],
        ).where(retained).toList();
        draft['featureChoices'] = {
          for (final entry in jsonMap(draft['featureChoices']).entries)
            if (records(entry.value).every(retained)) entry.key: entry.value,
        };
      }
    }
    if (primaryChanged) {
      draft['nativeEquipmentChoices'] = <String, dynamic>{};
      final inventories = jsonMap(draft['nativeEquipmentInventories']);
      inventories.remove('package');
      draft['nativeEquipmentInventories'] = inventories;
      if (draft['equipmentMode'] == 'package') draft['inventory'] = <Json>[];
    }
    final removedFeats = previousFeats.isEmpty
        ? previousFeats
        : previousFeats.difference(_chosenFeatIds());
    if (removedFeats.isNotEmpty) {
      draft['featureChoices'] = {
        for (final entry in jsonMap(draft['featureChoices']).entries)
          if (!records(entry.value).any(
            (row) =>
                row['ownerType'] == 'feat' &&
                removedFeats.contains(row['ownerId']),
          ))
            entry.key: entry.value,
      };
    }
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

  void _scrollToTop() {
    if (scroll.hasClients && scroll.offset != 0) scroll.jumpTo(0);
  }

  void _goto(int next) {
    _scrollToTop();
    setState(() {
      final enteringReview = step != next && next == steps.length - 1;
      if (step != next) _resetSelectionFilter();
      step = next;
      if (enteringReview) choices = _getChoices();
      furthestStep = max(furthestStep, next);
      error = null;
      if (!editing || draftDirty || resumed || storedDraft) _remember();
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
      for (var target = 1; target < steps.length - 1; target++) {
        final issue = _stepIssue(options, target);
        if (issue != null) {
          _goto(target);
          setState(() => error = issue);
          return;
        }
      }
      final payload = await widget.engine.call(
        '/desktop/wizard/payload',
        method: 'POST',
        body: {
          'draft': draft,
          if (id case final characterId?) 'id': characterId,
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

  String? _stepIssue(Json options, int target) {
    final issue = jsonMap(jsonMap(options['stepIssues'])['$target']);
    if (issue.isNotEmpty) return l('${issue['zh']}', '${issue['en']}');
    if (target == 5 && options['skillStepReady'] != true) {
      return l(
        '请完成职业技能、工具、重复熟练替代和专精选择。',
        'Finish choosing class skills, tools, proficiency replacements, and expertise.',
      );
    }
    return null;
  }

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: choices,
    builder: (context, snapshot) {
      final title = widget.advancing
          ? l('升级角色', 'Level up character')
          : editing
          ? l('编辑角色', 'Edit character')
          : l('创建角色', 'Create character');
      final options = jsonMap(snapshot.data);
      final ready =
          snapshot.connectionState == ConnectionState.done && snapshot.hasData;
      final String? issue;
      if (step == 0 || step == steps.length - 1) {
        issue = null;
      } else if (snapshot.hasError) {
        issue = l('规则加载失败，请重试。', 'Could not load the rules. Try again.');
      } else if (!ready) {
        issue = l('正在检查本步骤的必选项…', 'Checking required selections…');
      } else {
        issue = _stepIssue(options, step);
      }
      final canProceed = !saving && (step == 0 || ready) && issue == null;
      final Widget content;
      if (draft.isEmpty && error != null) {
        content = actionButton(l('重新加载', 'Reload'), _load);
      } else if (snapshot.hasError) {
        content = V4Panel(
          child: Column(
            children: [
              note(
                l(
                  '规则内容加载失败：${snapshot.error}',
                  'Unable to load rules: ${snapshot.error}',
                ),
                color: danger,
              ),
              actionButton(
                l('重新加载', 'Reload'),
                () => setState(() => choices = _getChoices()),
              ),
            ],
          ),
        );
      } else if (step == 0 && draft.isNotEmpty) {
        content = _sources();
      } else if (!snapshot.hasData) {
        content = const LinearProgressIndicator();
      } else if (step == 5) {
        content = _skills(options, busy: saving || !ready);
      } else {
        content = _step(options, busy: !ready || saving);
      }
      final body = Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
          if (error != null) V4Panel(child: note(error!, color: danger)),
          content,
          if (!widget.mobile && draft.isNotEmpty && step == steps.length - 1)
            _navigation(canProceed, issue),
          if (widget.mobile && issue != null && draft.isNotEmpty)
            Semantics(liveRegion: true, child: note(issue, color: brass)),
        ],
      );
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: LayoutBuilder(
              builder: (context, constraints) => Scrollbar(
                controller: scroll,
                child: CustomScrollView(
                  key: const ValueKey('wizard-scroll'),
                  controller: scroll,
                  slivers: [
                    SliverToBoxAdapter(
                      child: _wizardInset(
                        widget.mobile && constraints.maxWidth < 840
                            ? _mobileWizardHeader(title, canProceed)
                            : _wizardHeader(title),
                        top: 17,
                        bottom: 12,
                      ),
                    ),
                    if (constraints.maxWidth >= (widget.mobile ? 840 : 1024))
                      PinnedHeaderSliver(
                        child: _wizardInset(_stepTabs(canProceed)),
                      )
                    else if (!widget.mobile)
                      SliverToBoxAdapter(
                        child: _wizardInset(_stepPicker(canProceed)),
                      ),
                    SliverToBoxAdapter(
                      child: _wizardInset(body, top: 12, bottom: 18),
                    ),
                  ],
                ),
              ),
            ),
          ),
          if (draft.isNotEmpty && (widget.mobile || step < steps.length - 1))
            Padding(
              key: const ValueKey('wizard-pinned-navigation'),
              padding: const EdgeInsets.fromLTRB(22, 0, 22, 12),
              child: _workbenchWidth(
                _navigation(canProceed, widget.mobile ? null : issue),
              ),
            ),
        ],
      );
    },
  );

  Widget _workbenchWidth(Widget child) => Center(
    heightFactor: 1,
    child: ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 1370),
      child: child,
    ),
  );

  Widget _wizardInset(Widget child, {double top = 0, double bottom = 0}) =>
      Padding(
        padding: EdgeInsets.fromLTRB(22, top, 22, bottom),
        child: _workbenchWidth(child),
      );

  bool _canOpenStep(int index, bool canProceed) =>
      draft.isNotEmpty &&
      !saving &&
      index <= furthestStep &&
      (index <= step || canProceed);

  String _stepName(int index) => l(steps[index].$1, steps[index].$2);

  Widget _mobileWizardHeader(String title, bool canProceed) => V4Panel(
    padding: const EdgeInsets.fromLTRB(8, 8, 12, 12),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            IconButton(
              tooltip: editing
                  ? l('返回角色卡', 'Back to character')
                  : l('返回', 'Back'),
              onPressed: saving ? null : leave,
              icon: const Icon(Icons.arrow_back),
            ),
            Expanded(
              child: Semantics(
                header: true,
                child: Text(title, style: v4HeadingStyle(18), maxLines: 2),
              ),
            ),
          ],
        ),
        OutlinedButton.icon(
          icon: const Icon(Icons.list_alt_outlined),
          onPressed: draft.isEmpty ? null : () => _showMobileSteps(canProceed),
          label: Text('${step + 1}/${steps.length} · ${_stepName(step)}'),
        ),
        const SizedBox(height: 8),
        LinearProgressIndicator(value: (step + 1) / steps.length),
        if (resumed || storedDraft || draftUnavailable || staleDraft)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: _draftStatus(),
          ),
      ],
    ),
  );

  Future<void> _showMobileSteps(bool canProceed) async {
    final index = await showModalBottomSheet<int>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheet) => FractionallySizedBox(
        heightFactor: .8,
        child: ListView(
          padding: const EdgeInsets.only(bottom: 12),
          children: [
            for (var i = 0; i < steps.length; i++)
              ListTile(
                selected: i == step,
                enabled: _canOpenStep(i, canProceed),
                leading: Icon(
                  i < step
                      ? Icons.check_circle_outline
                      : i == step
                      ? Icons.radio_button_checked
                      : Icons.radio_button_unchecked,
                ),
                title: Text('${i + 1} · ${_stepName(i)}'),
                onTap: () => Navigator.of(sheet).pop(i),
              ),
          ],
        ),
      ),
    );
    if (mounted && index != null && index != step) _goto(index);
  }

  Widget _stepPicker(bool canProceed) => V4Panel(
    key: const ValueKey('wizard-step-picker'),
    padding: const EdgeInsets.all(12),
    child: selector(
      l('跳转到已解锁步骤', 'Jump to an unlocked step'),
      step,
      {for (var i = 0; i < steps.length; i++) i: '${i + 1} · ${_stepName(i)}'},
      (value) {
        if (value != null) _goto(value);
      },
      disabled: {
        for (var i = 0; i < steps.length; i++)
          if (!_canOpenStep(i, canProceed)) i,
      },
    ),
  );

  Widget _stepTabs(bool canProceed) => Container(
    key: const ValueKey('wizard-step-tabs'),
    decoration: BoxDecoration(
      color: context.v4Color(recess),
      border: Border.all(color: context.v4Color(frame)),
    ),
    child: SizedBox(
      height: 40 + MediaQuery.textScalerOf(context).scale(25),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (var i = 0; i < steps.length; i++)
            Expanded(child: _stepTab(i, canProceed)),
        ],
      ),
    ),
  );

  Widget _stepTab(int index, bool canProceed) {
    final current = index == step;
    final complete = index < step;
    final enabled = _canOpenStep(index, canProceed);
    final border = context.v4Color(frame);
    final highlight = context.v4Color(gold);
    final label = _stepName(index);
    return Material(
      color: context.v4Color(current ? selection : panel),
      shape: Border(
        right: index == steps.length - 1
            ? BorderSide.none
            : BorderSide(color: border),
        bottom: BorderSide(
          color: current ? highlight : Colors.transparent,
          width: 2,
        ),
      ),
      child: Semantics(
        selected: current,
        label: '${index + 1} · $label',
        child: Tooltip(
          message: enabled
              ? label
              : l('请先完成当前步骤', 'Finish the current step first'),
          excludeFromSemantics: true,
          child: TextButton(
            key: ValueKey('wizard-step-$index'),
            onPressed: enabled ? () => _goto(index) : null,
            style: TextButton.styleFrom(
              foregroundColor: context.v4Color(
                current || complete ? gold : ink,
              ),
              disabledForegroundColor: context.v4Color(muted),
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 3),
              shape: const RoundedRectangleBorder(),
              minimumSize: Size.zero,
            ),
            child: ExcludeSemantics(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                spacing: 4,
                children: [
                  Container(
                    width: 24,
                    height: 24,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: current ? highlight : context.v4Color(recess),
                      border: Border.all(color: complete ? highlight : border),
                    ),
                    child: complete
                        ? const V4Icon(Icons.check, color: gold, size: 14)
                        : Text(
                            '${index + 1}',
                            textScaler: TextScaler.noScaling,
                            style: v4NumericStyle(12).copyWith(
                              color: current ? context.v4Color(recess) : null,
                            ),
                          ),
                  ),
                  Flexible(
                    child: Text(
                      label,
                      textAlign: TextAlign.center,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _navigation(bool canProceed, String? issue) => V4Panel(
    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
    child: Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 10,
      runSpacing: 8,
      children: [
        OutlinedButton.icon(
          onPressed: step > 0 && !saving ? () => _goto(step - 1) : null,
          icon: const Icon(Icons.chevron_left, size: 17),
          label: Text(l('上一步', 'Previous')),
        ),
        if (!editing && step == steps.length - 1)
          OutlinedButton(
            onPressed: saving ? null : () => _discardDraft(restart: true),
            style: OutlinedButton.styleFrom(
              foregroundColor: context.v4Color(danger),
            ),
            child: Text(l('重新开始', 'Start over')),
          ),
        if (issue != null)
          Semantics(liveRegion: true, child: note(issue, color: brass)),
        if (step < steps.length - 1)
          FilledButton.icon(
            onPressed: canProceed ? () => _goto(step + 1) : null,
            iconAlignment: IconAlignment.end,
            icon: const Icon(Icons.chevron_right, size: 17),
            label: Text(l('下一步', 'Next')),
          )
        else
          actionButton(
            saving ? l('正在保存', 'Saving') : l('保存角色', 'Save character'),
            !canProceed || '${draft['characterName'] ?? ''}'.trim().isEmpty
                ? null
                : save,
            primary: true,
          ),
      ],
    ),
  );

  Widget _wizardHeader(String title) => V4Panel(
    padding: const EdgeInsets.fromLTRB(17, 14, 17, 12),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 12,
          runSpacing: 8,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Semantics(
                      header: true,
                      child: Text(title, style: v4HeadingStyle(24)),
                    ),
                    Tag(
                      '${step + 1} / ${steps.length}',
                      color: brass,
                      numeric: true,
                    ),
                  ],
                ),
                note(
                  l(
                    '当前步骤 · ${steps[step].$1}',
                    'Current step · ${steps[step].$2}',
                  ),
                ),
              ],
            ),
            Wrap(
              spacing: 8,
              runSpacing: 5,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                if (resumed || storedDraft || draftUnavailable || staleDraft)
                  _draftStatus(),
                actionButton(
                  editing ? l('返回角色卡', 'Back to character') : l('返回', 'Back'),
                  saving ? null : leave,
                ),
              ],
            ),
          ],
        ),
        const SizedBox(height: 11),
        _buildRibbon(),
        const SizedBox(height: 11),
        LinearProgressIndicator(
          value: (step + 1) / steps.length,
          minHeight: 5,
          borderRadius: BorderRadius.circular(4),
          color: context.v4Color(brass),
          backgroundColor: context.v4Color(hairline),
        ),
      ],
    ),
  );

  Widget _buildRibbon() {
    final characterName = '${draft['characterName'] ?? ''}'.trim();
    final classes = records(draft['classes']);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: context.v4Color(recess),
        border: Border.all(color: context.v4Color(hairline)),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 6),
        child: Wrap(
          spacing: 7,
          runSpacing: 4,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            const V4Icon(Icons.auto_awesome_outlined, color: brass, size: 13),
            V4Text(
              l('构筑摘要', 'Build summary'),
              color: brass,
              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
            ),
            const V4Icon(Icons.layers_outlined, color: muted, size: 13),
            note(
              characterName.isEmpty
                  ? l('未命名冒险者', 'Unnamed adventurer')
                  : characterName,
            ),
            if (draft['raceId'] is String && '${draft['raceId']}'.isNotEmpty)
              Tag(_catalogName('races', draft['raceId'])),
            if (classes.isNotEmpty)
              Tag(
                "${classes.map((row) => "${_catalogName('classes', row['classId'])} ${row['level']}").join(' / ')} (Lv.$level)",
                color: brass,
              ),
            if (draft['backgroundId'] is String &&
                '${draft['backgroundId']}'.isNotEmpty)
              Tag(
                draft['backgroundId'] == 'custom'
                    ? l('自设背景', 'Custom background')
                    : _catalogName('backgrounds', draft['backgroundId']),
              ),
          ],
        ),
      ),
    );
  }

  Widget _draftStatus() => Wrap(
    spacing: 6,
    crossAxisAlignment: WrapCrossAlignment.center,
    children: [
      note(
        draftUnavailable
            ? l('本机草稿读写失败。', 'Unable to access the local draft.')
            : staleDraft
            ? l(
                '草稿基于旧版本角色。',
                'This draft is from an older version of the character.',
              )
            : resumed
            ? l('已恢复本机草稿。', 'Local draft restored.')
            : l('草稿已保存到本机。', 'Draft saved locally.'),
        color: draftUnavailable || staleDraft ? brass : muted,
      ),
      if (resumed || storedDraft || staleDraft)
        actionButton(l('丢弃草稿', 'Discard draft'), saving ? null : _discardDraft),
    ],
  );

  Future<void> _discardDraft({bool restart = false}) async {
    if (!await confirm(
          context,
          restart ? l('重新开始', 'Start over') : l('丢弃草稿', 'Discard draft'),
          editing
              ? l('恢复到最近一次保存的角色。', 'Restore the most recently saved character.')
              : l(
                  '清除这份创建草稿并重新选择规则。',
                  'Clear this creation draft and choose your rules again.',
                ),
          action: restart ? l('重新开始', 'Start over') : l('丢弃', 'Discard'),
        ) ||
        !mounted)
      return;
    if (!_discard()) return;
    _scrollToTop();
    setState(() {
      optionsRequest++;
      resumed = false;
      storedDraft = false;
      staleDraft = false;
      draftUnavailable = false;
      _resetSelectionFilter();
      step = restart ? 0 : firstStep;
      furthestStep = editing ? steps.length - 1 : step;
      draft = {};
    });
    _load();
  }

  Future<void> leave({VoidCallback? destination}) async {
    if (saving || _leaving) return;
    _leaving = true;
    try {
      if (draft.isNotEmpty) _writeDraft();
      if (!mounted) return;
      if (draftUnavailable &&
          draftDirty &&
          !await confirm(
            context,
            l('无法保存草稿', 'Could not save draft'),
            l('现在离开会丢失未保存的修改。', 'Leaving now will lose unsaved changes.'),
            action: l('离开', 'Leave'),
          ))
        return;
      if (mounted) (destination ?? widget.onCancel)();
    } finally {
      _leaving = false;
    }
  }

  Widget _step(Json options, {required bool busy}) => switch (step) {
    0 => _sources(),
    1 => _race(options, busy: busy),
    2 => _classes(options),
    3 => _background(options),
    4 => _abilities(options),
    5 => _skills(options),
    6 => _features(options),
    7 => _feats(options, busy: busy),
    8 => _spells(options, busy: busy),
    9 => _equipment(),
    _ => NativeWizardReview(
      draft: draft,
      options: options,
      catalogue: catalog,
      level: level,
      featIds: _chosenFeatIds(),
      problems: [
        for (var target = 1; target < steps.length - 1; target++)
          if (_stepIssue(options, target) case final message?)
            (
              step: target,
              label: l(steps[target].$1, steps[target].$2),
              message: message,
            ),
      ],
      loading: busy,
      onCharacterNameChanged: (value) =>
          change('characterName', value, update: false),
      onPlayerNameChanged: (value) =>
          change('playerName', value, update: false),
      onOpenStep: _goto,
      onRetry: () => setState(() => choices = _getChoices()),
    ),
  };

  Widget _sources() {
    final available = records(catalog['sources']);
    final enabled = jsonList(draft['enabledExpansionSources']).toSet();
    final all = available.map((row) => row['id']).whereType<String>().toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 8,
            children: [
              heading(
                l('规则设定', 'Rule sources'),
                subtitle: l(
                  '玩家手册 2014 始终启用。后续步骤只显示已启用的扩展内容。',
                  'The 2014 Player’s Handbook is always enabled. Later steps show content from the enabled expansions.',
                ),
              ),
              Tag(
                l(
                  '已启用 ${enabled.length} / ${all.length} 本扩展',
                  '${enabled.length} / ${all.length} expansions enabled',
                ),
              ),
            ],
          ),
        ),
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 7,
            children: [
              PanelTitle(
                Icons.lock_outline,
                l('玩家手册 2014', 'Player’s Handbook 2014'),
              ),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  const Tag('PHB'),
                  Tag(l('固定启用', 'Always enabled'), color: success),
                ],
              ),
              note(
                l(
                  '十二个基础职业、核心种族、背景、专长与法术规则',
                  'Twelve core classes, core races, backgrounds, feats and spells',
                ),
              ),
            ],
          ),
        ),
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 10,
            children: [
              Wrap(
                spacing: 10,
                runSpacing: 7,
                crossAxisAlignment: WrapCrossAlignment.center,
                alignment: WrapAlignment.spaceBetween,
                children: [
                  PanelTitle(
                    Icons.menu_book_outlined,
                    l('可选扩展模组', 'Optional expansions'),
                  ),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      if (!editing)
                        actionButton(
                          l('仅核心规则', 'Core rules only'),
                          enabled.isEmpty ? null : () => _applySources([]),
                        ),
                      actionButton(
                        l('全部启用', 'Enable all'),
                        all.every(enabled.contains)
                            ? null
                            : () => _applySources(all),
                      ),
                    ],
                  ),
                ],
              ),
              if (editing)
                note(
                  l(
                    '已启用的规则来源随角色保留。可以添加扩展。',
                    'Keep the rules already enabled for this character. You can add expansions.',
                  ),
                ),
              LayoutBuilder(
                builder: (context, size) => Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final source in available)
                      SizedBox(
                        width: size.maxWidth >= 690
                            ? (size.maxWidth - 8) / 2
                            : size.maxWidth,
                        child: CheckboxListTile(
                          key: ValueKey('wizard-source-${source['id']}'),
                          value: enabled.contains(source['id']),
                          selected: enabled.contains(source['id']),
                          controlAffinity: ListTileControlAffinity.leading,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(7),
                            side: BorderSide(
                              color: context.v4Color(
                                enabled.contains(source['id']) ? brass : frame,
                              ),
                            ),
                          ),
                          selectedTileColor: context
                              .v4Color(gold)
                              .withValues(alpha: .08),
                          title: Text(name(source)),
                          subtitle: note(
                            '${source['shortName']} · ${source['year']} · ${l('${source['summary']}', '${source['summaryEn']}')}',
                          ),
                          onChanged: editing && enabled.contains(source['id'])
                              ? null
                              : (checked) => _applySources([
                                  for (final id in all)
                                    if (id == source['id']
                                        ? checked == true
                                        : enabled.contains(id))
                                      id,
                                ]),
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Future<void> _applySources(List<String> next) async {
    final removing = jsonList(
      draft['enabledExpansionSources'],
    ).any((id) => !next.contains(id));
    if (removing && editing) return;
    final hasSelections =
        [
          'raceId',
          'backgroundId',
          'characterName',
          'playerName',
        ].any((key) => '${draft[key] ?? ''}'.isNotEmpty) ||
        [
          'classes',
          'selectedSpells',
          'levelChoices',
          'inventory',
        ].any((key) => jsonList(draft[key]).isNotEmpty) ||
        jsonMap(draft['featureChoices']).isNotEmpty ||
        jsonMap(
          draft['nativeEquipmentInventories'],
        ).values.any((rows) => jsonList(rows).isNotEmpty);
    if (!removing || !hasSelections) {
      change('enabledExpansionSources', next);
      return;
    }
    if (!await confirm(
          context,
          l('修改规则来源', 'Change rule sources'),
          l(
            '关闭扩展会清空已填写的建卡内容，以免草稿继续引用已停用的规则。是否继续？',
            'Disabling expansions clears the character draft because it may use rules from those sources. Continue?',
          ),
        ) ||
        !mounted)
      return;
    setState(() {
      draft = {
        ...jsonMap(jsonEncode(openingDraft)),
        'enabledExpansionSources': next,
        'nativeEquipmentChoices': <String, dynamic>{},
      };
      step = 0;
      resumed = false;
      _resetSelectionFilter();
      refresh();
    });
  }

  Widget _race(Json options, {required bool busy}) {
    final races = records(catalog['races']).where(enabled).toList();
    final raceId = draft['raceId'] as String? ?? '';
    final subraceId = draft['subraceId'] as String? ?? '';
    final base = races.where((row) => row['id'] == raceId).firstOrNull;
    final loaded = jsonMap(options['race']);
    final race = loaded['id'] == raceId && base != null ? loaded : base ?? {};
    final variants = records(race['subraces']).where(enabled).toList();
    final subrace = variants.where((row) => row['id'] == subraceId).firstOrNull;
    final groups = <String, List<Json>>{};
    for (final row in races) {
      (groups['${row['source'] ?? ''}'] ??= []).add(row);
    }
    final sources = groups.keys.toList()
      ..sort((a, b) {
        if (a == b) return 0;
        if (a == 'phb2014') return -1;
        if (b == 'phb2014') return 1;
        return _ruleSourceName(a).compareTo(_ruleSourceName(b));
      });
    final menu = [
      for (final source in sources) ...[
        (id: null, title: _ruleSourceName(source), subtitle: null),
        for (final row in groups[source]!)
          (
            id: row['id'] as String,
            title: name(row),
            subtitle: context.language.isEnglish
                ? null
                : row['name_en'] as String?,
          ),
      ],
    ];
    final overview = jsonMap(options['raceOverview']);
    final hasCurrentRules =
        loaded['id'] == raceId && overview['subraceId'] == subraceId;
    final ancestryChoices = hasCurrentRules ? _groups(options, 1) : <Json>[];
    final requiresSubrace = options['raceNeedsSubrace'] == true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 12,
            children: [
              heading(
                l('选择种族', 'Choose a race'),
                subtitle: l(
                  '按规则来源浏览种族。选择后查看属性加值、语言和特性。',
                  'Browse races by rule source. Choose a race to see its bonuses, languages and traits.',
                ),
              ),
              LayoutBuilder(
                builder: (context, size) {
                  final racePicker = DropdownButtonFormField<String>(
                    key: ValueKey(('wizard-race', raceId)),
                    initialValue: base == null ? null : raceId,
                    isExpanded: true,
                    menuMaxHeight: 410,
                    decoration: InputDecoration(labelText: l('种族', 'Race')),
                    hint: Text(
                      l(
                        '选择种族（${races.length} 项）',
                        'Choose a race (${races.length} options)',
                      ),
                    ),
                    selectedItemBuilder: (context) => [
                      for (final entry in menu)
                        Align(
                          alignment: Alignment.centerLeft,
                          child: Text(
                            entry.title,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                    ],
                    items: [
                      for (final entry in menu)
                        DropdownMenuItem(
                          value: entry.id,
                          enabled: entry.id != null,
                          child: entry.id == null
                              ? V4Text(entry.title, color: brass)
                              : Text(
                                  [
                                    entry.title,
                                    if (entry.subtitle != null &&
                                        entry.subtitle != entry.title)
                                      entry.subtitle,
                                  ].join(' · '),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                        ),
                    ],
                    onChanged: races.isEmpty || saving
                        ? null
                        : (id) {
                            if (id != null) _selectRace(id, '');
                          },
                  );
                  final variantPicker = selector<String>(
                    l('子种族 / 变体', 'Subrace / variant'),
                    subrace?['id'] as String? ?? (requiresSubrace ? null : ''),
                    {
                      if (!requiresSubrace && variants.isNotEmpty)
                        '': l('基础种族（不使用变体）', 'Base race (no variant)'),
                      for (final row in variants)
                        row['id'] as String:
                            '${name(row)} · ${_ruleSourceName(row['source'])}',
                    },
                    variants.isEmpty || busy
                        ? null
                        : (id) => _selectRace(raceId, id ?? ''),
                  );
                  return size.maxWidth < 620
                      ? Column(
                          spacing: 9,
                          children: [racePicker, variantPicker],
                        )
                      : Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          spacing: 9,
                          children: [
                            Expanded(child: racePicker),
                            Expanded(child: variantPicker),
                          ],
                        );
                },
              ),
              if (races.isEmpty)
                note(
                  l(
                    '当前规则来源没有可选种族，请检查规则设置。',
                    'No races are available from the enabled rule sources.',
                  ),
                ),
            ],
          ),
        ),
        if (race.isEmpty)
          V4Panel(
            child: heading(
              l('尚未选择种族', 'No race selected'),
              subtitle: l(
                '选择后将在这里显示属性、语言与种族特性。',
                'Choose a race to see its abilities, languages and traits here.',
              ),
            ),
          )
        else
          NativeRaceOverview(
            race: race,
            subrace: subrace ?? {},
            source: _ruleSourceName(subrace?['source'] ?? race['source']),
            bonuses: hasCurrentRules ? records(overview['fixedBonuses']) : null,
            languageNames: {
              for (final row in records(catalog['languages'])) row['id']: row,
            },
            traitNames: {
              for (final row in records(catalog['raceTraits'])) row['id']: row,
            },
          ),
        if (race.isNotEmpty && busy) const LinearProgressIndicator(),
        if (ancestryChoices.isNotEmpty)
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 8,
              children: [
                PanelTitle(Icons.tune, l('种族规则选择', 'Racial choices')),
                for (final group in ancestryChoices) _choiceGroup(group),
              ],
            ),
          ),
      ],
    );
  }

  void _selectRace(String race, String subrace) {
    final raceChanged = draft['raceId'] != race;
    if (!raceChanged && draft['subraceId'] == subrace) return;
    final staleOwners = {'subrace', 'race_trait', if (raceChanged) 'race'};
    setState(() {
      draft['raceId'] = race;
      draft['subraceId'] = subrace;
      final origin = records(
        catalog['races'],
      ).where((row) => row['id'] == race).firstOrNull;
      final fromSource = origin?['is_customizable'] == 1;
      draft['racialBonusMode'] = fromSource ? 'tasha' : 'default';
      draft['customRacialBonuses'] = [];
      draft.remove('nativeSeedRacialBonuses');
      if (fromSource) draft['nativeSeedRacialBonuses'] = true;
      draft['featureChoices'] = {
        for (final entry in jsonMap(draft['featureChoices']).entries)
          if (!staleOwners.contains(
            records(entry.value).firstOrNull?['ownerType'],
          ))
            entry.key: entry.value,
      };
      refresh();
    });
  }

  Widget _classes(Json options) {
    final available = records(catalog['classes']).where(enabled).toList();
    final current = records(draft['classes']);
    final byId = {for (final row in available) row['id']: row};
    final sections = {
      for (final row in records(options['sections'])) row['classId']: row,
    };
    final skills = {
      for (final row in records(catalog['skills'])) row['id']: row,
    };

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        V4Panel(
          child: heading(
            l('选择职业', 'Choose class'),
            subtitle: l(
              '可以选择多个职业并分别设定等级。',
              'Choose one or more classes and set each class level.',
            ),
            trailing: Tag(l('总等级 $level / 20', 'Total level $level / 20')),
          ),
        ),
        if (available.isEmpty)
          V4Panel(
            child: note(
              l(
                '当前规则来源没有可选职业，请检查规则设置。',
                'No classes are available from the enabled rule sources.',
              ),
            ),
          ),
        LayoutBuilder(
          builder: (context, size) {
            final columns = size.maxWidth >= 990
                ? 3
                : (size.maxWidth >= 610 ? 2 : 1);
            final width = (size.maxWidth - (columns - 1) * 8) / columns;
            return Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final cls in available)
                  Builder(
                    builder: (context) {
                      final id = cls['id'];
                      final index = current.indexWhere(
                        (row) => row['classId'] == id,
                      );
                      final picked = index >= 0 ? current[index] : null;
                      final currentLevel = picked == null
                          ? null
                          : integer(picked['level'], 1);
                      final section = sections[id];
                      final source = cls['source'];
                      return SizedBox(
                        width: width,
                        child: NativeClassCard(
                          key: ValueKey('wizard-class-$id'),
                          rule: cls,
                          spellcasting: section?['level'] == currentLevel
                              ? jsonMap(section?['spellcasting'])
                              : {},
                          level: currentLevel,
                          maxLevel: 20 - level + (currentLevel ?? 0),
                          skillNames: skills,
                          source: source == null || source == 'phb2014'
                              ? null
                              : _ruleSourceName(source),
                          onToggle: picked == null && level >= 20
                              ? null
                              : () {
                                  change('classes', [
                                    for (final (i, row) in current.indexed)
                                      if (i != index) row,
                                    if (picked == null)
                                      {'classId': id, 'level': 1},
                                  ]);
                                },
                          onLevel: (value) {
                            if (value == null || picked == null) return;
                            final next = {...picked, 'level': value};
                            if (picked['subclassId'] != null &&
                                records(section?['subclasses']).any(
                                  (row) =>
                                      row['id'] == picked['subclassId'] &&
                                      integer(row['unlock_level']) > value,
                                ))
                              next.remove('subclassId');
                            final updated = [...current];
                            updated[index] = next;
                            change('classes', updated);
                          },
                        ),
                      );
                    },
                  ),
              ],
            );
          },
        ),
        if (current.isNotEmpty) ...[
          V4Panel(
            child: Wrap(
              spacing: 7,
              runSpacing: 6,
              children: [
                Tag(
                  l(
                    '已选职业 ${current.length}',
                    'Selected classes ${current.length}',
                  ),
                ),
                Tag(l('总等级 $level', 'Total level $level')),
              ],
            ),
          ),
          NativeHitPointEditor(
            classes: current,
            rules: byId,
            onUpdate: (index, row) {
              final updated = [...current];
              updated[index] = row;
              change('classes', updated);
            },
          ),
        ],
      ],
    );
  }

  Widget _background(Json options) {
    final backgrounds = records(catalog['backgrounds']).where(enabled).toList();
    final id = draft['backgroundId'];
    final selected = backgrounds.where((row) => row['id'] == id).firstOrNull;
    final groups = jsonMap(options['background'])['id'] == id
        ? _groups(options, 3)
        : <Json>[];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        V4Panel(
          child: heading(
            l('选择背景', 'Choose a background'),
            subtitle: l(
              '背景决定了角色在冒险之前的经历和身份。',
              'Your background describes your life before adventuring.',
            ),
          ),
        ),
        NativeBackgroundCards(
          backgrounds: backgrounds,
          skills: records(catalog['skills']),
          selectedId: id,
          onSelect: _selectBackground,
        ),
        if (id == 'custom')
          NativeCustomBackground(
            value: jsonMap(draft['customBackground']),
            backgrounds: backgrounds,
            skills: records(catalog['skills']),
            tools: records(catalog['tools']),
            languages: records(catalog['backgroundLanguages']),
            onChange: (value) => change('customBackground', value),
          ),
        if (selected != null) NativeSelectedBackground(rule: selected),
        if (groups.isNotEmpty) ...[
          V4Panel(
            child: PanelTitle(Icons.tune, l('背景规则选择', 'Background choices')),
          ),
          for (final group in groups) _choiceGroup(group),
        ],
      ],
    );
  }

  void _selectBackground(String id) {
    if (draft['backgroundId'] == id) return;
    setState(() {
      draft['backgroundId'] = id;
      draft['featureChoices'] = {
        for (final entry in jsonMap(draft['featureChoices']).entries)
          if (records(entry.value).firstOrNull?['ownerType'] != 'background')
            entry.key: entry.value,
      };
      if (id == 'custom') {
        draft['customBackground'] ??= {
          'name': '',
          'skillProficiencies': <String>[],
          'toolProficiencies': <String>[],
          'languages': <String>[],
          'featureBackgroundId': '',
          'equipmentBackgroundId': '',
        };
      }
      refresh();
    });
  }

  Widget _abilities(Json options) {
    final scores = jsonMap(draft['baseAbilityScores']);
    final race = jsonMap(options['race']);
    final dice = draft['nativeAbilityDice'] == null
        ? null
        : jsonMap(draft['nativeAbilityDice']);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        NativeAbilityScores(
          mode: draft['abilityMode'] as String? ?? 'pointbuy',
          scores: scores,
          dice: dice,
          onMode: (mode) {
            if (draft['abilityMode'] == mode) return;
            setState(() {
              draft['abilityMode'] = mode;
              if (mode == 'dice') {
                final restored =
                    dice ??
                    {
                      'sets': [],
                      'selected': -1,
                      'assignments': <String, int>{},
                    };
                draft['nativeAbilityDice'] = restored;
                draft['baseAbilityScores'] = diceAbilityScores(restored);
              }
              refresh();
            });
          },
          onScores: (value) => change('baseAbilityScores', value),
          onDice: (value) => setState(() {
            draft['nativeAbilityDice'] = value;
            draft['baseAbilityScores'] = diceAbilityScores(value);
            refresh();
          }),
        ),
        if (race.isNotEmpty)
          NativeRacialBonuses(
            race: race,
            mode: draft['racialBonusMode'] as String? ?? 'default',
            scores: scores,
            scoresAreFinal: draft['abilityScoresAreFinal'] == true,
            canCustomize: jsonList(
              draft['enabledExpansionSources'],
            ).contains('tcoe2020'),
            amounts: jsonList(
              options['racialAmounts'],
            ).whereType<int>().toList(),
            defaults: records(options['defaultRacialBonuses']),
            custom: records(draft['customRacialBonuses']),
            onMode: (mode, value) => setState(() {
              draft['racialBonusMode'] = mode;
              draft['customRacialBonuses'] = value;
              refresh();
            }),
            onCustom: (value) => change('customRacialBonuses', value),
          ),
      ],
    );
  }

  Widget _skills(Json options, {bool busy = false}) =>
      NativeWizardProficiencies(
        options: options,
        catalog: catalog,
        choices: jsonMap(draft['featureChoices']),
        busy: busy,
        onChange: (next) => change('featureChoices', next),
      );

  void _resetSelectionFilter() {
    onlySelections = false;
    spellSearch.clear();
    selected.remove('caster');
  }

  Widget _selectionFilter() {
    Widget segment(bool only, String label, String key) {
      final active = onlySelections == only;
      return Semantics(
        selected: active,
        child: TextButton(
          key: ValueKey(key),
          onPressed: () => setState(() => onlySelections = only),
          style: TextButton.styleFrom(
            foregroundColor: context.v4Color(active ? gold : muted),
            backgroundColor: active ? context.v4Color(raised) : null,
            minimumSize: const Size(0, 34),
            padding: const EdgeInsets.symmetric(horizontal: 12),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(5.5),
            ),
            side: BorderSide(
              color: active ? context.v4Color(frame) : Colors.transparent,
            ),
            textStyle: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
            ),
            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
          ),
          child: Text(label),
        ),
      );
    }

    return Semantics(
      container: true,
      label: l('按选择状态筛选', 'Filter by selection'),
      child: Container(
        padding: const EdgeInsets.all(3),
        decoration: BoxDecoration(
          color: context.v4Color(recess),
          border: Border.all(color: context.v4Color(hairline)),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          spacing: 2,
          children: [
            segment(false, l('全部', 'All'), 'wizard-show-all'),
            segment(true, l('已选', 'Selected'), 'wizard-show-selected'),
          ],
        ),
      ),
    );
  }

  Widget _selectionHeader(String title, {String? subtitle}) => V4Panel(
    child: Wrap(
      spacing: 12,
      runSpacing: 8,
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        heading(title, subtitle: subtitle),
        _selectionFilter(),
      ],
    ),
  );

  List<Json> _picksFor(Json group) =>
      records(jsonMap(draft['featureChoices'])['${group['id']}']);

  Iterable<Json> _groups(Json options, int target) =>
      records(options['groups']).where((row) => row['wizardStep'] == target);

  List<Json> _visibleGroups(Json options, int target) => _groups(
    options,
    target,
  ).where((group) => !onlySelections || _picksFor(group).isNotEmpty).toList();

  Widget _features(Json options) {
    final classes = records(draft['classes']);
    final sections = {
      for (final section in records(options['sections']))
        section['classId']: section,
    };
    final groups = _visibleGroups(options, 6);
    final visible = [
      for (final (index, row) in classes.indexed)
        if (!onlySelections ||
            '${row['subclassId'] ?? ''}'.isNotEmpty ||
            groups.any((group) => group['classId'] == row['classId']))
          index,
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        _selectionHeader(
          l('职业特性', 'Class features'),
          subtitle: l(
            '以下选择来自已启用的 2014 规则内容包，并按职业等级展开。',
            'Choices from your enabled 2014 rules are organized by class level.',
          ),
        ),
        for (final index in visible)
          _classFeatures(
            classes,
            index,
            sections[classes[index]['classId']] ?? {},
            groups
                .where((group) => group['classId'] == classes[index]['classId'])
                .toList(),
          ),
        for (final group in groups)
          if (!classes.any((row) => row['classId'] == group['classId']))
            _selectionGroup(group),
        if (onlySelections && visible.isEmpty && groups.isEmpty)
          note(
            l(
              '尚未选择子职业或职业特性。',
              'No subclass or class feature has been selected.',
            ),
          ),
      ],
    );
  }

  Widget _classFeatures(
    List<Json> classes,
    int index,
    Json section,
    List<Json> groups,
  ) {
    final cls = classes[index];
    final classId = '${cls['classId']}';
    final className = _catalogName('classes', classId);
    final classLevel = integer(cls['level']);
    final grantedIds = jsonList(section['grantedFeatureIds']).toSet();
    final granted = records(
      section['features'],
    ).where((row) => grantedIds.contains(row['id'])).toList();
    final subclasses = records(section['subclasses']);
    final eligible = subclasses
        .where((row) => integer(row['unlock_level']) <= classLevel)
        .toList();
    final unlocks = [
      for (final row in subclasses)
        if (integer(row['unlock_level']) > classLevel)
          integer(row['unlock_level']),
    ]..sort();
    final subclassId = cls['subclassId'] as String? ?? '';
    groups.sort((a, b) {
      final byLevel = integer(a['level']).compareTo(integer(b['level']));
      return byLevel == 0 ? '${a['id']}'.compareTo('${b['id']}') : byLevel;
    });

    String subclassLabel(Json row) =>
        [
          name(row),
          if (!context.language.isEnglish &&
              row['name_zh'] != null &&
              row['name_en'] != null)
            '(${row['name_en']})',
        ].join(' ') +
        (row['source'] == null ? '' : ' · ${_ruleSourceName(row['source'])}');

    return Column(
      key: ValueKey('wizard-feature-class-$classId'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        V4Panel(
          child: Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 12,
            runSpacing: 8,
            children: [
              V4Text(
                className,
                color: gold,
                style: const TextStyle(
                  fontSize: 17,
                  fontWeight: FontWeight.w700,
                ),
              ),
              Tag('Lv.$classLevel'),
              if (eligible.isNotEmpty) ...[
                SizedBox(
                  width: 440,
                  child: selector<String>(
                    l('${className}子职', '$className subclass'),
                    subclassId,
                    {
                      '': l('选择子职业', 'Choose a subclass'),
                      for (final row in eligible)
                        row['id'] as String: subclassLabel(row),
                    },
                    (value) {
                      final next = {...cls};
                      if (value == null || value.isEmpty) {
                        next.remove('subclassId');
                      } else {
                        next['subclassId'] = value;
                      }
                      classes[index] = next;
                      change('classes', classes);
                    },
                  ),
                ),
                if (subclassId.isEmpty)
                  Tag(l('未选择', 'Not selected'), color: brass),
              ] else if (unlocks.isNotEmpty)
                Tag(
                  l(
                    'Lv.${unlocks.first} 解锁子职业',
                    'Subclass unlocks at level ${unlocks.first}',
                  ),
                ),
            ],
          ),
        ),
        if (!onlySelections && granted.isNotEmpty)
          NativeList(
            key: ValueKey('wizard-granted-$classId'),
            title: l('已获特性', 'Granted features'),
            items: granted,
            itemBuilder: name,
            itemMeta: (row) => 'Lv.${row['level']}',
            searchable: false,
            scrollableDetail: true,
            detail: (row) => ruleDetail(
              row,
              tags: [Tag('Lv.${row['level']}')],
              descriptionContent: _featureDescription(row),
              showEmptyDescription: true,
            ),
          ),
        if (groups.isNotEmpty)
          V4Text(l('数据库规则选择', 'Feature choices'), color: muted),
        for (final group in groups) _selectionGroup(group),
        if (!onlySelections && granted.isEmpty && groups.isEmpty)
          note(l('当前职业等级没有特性条目。', 'No feature entries at this class level.')),
      ],
    );
  }

  Widget? _featureDescription(Json row) {
    final blocks = jsonMap(row['blocks']);
    return blocks.isEmpty ? null : NativeRuleBlocks(blocks);
  }

  String _ruleSourceName(Object? source) => switch (source) {
    'phb2014' => l('玩家手册 2014', 'Player’s Handbook 2014'),
    'srd2014' => 'SRD 5.1',
    _ => _catalogName('sources', source),
  };

  String _catalogName(String table, Object? id) {
    final entry = records(
      catalog[table],
    ).where((row) => row['id'] == id).firstOrNull;
    return entry == null ? '$id' : name(entry);
  }

  Widget _choiceGroup(Json group) {
    final choices = jsonMap(draft['featureChoices']);
    final groupId = '${group['id']}';
    final picked = records(choices[groupId]).map((row) => row['id']).toSet();
    final cap = integer(group['choose_count'], 1);
    final selectionsElsewhere = {
      if (group['wizardStep'] == 3)
        for (final entry in choices.entries)
          if (entry.key != groupId)
            for (final row in records(entry.value))
              (row['optionType'], row['id']),
    };
    bool disabled(Json option) {
      if (picked.contains(option['option_id'])) return false;
      if (picked.length >= cap) return true;
      final type = option['option_type'];
      if (type == 'skill' ||
          type == 'tool' ||
          !selectionsElsewhere.contains((type, option['option_id'])))
        return false;
      if (type != 'equipment') return true;
      final metadata = jsonMap(option['metadata_json']);
      return metadata['category'] != 'tools' &&
          !'${metadata['matched_support_id'] ?? ''}'.startsWith(
            'ID_PROFICIENCY_TOOL_PROFICIENCY_',
          );
    }

    return V4Panel(
      key: ValueKey('wizard-origin-choice-$groupId'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 8,
        children: [
          heading(
            name(group),
            trailing: Wrap(
              spacing: 6,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Tag(
                  '${picked.length}/$cap',
                  color: picked.length >= cap ? success : brass,
                ),
                if (picked.isNotEmpty)
                  TextButton(
                    onPressed: () =>
                        change('featureChoices', {...choices}..remove(groupId)),
                    child: Text(l('清除', 'Clear')),
                  ),
              ],
            ),
          ),
          LayoutBuilder(
            builder: (context, size) {
              final columns = size.maxWidth >= 850
                  ? 3
                  : (size.maxWidth >= 550 ? 2 : 1);
              final width = (size.maxWidth - (columns - 1) * 6) / columns;
              return Wrap(
                spacing: 6,
                runSpacing: 5,
                children: [
                  for (final item in records(group['options']))
                    SizedBox(
                      width: width,
                      child: CheckboxListTile(
                        controlAffinity: ListTileControlAffinity.leading,
                        title: Text(name({...item, 'id': item['option_id']})),
                        value: picked.contains(item['option_id']),
                        selected: picked.contains(item['option_id']),
                        selectedTileColor: context
                            .v4Color(gold)
                            .withValues(alpha: .08),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(7),
                          side: BorderSide(
                            color: context.v4Color(
                              picked.contains(item['option_id'])
                                  ? brass
                                  : frame,
                            ),
                          ),
                        ),
                        onChanged: disabled(item)
                            ? null
                            : (value) =>
                                  _toggleGroupPick(group, item, value == true),
                      ),
                    ),
                ],
              );
            },
          ),
        ],
      ),
    );
  }

  void _toggleGroupPick(
    Json group,
    Json option,
    bool select, {
    bool replace = false,
  }) {
    final groupId = '${group['id']}';
    final choices = jsonMap(draft['featureChoices']);
    final original = _picksFor(group);
    if (select &&
        !replace &&
        original.length >= integer(group['choose_count'], 1))
      return;
    final picked = [
      if (!replace || !select)
        ...original.where((row) => row['id'] != option['option_id']),
      if (select)
        {
          'id': option['option_id'],
          'choiceId': groupId,
          'ownerType': group['owner_type'],
          'ownerId': group['owner_id'],
          'optionType': option['option_type'],
          if (group['classId'] case final String classId) 'classId': classId,
          'level': integer(group['level']),
          'name_en': option['name_en'] ?? '${option['option_id']}',
          'name_zh': option['name_zh'],
          'metadata_json': option['metadata_json'],
        },
    ];
    change('featureChoices', {...choices, groupId: picked});
  }

  Widget _selectionGroup(
    Json group, {
    List<Json>? displayedOptions,
    Widget Function(Json, bool)? detailBuilder,
    Widget? guidance,
    String? Function(Json)? selectionBlocker,
    String? Function(Json)? itemMeta,
    bool replaceSingle = false,
    bool busy = false,
    bool detailInDialog = false,
  }) {
    final groupId = '${group['id']}';
    final picked = _picksFor(group);
    final pickedIds = picked.map((row) => row['id']).toSet();
    final cap = integer(group['choose_count'], 1);
    final options = displayedOptions ?? _groupOptions(group);
    final allowCustom = group['allowCustom'] == true;
    final classFeature = group['wizardStep'] == 6;
    final forced = jsonList(group['forcedSpellIds']).toSet();
    final selectedElsewhere = <Object?>{
      if (classFeature)
        for (final entry in jsonMap(draft['featureChoices']).entries)
          if (entry.key != groupId)
            for (final row in records(entry.value)) row['id'],
    };
    final replace = replaceSingle && cap == 1;
    String? blockerFor(Json row) {
      if (pickedIds.contains(row['id'])) return null;
      if (selectedElsewhere.contains(row['id']))
        return l('已在其他特性选择组中选择。', 'Already chosen in another feature group.');
      return selectionBlocker?.call(row) ??
          (!replace && picked.length >= cap
              ? l('本组选择数量已满。', 'This group has no remaining selections.')
              : null);
    }

    VoidCallback? toggleFor(Json row) {
      final chosen = pickedIds.contains(row['id']);
      if (forced.contains(row['id']) ||
          (!chosen && (busy || blockerFor(row) != null)))
        return null;
      return () => _toggleGroupPick(group, row, !chosen, replace: replace);
    }

    final replacementCount = integer(group['replace_count']);
    final infusion =
        group['owner_id'] == 'artificer--infuse-item--lvl2' &&
        '${group['name_en']}'.startsWith('Artificer Infusion (Level ');
    final customId = options
        .where((row) => row['customCompanion'] == true)
        .map((row) => row['id'])
        .join(',');
    return V4Panel(
      key: ValueKey('wizard-group-$groupId'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 8,
        children: [
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            runSpacing: 4,
            children: [
              heading(name(group)),
              Tag(
                '${picked.length} / $cap',
                color: picked.length == cap ? success : muted,
              ),
              if (integer(group['level']) > 0) Tag('Lv.${group['level']}'),
              if (group['minPicks'] == 0) Tag(l('可选', 'Optional')),
              if (classFeature && replacementCount > 0)
                Tag(
                  l('可替换 $replacementCount', 'May replace $replacementCount'),
                ),
              if (forced.isNotEmpty)
                Tag(l('自动获得', 'Granted automatically'), color: brass),
              if (picked.isNotEmpty && forced.isEmpty)
                TextButton(
                  onPressed: () {
                    final choices = {...jsonMap(draft['featureChoices'])};
                    if (group['replaceableSpellGrant'] == true) {
                      choices[groupId] = <Json>[];
                    } else {
                      choices.remove(groupId);
                    }
                    change('featureChoices', choices);
                  },
                  child: Text(l('清除本组选择', 'Clear group selection')),
                ),
            ],
          ),
          if (guidance != null) guidance,
          if (infusion)
            note(
              l(
                '每获得一个新的奇械师等级可替换一项已知注法。删除知识不会返还学习位置。开始跑团操作后，本级未使用的替换机会结束。',
                'Each new artificer level permits one infusion replacement. Removing an infusion keeps its learning slot used. Sheet actions close any unused replacement opportunity for this level.',
              ),
            ),
          if (options.isNotEmpty || !allowCustom)
            NativeList(
              key: ValueKey(('wizard-group-list-$groupId', customId)),
              title: l('选择项', 'Choices'),
              items: options,
              itemBuilder: name,
              searchable: false,
              showSelectionFilter: false,
              selectedOnly: (row) => pickedIds.contains(row['id']),
              toggleChoice: toggleFor,
              itemMeta: itemMeta,
              scrollableDetail: true,
              detailInDialog: detailInDialog,
              detailAction: (row) {
                final chosen = pickedIds.contains(row['id']);
                return actionButton(
                  forced.contains(row['id'])
                      ? l('自动获得', 'Granted automatically')
                      : chosen
                      ? l('取消选择', 'Deselect')
                      : l('选择', 'Select'),
                  toggleFor(row),
                  primary: !chosen,
                );
              },
              detail: (row) {
                if (detailBuilder != null)
                  return detailBuilder(row, pickedIds.contains(row['id']));
                final blocker = blockerFor(row);
                final footer = Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (blocker != null) note(blocker, color: brass),
                    if (row['unavailable'] == true)
                      note(
                        l(
                          '原选择在当前规则下已不可用，可以取消。',
                          'This previous choice is unavailable under the current rules and can be removed.',
                        ),
                        color: danger,
                      ),
                  ],
                );
                if (row['option_type'] != 'spell' || row['unavailable'] == true)
                  return ruleDetail(
                    row,
                    embedded: true,
                    footer: footer,
                    descriptionContent: classFeature
                        ? _featureDescription(row)
                        : null,
                    showEmptyDescription:
                        classFeature && row['customCompanion'] != true,
                    tags: [
                      if (row['customCompanion'] == true)
                        Tag(l('自定义伙伴', 'Custom companion'), color: brass),
                    ],
                  );
                return FutureBuilder(
                  future: _loadSpellRule(row['id'] as String),
                  builder: (context, value) => ruleDetail(
                    value.hasData ? jsonMap(value.data) : row,
                    embedded: true,
                    footer: footer,
                  ),
                );
              },
            ),
          if (allowCustom && !onlySelections)
            _CustomCompanionInput(
              key: ValueKey('custom-companion-$groupId'),
              full: picked.length >= cap,
              catalogueMissing: group['companionCatalogueMissing'] == true,
              onAdd: (label) {
                final id =
                    'custom:$groupId:${Uri.encodeComponent(label.toLowerCase())}';
                _toggleGroupPick(group, {
                  'option_id': id,
                  'option_type': 'companion',
                  'name_zh': label,
                  'name_en': label,
                  'metadata_json': jsonEncode({
                    'custom': true,
                    'choice_type': 'Companion',
                  }),
                }, true);
              },
            ),
        ],
      ),
    );
  }

  List<Json> _groupOptions(Json group) {
    final picked = _picksFor(group);
    final pickedIds = picked.map((row) => row['id']).toSet();
    final options = records(group['options']);
    final knownIds = options.map((row) => row['option_id']).toSet();
    return [
      for (final row in picked)
        if (!knownIds.contains(row['id']))
          {
            ...row,
            'option_id': row['id'],
            'option_type': row['optionType'],
            if (group['allowCustom'] == true &&
                row['optionType'] == 'companion' &&
                '${row['id']}'.startsWith('custom:${group['id']}:'))
              'customCompanion': true
            else
              'unavailable': true,
          },
      for (final row in options)
        if (!onlySelections || pickedIds.contains(row['option_id']))
          {...row, 'id': row['option_id']},
    ];
  }

  Set<String> _chosenFeatIds() => {
    for (final row in records(draft['levelChoices']))
      if (row['featId'] case final String id) id,
    for (final row in jsonMap(draft['featureChoices']).values.expand(records))
      if (row['optionType'] == 'feat' && row['id'] is String)
        row['id'] as String,
  };

  Widget _feats(Json options, {required bool busy}) {
    final current = records(draft['levelChoices']);
    final choices = records(catalog['feats']).where(enabled).toList();
    final byId = {for (final row in choices) row['id']: row};
    final groups = _visibleGroups(options, 7);
    final granted = groups
        .where((group) => !_isAncestryFeatGroup(group))
        .toList();
    final adeptPreview = jsonMap(options['adeptPreview']);
    final prerequisites = jsonMap(options['featPrerequisites']);
    final scores = jsonMap(prerequisites['scores']);
    final blockers = jsonMap(prerequisites['blockers']);
    final racialBlockers = jsonMap(prerequisites['racialBlockers']);
    final chosenFeats = _chosenFeatIds();
    Json? at(String classId, int level) => current
        .where((row) => row['classId'] == classId && row['level'] == level)
        .firstOrNull;
    final chances = [
      for (final cls in records(options['sections']))
        for (final row in records(cls['asi']))
          (
            classId: cls['classId'] as String,
            level: integer(row['level']),
            pick: at(cls['classId'] as String, integer(row['level'])),
          ),
    ];
    final visible = chances
        .where((chance) => !onlySelections || _hasLevelChoice(chance.pick))
        .toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        _selectionHeader(l('属性提升与专长', 'Ability improvements and feats')),
        if (visible.isEmpty && groups.isEmpty)
          V4Panel(
            child: note(
              onlySelections
                  ? l(
                      '尚未选择专长或属性提升。',
                      'No feats or ability improvements selected yet.',
                    )
                  : l(
                      '当前等级没有属性提升或专长选择。',
                      'No ability improvement or feat choice at this level.',
                    ),
            ),
          ),
        for (final group in groups.where(
          (group) => _isAncestryFeatGroup(group),
        ))
          _selectionGroup(
            group,
            replaceSingle: true,
            busy: busy,
            itemMeta: (row) => byId[row['id']]?['source'] == null
                ? null
                : _ruleSourceName(byId[row['id']]!['source']),
            selectionBlocker: (row) =>
                _featBlocker(row, chosenFeats, racialBlockers),
            detailBuilder: (row, chosen) => _featDetail(
              {...row, ...?byId[row['id']]},
              duplicate: !chosen && chosenFeats.contains(row['id']),
              blocker: jsonMap(racialBlockers[row['id']]),
            ),
          ),
        for (final chance in visible)
          _featOpportunity(
            chance.classId,
            chance.level,
            chance.pick,
            choices,
            scores: scores,
            blockers: blockers,
            chosenFeats: chosenFeats,
            busy: busy,
          ),
        if (granted.isNotEmpty)
          heading(l('专长附带选择', 'Choices granted by feats')),
        for (final group in granted)
          _selectionGroup(
            group,
            busy: busy,
            guidance: group['id'] == 'choice--feat--metamagic-adept--0--1'
                ? _adeptGuidance(adeptPreview)
                : null,
          ),
      ],
    );
  }

  Widget _adeptGuidance(Json preview) {
    final available = integer(preview['available']);
    final changes = integer(preview['changes']);
    final invalid = preview['valid'] == false;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 5,
      children: [
        if (preview.isNotEmpty)
          Semantics(
            liveRegion: true,
            child: note(
              l(
                '可用替换机会 $available，当前更换 $changes 项。',
                'Replacement opportunities $available. Changed options $changes.',
              ),
              color: invalid ? danger : ink,
            ),
          ),
        if (invalid)
          note(l('请保留更多原选项。', 'Retain more original options.'), color: danger),
        note(
          l(
            '首次选择两项。此后，每达到一个授予属性值提升的新职业等级，可替换一项。休息、降级重升或移除专长都不会恢复机会。',
            'Choose two options initially. Each new class level that grants an Ability Score Improvement allows one replacement. Rests, regained levels and removing the feat do not restore opportunities.',
          ),
        ),
      ],
    );
  }

  bool _isAncestryFeatGroup(Json group) =>
      group['choice_type'] == 'Feat' &&
      const {'race', 'subrace', 'race_trait'}.contains(group['owner_type']);

  String? _featBlocker(Json row, Set<String> chosenFeats, Json blockers) {
    if (row['unavailable'] == true)
      return l(
        '这个专长在当前规则包中不可用。',
        'This feat is unavailable under the current rules.',
      );
    if (chosenFeats.contains(row['id']))
      return l('不能重复选择同一专长', 'You cannot select the same feat twice.');
    final blocker = jsonMap(blockers[row['id']]);
    return blocker.isEmpty ? null : l('${blocker['zh']}', '${blocker['en']}');
  }

  Widget _featDetail(
    Json row, {
    required bool duplicate,
    required Json blocker,
  }) {
    final prerequisite = l(
      '${row['prerequisite_zh'] ?? row['prerequisite_en'] ?? ''}',
      '${row['prerequisite_en'] ?? ''}',
    ).trim();
    final unavailable = row['unavailable'] == true;
    final source = row['source'] == null
        ? null
        : _ruleSourceName(row['source']);
    return ruleDetail(
      row,
      embedded: true,
      tags: [if (source != null) Tag(source, color: brass)],
      showEmptyDescription: true,
      footer: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 6,
        children: [
          if (prerequisite.isNotEmpty)
            note(
              l('先决条件　$prerequisite', 'Prerequisite · $prerequisite'),
              color: blocker.isEmpty ? muted : danger,
            ),
          if (blocker.isNotEmpty)
            note(l('${blocker['zh']}', '${blocker['en']}'), color: danger),
          if (duplicate)
            note(
              l('不能重复选择同一专长', 'You cannot select the same feat twice.'),
              color: brass,
            ),
          if (unavailable)
            note(
              l(
                '这个专长在当前规则包中不可用，可以取消。',
                'This feat is unavailable under the current rules and can be removed.',
              ),
              color: danger,
            ),
        ],
      ),
    );
  }

  int _abilityPoints(Json? pick) => pick?['type'] == 'asi'
      ? jsonMap(
          pick?['abilityIncreases'],
        ).values.fold(0, (total, value) => total + integer(value))
      : 0;

  bool _hasLevelChoice(Json? pick) => pick?['type'] == 'feat'
      ? '${pick?['featId'] ?? ''}'.isNotEmpty
      : _abilityPoints(pick) > 0;

  Widget _featOpportunity(
    String classId,
    int level,
    Json? picked,
    List<Json> choices, {
    required Json scores,
    required Json blockers,
    required Set<String> chosenFeats,
    required bool busy,
  }) {
    final current = records(draft['levelChoices']);
    final isFeat = picked?['type'] == 'feat';
    final isAsi = picked?['type'] == 'asi';
    final increases = jsonMap(picked?['abilityIncreases']);
    final points = _abilityPoints(picked);
    final featId = isFeat ? (picked?['featId'] as String?) : null;
    final feats = [
      for (final row in choices)
        if (!onlySelections || row['id'] == featId) row,
      if (featId != null && !choices.any((row) => row['id'] == featId))
        {'id': featId, 'unavailable': true},
    ];
    void setChoice(Json? body) => change('levelChoices', [
      ...current.where(
        (row) => row['classId'] != classId || row['level'] != level,
      ),
      if (body != null) {'classId': classId, 'level': level, ...body},
    ]);
    VoidCallback? toggleFor(Json row) => featId == row['id']
        ? () => setChoice(null)
        : busy || _featBlocker(row, chosenFeats, blockers) != null
        ? null
        : () => setChoice({'type': 'feat', 'featId': row['id']});

    return V4Panel(
      key: ValueKey('wizard-advancement-$classId-$level'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 10,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 5,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              heading(
                '${_catalogName('classes', classId)} ${l('属性值提升', 'Ability Score Improvement')}',
              ),
              Tag('Lv.$level'),
              Tag(
                featId != null
                    ? l('已选专长', 'Feat selected')
                    : l('属性点 $points/2', 'Ability points $points/2'),
              ),
              if (picked != null)
                TextButton(
                  onPressed: () => setChoice(null),
                  child: Text(l('清除本级选择', 'Clear this level’s choice')),
                ),
            ],
          ),
          Wrap(
            spacing: 7,
            runSpacing: 5,
            children: [
              actionButton(l('提升属性', 'Improve abilities'), () {
                if (!isAsi)
                  setChoice({
                    'type': 'asi',
                    'abilityIncreases': <String, int>{},
                  });
              }, primary: isAsi),
              actionButton(l('改选专长', 'Choose a feat instead'), () {
                if (!isFeat) setChoice({'type': 'feat'});
              }, primary: isFeat),
            ],
          ),
          if (isAsi)
            _abilityImprovements(
              increases: increases,
              scores: scores,
              points: points,
              busy: busy,
              onChanged: (next) =>
                  setChoice({'type': 'asi', 'abilityIncreases': next}),
            ),
          if (isFeat && feats.isNotEmpty)
            NativeList(
              key: ValueKey('wizard-feats-$classId-$level'),
              title: l('专长列表', 'Feat list'),
              items: feats,
              itemBuilder: name,
              showSelectionFilter: false,
              selectedOnly: (row) => featId == row['id'],
              itemMeta: (row) =>
                  row['source'] == null ? null : _ruleSourceName(row['source']),
              toggleChoice: toggleFor,
              scrollableDetail: true,
              detailAction: (row) {
                final chosen = featId == row['id'];
                return actionButton(
                  chosen ? l('取消选择', 'Deselect') : l('选择专长', 'Choose feat'),
                  toggleFor(row),
                  primary: !chosen,
                );
              },
              detail: (row) {
                final chosen = featId == row['id'];
                return _featDetail(
                  row,
                  duplicate: !chosen && chosenFeats.contains(row['id']),
                  blocker: jsonMap(blockers[row['id']]),
                );
              },
            ),
        ],
      ),
    );
  }

  Widget _abilityImprovements({
    required Json increases,
    required Json scores,
    required int points,
    required bool busy,
    required ValueChanged<Json> onChanged,
  }) {
    Widget stepButton(String label, IconData icon, VoidCallback? onPressed) =>
        IconButton.outlined(
          tooltip: label,
          onPressed: onPressed,
          icon: Icon(icon, size: 16),
          style: IconButton.styleFrom(
            minimumSize: const Size(30, 30),
            padding: EdgeInsets.zero,
            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(5),
            ),
          ),
        );

    Widget abilityRow(String entry) {
      final amount = integer(increases[entry]);
      final abbreviation = entry.toUpperCase();
      void update(int delta) {
        final next = {...increases};
        if (amount + delta == 0) {
          next.remove(entry);
        } else {
          next[entry] = amount + delta;
        }
        onChanged(next);
      }

      return DecoratedBox(
        decoration: BoxDecoration(
          border: Border.all(color: context.v4Color(hairline)),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: Row(
            children: [
              Expanded(child: Text(l(ability(entry), abbreviation))),
              stepButton(
                l(
                  '减少${ability(entry)}提升',
                  'Decrease $abbreviation improvement',
                ),
                Icons.remove,
                amount <= 0 ? null : () => update(-1),
              ),
              SizedBox(
                width: 30,
                child: Text('+$amount', textAlign: TextAlign.center),
              ),
              stepButton(
                l(
                  '增加${ability(entry)}提升',
                  'Increase $abbreviation improvement',
                ),
                Icons.add,
                busy ||
                        points >= 2 ||
                        amount >= 2 ||
                        integer(scores[entry]) >= 20
                    ? null
                    : () => update(1),
              ),
            ],
          ),
        ),
      );
    }

    return LayoutBuilder(
      builder: (context, constraints) {
        const spacing = 8.0;
        final columns = (constraints.maxWidth / 176).floor().clamp(1, 3);
        final width =
            (constraints.maxWidth - spacing * (columns - 1)) / columns;
        return Wrap(
          spacing: spacing,
          runSpacing: spacing,
          children: [
            for (final entry in abilities.keys)
              SizedBox(width: width, child: abilityRow(entry)),
          ],
        );
      },
    );
  }

  Widget _spells(Json options, {required bool busy}) {
    final casters = records(options['casters']);
    final casterSections = records(
      options['sections'],
    ).where((row) => row['spellcasting'] != null);
    final pendingCasters = casterSections.where((row) {
      final casting = jsonMap(row['spellcasting']);
      return (row['classId'] == 'paladin' || row['classId'] == 'ranger') &&
          integer(row['level']) == 1 &&
          integer(casting['highestSlot']) == 0;
    });
    final tertiaryCasters = casterSections.where((row) {
      final casting = jsonMap(row['spellcasting']);
      return casting['type'] == 'tertiary' &&
          integer(casting['highestSlot']) > 0;
    });
    final currentCaster = casters
        .where((row) => row['classId'] == selected['caster'])
        .firstOrNull;
    final known = jsonList(draft['selectedSpells']).whereType<String>().toSet();
    final picks = <String, Json>{};
    final eligible = <String, List<Json>>{};
    for (final caster in casters) {
      for (final spell in records(caster['spells'])) {
        final id = spell['id'] as String;
        picks[id] = spell;
        (eligible[id] ??= []).add(caster);
      }
    }
    final byClass = <(String, bool), int>{};
    final retained = jsonMap(options['retainedSpellSources']);
    final assigned = jsonMap(options['assignedSpellSources']);
    final spellGroups = _groups(options, 8).toList();
    final grants = spellGroups
        .expand(_picksFor)
        .where((pick) => pick['optionType'] == 'spell')
        .map((pick) => pick['id'])
        .toSet();
    List<Json> sourcesFor(String id) {
      final legal = eligible[id] ?? [];
      final saved = legal
          .where(
            (source) => source['classId'] == (assigned[id] ?? retained[id]),
          )
          .firstOrNull;
      return saved == null ? legal : [saved];
    }

    var unassigned = 0;
    for (final id in known) {
      final sources = sourcesFor(id);
      if (sources.length > 1) unassigned++;
      if (sources.length != 1) continue;
      final key = (
        sources.single['classId'] as String,
        picks[id]?['level'] == 0,
      );
      byClass.update(key, (count) => count + 1, ifAbsent: () => 1);
    }
    int budget(Json caster, bool cantrip) =>
        integer(caster[cantrip ? 'cantrips' : 'known']);
    int used(Json caster, bool cantrip) =>
        byClass[(caster['classId'] as String, cantrip)] ?? 0;
    int usedTotal(bool cantrip) => known
        .where(
          (id) =>
              picks.containsKey(id) && (picks[id]!['level'] == 0) == cantrip,
        )
        .length;
    int total(bool cantrip) =>
        casters.fold(0, (count, row) => count + budget(row, cantrip));
    String? blocked(Json spell) {
      final id = spell['id'] as String;
      if (known.contains(id)) return null;
      final cantrip = spell['level'] == 0;
      if (grants.contains(id))
        return l('已从其他规则选择获得。', 'Already gained through another rule choice.');
      final available = sourcesFor(id);
      if (available.isEmpty)
        return l(
          '当前职业无法选择这个法术。',
          'This spell is unavailable to your current classes.',
        );
      if (!available.any((row) => used(row, cantrip) < budget(row, cantrip))) {
        final zh = available.map(name).join('、');
        final en = available.map(name).join(', ');
        return l(
          '${zh}的${cantrip ? '戏法' : '法术'}名额已满。',
          'No ${cantrip ? 'cantrip' : 'spell'} choices left for $en.',
        );
      }
      return usedTotal(cantrip) >= total(cantrip)
          ? l(
              '已用完对应名额。可切到「已选」调整。',
              'This spell allowance is full. Remove a selection before adding this spell.',
            )
          : null;
    }

    VoidCallback? toggleFor(Json row) {
      final id = row['id'] as String;
      final picked = known.contains(id);
      return !picked && (busy || blocked(row) != null)
          ? null
          : () => _toggle('selectedSpells', id, !picked);
    }

    String? spellGroupBlocker(Json row, Json group) {
      final id = row['id'];
      final pickedByAnother = spellGroups.any(
        (other) =>
            other['id'] != group['id'] &&
            _picksFor(other).any((pick) => pick['id'] == id),
      );
      return known.contains(id) || pickedByAnother
          ? l(
              '已从其他来源选择这个法术。',
              'This spell was already selected from another source.',
            )
          : null;
    }

    final query = spellSearch.text.trim();
    final searchWords = query
        .split(RegExp(r'\s+'))
        .map(_normalizeSpellSearch)
        .where((word) => word.isNotEmpty)
        .toList();
    final candidates = [
      if (currentCaster == null)
        ...picks.values
      else
        ...records(currentCaster['spells']),
      if (currentCaster == null || onlySelections)
        for (final id in known.where((id) => !picks.containsKey(id)))
          {'id': id},
    ];
    final powers = candidates
        .where(
          (row) =>
              (!onlySelections || known.contains(row['id'])) &&
              _matchesSpellSearch(row, searchWords),
        )
        .toList();
    powers.sort((a, b) {
      final level = integer(a['level'], 99).compareTo(integer(b['level'], 99));
      return level != 0 ? level : name(a).compareTo(name(b));
    });
    final bonus = records(options['bonusSpells']);
    final groupChoices = [
      for (final group in _visibleGroups(options, 8))
        (
          group,
          _groupOptions(group)
              .where(
                (row) =>
                    !onlySelections ||
                    _matchesSpellSearch({
                      ...?picks[row['id']],
                      ...row,
                    }, searchWords),
              )
              .toList(),
        ),
    ].where((entry) => entry.$2.isNotEmpty).toList();
    final shownCount = onlySelections
        ? powers.length +
              groupChoices.fold<int>(
                0,
                (count, entry) => count + entry.$2.length,
              )
        : powers.length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (casters.isNotEmpty ||
            pendingCasters.isNotEmpty ||
            tertiaryCasters.isNotEmpty)
          V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                heading(
                  l('职业法术', 'Class spells'),
                  subtitle: casters.isEmpty
                      ? null
                      : l(
                          '戏法 ${usedTotal(true)}/${total(true)} · 已知或准备法术 ${usedTotal(false)}/${total(false)}',
                          'Cantrips ${usedTotal(true)}/${total(true)} · Known or prepared spells ${usedTotal(false)}/${total(false)}',
                        ),
                ),
                const SizedBox(height: 9),
                Wrap(
                  spacing: 6,
                  runSpacing: 5,
                  children: [
                    for (final row in casters)
                      Tag(
                        l(
                          '${name(row)} · 戏法 ${used(row, true)}/${budget(row, true)} · 法术 ${used(row, false)}/${budget(row, false)} · 最高可选 ${ring(row['maxLevel'])}',
                          '${name(row)} · Cantrips ${used(row, true)}/${budget(row, true)} · Spells ${used(row, false)}/${budget(row, false)} · Up to ${ring(row['maxLevel'])}',
                        ),
                      ),
                    for (final row in pendingCasters)
                      Tag(
                        l(
                          "${_catalogName('classes', row['classId'])} · 2级解锁施法能力",
                          "${_catalogName('classes', row['classId'])} · Spellcasting unlocks at level 2",
                        ),
                        color: muted,
                      ),
                    for (final row in tertiaryCasters)
                      Tag(
                        l(
                          "${_catalogName('classes', row['classId'])} · 按等级规则组选择",
                          "${_catalogName('classes', row['classId'])} · Choose in level-specific rule groups",
                        ),
                      ),
                  ],
                ),
                if (casters.length > 1)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: note(
                      l(
                        '各职业的法术名额和可选环级分别计算。法术位用于施法。',
                        'Selection limits and eligible spell levels are calculated per class. Spell slots are used for casting.',
                      ),
                    ),
                  ),
                if (unassigned > 0)
                  Semantics(
                    liveRegion: true,
                    child: note(
                      l(
                        '有 $unassigned 个已选法术适用于多个职业，职业计数只含已确定归属的法术。',
                        '$unassigned selected spells are eligible for multiple classes. Class totals count spells with a confirmed source.',
                      ),
                      color: warning,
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
        V4Panel(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 8,
            children: [
              CallbackShortcuts(
                bindings: {
                  const SingleActivator(LogicalKeyboardKey.escape): () =>
                      setState(spellSearch.clear),
                },
                child: TextField(
                  controller: spellSearch,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(
                    labelText: l('搜索法术', 'Search spells'),
                    hintText: l(
                      '搜索中文名、英文名、法术 ID 或学派',
                      'Search by name, spell ID, or school',
                    ),
                    prefixIcon: const Icon(Icons.search),
                    suffixIcon: query.isEmpty
                        ? null
                        : IconButton(
                            tooltip: l('清空法术搜索', 'Clear spell search'),
                            onPressed: () => setState(spellSearch.clear),
                            icon: const Icon(Icons.close),
                          ),
                  ),
                ),
              ),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  if (casters.length > 1)
                    SizedBox(
                      width: 255,
                      child: selector(
                        l('按职业筛选普通法术', 'Filter ordinary spells by class'),
                        currentCaster?['classId'] as String? ?? '',
                        {
                          '': l('全部职业', 'All classes'),
                          for (final row in casters)
                            row['classId'] as String: name(row),
                        },
                        (value) =>
                            setState(() => selected['caster'] = value ?? ''),
                      ),
                    ),
                  _selectionFilter(),
                  Semantics(
                    liveRegion: true,
                    child: note(
                      onlySelections
                          ? l(
                              '显示 $shownCount 个已选法术',
                              'Showing $shownCount selected spells',
                            )
                          : l(
                              '显示 $shownCount 个可选法术',
                              'Showing $shownCount available spells',
                            ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        if (groupChoices.isNotEmpty) ...[
          const SizedBox(height: 10),
          heading(l('规则授予的法术选择', 'Rule-granted spell choices')),
          for (final (group, choices) in groupChoices)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: _selectionGroup(
                group,
                displayedOptions: choices,
                busy: busy,
                detailInDialog: widget.mobile,
                replaceSingle: group['replaceableSpellGrant'] == true,
                selectionBlocker: (row) => spellGroupBlocker(row, group),
                itemMeta: (row) {
                  final level = _spellOptionLevel(row);
                  return level == null ? null : ring(level);
                },
              ),
            ),
        ],
        if (powers.isNotEmpty) ...[
          const SizedBox(height: 10),
          NativeList(
            key: const ValueKey('wizard-spells'),
            title: l('法术', 'Spells'),
            items: powers,
            itemBuilder: name,
            itemGroup: (row) => row['level'] == null
                ? l('原选择', 'Previous selections')
                : ring(row['level']),
            itemMeta: (row) =>
                !known.contains(row['id']) && blocked(row) != null
                ? grants.contains(row['id'])
                      ? l('已获', 'Granted')
                      : l('已满', 'Full')
                : row['source'] == null || row['source'] == 'phb2014'
                ? null
                : _ruleSourceName(row['source']),
            searchable: false,
            showSelectionFilter: false,
            selectedOnly: (row) =>
                known.contains(row['id']) || grants.contains(row['id']),
            toggleChoice: toggleFor,
            scrollableDetail: true,
            detailInDialog: widget.mobile,
            detailAction: (row) {
              final picked = known.contains(row['id']);
              final granted = grants.contains(row['id']);
              return actionButton(
                picked
                    ? l('取消选择', 'Deselect')
                    : granted
                    ? l('已从规则获得', 'Granted by rule')
                    : l('选择法术', 'Choose spell'),
                toggleFor(row),
                primary: !picked && !granted,
              );
            },
            detail: (row) {
              final id = row['id'] as String;
              final picked = known.contains(id);
              final isCantrip = row['level'] == 0;
              final legal = eligible[id] ?? [];
              final assigned = sourcesFor(id);
              return _spellDetails(
                row,
                picked: picked,
                granted: grants.contains(id),
                sourceBudgets: [
                  for (final caster in legal)
                    '${name(caster)} · ${used(caster, isCantrip)}/${budget(caster, isCantrip)}',
                ],
                assigned: picked && assigned.length == 1
                    ? name(assigned.single)
                    : null,
                blocked: blocked(row),
              );
            },
          ),
        ],
        if (shownCount == 0)
          note(
            onlySelections && query.isEmpty
                ? l('尚未选择法术。', 'No spells selected yet.')
                : l('没有匹配的法术。', 'No matching spells.'),
          ),
      ],
    );
  }

  static final _spellSearchSeparators = RegExp(
    r'[^\p{L}\p{N}]+',
    unicode: true,
  );

  static String _normalizeSpellSearch(String input) =>
      input.toLowerCase().replaceAll(_spellSearchSeparators, '');

  bool _matchesSpellSearch(Json row, List<String> words) {
    if (words.isEmpty) return true;
    const schools = {
      'abjuration': '防护系',
      'conjuration': '咒法系',
      'divination': '预言系',
      'enchantment': '惑控系',
      'evocation': '塑能系',
      'illusion': '幻术系',
      'necromancy': '死灵系',
      'transmutation': '变化系',
    };
    final school = row['school_id'] ?? row['school'];
    final text = _normalizeSpellSearch(
      [
        row['name_zh'],
        row['name_en'],
        row['id'],
        school,
        schools[school],
      ].whereType<String>().join(' '),
    );
    return words.every(text.contains);
  }

  int? _spellOptionLevel(Json row) {
    if (row['level'] case final num level) return level.toInt();
    try {
      final level = jsonMap(row['metadata_json'])['level'];
      return level is num ? level.toInt() : int.tryParse('$level');
    } on FormatException {
      return null;
    }
  }

  final spellDetails = <String, Future<dynamic>>{};

  Future<dynamic> _loadSpellRule(String id) =>
      spellDetails.putIfAbsent(id, () => widget.engine.call('/spells/$id'));
  Widget _spellDetails(
    Json row, {
    required bool picked,
    required bool granted,
    required List<String> sourceBudgets,
    required String? assigned,
    required String? blocked,
  }) => FutureBuilder(
    future: _loadSpellRule(row['id'] as String),
    builder: (context, value) {
      final spell = value.hasData ? {...row, ...jsonMap(value.data)} : row;
      return ruleDetail(
        spell,
        embedded: true,
        showEmptyDescription: value.connectionState == ConnectionState.done,
        tags: [
          if (spell['level'] != null) Tag(ring(spell['level']), color: arcane),
          if (spell['school_id'] != null)
            Tag(
              l(
                '${spell['school_name_zh'] ?? spell['school_id']}',
                '${spell['school_name_en'] ?? spell['school_id']}',
              ),
            ),
          if (spell['casting_time'] case final String time when widget.mobile)
            Tag(time),
          if (spell['range'] case final String range) Tag(range),
          if (spell['duration'] case final String duration when widget.mobile)
            Tag(duration),
        ],
        footer: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (sourceBudgets.isNotEmpty && !granted) ...[
              note(l('可选职业', 'Eligible classes')),
              Wrap(
                spacing: 6,
                runSpacing: 5,
                children: [
                  for (final source in sourceBudgets) Tag(source, color: brass),
                ],
              ),
            ],
            if (assigned != null)
              note(l('当前计入 $assigned', 'Counts toward $assigned')),
            if (picked && sourceBudgets.isEmpty)
              note(
                l(
                  '原选择已不符合当前职业或环位，仍可取消。',
                  'The previous selection no longer qualifies and can be removed.',
                ),
                color: danger,
              ),
            if (blocked != null) note(blocked, color: brass),
          ],
        ),
      );
    },
  );

  Widget _equipment() {
    final inventory = records(draft['inventory']);
    if (editing) {
      return StartingInventory(
        inventory: inventory,
        gear: {
          for (final row in records(widget.character?['inventory']))
            if (row['equipment_id'] != null) row['equipment_id']: row,
        },
        currency: {
          for (final coin in ['gold', 'silver', 'copper'])
            coin: draft[coin] ?? widget.character?[coin],
        },
      );
    }
    equipment ??= widget.engine.call('/desktop/wizard/equipment');
    return FutureBuilder(
      future: equipment,
      builder: (context, data) {
        if (data.hasError) {
          return V4Panel(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 8,
              children: [
                note(
                  l('起始装备数据加载失败', 'Starting equipment could not be loaded.'),
                  color: danger,
                ),
                actionButton(
                  l('重新加载', 'Reload'),
                  () => setState(
                    () => equipment = widget.engine.call(
                      '/desktop/wizard/equipment',
                    ),
                  ),
                ),
              ],
            ),
          );
        }
        if (!data.hasData) return const LinearProgressIndicator();
        final rules = jsonMap(data.data);
        final items = records(rules['items']);
        final package = draft['equipmentMode'] == 'package';
        final classId = records(draft['classes']).firstOrNull?['classId'];
        final backgroundId = draft['backgroundId'] == 'custom'
            ? jsonMap(draft['customBackground'])['equipmentBackgroundId']
            : draft['backgroundId'];
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 8,
          children: [
            V4Panel(
              child: Wrap(
                spacing: 8,
                children: [
                  ChoiceChip(
                    label: Text(l('装备包', 'Equipment package')),
                    selected: package,
                    onSelected: (_) => _switchEquipmentMode('package'),
                  ),
                  ChoiceChip(
                    label: Text(l('自由选购', 'Buy equipment')),
                    selected: !package,
                    onSelected: (_) => _switchEquipmentMode('free'),
                  ),
                ],
              ),
            ),
            if (package)
              StartingEquipment(
                choices: jsonMap(draft['nativeEquipmentChoices']),
                inventory: inventory,
                classRule:
                    records(
                      catalog['classes'],
                    ).where((row) => row['id'] == classId).firstOrNull ??
                    {},
                background:
                    records(
                      catalog['backgrounds'],
                    ).where((row) => row['id'] == backgroundId).firstOrNull ??
                    {},
                catalogue: items,
                categories: records(rules['packageCategories']),
                onChange: (items, inventory) => setState(() {
                  draft['nativeEquipmentChoices'] = items;
                  draft['inventory'] = inventory;
                  refresh();
                }),
              )
            else
              BuyStartingEquipment(
                catalogue: items,
                categories: records(rules['shoppingCategories']),
                budget: integer(rules['budgetCp']),
                inventory: inventory,
                onChange: (items) => change('inventory', items),
              ),
          ],
        );
      },
    );
  }

  void _switchEquipmentMode(String mode) {
    if (draft['equipmentMode'] == mode) return;
    setState(() {
      final current = draft['equipmentMode'] == 'package' ? 'package' : 'free';
      final inventories = jsonMap(draft['nativeEquipmentInventories']);
      inventories[current] = draft['inventory'];
      draft['nativeEquipmentInventories'] = inventories;
      draft['equipmentMode'] = mode;
      if (mode == 'package')
        draft['nativeEquipmentChoices'] ??= <String, dynamic>{};
      draft['inventory'] = records(inventories[mode]);
      refresh();
    });
  }

  void _toggle(String field, String id, bool checked) {
    final values = jsonList(draft[field]);
    change(field, [...values.where((item) => item != id), if (checked) id]);
  }
}

class _CustomCompanionInput extends StatefulWidget {
  const _CustomCompanionInput({
    super.key,
    required this.full,
    required this.catalogueMissing,
    required this.onAdd,
  });

  final bool full;
  final bool catalogueMissing;
  final ValueChanged<String> onAdd;

  @override
  State<_CustomCompanionInput> createState() => _CustomCompanionInputState();
}

class _CustomCompanionInputState extends State<_CustomCompanionInput> {
  final controller = TextEditingController();

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  void add() {
    final label = controller.text.trim();
    if (widget.full || label.isEmpty) return;
    widget.onAdd(label);
    setState(controller.clear);
  }

  @override
  Widget build(BuildContext context) {
    String l(String zh, String en) => context.l(zh, en);
    return V4Panel(
      child: Column(
        spacing: 8,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          note(
            widget.catalogueMissing
                ? l(
                    '规则库暂无伙伴候选。可输入由 DM 确认的名称。',
                    'The rules catalogue has no companion options for this choice. Enter a name approved by your DM.',
                  )
                : l(
                    '也可输入由 DM 确认的伙伴名称。',
                    'You can also enter a companion name approved by your DM.',
                  ),
            color: brass,
          ),
          LayoutBuilder(
            builder: (context, constraints) {
              final input = TextField(
                controller: controller,
                enabled: !widget.full,
                onChanged: (_) => setState(() {}),
                onSubmitted: (_) => add(),
                decoration: InputDecoration(
                  labelText: l('自定义伙伴名称', 'Custom companion name'),
                ),
              );
              final button = actionButton(
                l('添加自定义选项', 'Add custom option'),
                widget.full || controller.text.trim().isEmpty ? null : add,
                primary: true,
              );
              return constraints.maxWidth >= 460
                  ? Row(
                      spacing: 8,
                      children: [
                        Expanded(child: input),
                        button,
                      ],
                    )
                  : Column(
                      spacing: 8,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [input, button],
                    );
            },
          ),
        ],
      ),
    );
  }
}
