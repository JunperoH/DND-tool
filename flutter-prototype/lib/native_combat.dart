import 'dart:convert';

import 'package:flutter/material.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'native_armorer.dart';
import 'native_attack_actions.dart';
import 'native_infusions.dart';
import 'native_mind_sharpener.dart';
import 'native_initiative.dart';
import 'native_genius.dart';
import 'native_glimmer.dart';
import 'native_guardian.dart';
import 'native_hound.dart';
import 'native_incoming_damage.dart';
import 'native_preset_editor.dart';
import 'native_bard_combat.dart';
import 'native_bard_colleges.dart';
import 'native_bard_creation.dart';
import 'native_bard_glamour.dart';
import 'native_bard_weapon.dart';
import 'native_bend_luck.dart';
import 'native_cavalcade.dart';
import 'native_class_actions.dart';
import 'native_combat_actions.dart';
import 'native_combat_activity.dart';
import 'native_combat_resources.dart';
import 'native_combat_workspace.dart';
import 'native_movement.dart';
import 'native_self_effects.dart';
import 'native_favored_use.dart';
import 'native_allied_healing.dart';
import 'native_cleric_combat.dart';
import 'native_cleric_battle.dart';
import 'native_cleric_domains.dart';
import 'native_concentration.dart';
import 'native_dimension_door.dart';
import 'native_draconic_presence.dart';
import 'native_death_saves.dart';
import 'native_checks.dart';
import 'native_saving_throws.dart';
import 'native_ranger_combat.dart';
import 'native_rest.dart';
import 'native_sorcerer_origins.dart';
import 'native_sorcerer_learning.dart';
import 'native_sorcerer_utility.dart';
import 'native_sorcery_spell_effects.dart';
import 'native_shadow_transform.dart';
import 'native_tinkering.dart';
import 'native_tool_checks.dart';
import 'native_winding_path.dart';
import 'native_spell_settlement.dart';
import 'native_cast_settlement.dart';
import 'native_spell_cast.dart';
import 'native_target_mark.dart';
import 'native_spell_preparation.dart';
import 'native_spellbook.dart';
import 'native_storm_fury.dart';
import 'native_trance.dart';
import 'native_ritual.dart';
import 'native_reincarnation.dart';
import 'native_revelation_flesh.dart';
import 'native_wizard_combat.dart';
import 'native_artificer_cantrips.dart';
import 'native_wild_shape.dart';
import 'native_wild_magic.dart';
import 'native_warping_implosion.dart';
import 'native_weapon_strike.dart';
import 'native_ui.dart';
import 'rules_client.dart';
import 'theme.dart';

typedef RunAction = Future<bool> Function(Json);
typedef RunCommand = Future<bool> Function(String, Json);

enum _CombatDock { resources, checks, activity }

enum _WorkspaceMode { rules, use, cast, effects, rest, saves, health, tactics }

class _SpellDraft {
  String? source, metamagic;
  bool editTargets = false;
  final options = SpellCastOptionsDraft();
}

class NativeCombat extends StatefulWidget {
  const NativeCombat({
    super.key,
    required this.engine,
    required this.character,
    required this.action,
    required this.patch,
    required this.command,
    required this.reincarnate,
    required this.repairSorcererLearning,
    required this.editCharacter,
    required this.busy,
    this.spellbook = false,
    this.openSpellbook,
    this.openCombat,
    this.restRequest = 0,
    this.checkRequest,
    this.sheetLayout,
    this.onInitiative,
    this.overviewStats,
    this.battleVisible = true,
    this.mobile = false,
  });
  final RulesClient engine;
  final Json character;
  final RunAction action;
  final RunAction patch;
  final RunCommand command;
  final RunAction reincarnate;
  final RunAction repairSorcererLearning;
  final VoidCallback editCharacter;
  final VoidCallback? openSpellbook, openCombat;
  final VoidCallback? onInitiative;
  final Character? overviewStats;
  final Widget Function(Widget overview, Widget content, Json view)?
  sheetLayout;
  final bool busy, spellbook, battleVisible;
  final bool mobile;
  final int restRequest;
  final ({int sequence, String skill})? checkRequest;
  @override
  State<NativeCombat> createState() => NativeCombatState();
}

class NativeCombatState extends State<NativeCombat> {
  final combatLayout = GlobalKey<NativeCombatLayoutState>();
  late Future<dynamic> combat = _load();
  String? castId;
  bool _compactCast = false;
  final slots = <String, String>{};
  final spellDrafts = <String, _SpellDraft>{};
  int hpAmount = 5;
  bool tempOpen = false;
  int tempAmount = 0;
  bool _spellManagementOpen = false;
  PreparationShortcut? _preparationShortcut;
  final _preparationAnchors = {'wizard': GlobalKey(), 'artificer': GlobalKey()};
  bool manageResources = false;
  bool replaceTempHp = false;
  late _CombatDock dock = widget.mobile
      ? _CombatDock.checks
      : _CombatDock.resources;
  late (_WorkspaceMode, String)? workspace = widget.restRequest > 0
      ? (_WorkspaceMode.rest, '')
      : null;
  final pins = <String>[];
  final concentrationDock = GlobalKey();
  final resourceSection = ExpansibleController();
  int hunterCheckRequest = 0;
  bool battleVisited = false;
  bool spellbookVisited = false;

  DesktopLanguage get language => context.language;
  bool get showingBattle => widget.battleVisible && !widget.spellbook;
  bool get _isArtificer => records(
    widget.character['classes'],
  ).any((row) => row['class_id'] == 'artificer');
  String l(String zh, String en) => language.text(zh, en);
  String name(Json row) => ruleName(row, language: language);
  String ring(Object? level) => circle(level, language: language);

  Future<dynamic> _load() =>
      widget.engine.call('/desktop/combat/${widget.character['id']}');

  Future<Json> _checkPreview(Json selection) async => jsonMap(
    await widget.engine.call(
      '/desktop/combat/${widget.character['id']}/ability-check-plan',
      method: 'POST',
      body: selection,
    ),
  );

  @override
  void initState() {
    super.initState();
    _rememberTabs();
    if (widget.checkRequest != null) _showChecksDock();
  }

  @override
  void dispose() {
    resourceSection.dispose();
    super.dispose();
  }

  void _rememberTabs() {
    battleVisited = battleVisited || showingBattle;
    spellbookVisited = spellbookVisited || widget.spellbook;
  }

  @override
  void didUpdateWidget(NativeCombat oldWidget) {
    super.didUpdateWidget(oldWidget);
    _rememberTabs();
    if (widget.character['revision'] != oldWidget.character['revision'])
      combat = _load();
    if (widget.restRequest > 0 && widget.restRequest != oldWidget.restRequest)
      workspace = (_WorkspaceMode.rest, '');
    if (widget.checkRequest != null &&
        widget.checkRequest != oldWidget.checkRequest) {
      hunterCheckRequest = 0;
      _showChecksDock();
    }
  }

