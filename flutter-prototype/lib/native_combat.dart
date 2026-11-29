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

enum _WorkspaceMode { rules, use, cast, effects, rest, saves }

class _SpellDraft {
  String? source, metamagic;
  String targets = '';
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
  final bool busy, spellbook;
  @override
  State<NativeCombat> createState() => _NativeCombatState();
}

class _NativeCombatState extends State<NativeCombat> {
  late Future<dynamic> combat = _load();
  String? castId;
  final slots = <String, String>{};
  final spellDrafts = <String, _SpellDraft>{};
  int hpAmount = 0;
  int actionTab = 1;
  bool favoritesOnly = false;
  bool manageResources = false;
  bool replaceTempHp = false;
  _CombatDock dock = _CombatDock.resources;
  (_WorkspaceMode, String)? workspace;
  final pins = <String>[];

  DesktopLanguage get language => context.language;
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
  void didUpdateWidget(NativeCombat oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.character['revision'] != oldWidget.character['revision'])
      combat = _load();
  }

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: combat,
    builder: (context, snapshot) {
      if (snapshot.hasError)
        return V4Panel(
          child: note(
            l(
              '战斗状态加载失败：${snapshot.error}',
              'Could not load combat: ${snapshot.error}',
            ),
            color: danger,
          ),
        );
      if (!snapshot.hasData) return const LinearProgressIndicator();
      final view = jsonMap(snapshot.data);
      final updating = snapshot.connectionState != ConnectionState.done;
      final casts = records(view['casts']);
      final currentCast =
          casts.where((cast) => cast['id'] == castId).firstOrNull ??
          casts.firstOrNull;
      final surge = jsonMap(
        jsonMap(jsonMap(view['classActions'])['sorcerer'])['surge'],
      );
      final reincarnation = jsonMap(surge['reincarnation']);
      final eyes = NativeEyesOfTheDark(
        view: jsonMap(view['eyesOfTheDark']),
        command: widget.command,
        busy: widget.busy,
      );
      if (widget.spellbook) {
        return Column(
          children: [
            _surgeAfterCast(view, surge),
            _pendingLightning(view),
            eyes,
            _spellList(view, currentCast, updating),
          ],
        );
      }
      return Column(
        children: [
          _health(view),
          const SizedBox(height: 10),
          NativeSavingThrowRibbon(
            plan: jsonMap(view['savingThrows']),
            command: widget.command,
            busy: widget.busy || updating,
            openAdvanced: _openSaves,
            shortcutsEnabled:
                workspace == null ||
                workspace?.$1 != _WorkspaceMode.saves &&
                    MediaQuery.sizeOf(context).width >= 1200,
          ),
          const SizedBox(height: 10),
          NativeCombatLayout(
            close: _closeWorkspace,
            workspace: _workspace(view, updating),
            actions: Column(
              children: [
                NativeDeathSaves(
                  view: view,
                  busy: widget.busy,
                  command: widget.command,
                  action: widget.action,
                ),
                if (reincarnation.isNotEmpty)
                  NativeReincarnation(
                    character: widget.character,
                    state: reincarnation,
                    engine: widget.engine,
                    busy: widget.busy,
                    commit: widget.reincarnate,
                  ),
                const SizedBox(height: 12),
                V4Panel(
                  child: Wrap(
                    spacing: 7,
                    runSpacing: 7,
                    children: [
                      ChoiceChip(
                        label: Text(l('施法结算', 'Cast resolution')),
                        selected: actionTab == 0,
                        onSelected: (_) => setState(() => actionTab = 0),
                      ),
                      ChoiceChip(
                        label: Text(l('行动与法术', 'Actions & spells')),
                        selected: actionTab == 1,
                        onSelected: (_) => setState(() => actionTab = 1),
                      ),
                      ChoiceChip(
                        label: Text(l('职业动作', 'Class actions')),
                        selected: actionTab == 2,
                        onSelected: (_) => setState(() => actionTab = 2),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                if (actionTab == 0) ...[
                  _surgeAfterCast(view, surge),
                  _pendingLightning(view),
                  _castHistory(casts, currentCast),
                  const SizedBox(height: 12),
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
                    busy: widget.busy,
                  ),
                ],
                if (actionTab == 1) ...[
                  _presetBar(view, showFavorites: false),
                  _actionList(view),
                ],
                if (actionTab == 2) _features(view),
              ],
            ),
            dock: _tacticalDock(view, updating),
          ),
        ],
      );
    },
  );

  Widget _tacticalDock(Json view, bool updating) {
    final tabs = {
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
        _ongoingDock(view, updating),
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final tab in tabs.entries)
                ChoiceChip(
                  avatar: Icon(tab.value.$1, size: 15),
                  label: Text(tab.value.$2),
                  selected: dock == tab.key,
                  onSelected: (_) => setState(() => dock = tab.key),
                ),
            ],
          ),
        ),
        switch (dock) {
          _CombatDock.resources => _resources(view),
          _CombatDock.checks => NativeChecks(
            view: view,
            command: widget.command,
            busy: widget.busy,
            preview: _checkPreview,
            quickSkills: true,
            openSaves: _openSaves,
          ),
          _CombatDock.activity => NativeCombatActivity(
            view: view,
            features: records(widget.character['features']),
            openCast: _openCastRecord,
            saveNote: _appendActivityNote,
            busy: widget.busy,
          ),
        },
      ],
    );
  }

  Widget _ongoingDock(Json view, bool updating) {
    final active = '${view['concentration'] ?? ''}';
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
          PanelTitle(
            Icons.center_focus_strong,
            l('专注与持续状态', 'Focus & ongoing'),
            color: arcane,
          ),
          Wrap(
            spacing: 6,
            runSpacing: 5,
            children: [
              actionButton(l('状态', 'Effects'), _openEffects),
              actionButton(
                l('休息', 'Rest'),
                jsonMap(view['rest']).isEmpty ? null : _openRest,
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

  Widget _health(Json view) {
    final vitals = jsonMap(view['vitals']);
    final life = vitals['life'] ?? widget.character['life_status'];
    final hp = vitals['hp'] ?? widget.character['current_hp'] ?? 0;
    final maximum = vitals['maxHp'] ?? widget.character['max_hp'] ?? 0;
    final temporary = integer(vitals['tempHp'] ?? widget.character['temp_hp']);
    return V4Panel(
      child: Wrap(
        spacing: 9,
        runSpacing: 8,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          const V4Icon(Icons.favorite_border, color: success, size: 20),
          Text(
            l('生命 $hp / $maximum', 'HP $hp / $maximum'),
            style: const TextStyle(fontWeight: FontWeight.bold),
          ),
          if (temporary > 0)
            Tag(
              l('+$temporary 临时生命', '+$temporary temporary HP'),
              color: arcane,
            ),
          SizedBox(
            width: 80,
            child: TextField(
              decoration: InputDecoration(hintText: l('数值', 'Amount')),
              keyboardType: TextInputType.number,
              onChanged: (value) =>
                  setState(() => hpAmount = int.tryParse(value) ?? 0),
            ),
          ),
          actionButton(
            l('− 伤', '− Damage'),
            widget.busy || hpAmount <= 0 || hpAmount > 100000 || life == 'dead'
                ? null
                : () => widget.command('receive-damage', {
                    'amount': hpAmount,
                    'relentless':
                        jsonMap(view['damageOptions'])['relentless'] == true,
                  }),
          ),
          actionButton(
            l('伤害类型与修正', 'Damage types & modifiers'),
            widget.busy || life == 'dead' ? null : _openDamageOptions,
          ),
          actionButton(
            l('+ 治', '+ Heal'),
            widget.busy || hpAmount <= 0
                ? null
                : () => widget.action({'type': 'heal', 'amount': hpAmount}),
          ),
          actionButton(
            l('临时生命', 'Temporary HP'),
            widget.busy || hpAmount <= 0
                ? null
                : () => widget.action({
                    'type': 'gainTempHp',
                    'amount': hpAmount,
                    'replace': replaceTempHp,
                  }),
          ),
        ],
      ),
    );
  }

  Widget _resources(Json view) => V4Panel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: PanelTitle(
                Icons.account_balance_wallet_outlined,
                l('资源', 'Resources'),
              ),
            ),
            TextButton(
              onPressed: () =>
                  setState(() => manageResources = !manageResources),
              child: Text(
                manageResources ? l('收起', 'Collapse') : l('管理', 'Manage'),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        for (final row in records(view['resources']))
          ListTile(
            dense: true,
            title: Text(
              '${(language.isEnglish ? row['labelEn'] : null) ?? row['label']} · ${ring(row['level'])}',
            ),
            trailing: _resourceCount(
              integer(row['remaining']),
              integer(row['total']),
              (use) => widget.action(spellSlotAdjustment(row, use)),
            ),
          ),
        for (final row in jsonMap(
          widget.character['feature_resources_json'],
        ).entries) ...[
          if (jsonMap(row.value)['inactive'] != true)
            ListTile(
              dense: true,
              title: Text(name({'id': row.key, ...jsonMap(row.value)})),
              trailing: _resourceCount(
                integer(jsonMap(row.value)['max']) -
                    integer(jsonMap(row.value)['used']),
                integer(jsonMap(row.value)['max']),
                (use) => widget.action({
                  'type': use ? 'useFeatureResource' : 'returnFeatureResource',
                  'resourceId': row.key,
                }),
              ),
            ),
        ],
      ],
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
            actionButton(
              l('切至线下结算', 'Switch to tabletop tracking'),
              busy ? null : () => _storeCombat({'turnMode': 'manual'}),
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

  Widget _resourceCount(int count, int total, void Function(bool) adjust) =>
      Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (manageResources)
            IconButton(
              tooltip: l('消耗一次', 'Spend one use'),
              onPressed: widget.busy || count <= 0 ? null : () => adjust(true),
              icon: const Icon(Icons.remove),
            ),
          V4Text('$count / $total', color: count <= 0 ? danger : arcane),
          if (manageResources)
            IconButton(
              tooltip: l('恢复一次', 'Recover one use'),
              onPressed: widget.busy || count >= total
                  ? null
                  : () => adjust(false),
              icon: const Icon(Icons.add),
            ),
        ],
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
  void _openRest() => setState(() => workspace = (_WorkspaceMode.rest, ''));
  void _openSaves() => setState(() => workspace = (_WorkspaceMode.saves, ''));

  Widget _effects(Json view, bool busy, {required bool showDamage}) {
    final tracked = view['turnMode'] == 'tracked';
    final classes = jsonMap(view['classActions']);
    final druid = jsonMap(classes['druid']);
    final surge = jsonMap(jsonMap(classes['sorcerer'])['surge']);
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
            NativeEyesOfTheDark(
              view: jsonMap(view['eyesOfTheDark']),
              command: widget.command,
              busy: busy,
            ),
            _affinityResistance(view, busy: busy),
            _manualEffects(view, busy),
            _pendingLightning(view, busy: busy),
            if (shapeRecords) _wildShape(view, busy: busy),
            if (surge.isNotEmpty)
              NativeWildMagic(
                ability: 'existing',
                view: view,
                command: widget.command,
                busy: busy,
              ),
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

  void _openCastRecord(String id) {
    setState(() {
      castId = id;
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

  Widget _actionList(Json view, {bool classOnly = false}) =>
      NativeCombatActions(
        view: view,
        selected: workspace?.$1 == _WorkspaceMode.cast ? null : workspace?.$2,
        slots: slots,
        setSlot: _pickSlot,
        inspect: (row) => _openAction(row, _WorkspaceMode.rules),
        use: (row) => _openAction(row, _WorkspaceMode.use),
        favorite: (row) => _favorite(row, view),
        busy: widget.busy,
        classOnly: classOnly,
      );

  Widget _castHistory(List<Json> casts, Json? selected) => V4Panel(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (selected != null) ...[
          selector<String>(
            l('施法记录', 'Cast history'),
            selected['id'] as String,
            {
              for (final (i, cast) in casts.indexed)
                cast['id'] as String: l(
                  '${name(cast)} · 第 ${i + 1} 条',
                  '${name(cast)} · Record ${i + 1}',
                ),
            },
            (id) {
              if (id != null) _openCastRecord(id);
            },
          ),
          actionButton(
            l('打开结算记录', 'Open cast record'),
            () => _openCastRecord(selected['id'] as String),
            primary: true,
          ),
        ] else ...[
          note(l('尚无施法记录。', 'No casts recorded.')),
          actionButton(
            l('打开行动与法术', 'Open actions & spells'),
            () => setState(() => actionTab = 1),
            primary: true,
          ),
        ],
      ],
    ),
  );

  Widget? _workspace(Json view, bool updating) {
    final intent = workspace;
    if (intent == null) return null;
    final (mode, id) = intent;
    final busy = widget.busy || updating;
    if (mode == _WorkspaceMode.rest) {
      return NativeCombatWorkspace(
        key: ValueKey(intent),
        title: l('休息与生命骰', 'Rest & hit dice'),
        icon: Icons.hotel_outlined,
        close: _closeWorkspace,
        child: _rest(view, busy),
      );
    }
    if (mode == _WorkspaceMode.effects) {
      return NativeCombatWorkspace(
        key: ValueKey(intent),
        title: l('状态与进阶工具', 'Effects & combat tools'),
        icon: Icons.monitor_heart_outlined,
        close: _closeWorkspace,
        child: _effects(view, busy, showDamage: id == 'damage'),
      );
    }
    if (mode == _WorkspaceMode.saves) {
      return NativeCombatWorkspace(
        key: ValueKey(intent),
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
            : _castDetails(cast, view, showHeading: false),
      );
    }
    final actions = [...records(view['actions']), ...records(view['spells'])];
    final row = actions.where((row) => row['id'] == id).firstOrNull;
    if (row == null) {
      return NativeCombatWorkspace(
        key: ValueKey(intent),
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
                ? _spellDetail(row, view, showRules: false)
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
    character: widget.character,
    view: view,
    command: widget.command,
    busy: busy ?? widget.busy,
  );

  Json _alliedHealingPlan(Json view) => jsonMap(
    jsonMap(jsonMap(view['classActions'])['sorcerer'])['alliedHealing'],
  );

  Widget _alliedHealing(Json view) => NativeAlliedHealing(
    key: ValueKey(('allied-healing', widget.character['id'])),
    plan: _alliedHealingPlan(view),
    turn: integer(jsonMap(view['classActions'])['turn']),
    busy: widget.busy,
    command: widget.command,
  );

  Widget _features(Json view) => Column(
    children: [
      _presetBar(view),
      NativeRitual(
        source: 'wizard',
        view: view,
        command: widget.command,
        busy: widget.busy,
      ),
      NativeRitual(
        source: 'artificer',
        showEmpty: _isArtificer,
        view: view,
        command: widget.command,
        busy: widget.busy,
      ),
      if (jsonMap(view['mindSharpener'])['known'] == true &&
          !records(
            view['actions'],
          ).any((row) => row['classAbility'] == 'mind-sharpener'))
        V4Panel(
          child: NativeMindSharpener(
            plan: jsonMap(view['mindSharpener']),
            command: widget.command,
            busy: widget.busy,
            classPanel: true,
          ),
        ),
      if (jsonMap(jsonMap(view['classActions'])['druidControls']).isNotEmpty &&
          !records(
            view['actions'],
          ).any((row) => row['classAbility'] == 'wild-shape'))
        _wildShape(view),
      if (_alliedHealingPlan(view).isNotEmpty &&
          !records(view['actions']).any(
            (row) => row['sourceId'] == _alliedHealingPlan(view)['feature'],
          ))
        V4Panel(child: _alliedHealing(view)),
      NativeAttackActions(
        view: view,
        character: widget.character,
        command: widget.command,
        busy: widget.busy,
      ),
      NativeBardWeaponEffects(view: view),
      ..._ongoingCollegeAndDomainReceipts(view),
      if (NativeBardGlamour.hasEffects(view))
        V4Panel(
          child: NativeBardGlamour(
            character: widget.character,
            view: view,
            command: widget.command,
            busy: widget.busy,
          ),
        ),
      if (NativeBardCreation.hasEffects(view))
        V4Panel(
          child: NativeBardCreation(
            character: widget.character,
            view: view,
            command: widget.command,
            busy: widget.busy,
          ),
        ),
      if (jsonMap(
            jsonMap(jsonMap(view['classActions'])['sorcerer'])['surge'],
          ).isNotEmpty &&
          !records(
            view['actions'],
          ).any((row) => row['classAbility'] == 'wild-magic-surge'))
        NativeWildMagic(
          ability: 'existing',
          view: view,
          command: widget.command,
          busy: widget.busy,
        ),
      const SizedBox(height: 10),
      _actionList(view, classOnly: true),
    ],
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
    final busy = widget.busy || updating;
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
    return Column(
      children: [
        _presetBar(view),
        NativeSpellbook(
          spells: records(view['spells'])
              .where(
                (row) =>
                    !favoritesOnly ||
                    jsonList(view['favorites']).contains(row['id']),
              )
              .toList(),
          resources: records(view['resources']),
          overview: jsonMap(view['spellbook']),
          busy:
              busy ||
              (jsonMap(view['vitals'])['life'] ??
                      widget.character['life_status']) ==
                  'dead',
          adjust: (row, spend) =>
              widget.action(spellSlotAdjustment(row, spend)),
          detail: (row) => widget.openCombat == null
              ? _spellDetail(row, view)
              : ruleDetail(_spellInfo(row)),
          openCasting: widget.openCombat == null
              ? null
              : (row) {
                  _openAction(row, _WorkspaceMode.use);
                  widget.openCombat!();
                },
          openPreparation: preparations.isEmpty
              ? null
              : (source, spellId) {
                  final state = jsonMap(preparations[source]);
                  if (state.isNotEmpty)
                    _prepare(source, state, view, focusSpell: spellId);
                },
          management: canManage
              ? V4Panel(
                  child: ExpansionTile(
                    initiallyExpanded: preparations.values.any(
                      (plan) => jsonMap(plan)['open'] == true,
                    ),
                    tilePadding: EdgeInsets.zero,
                    expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
                    title: Text(
                      l('准备、学习与仪式管理', 'Preparation, learning & rituals'),
                    ),
                    children: [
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
                      if (preparations.isNotEmpty)
                        Wrap(
                          spacing: 8,
                          runSpacing: 7,
                          children: [
                            for (final entry in preparations.entries)
                              actionButton(
                                l(
                                  '${entry.key == 'wizard' ? '法师' : '奇械师'}准备法术',
                                  '${entry.key == 'wizard' ? 'Wizard' : 'Artificer'} prepared spells',
                                ),
                                busy
                                    ? null
                                    : () => _prepare(
                                        entry.key,
                                        jsonMap(entry.value),
                                        view,
                                      ),
                              ),
                          ],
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
                )
              : null,
        ),
        if (latest != null) ...[
          const SizedBox(height: 10),
          _castDetails(latest, view),
        ],
      ],
    );
  }

  Widget _presetBar(Json view, {bool showFavorites = true}) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: V4Panel(
      padding: const EdgeInsets.all(10),
      child: Wrap(
        spacing: 8,
        runSpacing: 7,
        children: [
          if (showFavorites)
            FilterChip(
              label: Text(l('收藏', 'Favorites')),
              selected: favoritesOnly,
              onSelected: (value) => setState(() => favoritesOnly = value),
            ),
          actionButton(
            l('新建预设', 'New preset'),
            widget.busy ? null : () => _editPreset(),
          ),
          if (records(view['presets']).isNotEmpty)
            actionButton(
              l('管理预设', 'Manage presets'),
              widget.busy ? null : () => _presets(view),
            ),
        ],
      ),
    ),
  );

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

  Future<void> _prepare(
    String source,
    Json state,
    Json view, {
    String? focusSpell,
  }) async {
    final catalog = records(state['spells']);
    final options = focusSpell == null
        ? catalog
        : [
            ...catalog.where(
              (row) => (row['spell_id'] ?? row['id']) == focusSpell,
            ),
            ...catalog.where(
              (row) => (row['spell_id'] ?? row['id']) != focusSpell,
            ),
          ];
    final selected = jsonList(state['selected']).cast<String>().toSet();
    final always = jsonList(state['always']).cast<String>().toSet();
    final limit = integer(state['limit']);
    final choice = await showDialog<List<String>>(
      context: context,
      builder: (context) {
        String query = '';
        return StatefulBuilder(
          builder: (context, setState) => AlertDialog(
            title: Text(
              '${l('准备法术', 'Prepare spells')} · ${_className(source)} · '
              '${selected.difference(always).length}/$limit',
            ),
            content: SizedBox(
              width: 480,
              height: 398,
              child: Column(
                children: [
                  TextField(
                    decoration: InputDecoration(
                      hintText: l('搜索法术', 'Search spells'),
                    ),
                    onChanged: (value) =>
                        setState(() => query = value.trim().toLowerCase()),
                  ),
                  if (state['open'] != true)
                    note(
                      l(
                        '下一次长休后可更换准备清单。',
                        'You can change your prepared spells after your next long rest.',
                      ),
                    ),
                  Expanded(
                    child: ListView(
                      children: [
                        for (final row in options.where(
                          (row) =>
                              '${name(row)} ${row['name_en']} ${row['name_zh']}'
                                  .toLowerCase()
                                  .contains(query),
                        ))
                          CheckboxListTile(
                            title: Text('${ring(row['level'])} · ${name(row)}'),
                            selected:
                                focusSpell != null &&
                                (row['spell_id'] ?? row['id']) == focusSpell,
                            value:
                                selected.contains(
                                  row['spell_id'] ?? row['id'],
                                ) ||
                                always.contains(row['spell_id'] ?? row['id']),
                            onChanged:
                                state['open'] != true ||
                                    always.contains(
                                      row['spell_id'] ?? row['id'],
                                    )
                                ? null
                                : (value) {
                                    final id =
                                        (row['spell_id'] ?? row['id'])
                                            as String;
                                    setState(() {
                                      if (value == true &&
                                          selected.difference(always).length <
                                              limit)
                                        selected.add(id);
                                      if (value == false) selected.remove(id);
                                    });
                                  },
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(context),
                child: Text(l('取消', 'Cancel')),
              ),
              FilledButton(
                onPressed: state['open'] != true
                    ? null
                    : () => Navigator.pop(context, selected.toList()),
                child: Text(l('保存准备清单', 'Save prepared spells')),
              ),
            ],
          ),
        );
      },
    );
    if (!mounted || choice == null) return;
    final fields = {'spells': choice, 'expectedRest': state['rests']};
    if (source == 'wizard') {
      if (await confirm(
        context,
        l('准备法术', 'Prepare spells'),
        l(
          '确认已完成法术书研读。',
          'Confirm that you have finished studying your spellbook.',
        ),
        action: l('保存', 'Save'),
      )) {
        await widget.command('prepare-wizard-spells', {
          ...fields,
          'studied': true,
        });
      }
    } else {
      final focus = await chooseHeldArtificerFocus(
        context,
        jsonMap(view['spellCasting']),
        title: l('奇械师准备法术', 'Prepare Artificer spells'),
      );
      if (!mounted || focus == null) return;
      await widget.command('prepare-artificer-spells', {
        ...fields,
        'tinkered': true,
        'focus': focus,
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

  Widget _spellDetail(Json entry, Json view, {bool showRules = true}) {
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
    final allowed =
        !widget.busy &&
        entry['unavailable'] != true &&
        !sourceNeeded &&
        (lv == 0 || integer(slot?['remaining']) > 0);
    final defaultTargets = jsonMap(
      (language.isEnglish ? entry['defaultTargetsEn'] : null) ??
          entry['defaultTargets'],
    );
    final targetForm =
        !const ['symbol', 'glyph-of-warding'].contains(entry['spellId']) &&
        (defaultTargets.isNotEmpty || entry['save'] != null);
    final casting = jsonMap(view['spellCasting']);
    final data = _spellInfo(entry);
    Future<void> cast({bool options = false}) async {
      final revision = widget.character['revision'];
      if (selectedSlot != null) slots[rowId] = selectedSlot;
      final base = _castFields(
        entry,
        slot,
        currentSource,
        currentMeta,
        defaultTargets,
        draft.targets,
      );
      final selection = options || needsCastOptions(entry, base, casting)
          ? await castSpellOptions(
              context,
              data,
              casting,
              base,
              slot,
              '${widget.character['name']}',
            )
          : base;
      if (selection == null || !mounted) return;
      final id = requestId();
      if (await widget.action({
            'type': 'resolveClassAction',
            'requestId': id,
            'expectedRevision': revision,
            'selection': {'ability': 'cast-spell', ...selection},
          }) &&
          mounted) {
        spellDrafts.remove(rowId);
        _openCastRecord(id);
      }
    }

    final controls = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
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
            if (lv > 0)
              SizedBox(
                width: 220,
                child: combatSlotPicker(context, entry, slots[rowId], (value) {
                  if (value != null) _pickSlot(rowId, value);
                }),
              ),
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
                  forcedSource != null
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
                  (value) => setState(() => draft.metamagic = value),
                ),
              ),
          ],
        ),
        if (targetForm)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: TextFormField(
              key: ValueKey(entry['id']),
              initialValue: draft.targets,
              decoration: InputDecoration(
                labelText: l(
                  '目标名称（多个目标用逗号分隔）',
                  'Target names (separate multiple targets with commas)',
                ),
                hintText: l('桌上目标', 'Tabletop targets'),
              ),
              onChanged: (value) => draft.targets = value,
            ),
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
        Wrap(
          spacing: 8,
          runSpacing: 7,
          children: [
            actionButton(l('施放', 'Cast'), allowed ? cast : null, primary: true),
            actionButton(
              l('施法选项', 'Cast options'),
              allowed ? () => cast(options: true) : null,
            ),
            actionButton(
              jsonList(view['favorites']).contains(entry['id'])
                  ? l('取消收藏', 'Remove from favorites')
                  : l('收藏', 'Add to favorites'),
              widget.busy ? null : () => _favorite(entry, view),
            ),
            if (jsonMap(entry['preset']).isEmpty)
              actionButton(
                l('保存为预设', 'Save as preset'),
                widget.busy ? null : () => _editPreset(entry: entry),
              ),
          ],
        ),
        NativeRitual(
          entry: entry,
          showEmpty: _isArtificer && spell['ritual'] == 1,
          view: view,
          command: widget.command,
          busy: widget.busy,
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
    String target,
  ) {
    final names = target
        .split(RegExp(r'[,，、]'))
        .map((name) => name.trim())
        .where((name) => name.isNotEmpty)
        .toList();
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
      if (names.isNotEmpty)
        'targets': {
          'targets': [
            for (final name in names)
              {'name': name, 'metamagic': meta != null && meta.isNotEmpty},
          ],
          'eligibleTargets': true,
        }
      else if (targets.isNotEmpty)
        'targets': targets,
    };
  }

  Widget _castDetails(Json cast, Json view, {bool showHeading = true}) =>
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          NativeCastSettlement(
            key: ValueKey(cast['id']),
            language: language,
            cast: cast,
            command: widget.command,
            busy: widget.busy,
            checks: jsonMap(view['checks']),
            checkPreview: _checkPreview,
            checkGenius: jsonMap(jsonMap(view['classActions'])['genius']),
            showHeading: showHeading,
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