  void _showChecksDock() {
    dock = _CombatDock.checks;
    workspace =
        widget.mobile &&
            combatLayout.currentState?.hasInlineTacticalDock != true
        ? (_WorkspaceMode.tactics, '')
        : null;
    if (widget.mobile) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) combatLayout.currentState?.revealTacticalDock();
      });
    }
  }

  void _openTactics() {
    final layout = combatLayout.currentState;
    if (layout?.hasInlineTacticalDock == true) {
      layout!.revealTacticalDock();
      return;
    }
    setState(() => workspace = (_WorkspaceMode.tactics, ''));
  }

  bool dismissMobileOverlay() {
    if (!showingBattle || workspace == null) return false;
    if (workspace?.$1 == _WorkspaceMode.tactics &&
        combatLayout.currentState?.hasInlineTacticalDock == true) {
      return false;
    }
    _closeWorkspace();
    return true;
  }

  void _openHunterCheck() {
    setState(() {
      _showChecksDock();
      hunterCheckRequest++;
    });
    if (widget.mobile) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final target = concentrationDock.currentContext;
      if (target != null) Scrollable.ensureVisible(target, alignment: .2);
    });
  }

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: combat,
    builder: (context, snapshot) {
      final view = jsonMap(snapshot.data);
      final updating = snapshot.connectionState != ConnectionState.done;
      final overview = _overview(view, updating);
      final layout = widget.sheetLayout;
      final Widget content;
      if (snapshot.hasError) {
        content = V4Panel(
          child: note(
            l(
              '战斗状态加载失败：${snapshot.error}',
              'Could not load combat: ${snapshot.error}',
            ),
            color: danger,
          ),
        );
      } else if (!snapshot.hasData) {
        content = const LinearProgressIndicator();
      } else if (layout != null) {
        content = Stack(
          children: [
            if (battleVisited)
              Visibility(
                key: const ValueKey('retained-battle'),
                visible: showingBattle,
                maintainState: true,
                child: _combatContent(view, updating, spellbook: false),
              ),
            if (spellbookVisited)
              Visibility(
                key: const ValueKey('retained-spellbook'),
                visible: widget.spellbook,
                maintainState: true,
                child: _combatContent(view, updating, spellbook: true),
              ),
          ],
        );
      } else if (showingBattle || widget.spellbook) {
        content = _combatContent(view, updating, spellbook: widget.spellbook);
      } else {
        content = const SizedBox.shrink();
      }
      if (layout != null) {
        final panel = !snapshot.hasData || snapshot.hasError
            ? Visibility(
                visible: showingBattle || widget.spellbook,
                child: content,
              )
            : content;
        return layout(overview, panel, view);
      }
      if (widget.spellbook || !snapshot.hasData || snapshot.hasError)
        return content;
      return Column(children: [overview, const SizedBox(height: 10), content]);
    },
  );

  Widget _combatContent(Json view, bool updating, {required bool spellbook}) {
    final classActions = jsonMap(view['classActions']);
    if (spellbook) {
      final casts = records(view['casts']);
      final currentCast =
          casts.where((cast) => cast['id'] == castId).firstOrNull ??
          casts.firstOrNull;
      final book = _spellList(view, currentCast, updating);
      if (widget.openCombat != null) return book;
      return Column(
        children: [
          _surgeAfterCast(
            view,
            jsonMap(jsonMap(classActions['sorcerer'])['surge']),
          ),
          _pendingLightning(view),
          NativeEyesOfTheDark(
            view: jsonMap(view['eyesOfTheDark']),
            command: widget.command,
            busy: widget.busy,
          ),
          book,
        ],
      );
    }
    final busy = widget.busy || updating;
    final druid = jsonMap(classActions['druid']);
    final shapeLimits = jsonMap(
      jsonMap(classActions['druidControls'])['limits'],
    );
    final retainedShape =
        jsonMap(druid['shape']).isNotEmpty && shapeLimits['enabled'] == false;
    final shortWindow =
        widget.mobile && MediaQuery.sizeOf(context).height < 480;
    return Column(
      children: [
        NativeCombatLayout(
          key: combatLayout,
          mobile: widget.mobile,
          tacticalWorkspace: workspace?.$1 == _WorkspaceMode.tactics,
          active: showingBattle,
          close: _closeWorkspace,
          workspace: _workspace(view, updating),
          actions: Column(
            children: [
              NativeDeathSaves(
                view: view,
                busy: busy,
                command: widget.command,
                action: widget.action,
              ),
              ..._combatNotices(view, busy),
              if (widget.mobile) ...[
                _mobileResources(view, updating, compact: shortWindow),
                SizedBox(height: shortWindow ? 6 : 10),
              ],
              _actionList(view, busy),
              if (retainedShape) ...[
                const SizedBox(height: 12),
                V4Panel(
                  key: const ValueKey('combat-retained-wild-shape'),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: 9,
                    children: [
                      PanelTitle(Icons.pets_outlined, l('荒野形态', 'Wild Shape')),
                      _wildShape(view, busy: busy),
                    ],
                  ),
                ),
              ],
            ],
          ),
          dockHeader: _tacticalHeader(view, updating),
          dockContent: _tacticalContent(view, updating),
        ),
      ],
    );
  }

  List<Widget> _combatNotices(Json view, bool busy) {
    final attire = jsonMap(view['armorNotice']);
    final stealth = records(attire['stealth']);
    final restriction =
        attire[context.language.isEnglish ? 'spellIssueEn' : 'spellIssue'];
    final tracked = view['turnMode'] == 'tracked';
    final encounter = jsonMap(jsonMap(view['initiative'])['encounter']);
    return [
      if (restriction is String || stealth.isNotEmpty) ...[
        V4Panel(
          key: const ValueKey('combat-armor-notice'),
          padding: const EdgeInsets.all(12),
          borderColor: danger,
          surfaceColor: warningSurface,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 4,
            children: [
              PanelTitle(
                Icons.shield_outlined,
                l('当前装备限制', 'Current armor effects'),
              ),
              if (restriction is String) ...[
                note(restriction, color: ink),
                note(
                  l(
                    '力量／敏捷相关的攻击、检定和豁免具有劣势；其他优势仍可与之抵消。',
                    'STR/DEX attacks, checks and saves have disadvantage; other advantage still cancels it.',
                  ),
                  color: ink,
                ),
              ],
              if (stealth.isNotEmpty)
                note(
                  l(
                    '敏捷（隐匿）劣势：${stealth.map((row) => row['name']).join('、')}',
                    'Dexterity (Stealth) disadvantage: ${stealth.map((row) => row['nameEn']).join(', ')}',
                  ),
                  color: ink,
                ),
            ],
          ),
        ),
        const SizedBox(height: 10),
      ],
      if (tracked) ...[
        V4Panel(
          key: const ValueKey('combat-tracked-notice'),
          padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 9),
          borderColor: warning,
          surfaceColor: warningSurface,
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            runSpacing: 4,
            children: [
              note(
                encounter.isEmpty
                    ? l(
                        '此角色启用了旧版回合追踪。',
                        'This character uses legacy turn tracking.',
                      )
                    : l(
                        '当前处于旧版回合追踪模式；切换后保留已掷结果。',
                        'Legacy turn tracking active; switching keeps recorded rolls.',
                      ),
                color: warning,
              ),
              actionButton(
                l('切至线下结算', 'Switch to tabletop'),
                busy ? null : () => _storeCombat({'turnMode': 'manual'}),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
      ],
    ];
  }

  Widget _tacticalHeader(Json view, bool updating) {
    final tabs = {
      if (!widget.mobile)
        _CombatDock.resources: (
          Icons.account_balance_wallet_outlined,
          l('资源池', 'Resources'),
        ),
      _CombatDock.checks: (Icons.casino_outlined, l('检定', 'Checks')),
      _CombatDock.activity: (Icons.history, l('战报', 'Activity')),
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!widget.mobile)
          KeyedSubtree(
            key: concentrationDock,
            child: _ongoingDock(view, updating),
          ),
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Container(
            padding: const EdgeInsets.all(3),
            decoration: BoxDecoration(
              color: context.v4Color(recess),
              border: Border.all(color: context.v4Color(hairline)),
              borderRadius: BorderRadius.circular(9),
            ),
            child: Row(
              children: [
                for (final tab in tabs.entries)
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 2),
                      child: ChoiceChip(
                        showCheckmark: false,
                        backgroundColor: Colors.transparent,
                        selectedColor: context.v4Color(panel),
                        side: BorderSide(
                          color: dock == tab.key
                              ? context.v4Color(frame)
                              : Colors.transparent,
                        ),
                        padding: EdgeInsets.zero,
                        labelPadding: const EdgeInsets.symmetric(horizontal: 2),
                        label: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(
                              tab.value.$1,
                              size: 14,
                              color: context.v4Color(
                                dock == tab.key ? gold : muted,
                              ),
                            ),
                            const SizedBox(width: 4),
                            Flexible(
                              child: Text(
                                tab.value.$2,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          ],
                        ),
                        selected: dock == tab.key,
                        onSelected: (_) => setState(() => dock = tab.key),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _resourceControls(Json view, bool updating) => NativeCombatResources(
    character: widget.character,
    view: view,
    busy: widget.busy || updating,
    managing: manageResources,
    toggleManagement: () => setState(() => manageResources = !manageResources),
    action: widget.action,
    openAction: (row) => _openAction(row, _WorkspaceMode.use),
  );

  Widget _mobileResources(Json view, bool updating, {required bool compact}) {
    final active = view['concentration']?.toString() ?? '';
    return V4Panel(
      padding: EdgeInsets.zero,
      child: ExpansionTile(
        key: const ValueKey('mobile-combat-resources'),
        controller: resourceSection,
        maintainState: true,
        minTileHeight: compact ? 48 : null,
        leading: const Icon(Icons.account_balance_wallet_outlined),
        title: Text(
          l('资源与专注', 'Resources & concentration'),
          key: concentrationDock,
        ),
        subtitle: active.isEmpty
            ? null
            : note(_concentrationOptions(view, active)[active]!, color: arcane),
        childrenPadding: const EdgeInsets.fromLTRB(8, 0, 8, 8),
        expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _ongoingDock(view, updating),
          const SizedBox(height: 8),
          _resourceControls(view, updating),
        ],
      ),
    );
  }

  Widget _tacticalContent(Json view, bool updating) => switch (dock) {
    _CombatDock.resources => _resourceControls(view, updating),
    _CombatDock.checks => NativeChecks(
      key: ValueKey((widget.checkRequest, hunterCheckRequest)),
      view: view,
      command: widget.command,
      busy: widget.busy || updating,
      preview: _checkPreview,
      quickSkills: true,
      inline: true,
      initialSkill: hunterCheckRequest > 0
          ? 'perception'
          : widget.checkRequest?.skill,
      openSaves: _openSaves,
    ),
    _CombatDock.activity => NativeCombatActivity(
      key: ValueKey((
        widget.character['id'],
        widget.character['build_revision'],
      )),
      view: view,
      features: records(widget.character['features']),
      loadFeatureRules: () async => records(
        await widget.engine.call('/desktop/features/${widget.character['id']}'),
      ),
      openCast: _openCastRecord,
      saveNote: _appendActivityNote,
      busy: widget.busy,
    ),
  };

  Map<String, String> _concentrationOptions(Json view, String active) {
    final tracker = jsonMap(view['concentrationTracker']);
    final options = {
      '': l('未专注', 'Not concentrating'),
      for (final row in records(tracker['options']))
        row['id'] as String: name(row),
    };
    if (!options.containsKey(active)) {
      final spell = records(
        view['spells'],
      ).where((row) => jsonMap(row['spell'])['spell_id'] == active).firstOrNull;
      options[active] = spell == null ? active : name(spell);
    }
    return options;
  }

  Widget _ongoingDock(Json view, bool updating) {
    final active = '${view['concentration'] ?? ''}';
    final tracker = jsonMap(view['concentrationTracker']);
    final options = _concentrationOptions(view, active);
    final effects = jsonMap(view['selfEffects']);
    final current = records(
      effects['records'],
    ).where((row) => row['suppressed'] != true).toList();
    final conditions = jsonList(effects['active']);
    final labels = jsonMap(effects['labels']);
    final busy = widget.busy || updating;
    return V4Panel(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 9,
            runSpacing: 6,
            children: [
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const V4Icon(
                    Icons.center_focus_strong,
                    size: 15,
                    color: brass,
                  ),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      l('专注与持续状态', 'Focus & ongoing'),
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ],
              ),
              Wrap(
                spacing: 5,
                children: [
                  _dockAction(
                    Icons.monitor_heart_outlined,
                    l('状态', 'Effects'),
                    _openEffects,
                    count: current.length,
                  ),
                  _dockAction(
                    Icons.nights_stay_outlined,
                    l('休息', 'Rest'),
                    jsonMap(view['rest']).isEmpty ? null : _openRest,
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 6),
          selector(
            l('专注追踪', 'Concentration tracker'),
            active,
            options,
            busy || tracker['canChange'] != true
                ? null
                : (value) {
                    if (value != null && value != active)
                      _storeCombat({'concentration': value});
                  },
          ),
          if (active.isNotEmpty)
            note(
              l(
                '专注 · ${options[active]}',
                'Concentration · ${options[active]}',
              ),
              color: arcane,
            ),
          if (current.isNotEmpty || conditions.isNotEmpty)
            Wrap(
              spacing: 6,
              runSpacing: 5,
              children: [
                for (final effect in current.take(4))
                  actionButton(name(effect), _openEffects),
                if (current.length > 4)
                  actionButton('+${current.length - 4}', _openEffects),
                if (current.isEmpty)
                  for (final condition in conditions.take(4))
                    actionButton(
                      pairedRuleText(labels[condition], language) ??
                          '$condition',
                      _openEffects,
                    ),
              ],
            ),
          NativeConcentration(
            check: jsonMap(view['concentrationCheck']),
            mindSharpener: jsonMap(view['mindSharpener']),
            busy: busy,
            command: widget.command,
          ),
        ],
      ),
    );
  }

  Widget _dockAction(
    IconData icon,
    String label,
    VoidCallback? open, {
    int count = 0,
  }) => OutlinedButton.icon(
    style: OutlinedButton.styleFrom(
      minimumSize: const Size(0, 32),
      padding: const EdgeInsets.symmetric(horizontal: 8),
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
    ),
    onPressed: open,
    icon: Icon(icon, size: 14),
    label: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(label),
        if (count > 0) ...[
          const SizedBox(width: 4),
          Tag('$count', color: brass),
        ],
      ],
    ),
  );

  Widget _affinityResistance(Json view, {bool? busy}) {
    final resistance = jsonMap(
      jsonMap(jsonMap(view['classActions'])['sorcerer'])['affinityResistance'],
    );
    if (resistance.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: V4Panel(
        child: Wrap(
          spacing: 8,
          runSpacing: 8,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Tag(
              l(
                '元素亲和 · ${damageNames[resistance['type']]}抗性 · 剩余 ${resistance['remainingSeconds']} 秒',
                'Elemental Affinity · ${damageName(resistance['type'], context.language)} resistance · ${resistance['remainingSeconds']} seconds remaining',
              ),
              color: arcane,
            ),
            actionButton(
              l('推进抗性计时', 'Advance resistance timer'),
              (busy ?? widget.busy)
                  ? null
                  : () async {
                      final data = await settleElapsedTime(
                        context,
                        l('元素亲和 · 游戏时间', 'Elemental Affinity · In-game time'),
                        initial: 60,
                      );
                      if (mounted && data != null)
                        await widget.command('advance-affinity-time', data);
                    },
            ),
          ],
        ),
      ),
    );
  }

  Widget _pendingLightning(Json view, {bool? busy}) {
    final pending = glimmerRecords(
      view,
    ).where((row) => row['closed'] != true && row['actualLightning'] == null);
    if (pending.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            PanelTitle(
              Icons.electric_bolt_outlined,
              l('待登记的闪电伤害', 'Unrecorded lightning damage'),
              color: arcane,
            ),
            for (final row in pending)
              GlimmerDamageReceipt(
                row: row,
                command: widget.command,
                busy: busy ?? widget.busy,
              ),
          ],
        ),
      ),
    );
  }

  Widget _surgeAfterCast(Json view, Json surge) {
    final pending =
        jsonMap(surge['window']).isNotEmpty ||
        records(surge['records']).any((record) => record['applied'] != true) ||
        records(surge['lightning']).any(
          (row) => records(
            row['targets'],
          ).any((target) => target['applied'] != true),
        ) ||
        records(surge['necrotic']).any((row) => row['healing'] == null) ||
        jsonMap(surge['polymorphSave']).isNotEmpty;
    if (!pending) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: V4Panel(
        child: NativeWildMagic(
          ability: 'wild-magic-surge',
          view: view,
          busy: widget.busy,
          command: widget.command,
        ),
      ),
    );
  }

  Widget _overview(Json view, bool updating) {
    final check = jsonMap(view['concentrationCheck']);
    final combatTab = showingBattle;
    if (widget.mobile && widget.sheetLayout != null) {
      return _mobileOverview(view, check);
    }
    final saves = jsonMap(view['savingThrows']);
    return Column(
      key: const ValueKey('combat-overview'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        _health(view, updating: updating, adjustable: combatTab),
        if (combatTab && savingThrowOptions(saves).isNotEmpty)
          NativeSavingThrowRibbon(
            plan: saves,
            command: widget.command,
            busy: widget.busy || updating,
            openAdvanced: _openSaves,
            shortcutsEnabled:
                workspace == null ||
                workspace?.$1 != _WorkspaceMode.saves &&
                    MediaQuery.sizeOf(context).width >= 1200,
          ),
        if (check['pending'] == true && widget.sheetLayout != null)
          OutlinedButton.icon(
            key: const ValueKey('pending-concentration-badge'),
            onPressed: _openConcentration,
            icon: const V4Icon(Icons.gpp_maybe_outlined, color: brass),
            label: V4Text(
              l(
                '受伤触发待处理专注豁免 · DC ${check['dc']} · 立即结算',
                'Pending concentration save · DC ${check['dc']} · Resolve now',
              ),
              color: brass,
            ),
          ),
      ],
    );
  }

  Widget _mobileOverview(Json view, Json check) {
    final vitals = jsonMap(view['vitals']);
    final hp = integer(vitals['hp'] ?? widget.character['current_hp']);
    final maximum = integer(vitals['maxHp'] ?? widget.character['max_hp']);
    final temporary = integer(vitals['tempHp'] ?? widget.character['temp_hp']);
    final armor = vitals['armorClass'] ?? widget.overviewStats?.armor ?? '—';
    final hpLabel = '$hp/$maximum' + (temporary > 0 ? ' +$temporary' : '');
    final status = check['pending'] == true;
    return Row(
      key: const ValueKey('combat-overview'),
      children: [
        Expanded(
          child: OutlinedButton.icon(
            key: const ValueKey('mobile-health'),
            style: _hudButtonStyle(hp <= maximum * .25 ? danger : brass),
            onPressed: () {
              widget.openCombat?.call();
              setState(() => workspace = (_WorkspaceMode.health, ''));
            },
            icon: const Icon(Icons.favorite_border, size: 18),
            label: Text('HP $hpLabel · AC $armor', maxLines: 2),
          ),
        ),
        if (status)
          IconButton(
            key: const ValueKey('pending-concentration-badge'),
            tooltip: l('专注豁免待结算', 'Concentration save pending'),
            onPressed: _openConcentration,
            icon: V4Icon(Icons.gpp_maybe_outlined, color: brass),
          ),
        if (showingBattle) ...[
          const SizedBox(width: 6),
          OutlinedButton.icon(
            key: const ValueKey('mobile-tactics'),
            style: _hudButtonStyle(),
            onPressed: _openTactics,
            icon: const Icon(Icons.history, size: 18),
            label: Text(l('检定 · 战报', 'Checks & log'), maxLines: 2),
          ),
        ],
      ],
    );
  }

  Widget _health(
    Json view, {
    required bool updating,
    required bool adjustable,
  }) {
    final vitals = jsonMap(view['vitals']);
    final life = vitals['life'] ?? widget.character['life_status'];
    final hp = integer(vitals['hp'] ?? widget.character['current_hp']);
    final maximum = integer(vitals['maxHp'] ?? widget.character['max_hp']);
    final temporary = integer(vitals['tempHp'] ?? widget.character['temp_hp']);
    final ratio = maximum > 0 ? (hp / maximum).clamp(0.0, 1.0) : 0.0;
    final healthColor = ratio <= .25 ? danger : (ratio <= .5 ? brass : success);
    final busy = widget.busy || updating;
    final canAdjust = !busy && life != 'dead';
    final validAmount = hpAmount > 0 && hpAmount <= 100000;
    final stats = widget.overviewStats;
    final compact = MediaQuery.sizeOf(context).width < 768;
    final extraHitPointDigits = ('$hp$maximum'.length - 4).clamp(0, 20);
    final extraTempDigits = ('$temporary'.length - 2).clamp(0, 10);
    final hpModule = Container(
      constraints: BoxConstraints(minHeight: compact ? 0 : 52),
      width: compact && stats != null ? double.infinity : null,
      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
      decoration: BoxDecoration(
        color: context.v4Color(panel),
        border: Border.all(
          color: context.v4Color(ratio <= .25 ? danger : hairline),
        ),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Wrap(
        spacing: 10,
        runSpacing: 6,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          SizedBox(
            width: 119.0 + 9 * extraHitPointDigits + 7 * extraTempDigits,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    V4Icon(Icons.favorite_border, color: healthColor, size: 13),
                    const SizedBox(width: 4),
                    V4Text(
                      l('生命', 'HP'),
                      color: muted,
                      style: const TextStyle(
                        fontSize: 12,
                        height: 1.25,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const Spacer(),
                    Text(
                      '$hp',
                      style: v4NumericStyle(17, weight: FontWeight.w700),
                    ),
                    V4Text(
                      '/$maximum',
                      color: muted,
                      style: v4NumericStyle(12),
                    ),
                    if (temporary > 0)
                      if (adjustable)
                        TextButton(
                          style: TextButton.styleFrom(
                            minimumSize: const Size(0, 24),
                            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                            padding: const EdgeInsets.symmetric(horizontal: 4),
                          ),
                          onPressed: canAdjust ? _toggleTempHp : null,
                          child: V4Text(
                            '+$temporary',
                            color: arcane,
                            style: v4NumericStyle(10),
                          ),
                        )
                      else
                        Padding(
                          padding: const EdgeInsets.only(left: 4),
                          child: V4Text(
                            '+$temporary',
                            color: arcane,
                            style: v4NumericStyle(10),
                          ),
                        ),
                  ],
                ),
                const SizedBox(height: 6),
                LinearProgressIndicator(
                  key: const ValueKey('combat-health-meter'),
                  value: ratio,
                  minHeight: 5,
                  borderRadius: BorderRadius.circular(4),
                  color: context.v4Color(healthColor),
                  backgroundColor: context.v4Color(recess),
                  semanticsLabel: l('生命值', 'Hit points'),
                ),
              ],
            ),
          ),
          if (adjustable)
            Wrap(
              spacing: 5,
              runSpacing: 5,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                SizedBox(
                  width: 48,
                  child: TextFormField(
                    key: const ValueKey('hp-amount'),
                    initialValue: hpAmount > 0 ? '$hpAmount' : '',
                    enabled: canAdjust,
                    textAlign: TextAlign.center,
                    style: v4NumericStyle(14),
                    decoration: InputDecoration(
                      isDense: true,
                      hintText: l('数值', 'Amount'),
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 7,
                      ),
                    ),
                    keyboardType: TextInputType.number,
                    onChanged: (value) =>
                        setState(() => hpAmount = int.tryParse(value) ?? 0),
                  ),
                ),
                OutlinedButton(
                  key: const ValueKey('take-damage'),
                  style: _hudButtonStyle(danger),
                  onPressed: !canAdjust || !validAmount
                      ? null
                      : () => widget.command('receive-damage', {
                          'amount': hpAmount,
                          'relentless':
                              jsonMap(view['damageOptions'])['relentless'] ==
                              true,
                        }),
                  child: Text(l('− 伤', '− Dmg')),
                ),
                OutlinedButton(
                  key: const ValueKey('heal-hp'),
                  style: _hudButtonStyle(success),
                  onPressed: !canAdjust || !validAmount
                      ? null
                      : () =>
                            widget.action({'type': 'heal', 'amount': hpAmount}),
                  child: Text(l('+ 治', '+ Heal')),
                ),
                if (tempOpen)
                  _tempHpControls(temporary, canAdjust, busy)
                else
                  TextButton.icon(
                    key: const ValueKey('edit-temp-hp'),
                    style: _hudButtonStyle(arcane),
                    onPressed: canAdjust ? _toggleTempHp : null,
                    icon: const Icon(Icons.auto_awesome, size: 13),
                    label: Text(
                      temporary > 0 ? l('调临命', 'Temp') : l('+临命', '+Temp'),
                    ),
                  ),
                if (widget.sheetLayout == null)
                  actionButton(
                    l('伤害类型与修正', 'Damage types & modifiers'),
                    canAdjust ? _openDamageOptions : null,
                  )
                else
                  IconButton(
                    style: _hudButtonStyle(),
                    tooltip: l('伤害类型与修正', 'Damage types & modifiers'),
                    onPressed: canAdjust ? _openDamageOptions : null,
                    icon: const Icon(Icons.tune, size: 16),
                  ),
              ],
            ),
        ],
      ),
    );
    if (stats == null) return hpModule;
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        hpModule,
        _vitalTiles(view, stats, compact: compact),
      ],
    );
  }

  ButtonStyle _hudButtonStyle([Color? tone]) => OutlinedButton.styleFrom(
    foregroundColor: tone == null ? null : context.v4Color(tone),
    minimumSize: widget.mobile ? const Size(48, 48) : const Size(0, 32),
    tapTargetSize: widget.mobile
        ? MaterialTapTargetSize.padded
        : MaterialTapTargetSize.shrinkWrap,
    padding: const EdgeInsets.symmetric(horizontal: 8),
    textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
  );

  void _toggleTempHp() => setState(() {
    tempOpen = !tempOpen;
    if (!tempOpen) tempAmount = 0;
  });

  Future<void> _saveTempHp(bool clear) async {
    final saved = await widget.action(
      clear
          ? {'type': 'clearTempHp'}
          : {
              'type': 'gainTempHp',
              'amount': tempAmount,
              'replace': replaceTempHp,
            },
    );
    if (saved && mounted && tempOpen) _toggleTempHp();
  }

  Widget _tempHpControls(int temporary, bool canAdjust, bool busy) =>
      DecoratedBox(
        decoration: BoxDecoration(
          color: context.v4Color(arcane).withValues(alpha: .09),
          borderRadius: BorderRadius.circular(5),
          border: Border.all(
            color: context.v4Color(arcane).withValues(alpha: .45),
          ),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              SizedBox(
                width: 56,
                child: TextFormField(
                  key: const ValueKey('temp-hp-amount'),
                  initialValue: tempAmount > 0 ? '$tempAmount' : '',
                  enabled: canAdjust,
                  style: v4NumericStyle(14),
                  decoration: InputDecoration(
                    isDense: true,
                    hintText: l('临命', 'Temp'),
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 6,
                      vertical: 6,
                    ),
                  ),
                  keyboardType: TextInputType.number,
                  onChanged: (value) =>
                      setState(() => tempAmount = int.tryParse(value) ?? 0),
                ),
              ),
              IconButton(
                key: const ValueKey('gain-temp-hp'),
                style: _hudButtonStyle(arcane),
                tooltip: l('增加临时生命', 'Gain temporary HP'),
                onPressed: canAdjust && tempAmount > 0 && tempAmount <= 100000
                    ? () => _saveTempHp(false)
                    : null,
                icon: const Icon(Icons.add, size: 17),
              ),
              if (temporary > 0)
                IconButton(
                  key: const ValueKey('clear-temp-hp'),
                  style: _hudButtonStyle(danger),
                  tooltip: l('清除临时生命', 'Clear temporary HP'),
                  onPressed: busy ? null : () => _saveTempHp(true),
                  icon: const Icon(Icons.backspace_outlined, size: 15),
                ),
              IconButton(
                style: _hudButtonStyle(),
                tooltip: l('收起临时生命', 'Close temporary HP'),
                onPressed: _toggleTempHp,
                icon: const Icon(Icons.close, size: 15),
              ),
            ],
          ),
        ),
      );

  Widget _vitalTiles(Json view, Character stats, {required bool compact}) {
    final vitals = jsonMap(view['vitals']);
    final active = '${view['concentration'] ?? ''}';
    final tracker = jsonMap(view['concentrationTracker']);
    final focus = records(
      tracker['options'],
    ).where((row) => row['id'] == active).firstOrNull;
    final rawFocus = records(
      widget.character['spells'],
    ).where((row) => row['spell_id'] == active).firstOrNull;
    final pending = jsonMap(view['concentrationCheck'])['pending'] == true;
    final self = jsonMap(view['selfEffects']);
    final conditions = jsonList(self['active']);
    final labels = jsonMap(self['labels']);
    final labelsText = conditions
        .map((id) => pairedRuleText(labels[id], language) ?? '$id')
        .join(' · ');
    final fly = vitals['fly'];
    final swim = vitals['swim'];
    final speed = '${vitals['speed'] ?? stats.speed} ft';
    final extraSpeed = [
      if (fly is num && fly > 0) l('飞 $fly ft', 'Fly $fly ft'),
      if (swim is num && swim > 0) l('游 $swim ft', 'Swim $swim ft'),
    ].join(' · ');
    final tiles = [
      _vitalTile(
        Icons.shield_outlined,
        l('护甲 AC', 'AC'),
        '${vitals['armorClass'] ?? stats.armor}',
        key: const ValueKey('overview-armor-class'),
        compact: compact,
        numeric: true,
      ),
      _vitalTile(
        Icons.bolt_outlined,
        l('先攻', 'Init'),
        signed(integer(vitals['initiative'] ?? stats.initiative)),
        key: const ValueKey('overview-initiative'),
        compact: compact,
        numeric: true,
        onTap: widget.onInitiative,
      ),
      _vitalTile(
        Icons.directions_walk,
        l('速度', 'Speed'),
        speed,
        key: const ValueKey('overview-speed'),
        compact: compact,
        numeric: true,
        color: muted,
        detail: extraSpeed,
      ),
      _vitalTile(
        Icons.center_focus_strong,
        l('专注', 'Concentration'),
        active.isEmpty
            ? l('未专注', 'None')
            : (focus ?? rawFocus) == null
            ? l('专注中', 'Active')
            : name((focus ?? rawFocus)!),
        key: const ValueKey('overview-concentration'),
        compact: compact,
        color: pending ? brass : (active.isEmpty ? muted : success),
        onTap: _openConcentration,
      ),
      _vitalTile(
        Icons.monitor_heart_outlined,
        l('状态', 'Conditions'),
        labelsText.isEmpty ? l('正常', 'Clear') : labelsText,
        key: const ValueKey('overview-effects'),
        compact: compact,
        color: labelsText.isEmpty ? muted : brass,
        onTap: _openOverviewEffects,
      ),
    ];
    const gap = 8.0;
    if (!compact) return Wrap(spacing: gap, runSpacing: gap, children: tiles);
    return LayoutBuilder(
      builder: (context, constraints) {
        final tileWidth = (constraints.maxWidth - 2 * gap) / 3;
        return Wrap(
          spacing: gap,
          runSpacing: gap,
          children: [
            for (final tile in tiles) SizedBox(width: tileWidth, child: tile),
          ],
        );
      },
    );
  }

  Widget _vitalTile(
    IconData icon,
    String label,
    String value, {
    required Key key,
    required bool compact,
    bool numeric = false,
    String detail = '',
    Color color = brass,
    VoidCallback? onTap,
  }) => Material(
    key: key,
    color: context.v4Color(panel),
    shape: RoundedRectangleBorder(
      side: BorderSide(
        color: context
            .v4Color(color == brass || color == muted ? hairline : color)
            .withValues(alpha: .75),
      ),
      borderRadius: BorderRadius.circular(8),
    ),
    child: InkWell(
      borderRadius: BorderRadius.circular(8),
      onTap: onTap,
      child: Container(
        constraints: BoxConstraints(minHeight: compact ? 48 : 52),
        padding: EdgeInsets.symmetric(
          horizontal: compact ? 8 : 11,
          vertical: 6,
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            V4Icon(icon, size: 15, color: color),
            const SizedBox(width: 7),
            Flexible(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 153),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  spacing: 3,
                  children: [
                    Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12,
                        height: 1.25,
                        color: context.v4Color(muted),
                      ),
                    ),
                    Text(
                      value,
                      overflow: TextOverflow.ellipsis,
                      maxLines: 1,
                      style: numeric
                          ? v4NumericStyle(
                              15,
                              weight: FontWeight.w700,
                            ).copyWith(height: 1.2)
                          : const TextStyle(
                              fontSize: 13,
                              height: 1.2,
                              fontWeight: FontWeight.w600,
                            ),
                    ),
                  ],
                ),
              ),
            ),
            if (detail.isNotEmpty && MediaQuery.sizeOf(context).width >= 1280)
              Padding(
                padding: const EdgeInsets.only(left: 6),
                child: Tag(detail),
              ),
          ],
        ),
      ),
    ),
  );

  Widget _rest(Json view, bool busy) {
    final plan = jsonMap(view['rest']);
    if (plan.isEmpty)
      return note(l('暂无休息记录。', 'Rest information is unavailable.'));
    return NativeRest(
      plan: plan,
      tracked: view['turnMode'] == 'tracked',
      busy: busy || plan['revision'] != widget.character['revision'],
      action: widget.action,
      prepare: jsonMap(view['preparations']).isNotEmpty
          ? widget.openSpellbook
          : null,
      showHeading: false,
    );
  }

  Widget _turnTracking(Json view, bool busy) => V4Panel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            actionButton(
              l('下一回合', 'Next turn'),
              busy ? null : () => _advanceTurn(view, false),
            ),
            actionButton(
              l('我的回合开始', 'Start my turn'),
              busy ? null : () => _advanceTurn(view, true),
            ),
          ],
        ),
        if (jsonMap(view['classActions']) case final state
            when state.isNotEmpty)
          note(
            l(
              '旧版回合追踪 · 第 ${state['turn']} 回合 · ${state['ownTurn'] == true ? '我的回合' : '其他生物'}',
              'Legacy turn tracking · Turn ${state['turn']} · ${state['ownTurn'] == true ? 'My turn' : 'Other creature'}',
            ),
          ),
      ],
    ),
  );

  Future<void> _advanceTurn(Json view, bool own) async {
    final state = jsonMap(view['classActions']);
    if (!own && state['raging'] == true) {
      var sustained = false;
      final choices = await settlementDialog(
        context,
        title: l('推进回合', 'Advance turn'),
        submit: l('下一回合', 'Next turn'),
        fields: (refresh) => [
          settlementCheck(
            l(
              '本回合满足狂暴的维持条件',
              'The conditions to sustain Rage were met this turn',
            ),
            sustained,
            (value) {
              sustained = value;
              refresh();
            },
          ),
        ],
        selection: () => {'sustainedRage': sustained},
      );
      if (!mounted || choices == null) return;
      await widget.command('next-turn', choices);
    } else if (own) {
      await widget.command('start-own-turn', {});
    } else {
      await widget.command('next-turn', {});
    }
  }

  void _openEffects() =>
      setState(() => workspace = (_WorkspaceMode.effects, ''));
  void _openDamageOptions() =>
      setState(() => workspace = (_WorkspaceMode.effects, 'damage'));
  void _openOverviewEffects() {
    widget.openCombat?.call();
    _openEffects();
  }

  void _openConcentration() {
    widget.openCombat?.call();
    if (widget.mobile) {
      resourceSection.expand();
    }
    _closeWorkspace();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final target = concentrationDock.currentContext;
      if (target != null)
        Scrollable.ensureVisible(
          target,
          alignment: .24,
          duration: const Duration(milliseconds: 180),
        );
    });
  }

  void _openRest() => setState(() => workspace = (_WorkspaceMode.rest, ''));
  void _openSaves() => setState(() => workspace = (_WorkspaceMode.saves, ''));

  Widget _effects(Json view, bool busy, {required bool showDamage}) {
    final tracked = view['turnMode'] == 'tracked';
    final classes = jsonMap(view['classActions']);
    final druid = jsonMap(classes['druid']);
    final surge = jsonMap(jsonMap(classes['sorcerer'])['surge']);
    final reincarnation = jsonMap(surge['reincarnation']);
    final actions = records(view['actions']);
    final alliedHealing = _alliedHealingPlan(view);
    final shapeRecords =
        jsonMap(druid['shape']).isNotEmpty ||
        jsonMap(druid['sequence']).isNotEmpty ||
        jsonMap(druid['rampage']).isNotEmpty ||
        [
          'targets',
          'specials',
          'droppedEquipment',
          'singleAttacks',
          'weaponHits',
          'inkClouds',
          'drains',
          'venom',
        ].any((key) => jsonList(druid[key]).isNotEmpty);
    final ownEffects = NativeSelfEffects(
      plan: jsonMap(view['selfEffects']),
      busy: busy,
      command: widget.command,
      initiallyExpanded: true,
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!showDamage) ownEffects,
        V4Panel(
          child: ExpansionTile(
            tilePadding: EdgeInsets.zero,
            initiallyExpanded: showDamage,
            expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
            title: Text(l('伤害类型与修正', 'Damage types & modifiers')),
            children: [
              NativeIncomingDamage(
                options: jsonMap(view['damageOptions']),
                initialAmount: hpAmount,
                busy:
                    busy ||
                    (jsonMap(view['vitals'])['life'] ??
                            widget.character['life_status']) ==
                        'dead',
                command: widget.command,
              ),
              settlementCheck(
                l(
                  '临时生命可替换已有数值',
                  'Allow new temporary HP to replace the current amount',
                ),
                replaceTempHp,
                (enabled) => setState(() => replaceTempHp = enabled),
              ),
            ],
          ),
        ),
        if (showDamage) ownEffects,
        if (tracked)
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
            title: Text(l('旧版回合追踪', 'Legacy turn tracking')),
            children: [
              _turnTracking(view, busy),
              NativeAttackActions(
                view: view,
                character: widget.character,
                command: widget.command,
                busy: busy,
              ),
            ],
          ),
        ExpansionTile(
          tilePadding: EdgeInsets.zero,
          expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
          title: Text(l('职业效果与待结算记录', 'Class effects & open records')),
          children: [
            NativeMovement(
              tracked: tracked,
              plan: jsonMap(view['movement']),
              speedEffects: jsonMap(view['speedEffects']),
              busy: busy,
              command: widget.command,
            ),
            NativeDimensionDoor(
              key: ValueKey(widget.character['id']),
              character: widget.character,
              view: view,
              readCandidates: () async => jsonMap(
                await widget.engine.call(
                  '/desktop/combat/${widget.character['id']}/dimension-door',
                ),
              ),
              readReview: (cast) async => jsonMap(
                await widget.engine.call(
                  '/characters/${widget.character['id']}/dimension-door-migration/${Uri.encodeComponent(cast)}',
                ),
              ),
              command: widget.command,
              busy: busy,
            ),
            NativeEyesOfTheDark(
              view: jsonMap(view['eyesOfTheDark']),
              command: widget.command,
              busy: busy,
            ),
            _affinityResistance(view, busy: busy),
            _manualEffects(view, busy),
            _pendingLightning(view, busy: busy),
            if (shapeRecords ||
                jsonMap(classes['druidControls']).isNotEmpty &&
                    !actions.any((row) => row['classAbility'] == 'wild-shape'))
              _wildShape(view, busy: busy),
            if (reincarnation.isNotEmpty)
              NativeReincarnation(
                character: widget.character,
                state: reincarnation,
                engine: widget.engine,
                busy: busy,
                commit: widget.reincarnate,
              ),
            if (surge.isNotEmpty)
              NativeWildMagic(
                ability: 'existing',
                view: view,
                command: widget.command,
                busy: busy,
              ),
            if (!tracked)
              NativeAttackActions(
                view: view,
                character: widget.character,
                command: widget.command,
                busy: busy,
              ),
            if (jsonMap(view['mindSharpener'])['known'] == true &&
                !actions.any((row) => row['classAbility'] == 'mind-sharpener'))
              V4Panel(
                child: NativeMindSharpener(
                  plan: jsonMap(view['mindSharpener']),
                  command: widget.command,
                  busy: busy,
                  classPanel: true,
                ),
              ),
            if (alliedHealing.isNotEmpty &&
                !actions.any(
                  (row) => row['sourceId'] == alliedHealing['feature'],
                ))
              V4Panel(child: _alliedHealing(view, busy: busy)),
            if (records(
              view['rituals'],
            ).any((row) => row['status'] == 'casting'))
              NativeRitual(view: view, command: widget.command, busy: busy),
            NativeBardWeaponEffects(view: view),
            if (NativeBardGlamour.hasEffects(view))
              NativeBardGlamour(
                character: widget.character,
                view: view,
                command: widget.command,
                busy: busy,
              ),
            if (NativeBardCreation.hasEffects(view))
              NativeBardCreation(
                character: widget.character,
                view: view,
                command: widget.command,
                busy: busy,
              ),
            ..._ongoingCollegeAndDomainReceipts(
              view,
              includeOwned: true,
              busy: busy,
            ),
          ],
        ),
      ],
    );
  }

  Widget _manualEffects(Json view, bool busy) {
    if (view['turnMode'] != 'manual') return const SizedBox.shrink();
    final state = jsonMap(view['classActions']);
    final effects = jsonMap(state['effects']);
    final monk = jsonMap(state['monk']);
    final surge = jsonMap(jsonMap(state['sorcerer'])['surge']);
    final surgeBoundary =
        surge['checkedTurn'] != null ||
        surge['manualOwnEnded'] == true ||
        jsonMap(surge['plant'])['active'] == true ||
        const [
          'regeneration',
          'recurring',
        ].any((name) => integer(jsonMap(surge[name])['seconds']) > 0);
    final reckless = effects['reckless'] == true;
    final dodge = monk['dodge'] == true;
    final step = monk['step'] != null;
    final bootsMoved = jsonMap(state['windingPath'])['current'] != null;
    final bard = jsonMap(state['bard']);
    final glamour = jsonMap(bard['glamour']);
    final nextTableTurn = state['bardTableTurnAvailable'] == true;
    final performanceBoundary =
        nextTableTurn ||
        records(glamour['vulnerable']).isNotEmpty ||
        integer(bard['flourishAc']) > 0;
    final collegeBoundary =
        jsonMap(jsonMap(state['cleric'])['battle'])['keeperUsed'] == true ||
        records(bard['unsettled']).isNotEmpty ||
        jsonMap(bard['infectious']).isNotEmpty;
    final newTurn =
        state['attackedThisTurn'] == true ||
        reckless ||
        dodge ||
        step ||
        surgeBoundary ||
        bootsMoved ||
        collegeBoundary ||
        performanceBoundary;
    final options = [
      if (reckless && effects['recklessAttackEnded'] != true)
        (
          'reckless-offense',
          l('本回合结束攻击优势', 'End this turn’s attack advantage'),
          null,
        ),
      if (reckless)
        ('reckless', l('结束全部鲁莽攻击效果', 'End all Reckless Attack effects'), null),
      if (dodge) ('dodge', l('结束闪避', 'End Dodge'), null),
      if (step) ('step', l('结束飞檐走壁', 'End Step of the Wind'), null),
      if (integer(monk['emptyBodyRounds']) > 0)
        ('empty-body', l('结束空灵体', 'End Empty Body'), null),
      if (surge['ownEndAvailable'] == true)
        (
          'surge-own-end',
          l('登记自身回合结束的浪涌', 'Record the surge at the end of my turn'),
          null,
        ),
      if (nextTableTurn)
        (
          'table-next-turn',
          l('登记场上其他生物的下一回合', 'Record the next turn of another creature'),
          null,
        ),
      for (final stun in records(monk['stuns']))
        (
          'stun',
          l('结束 ${stun['target']} 的震慑记录', 'End the stun on ${stun['target']}'),
          stun['id'],
        ),
    ];
    if (options.isEmpty && !newTurn) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: V4Panel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            PanelTitle(Icons.timer_outlined, l('手动效果管理', 'Manage effects')),
            if (reckless)
              note(
                effects['recklessAttackEnded'] == true
                    ? l(
                        '鲁莽攻击的自身优势已结束。敌人攻击你仍具有优势。',
                        'Your attack advantage from Reckless Attack has ended. Enemies still have advantage against you.',
                      )
                    : l(
                        '本回合力量近战攻击具有优势。敌人攻击你也具有优势。',
                        'Your melee Strength attacks have advantage this turn. Enemies also have advantage against you.',
                      ),
              ),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final (effect, label, id) in options)
                  actionButton(
                    label,
                    busy
                        ? null
                        : () => widget.command('manual-effect', {
                            'effect': effect,
                            if (id != null) 'effectId': id,
                          }),
                  ),
                if (newTurn)
                  actionButton(
                    l('确认自己的新回合', 'Confirm my new turn'),
                    busy
                        ? null
                        : () => widget.command('manual-effect', {
                            'effect': 'new-turn',
                          }),
                  ),
              ],
            ),
            if (newTurn)
              note(
                l(
                  '新回合结束鲁莽攻击、闪避和飞檐走壁，并重新准备首次攻击。',
                  'A new turn ends Reckless Attack, Dodge and Step of the Wind, and readies the first attack again.',
                ),
              ),
            if (surgeBoundary)
              note(
                l(
                  '新回合可再次检查浪涌，并结算回合开始时的浪涌效果。',
                  'A new turn enables another surge check and resolves any start-of-turn surges.',
                ),
              ),
            if (bootsMoved)
              note(
                l(
                  '折返之靴将重新登记新回合的位置。',
                  'Boots of the Winding Path will track your position at the start of the new turn.',
                ),
              ),
            if (collegeBoundary)
              note(
                l(
                  '恢复守魂者的回合机会，结束上回合的扰神之词和启悟传播反应。',
                  'Ready Keeper of Souls and end previous-turn Unsettling Words and Infectious Inspiration opportunities.',
                ),
              ),
            if (performanceBoundary)
              note(
                l(
                  '更新绝对统御，结束到期的不息之舞和剑舞。',
                  'Update Unbreakable Majesty and end expired Irrepressible Dance and Flourish effects.',
                ),
              ),
          ],
        ),
      ),
    );
  }

  void _openCastRecord(String id, {bool compact = false}) {
    setState(() {
      castId = id;
      _compactCast = compact;
      if (!widget.spellbook) workspace = (_WorkspaceMode.cast, id);
    });
  }

  void _closeWorkspace() => setState(() => workspace = null);

  void _openAction(Json row, _WorkspaceMode mode) => setState(() {
    final id = row['id'] as String;
    if ((mode, combatSlotId(row, slots[id])) case (
      _WorkspaceMode.use,
      final slot?,
    )) {
      slots[id] = slot;
    }
    workspace = (mode, id);
  });

  void _pickSlot(String rowId, String slot) =>
      setState(() => slots[rowId] = slot);

  Widget _actionList(Json view, bool busy) => NativeCombatActions(
    view: view,
    selected: workspace?.$1 == _WorkspaceMode.cast ? null : workspace?.$2,
    slots: slots,
    setSlot: _pickSlot,
    inspect: (row) => _openAction(row, _WorkspaceMode.rules),
    use: (row) => _openAction(row, _WorkspaceMode.use),
    favorite: (row) => _favorite(row, view),
    busy: busy,
    mobile: widget.mobile,
    tools: _presetTools(view, busy),
  );

  Widget? _workspace(Json view, bool updating) {
    final intent = workspace;
    if (intent == null) return null;
    final (mode, id) = intent;
    final busy = widget.busy || updating;
    if (mode == _WorkspaceMode.health || mode == _WorkspaceMode.tactics) {
      final health = mode == _WorkspaceMode.health;
      return NativeCombatWorkspace(
        key: ValueKey(intent),
        mobile: widget.mobile,
        title: health
            ? l('生命与状态', 'Health & status')
            : l('检定与战报', 'Checks & log'),
        icon: health ? Icons.favorite_border : Icons.history,
        close: _closeWorkspace,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (health) ...[
              _health(view, updating: updating, adjustable: true),
              NativeSavingThrowRibbon(
                plan: jsonMap(view['savingThrows']),
                command: widget.command,
                busy: busy,
                openAdvanced: _openSaves,
                shortcutsEnabled: true,
              ),
              OutlinedButton.icon(
                icon: const Icon(Icons.hotel_outlined),
                label: Text(l('短休 / 长休', 'Short / Long Rest')),
                onPressed: busy ? null : _openRest,
              ),
            ] else ...[
              _tacticalHeader(view, updating),
              _tacticalContent(view, updating),
            ],
          ],
        ),
      );
    }
    if (mode == _WorkspaceMode.rest) {
      return NativeCombatWorkspace(
        key: ValueKey(intent),
        mobile: widget.mobile,
        title: l('休息与生命骰', 'Rest & hit dice'),
        icon: Icons.hotel_outlined,
        close: _closeWorkspace,
        child: _rest(view, busy),
      );
    }
    if (mode == _WorkspaceMode.effects) {
      return NativeCombatWorkspace(
        key: ValueKey(intent),
        mobile: widget.mobile,
        title: l('状态与进阶工具', 'Effects & combat tools'),
        icon: Icons.monitor_heart_outlined,
        close: _closeWorkspace,
        child: _effects(view, busy, showDamage: id == 'damage'),
      );
    }
    if (mode == _WorkspaceMode.saves) {
      return NativeCombatWorkspace(
        key: ValueKey(intent),
        mobile: widget.mobile,
        title: l('高级豁免', 'Advanced save options'),
        icon: Icons.shield_outlined,
        close: _closeWorkspace,
        child: NativeAdvancedSavingThrow(
          plan: jsonMap(view['savingThrows']),
          view: view,
          command: widget.command,
          busy: busy,
        ),
      );
    }
    if (mode == _WorkspaceMode.cast) {
      final cast = records(
        view['casts'],
      ).where((row) => row['id'] == id).firstOrNull;
      return NativeCombatWorkspace(
        key: ValueKey(intent),
        mobile: widget.mobile,
        title: cast == null
            ? l('施法结算', 'Cast resolution')
            : l('${name(cast)} · 施法结算', '${name(cast)} · Resolve cast'),
        icon: Icons.receipt_long_outlined,
        close: _closeWorkspace,
        child: cast == null
            ? updating
                  ? const LinearProgressIndicator()
                  : note(
                      l(
                        '这条施法记录已不可用。',
                        'This cast record is no longer available.',
                      ),
                    )
            : _castDetails(
                cast,
                view,
                showHeading: false,
                compact: _compactCast,
                updating: updating,
              ),
      );
    }
    final actions = [...records(view['actions']), ...records(view['spells'])];
    final row = actions.where((row) => row['id'] == id).firstOrNull;
    if (row == null) {
      return NativeCombatWorkspace(
        key: ValueKey(intent),
        mobile: widget.mobile,
        title: l('行动与法术', 'Actions & spells'),
        icon: Icons.bolt_outlined,
        close: _closeWorkspace,
        child: note(l('这个行动已不可用。', 'This action is no longer available.')),
      );
    }
    final isSpell = combatSpell(row);
    final using = mode == _WorkspaceMode.use;
    final canUse = canOpenCombatAction(row);
    final pinned = pins.contains(id);
    return NativeCombatWorkspace(
      key: ValueKey(id),
      mobile: widget.mobile,
      title: name(row),
      icon: isSpell ? Icons.auto_awesome_outlined : Icons.menu_book_outlined,
      close: _closeWorkspace,
      controls: Wrap(
        spacing: 6,
        runSpacing: 5,
        children: [
          ChoiceChip(
            label: Text(isSpell ? l('法术说明', 'Spell info') : l('规则说明', 'Rules')),
            selected: !using,
            onSelected: (_) => _openAction(row, _WorkspaceMode.rules),
          ),
          if (canUse)
            ChoiceChip(
              label: Text(
                isSpell
                    ? l('施放与配置', 'Cast & options')
                    : l('使用与掷骰', 'Use & roll'),
              ),
              selected: using,
              onSelected: (_) => _openAction(row, _WorkspaceMode.use),
            ),
          FilterChip(
            avatar: Icon(
              pinned ? Icons.push_pin : Icons.push_pin_outlined,
              size: 15,
            ),
            label: Text(pinned ? l('已固定对照', 'Pinned') : l('固定对照', 'Pin')),
            selected: pinned,
            onSelected: (pin) => setState(() {
              if (pin) {
                pins.add(id);
                if (pins.length > 2) pins.removeAt(0);
              } else {
                pins.remove(id);
              }
            }),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (using && canUse)
            isSpell
                ? _spellDetail(row, view, showRules: false, updating: updating)
                : _actionUse(row, view)
          else
            _actionRules(row),
          if (pins.isNotEmpty) ...[
            const SizedBox(height: 13),
            const Divider(),
            PanelTitle(
              Icons.push_pin_outlined,
              l('固定对照栏', 'Pinned comparison'),
            ),
            for (final pin in actions.where((row) => pins.contains(row['id'])))
              ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                title: Text(name(pin)),
                subtitle: note(
                  ['timing', 'range', 'roll', 'damage']
                      .map((field) => combatSummary(pin, language)[field])
                      .whereType<String>()
                      .where((value) => value.isNotEmpty)
                      .join(' · '),
                ),
                onTap: () => _openAction(pin, _WorkspaceMode.rules),
                trailing: IconButton(
                  tooltip: l('取消固定', 'Unpin'),
                  icon: const Icon(Icons.close, size: 17),
                  onPressed: () => setState(() => pins.remove(pin['id'])),
                ),
              ),
          ],
        ],
      ),
    );
  }

  Widget _actionRules(Json row) {
    final data = combatSpell(row) ? _spellInfo(row) : row;
    final summary = combatSummary(row, language);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            if (combatSpell(row))
              Tag(ring(jsonMap(row['spell'])['level']), color: arcane),
            for (final field in [
              'timing',
              'range',
              'roll',
              'damage',
              'duration',
              'cost',
              'availability',
            ])
              if (summary[field] case final String text when text.isNotEmpty)
                Tag(
                  text,
                  color: field == 'availability' || field == 'damage'
                      ? danger
                      : muted,
                ),
          ],
        ),
        const SizedBox(height: 10),
        if (description(data, language: language) case final text
            when text.isNotEmpty)
          SelectableText(text)
        else
          note(
            l('这项行动没有附带规则说明。', 'No rules text is available for this action.'),
          ),
        if ((language.isEnglish
                ? data['higher_level_en']
                : data['higher_level_zh'])
            case final String text when text.isNotEmpty) ...[
          const SizedBox(height: 8),
          note(text),
        ],
      ],
    );
  }

  Future<bool> _appendActivityNote(String text) {
    final state = jsonMap(widget.character['combat_state_json']);
    return _storeCombat({
      'notes': [
        {
          'id': requestId(),
          'at': DateTime.now().toUtc().toIso8601String(),
          'text': text,
        },
        ...records(state['notes']).take(19),
      ],
    });
  }

  Widget _wildShape(Json view, {Key? key, bool? busy}) => NativeWildShape(
    key: key,
    loadForms: () async => jsonMap(
      await widget.engine.call(
        '/characters/${widget.character['id']}/wild-shape-forms',
      ),
    ),
    loadDamagePreview: (input) async => jsonMap(
      await widget.engine.call(
        '/desktop/combat/${widget.character['id']}/natural-damage-plan',
        method: 'POST',
        body: input,
      ),
    ),
    character: widget.character,
    view: view,
    command: widget.command,
    busy: busy ?? widget.busy,
  );

  Json _alliedHealingPlan(Json view) => jsonMap(
    jsonMap(jsonMap(view['classActions'])['sorcerer'])['alliedHealing'],
  );

  Widget _alliedHealing(Json view, {bool? busy}) => NativeAlliedHealing(
    key: ValueKey(('allied-healing', widget.character['id'])),
    plan: _alliedHealingPlan(view),
    turn: integer(jsonMap(view['classActions'])['turn']),
    busy: busy ?? widget.busy,
    command: widget.command,
  );

  Widget _actionUse(Json row, Json view) => Wrap(
    spacing: 7,
    runSpacing: 7,
    children: [
      if (const [
        'arcane-recovery',
        'spell-mastery',
        'signature-spell',
      ].contains(row['classAbility']))
        NativeWizardCombat(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          revision: widget.character['revision'],
          view: view,
          command: widget.command,
          action: widget.action,
          busy: widget.busy,
        )
      else if (row['classAbility'] == 'wild-shape')
        _wildShape(view, key: ValueKey(row['id']))
      else if (row['classAbility'] == 'flash-of-genius')
        NativeGenius(
          key: ValueKey(row['id']),
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (row['classAbility'] == 'magical-guidance')
        NativeMagicalGuidance(
          checks: jsonMap(view['checks']),
          command: widget.command,
          preview: _checkPreview,
          busy: widget.busy,
          openChecks: () => setState(_showChecksDock),
          geniusPlan: jsonMap(jsonMap(view['classActions'])['genius']),
        )
      else if (row['classAbility'] == 'initiative')
        NativeInitiative(
          key: ValueKey(row['id']),
          view: view,
          command: widget.command,
          turnMode: (mode) => _storeCombat({'turnMode': mode}),
          busy: widget.busy,
          openRest: _openRest,
        )
      else if (row['classAbility'] == 'winding-path')
        NativeWindingPath(
          key: ValueKey(row['id']),
          view: view,
          command: widget.command,
          busy: widget.busy,
          openRest: _openRest,
        )
      else if (row['classAbility'] == 'magical-tinkering')
        NativeTinkering(
          key: ValueKey(row['id']),
          options: jsonMap(jsonMap(view['classActions'])['tinkering']),
          command: widget.command,
          busy: widget.busy,
        )
      else if (row['sourceId'] == toolExpertiseFeature)
        NativeToolCheck(
          key: ValueKey(row['id']),
          plan: jsonMap(jsonMap(view['checks'])['toolCheck']),
          command: widget.command,
          busy: widget.busy,
          feature: true,
        )
      else if (row['classAbility'] == 'infuse-item')
        NativeInfusions(
          key: ValueKey(row['id']),
          view: view,
          command: widget.command,
          busy: widget.busy,
          openRest: _openRest,
        )
      else if (row['classAbility'] == 'mind-sharpener')
        NativeMindSharpener(
          key: ValueKey(row['id']),
          plan: jsonMap(view['mindSharpener']),
          command: widget.command,
          busy: widget.busy,
          classPanel: true,
        )
      else if (NativeWildMagic.supported.contains(row['classAbility']))
        NativeWildMagic(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (NativeSorcererUtility.supported.contains(row['classAbility']))
        NativeSorcererUtility(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (NativeSorcererOrigins.supported.contains(row['classAbility']))
        NativeSorcererOrigins(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (row['classAbility'] == 'storm-fury')
        NativeStormFury(
          key: ValueKey(row['id']),
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (row['classAbility'] == 'trance-of-order')
        NativeTrance(
          key: ValueKey(row['id']),
          view: view,
          preview: (fields) async => jsonMap(
            await widget.engine.call(
              '/desktop/combat/${widget.character['id']}/incoming-attack-plan',
              method: 'POST',
              body: fields,
            ),
          ),
          command: widget.command,
          busy: widget.busy,
        )
      else if (row['classAbility'] == 'warping-implosion')
        NativeWarpingImplosion(
          key: ValueKey(row['id']),
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (row['classAbility'] == 'revelation-in-flesh')
        NativeRevelationFlesh(
          key: ValueKey(row['id']),
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (NativeShadowTransform.supported.contains(row['classAbility']))
        NativeShadowTransform(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (row['classAbility'] == 'draconic-presence')
        NativeDraconicPresence(
          key: ValueKey(row['id']),
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (row['classAbility'] == 'bend-luck')
        NativeBendLuck(
          key: ValueKey(row['id']),
          view: view,
          readTargets: () async => records(
            jsonMap(
              await widget.engine.call(
                '/desktop/combat/${widget.character['id']}/bend-luck-targets',
              ),
            )['candidates'],
          ),
          command: widget.command,
          busy: widget.busy,
        )
      else if (row['sourceId'] != null &&
          row['sourceId'] == _alliedHealingPlan(view)['feature'])
        _alliedHealing(view)
      else if (row['classAbility'] == 'clockwork-cavalcade')
        NativeCavalcade(
          key: ValueKey(row['id']),
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (row['classAbility'] == 'hound-of-ill-omen')
        NativeHound(
          key: ValueKey(row['id']),
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (NativeArmorer.supported.contains(row['classAbility']))
        NativeArmorer(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          character: widget.character,
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (row['classAbility'] == 'perfected-guardian')
        NativeGuardian(
          key: ValueKey(row['id']),
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (row['classAbility'] == 'perfected-infiltrator')
        NativeGlimmer(
          key: ValueKey(row['id']),
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (NativeRangerCombat.supported.contains(row['classAbility']))
        NativeRangerCombat(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (NativeBardWeapon.supports(row['classAbility']))
        NativeBardWeapon(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (NativeBardGlamour.supports(row['classAbility']))
        NativeBardGlamour(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          character: widget.character,
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (NativeBardCreation.supports(row['classAbility']))
        NativeBardCreation(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          character: widget.character,
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (NativeBardColleges.supports(row['classAbility']))
        NativeBardColleges(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          character: widget.character,
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (NativeBardCombat.supported.contains(row['classAbility']))
        NativeBardCombat(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          character: widget.character,
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (NativeClericBattle.supports(row['classAbility']))
        NativeClericBattle(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          character: widget.character,
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (NativeClericDomains.supports(row['classAbility']))
        NativeClericDomains(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (NativeClericCombat.supports(row['classAbility']))
        NativeClericCombat(
          key: ValueKey(row['id']),
          ability: '${row['classAbility']}',
          character: widget.character,
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (row['classAbility'] != null)
        NativeClassAction(
          key: ValueKey(row['id']),
          action: row,
          character: widget.character,
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (jsonMap(row['weapon']).isNotEmpty)
        NativeWeaponStrike(
          key: ValueKey(row['id']),
          row: row,
          view: view,
          command: widget.command,
          busy: widget.busy,
        )
      else if (row['attackFeature'] == true)
        note(
          '${row['sourceId']}'.contains('war-magic') ||
                  '${row['sourceId']}'.contains('battle-magic')
              ? l(
                  '施放符合条件的法术后，从本次施法记录继续结算附赠攻击。',
                  'After casting an eligible spell, open its cast record to resolve your bonus attack.',
                )
              : l(
                  '在攻击动作中开始逐击结算。',
                  'Resolve each strike from the Attack action.',
                ),
        )
      else if (jsonMap(row['preset'])['sourceType'] == 'custom')
        if (jsonMap(row['preset'])['attack'] == true)
          _customAttackActions(row, view)
        else
          actionButton(
            l('掷预设效果', 'Roll preset effect'),
            widget.busy ? null : () => _rollPreset(row),
            primary: true,
          ),
      actionButton(
        jsonList(view['favorites']).contains(row['id'])
            ? l('取消收藏', 'Remove from favorites')
            : l('收藏', 'Add to favorites'),
        widget.busy ? null : () => _favorite(row, view),
      ),
    ],
  );

  List<Widget> _ongoingCollegeAndDomainReceipts(
    Json view, {
    bool includeOwned = false,
    bool? busy,
  }) {
    final blocked = busy ?? widget.busy;
    final actions = (includeOwned ? const <Json>[] : records(view['actions']))
        .map((row) => row['classAbility'])
        .toSet();
    final classActions = jsonMap(view['classActions']);
    final cleric = jsonMap(classActions['cleric']);
    final clericFeatures = jsonMap(classActions['clericFeatures']);
    final battle = jsonMap(cleric['battle']);
    final domains = jsonMap(cleric['domains']);
    final intervention = jsonMap(cleric['intervention']);
    final channelAreas = records(cleric['areas']);
    final channelHealing = records(cleric['healing']);
    final channelReceipts = {
      for (final receipt in [...channelAreas, ...channelHealing])
        receipt['ability'],
      if (intervention['attempt'] != null) NativeClericCombat.intervention,
    };
    final bard = jsonMap(classActions['bard']);
    final social = jsonMap(bard['social']);
    final influences = records(social['influences']);
    final withoutClericAction = {
      'wrath-of-the-storm': records(battle['storms']).isNotEmpty,
      'sentinel-death-door': records(battle['sentinels']).isNotEmpty,
      'keeper-of-souls': records(battle['souls']).isNotEmpty,
    };
    final withoutBardAction = {
      'unsettling-words': records(bard['unsettled']).isNotEmpty,
      'infectious-inspiration': jsonMap(bard['infectious']).isNotEmpty,
      'universal-speech': records(social['speech']).isNotEmpty,
      'words-of-terror': influences.any((row) => row['kind'] == 'terror'),
      'shadow-lore': influences.any((row) => row['kind'] == 'lore'),
      'mantle-of-whispers':
          records(social['shadows']).isNotEmpty ||
          jsonMap(social['disguise']).isNotEmpty,
    };
    return [
      if (integer(clericFeatures['level']) >= 2 || channelReceipts.isNotEmpty)
        NativeClericTime(
          intervention: intervention,
          command: widget.command,
          busy: blocked,
        ),
      for (final ability in channelReceipts)
        if (NativeClericCombat.supports(ability) && !actions.contains(ability))
          V4Panel(
            child: NativeClericCombat(
              ability: '$ability',
              view: view,
              character: widget.character,
              command: widget.command,
              busy: blocked,
              receiptsOnly: true,
            ),
          ),
      for (final entry in withoutClericAction.entries)
        if (entry.value && !actions.contains(entry.key))
          V4Panel(
            child: NativeClericBattle(
              ability: entry.key,
              view: view,
              character: widget.character,
              command: widget.command,
              busy: blocked,
              receiptsOnly: true,
            ),
          ),
      if (records(domains['graves']).isNotEmpty &&
          !actions.contains('path-to-grave'))
        V4Panel(
          child: NativeClericDomains(
            ability: 'path-to-grave',
            view: view,
            command: widget.command,
            busy: blocked,
            receiptsOnly: true,
          ),
        ),
      for (final entry in withoutBardAction.entries)
        if (entry.value && !actions.contains(entry.key))
          V4Panel(
            child: NativeBardColleges(
              ability: entry.key,
              view: view,
              character: widget.character,
              command: widget.command,
              busy: blocked,
              receiptsOnly: true,
            ),
          ),
    ];
  }

  Widget _customAttackActions(Json row, Json view) {
    final preset = jsonMap(row['preset']);
    final combat = jsonMap(widget.character['combat_state_json']);
    final current = records(
      jsonMap(combat['classState'])['customAttacks'],
    ).where((entry) => entry['presetId'] == preset['id']).firstOrNull;
    final damage = jsonMap(current?['damage']);
    return Wrap(
      spacing: 7,
      runSpacing: 7,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        if (current != null)
          NativeGuidedStrike.attack(
            attackId: current['attackId'],
            view: view,
            command: widget.command,
            busy: widget.busy,
          ),
        if (current != null)
          NativeFavoredUse(
            id: current['attackId'],
            view: view,
            command: widget.command,
            busy: widget.busy,
            evidence: current['favoredByGods'] == null
                ? null
                : jsonMap(current['favoredByGods']),
          ),
        if (current == null ||
            damage.isNotEmpty ||
            current['outcome'] == 'miss')
          actionButton(
            l('预设攻击', 'Preset attack'),
            widget.busy
                ? null
                : () async {
                    final data = await spellAttackChoice(
                      context,
                      {},
                      {},
                      title: l('预设攻击', 'Preset attack'),
                      existingTargets: markedAttackTargets(view),
                    );
                    if (!mounted || data == null) return;
                    await widget.command('custom-preset-attack', {
                      'presetId': preset['id'],
                      ...data,
                    });
                  },
            primary: true,
          ),
        if (current != null &&
            damage.isEmpty &&
            current['outcome'] == 'pending')
          for (final choice in {
            'hit': l('命中伤害', 'Hit damage'),
            'critical': l('重击伤害', 'Critical damage'),
            'miss': l('未命中', 'Miss'),
          }.entries)
            actionButton(
              choice.value,
              widget.busy
                  ? null
                  : () async {
                      final riders = choice.key == 'miss'
                          ? const <String, dynamic>{}
                          : await clericAttackDamage(context, view, row, {
                              'id': current['attackId'],
                              'target': current['target'],
                            }, weapon: false);
                      if (!mounted || riders == null) return;
                      await widget.command('custom-preset-result', {
                        'attackId': current['attackId'],
                        'outcome': choice.key,
                        'enabled': preset['enabledParts'] ?? [],
                        if (riders['cleric'] != null)
                          'cleric': riders['cleric'],
                      });
                    },
            ),
        if (current != null && damage.isNotEmpty && damage['applied'] != true)
          actionButton(
            l('应用预设伤害', 'Apply preset damage'),
            widget.busy
                ? null
                : () => widget.command('custom-preset-applied', {
                    'attackId': current['attackId'],
                    'damageId': damage['id'],
                    'appliedOnTargetSheet': true,
                  }),
          ),
      ],
    );
  }

  Future<void> _rollPreset(Json row) async {
    final preset = jsonMap(row['preset']);
    final parts = records(preset['parts']);
    final enabled = {
      for (final part in parts)
        if (part['enabled'] == true) part['id'],
    };
    var critical = false;
    final choice = await settlementDialog(
      context,
      title: name(row),
      submit: l('掷骰', 'Roll'),
      fields: (refresh) => [
        for (final part in parts)
          if (part['optional'] == true)
            settlementCheck(
              '${name(part)}${part['condition'] == '' ? '' : ' · ${part['condition']}'}',
              enabled.contains(part['id']),
              (value) {
                if (value) {
                  enabled.add(part['id']);
                } else {
                  enabled.remove(part['id']);
                }
                refresh();
              },
            )
          else
            note(
              '${name(part)} · ${part['count']}d${part['die']} ${damageName(part['damageType'], language)}',
            ),
        if (parts.any((part) => part['critical'] == true))
          settlementCheck(l('本次适用重击骰', 'Use critical damage dice'), critical, (
            value,
          ) {
            critical = value;
            refresh();
          }),
      ],
      selection: () =>
          parts.any(
            (part) => part['optional'] != true || enabled.contains(part['id']),
          )
          ? {
              'presetId': preset['id'],
              'enabled': enabled.toList(),
              'critical': critical,
            }
          : null,
    );
    if (!mounted || choice == null) return;
    final before = widget.character;
    try {
      final rolled = jsonMap(
        await widget.engine.call(
          '/desktop/combat/${before['id']}/roll-preset',
          method: 'POST',
          body: choice,
        ),
      );
      if (!mounted) return;
      if (widget.character['revision'] != before['revision'] ||
          widget.character['id'] != before['id']) {
        throw StateError(
          l(
            '角色已更新，请查看最新状态后重新投掷。',
            'The character changed. Review the latest state and roll again.',
          ),
        );
      }
      final history = records(jsonMap(before['combat_state_json'])['history']);
      await _storeCombat({
        'history': [rolled, ...history.take(19)],
      });
    } catch (error) {
      if (mounted)
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('$error')));
    }
  }

  Widget _spellList(Json view, Json? latest, bool updating) {
    final overview = jsonMap(view['spellbook']);
    final profile = jsonMap(view['profileProjection']);
    final actions = {for (final row in records(view['spells'])) row['id']: row};
    final spells = overview['entries'] == null
        ? actions.values
              .where((row) => row['id'] == 'spell:${row['spellId']}')
              .toList()
        : records(overview['entries']);
    final polymorphed = profile['form'] == 'polymorph';
    final busy = widget.busy || updating || polymorphed;
    final learning = jsonMap(view['sorcererLearning']);
    final cantrips = jsonMap(view['artificerCantrips']);
    final preparations = jsonMap(view['preparations']);
    final tracksRituals =
        _isArtificer ||
        preparations.containsKey('wizard') ||
        records(view['rituals']).isNotEmpty;
    final canManage =
        learning.isNotEmpty ||
        cantrips.isNotEmpty ||
        preparations.isNotEmpty ||
        tracksRituals;
    final book = NativeSpellbook(
      mobile: widget.mobile,
      spells: [
        for (final row in spells)
          {...row, 'castUnavailable': !actions.containsKey(row['id'])},
      ],
      resources: records(overview['resources'] ?? view['resources']),
      overview: {
        ...overview,
        if (profile['spellcasting'] != null) 'stats': profile['spellcasting'],
      },
      notice: polymorphed
          ? l(
              '变形期间可以查阅本体法术，恢复原形后可施法。',
              'You can read your original spells during Polymorph. Return to your original form to cast.',
            )
          : null,
      busy:
          widget.busy ||
          updating ||
          (jsonMap(view['vitals'])['life'] ??
                  widget.character['life_status']) ==
              'dead',
      adjust: (row, spend) => widget.action(spellSlotAdjustment(row, spend)),
      detail: (row) {
        final action = actions[row['id']];
        return widget.openCombat == null && action != null
            ? _spellDetail(action, view)
            : ruleDetail(_spellInfo(row), embedded: true);
      },
      openCasting: widget.openCombat == null
          ? null
          : (row) {
              final action = actions[row['id']];
              if (action == null) return;
              _openAction(action, _WorkspaceMode.use);
              widget.openCombat!();
            },
      openPreparation: preparations.isEmpty ? null : _openSpellPreparation,
      management: canManage || widget.openCombat != null
          ? V4Panel(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Semantics(
                    expanded: _spellManagementOpen,
                    child: ListTile(
                      key: const ValueKey('spellbook-management'),
                      minTileHeight: 40,
                      contentPadding: EdgeInsets.zero,
                      title: V4Text(
                        l('准备、学习与仪式管理', 'Preparation, learning & rituals'),
                        color: brass,
                      ),
                      trailing: Icon(
                        _spellManagementOpen
                            ? Icons.expand_less
                            : Icons.expand_more,
                      ),
                      onTap: () => setState(
                        () => _spellManagementOpen = !_spellManagementOpen,
                      ),
                    ),
                  ),
                  Visibility(
                    visible: _spellManagementOpen,
                    maintainState: true,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      spacing: 9,
                      children: [
                        if (!canManage)
                          note(
                            l(
                              '当前角色没有可管理的法术准备、学习或仪式项目。',
                              'This character has no spell preparation, learning or rituals to manage.',
                            ),
                          ),
                        if (learning.isNotEmpty)
                          NativeSorcererLearning(
                            learning: learning,
                            revision: widget.character['revision'] as int?,
                            busy: busy,
                            command: widget.command,
                            edit: widget.editCharacter,
                            repair: widget.repairSorcererLearning,
                          ),
                        if (cantrips.isNotEmpty)
                          NativeArtificerCantrips(
                            plan: cantrips,
                            busy: busy,
                            command: widget.command,
                          ),
                        for (final source in const ['artificer', 'wizard'])
                          if (preparations[source] != null)
                            NativeSpellPreparation(
                              key: ValueKey(('spell-preparation', source)),
                              source: source,
                              plan: jsonMap(preparations[source]),
                              busy: busy,
                              titleKey: _preparationAnchors[source]!,
                              shortcut: _preparationShortcut?.source == source
                                  ? _preparationShortcut
                                  : null,
                              focusItems: source == 'artificer'
                                  ? records(
                                          jsonMap(
                                            view['spellCasting'],
                                          )['focus'],
                                        )
                                        .where((row) => row['held'] == true)
                                        .toList()
                                  : const [],
                              spellNames: {
                                for (final row in spells)
                                  '${row['spellId']}': row,
                              },
                              command: widget.command,
                            ),
                        if (tracksRituals)
                          for (final source in const ['wizard', 'artificer'])
                            NativeRitual(
                              source: source,
                              showEmpty: source == 'artificer' && _isArtificer,
                              view: view,
                              command: widget.command,
                              busy: busy,
                            ),
                      ],
                    ),
                  ),
                ],
              ),
            )
          : null,
    );
    if (latest == null || widget.openCombat != null) return book;
    return Column(
      children: [
        book,
        const SizedBox(height: 10),
        _castDetails(
          latest,
          view,
          compact: _compactCast && castId == latest['id'],
          updating: updating,
        ),
      ],
    );
  }

  void _openSpellPreparation(String source, String spell) {
    final anchor = _preparationAnchors[source];
    if (anchor == null) return;
    setState(() {
      _spellManagementOpen = true;
      _preparationShortcut = (
        source: source,
        spell: spell,
        sequence: (_preparationShortcut?.sequence ?? 0) + 1,
      );
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !widget.spellbook) return;
      final target = anchor.currentContext;
      if (target != null) Scrollable.ensureVisible(target, alignment: .22);
    });
  }

  List<CombatActionTool> _presetTools(Json view, bool busy) {
    final presets = records(view['presets']);
    return [
      (
        onPressed: busy || presets.length >= 40 ? null : () => _editPreset(),
        icon: Icons.add,
        label: l('新建预设', 'New preset'),
      ),
      if (presets.isNotEmpty)
        (
          label: l('管理预设', 'Manage presets'),
          icon: Icons.edit_outlined,
          onPressed: busy ? null : () => _presets(view),
        ),
    ];
  }

  Future<bool> _storeCombat(Json fields) {
    final raw = jsonMap(widget.character['combat_state_json']);
    return widget.patch({
      'combat_state_json': jsonEncode({...raw, ...fields}),
    });
  }

  Future<void> _favorite(Json entry, Json view) async {
    final id = entry['id'];
    final current = jsonList(view['favorites']);
    await _storeCombat({
      'favoritesConfigured': true,
      'favorites': [
        ...current.where((it) => it != id),
        if (!current.contains(id)) id,
      ],
    });
  }

  Future<void> _editPreset({Json? entry, Json? existing}) async {
    try {
      final draft = await editCombatPreset(
        context,
        action: entry,
        existing: existing,
      );
      if (draft == null || !mounted) return;
      final combat = jsonMap(widget.character['combat_state_json']);
      final presets = records(combat['presets']);
      final current = jsonList(combat['favorites']);
      final id = 'preset:${draft['id']}';
      await _storeCombat({
        'presets': [...presets.where((row) => row['id'] != draft['id']), draft],
        'favoritesConfigured': true,
        'favorites': [...current.where((it) => it != id), id],
      });
    } catch (error) {
      if (mounted)
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('$error')));
    }
  }

  Future<void> _presets(Json view) async {
    final items = records(view['presets']);
    final choice = await showDialog<(String, Json)>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l('管理行动预设', 'Manage action presets')),
        content: SizedBox(
          width: 520,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (final row in items)
                  ListTile(
                    title: Text(name(row)),
                    trailing: Wrap(
                      spacing: 8,
                      children: [
                        actionButton(
                          l('编辑', 'Edit'),
                          () => Navigator.pop(context, ('edit', row)),
                        ),
                        actionButton(
                          l('删除', 'Delete'),
                          () => Navigator.pop(context, ('delete', row)),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text(l('关闭', 'Close')),
          ),
        ],
      ),
    );
    if (choice == null || !mounted) return;
    final (action, item) = choice;
    if (action == 'edit') {
      await _editPreset(existing: item);
    } else if (await confirm(
      context,
      l('删除预设', 'Delete preset'),
      l('移除 ${name(item)}。', 'Remove ${name(item)}.'),
      action: l('删除', 'Delete'),
    )) {
      await _storeCombat({
        'presets': items.where((row) => row['id'] != item['id']).toList(),
        'favorites': jsonList(
          view['favorites'],
        ).where((id) => id != 'preset:${item['id']}').toList(),
      });
    }
  }

  Json _spellInfo(Json entry) {
    final spell = jsonMap(entry['spell']);
    return {
      ...spell,
      ...entry,
      'description_zh': spell['desc_zh'] ?? entry['description'],
      'description_en': entry['descriptionEn'] ?? spell['desc_en'],
      'name_en': entry['nameEn'] ?? spell['name_en'],
    };
  }

  Widget _spellDetail(
    Json entry,
    Json view, {
    bool showRules = true,
    bool updating = false,
  }) {
    final rowId = entry['id'] as String;
    final draft = spellDrafts.putIfAbsent(rowId, _SpellDraft.new);
    final spell = jsonMap(entry['spell']);
    final sources = jsonList(entry['sources']);
    final allSlots = records(entry['slots']);
    final selectedSlot = combatSlotId(entry, slots[rowId]);
    final slot = allSlots.where((row) => row['id'] == selectedSlot).firstOrNull;
    final hasSlots = allSlots.any((row) => integer(row['remaining']) > 0);
    final choices = records(view['metamagic'])
        .where(
          (choice) =>
              !const [
                'symbol',
                'glyph-of-warding',
              ].contains(entry['spellId']) ||
              !const ['careful', 'heightened'].contains(choice['id']),
        )
        .toList();
    final forcedSource =
        slot?['psionicSorcery'] == true || slot?['shadowDarkness'] == true
        ? 'sorcerer'
        : slot?['wizardCasting'] != null
        ? 'wizard'
        : null;
    final currentSource =
        forcedSource ??
        (sources.contains(draft.source)
            ? draft.source
            : sources.length == 1
            ? sources.single as String
            : null);
    final sourceNeeded = sources.length > 1 && currentSource == null;
    final currentMeta = choices.any((row) => row['id'] == draft.metamagic)
        ? draft.metamagic
        : null;
    final lv = integer(spell['level']);
    final busy = widget.busy || updating;
    final allowed =
        !busy &&
        entry['unavailable'] != true &&
        !sourceNeeded &&
        (lv == 0 || integer(slot?['remaining']) > 0);
    final defaultTargets = jsonMap(
      (language.isEnglish ? entry['defaultTargetsEn'] : null) ??
          entry['defaultTargets'],
    );
    final save = jsonMap(entry['save']);
    final casting = jsonMap(view['spellCasting']);
    final visionRule = jsonMap(entry['targetVisibility']);
    final canEditTargets =
        !const [
          'symbol',
          'glyph-of-warding',
          'hex',
          'hunters-mark',
        ].contains(entry['spellId']) &&
        save['selfOnly'] != true &&
        visionRule['fogRequired'] != true &&
        visionRule['surgeSave'] != true &&
        (defaultTargets.isNotEmpty ||
            save.isNotEmpty ||
            visionRule['visibleTarget'] == true &&
                jsonMap(casting['targetVisibility'])['sightSourceId'] !=
                    null) &&
        !const ['twinned', 'careful', 'heightened'].contains(currentMeta);
    final data = _spellInfo(entry);
    final marks = records(view['casts']).where(
      (row) =>
          row['spellId'] == entry['spellId'] &&
          (row['canBindMark'] == true || jsonMap(row['mark']).isNotEmpty),
    );
    final base = _castFields(
      entry,
      slot,
      currentSource,
      currentMeta,
      defaultTargets,
    );
    Future<void> cast(Json selection) async {
      final revision = widget.character['revision'];
      if (selectedSlot != null) slots[rowId] = selectedSlot;
      final id = requestId();
      if (await widget.action({
            'type': 'resolveClassAction',
            'requestId': id,
            'expectedRevision': revision,
            'selection': {'ability': 'cast-spell', ...selection},
          }) &&
          mounted) {
        spellDrafts.remove(rowId);
        _openCastRecord(id, compact: true);
      }
    }

    final controls = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (entry['unavailable'] == true)
          note(
            l('当前施法来源不可用。', 'This casting source is currently unavailable.'),
            color: danger,
          ),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            if (sources.length > 1)
              SizedBox(
                width: 155,
                child: selector<String>(
                  l('施法职业', 'Casting class'),
                  currentSource,
                  {
                    for (final value in sources)
                      value as String: _className(value),
                  },
                  busy || forcedSource != null
                      ? null
                      : (value) => setState(() => draft.source = value),
                ),
              ),
            if (choices.isNotEmpty)
              SizedBox(
                width: 165,
                child: selector<String>(
                  l('超魔', 'Metamagic'),
                  currentMeta ?? '',
                  {
                    '': l('无', 'None'),
                    for (final row in choices) row['id'] as String: name(row),
                  },
                  busy
                      ? null
                      : (value) => setState(() => draft.metamagic = value),
                ),
              ),
          ],
        ),
        const SizedBox(height: 10),
        if (lv > 0)
          if (!hasSlots)
            note(l('没有可用法术位。', 'No available spell slots.'), color: danger)
          else if (selectedSlot == null)
            note(l('请选择本次施法使用的法术位。', 'Choose a slot for this cast.'))
          else if (integer(slot?['remaining']) <= 0)
            note(
              l(
                '所选法术位已用尽或失效，请选择其他法术位。',
                'The selected slot is spent or unavailable. Choose a different slot.',
              ),
              color: danger,
            ),
        if (sourceNeeded)
          note(l('请选择本次施法使用的职业。', 'Choose the casting class for this spell.')),
        NativeSpellCastOptions(
          key: ValueKey(rowId),
          draft: draft.options,
          entry: data,
          casting: casting,
          base: base,
          slot: slot,
          caster: '${widget.character['name'] ?? ''}',
          enabled: allowed,
          busy: busy,
          followup: marks.isEmpty
              ? null
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: 8,
                  children: [
                    for (final record in marks)
                      NativeTargetMark(
                        key: ValueKey(record['id']),
                        cast: record,
                        command: widget.command,
                        busy: busy,
                        language: language,
                        checks: jsonMap(view['checks']),
                        checkPreview: _checkPreview,
                        checkGenius: jsonMap(
                          jsonMap(view['classActions'])['genius'],
                        ),
                        openHunterCheck: _openHunterCheck,
                      ),
                  ],
                ),
          slotPicker: lv == 0
              ? null
              : combatSlotPicker(
                  context,
                  entry,
                  slots[rowId],
                  busy
                      ? null
                      : (value) {
                          if (value != null) _pickSlot(rowId, value);
                        },
                ),
          editTargets: draft.editTargets && canEditTargets,
          submit: cast,
          actions: [
            if (canEditTargets)
              actionButton(
                draft.editTargets
                    ? l('使用默认目标', 'Use default targets')
                    : save.isEmpty
                    ? l('设置施法目标', 'Set cast targets')
                    : l('设置豁免目标', 'Set saving throw targets'),
                busy
                    ? null
                    : () => setState(
                        () => draft.editTargets = !draft.editTargets,
                      ),
              ),
            actionButton(
              jsonList(view['favorites']).contains(entry['id'])
                  ? l('取消收藏', 'Remove from favorites')
                  : l('收藏', 'Add to favorites'),
              busy ? null : () => _favorite(entry, view),
            ),
            if (jsonMap(entry['preset']).isEmpty)
              actionButton(
                l('保存为预设', 'Save as preset'),
                busy ? null : () => _editPreset(entry: entry),
              ),
          ],
        ),
        NativeRitual(
          entry: entry,
          showEmpty: _isArtificer && spell['ritual'] == 1,
          view: view,
          command: widget.command,
          busy: busy,
        ),
      ],
    );
    return showRules
        ? ruleDetail(
            data,
            tags: [
              Tag(ring(lv), color: arcane),
              if (spell['range'] case final String range) Tag(range),
              if (spell['duration'] case final String duration) Tag(duration),
            ],
            footer: controls,
          )
        : controls;
  }

  String _className(Object key) {
    for (final row in records(widget.character['classes'])) {
      if (row['class_id'] == key) {
        return name({
          'name_zh': row['class_name_zh'],
          'name_en': row['class_name_en'],
          'id': key,
        });
      }
    }
    return '$key';
  }

  Json _castFields(
    Json entry,
    Json? slot,
    String? source,
    String? meta,
    Json targets,
  ) {
    return {
      'spellId': entry['spellId'],
      if (jsonMap(entry['preset']).isNotEmpty)
        'presetId': jsonMap(entry['preset'])['id'],
      if (slot?['psionicSorcery'] == true || slot?['shadowDarkness'] == true)
        'castingClass': 'sorcerer'
      else if (slot?['wizardCasting'] != null)
        'castingClass': 'wizard'
      else if (source != null)
        'castingClass': source,
      if (slot != null) ...{
        'slotLevel': slot['level'],
        if (slot['psionicSorcery'] == true)
          'psionicSorcery': true
        else if (slot['shadowDarkness'] == true)
          'shadowDarkness': true
        else if (slot['wizardCasting'] != null)
          'wizardCasting': slot['wizardCasting']
        else
          'pool': slot['pact'] == true
              ? 'pact'
              : slot['created'] == true
              ? 'created'
              : 'regular',
      },
      if (meta != null && meta.isNotEmpty) 'metamagic': meta,
      if (targets.isNotEmpty) 'targets': targets,
    };
  }

  Widget _castDetails(
    Json cast,
    Json view, {
    bool showHeading = true,
    bool compact = false,
    bool updating = false,
  }) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      NativeCastSettlement(
        key: ValueKey(cast['id']),
        language: language,
        cast: cast,
        command: widget.command,
        busy: widget.busy || updating,
        checks: jsonMap(view['checks']),
        checkPreview: _checkPreview,
        checkGenius: jsonMap(jsonMap(view['classActions'])['genius']),
        openHunterCheck: _openHunterCheck,
        showHeading: showHeading,
        compact: compact,
        onOpenCast: _openCastRecord,
      ),
      NativeAttackActions(
        view: view,
        character: widget.character,
        castId: cast['id'],
        command: widget.command,
        busy: widget.busy,
      ),
    ],
  );
}
