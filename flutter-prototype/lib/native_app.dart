import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'desktop_preferences.dart';
import 'native_ability_check.dart';
import 'native_combat.dart';
import 'native_features.dart';
import 'native_home.dart';
import 'native_initiative.dart';
import 'native_inventory.dart';
import 'native_reference.dart';
import 'native_roster.dart';
import 'native_ui.dart';
import 'native_wizard.dart';
import 'profile.dart';
import 'rules_client.dart';
import 'save_files.dart';
import 'theme.dart';

const _desktopVersion = String.fromEnvironment('DND_DESKTOP_VERSION');

class NativeV4App extends StatefulWidget {
  const NativeV4App({super.key, required this.engine, this.preferences});
  final Future<RulesClient> engine;
  final DesktopPreferences? preferences;
  @override
  State<NativeV4App> createState() => _NativeV4AppState();
}

class _NativeV4AppState extends State<NativeV4App> {
  late Future<(RulesClient, RulesCatalog)> ready = _load();
  late ThemeMode themeMode = widget.preferences?.loadTheme() ?? ThemeMode.dark;
  late DesktopLanguage language =
      widget.preferences?.loadLanguage() ?? DesktopLanguage.chinese;

  void _toggleTheme() {
    setState(() {
      themeMode = themeMode == ThemeMode.dark
          ? ThemeMode.light
          : ThemeMode.dark;
    });
    unawaited(widget.preferences?.saveTheme(themeMode));
  }

  void _toggleLanguage() {
    setState(
      () => language = language.isEnglish
          ? DesktopLanguage.chinese
          : DesktopLanguage.english,
    );
    unawaited(widget.preferences?.saveLanguage(language));
  }

  Future<(RulesClient, RulesCatalog)> _load() async => (
    await widget.engine,
    RulesCatalog(jsonMap(await rootBundle.loadString('assets/catalog.json'))),
  );

  @override
  Widget build(BuildContext context) => MaterialApp(
    title:
        '${language.text('D&D 5e 角色管理器', 'D&D 5e Character Manager')}'
        '${_desktopVersion.isEmpty ? '' : ' $_desktopVersion'}',
    locale: language.locale,
    supportedLocales: DesktopLanguage.supportedLocales,
    localizationsDelegates: const [
      DesktopLanguage.delegate,
      ...GlobalMaterialLocalizations.delegates,
    ],
    theme: v4Theme(Brightness.light),
    darkTheme: v4Theme(),
    themeMode: themeMode,
    themeAnimationDuration: Duration.zero,
    debugShowCheckedModeBanner: false,
    home: FutureBuilder(
      future: ready,
      builder: (context, snapshot) {
        if (snapshot.hasError)
          return Scaffold(
            body: Center(
              child: V4Panel(
                child: note(
                  context.l(
                    '无法启动规则引擎\n${snapshot.error}',
                    'Unable to start the rules engine\n${snapshot.error}',
                  ),
                  color: danger,
                ),
              ),
            ),
          );
        if (!snapshot.hasData)
          return const Scaffold(
            body: Center(child: CircularProgressIndicator()),
          );
        final (engine, catalog) = snapshot.data!;
        return _Workbench(
          engine: engine,
          catalog: catalog,
          preferences: widget.preferences,
          toggleTheme: _toggleTheme,
          toggleLanguage: _toggleLanguage,
        );
      },
    ),
  );
}

enum _Page { home, roster, sheet, wizard, reference }

class _Workbench extends StatefulWidget {
  const _Workbench({
    required this.engine,
    required this.catalog,
    required this.preferences,
    required this.toggleTheme,
    required this.toggleLanguage,
  });
  final RulesClient engine;
  final RulesCatalog catalog;
  final DesktopPreferences? preferences;
  final VoidCallback toggleTheme;
  final VoidCallback toggleLanguage;
  @override
  State<_Workbench> createState() => _WorkbenchState();
}

class _WorkbenchState extends State<_Workbench> {
  static const files = SaveFiles();
  _Page page = _Page.roster;
  Json? character;
  late int? recentCharacter = widget.preferences?.loadRecentCharacter();
  bool busy = false;
  bool advancing = false;
  int? wizardStep;
  _Page wizardReturn = _Page.roster;
  int tab = 0;
  String? error;
  late Future<dynamic> roster = _getRoster();
  final scroll = ScrollController();

  String l(String zh, String en) => context.l(zh, en);

  Future<dynamic> _getRoster() => widget.engine.call('/characters?view=status');

  @override
  void dispose() {
    scroll.dispose();
    super.dispose();
  }

  void _top() {
    if (scroll.hasClients) scroll.jumpTo(0);
  }

  void _selectTab(int value) {
    if (tab == value) return;
    _top();
    setState(() => tab = value);
  }

  void _goto(_Page next) {
    _top();
    setState(() {
      page = next;
      error = null;
      if (next == _Page.roster || next == _Page.home) {
        roster = _getRoster();
      }
    });
  }

  Future<bool> _run(Future<void> Function() body) async {
    if (busy) return false;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await body();
      return true;
    } catch (e) {
      if (!mounted) return false;
      setState(() => error = '$e');
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('$e', maxLines: 5, overflow: TextOverflow.ellipsis),
        ),
      );
      return false;
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void _open(Json value, {int initialTab = 0}) {
    if (!mounted) return;
    setState(() {
      character = value;
      tab = initialTab;
      recentCharacter = value['id'] as int?;
    });
    if (recentCharacter case final id?) {
      unawaited(widget.preferences?.saveRecentCharacter(id));
    }
    _goto(_Page.sheet);
  }

  Future<void> _openRecord(Object id, {int initialTab = 0}) => _run(
    () async => _open(
      jsonMap(await widget.engine.call('/characters/$id')),
      initialTab: initialTab,
    ),
  );

  Future<bool> _action(Json action) => _run(() async {
    final response = await widget.engine.action(character!, action);
    if (mounted) setState(() => character = response);
  });

  Future<bool> _command(String id, Json settings) => _run(() async {
    final response = await widget.engine.command(character!, id, settings);
    if (mounted) setState(() => character = response);
  });

  Future<bool> _reincarnate(Json action) => _run(() async {
    final response = jsonMap(
      await widget.engine.call(
        '/characters/${character!['id']}/reincarnation',
        method: 'POST',
        body: {...action, 'requestId': requestId()},
      ),
    );
    if (mounted) setState(() => character = response);
  });

  Future<bool> _repairSorcererLearning(Json repair) => _run(() async {
    final response = jsonMap(
      await widget.engine.call(
        '/characters/${character!['id']}/sorcerer-learning/repair',
        method: 'POST',
        body: repair,
      ),
    );
    if (mounted) setState(() => character = response);
  });

  Future<bool> _patch(Json fields) => _run(() => _updateRecord(fields));

  Future<void> _updateRecord(Json fields) async {
    final current = character!;
    final response = jsonMap(
      await widget.engine.call(
        '/characters/${current['id']}',
        method: 'PUT',
        body: fields,
        revision: current['revision'] as int?,
      ),
    );
    if (mounted) setState(() => character = response);
  }

  Future<void> _choosePortrait() => _run(() async {
    final picture = await files.openPortrait(language: context.language);
    if (picture == null) return;
    await _updateRecord({'portrait_data_url': picture});
    if (mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(l('角色头像已更新', 'Portrait updated'))));
    }
  });

  Future<void> _import() => _run(() async {
    final data = await files.openDocument(language: context.language);
    if (data != null)
      _open(
        jsonMap(
          await widget.engine.call(
            '/characters/import',
            method: 'POST',
            body: data,
          ),
        ),
      );
  });

  Future<void> _demo() => _run(() async {
    final data = jsonMap(await rootBundle.loadString('assets/demo.dnd5e.json'));
    _open(
      jsonMap(
        await widget.engine.call(
          '/characters/import',
          method: 'POST',
          body: data,
        ),
      ),
    );
  });

  Future<void> _export([Json? summary]) => _run(() async {
    final record = summary ?? character;
    if (record == null) return;
    final data = jsonMap(
      await widget.engine.call('/characters/${record['id']}/export'),
    );
    if (!mounted) return;
    final path = await files.exportDocument(
      data,
      record['name'] as String,
      language: context.language,
    );
    if (mounted && path != null)
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l('已导出 $path', 'Exported to $path'))),
      );
  });

  void _wizard({bool create = false, bool advance = false, int? start}) {
    setState(() {
      advancing = advance;
      wizardStep = start;
      wizardReturn = create ? _Page.roster : page;
      if (create) character = null;
    });
    _goto(_Page.wizard);
  }

  void _lookup() {
    if (ModalRoute.of(context)?.isCurrent != true) return;
    showDialog<void>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text(l('规则速查', 'Rules lookup')),
        content: SizedBox(
          width: 960,
          child: SingleChildScrollView(
            child: NativeReference(engine: widget.engine, quick: true),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialog).pop(),
            child: Text(l('关闭速查', 'Close lookup')),
          ),
        ],
      ),
    );
  }

  KeyEventResult _lookupShortcut(FocusNode node, KeyEvent event) {
    if (event is! KeyDownEvent ||
        page != _Page.sheet ||
        ModalRoute.of(context)?.isCurrent != true) {
      return KeyEventResult.ignored;
    }
    final keyboard = HardwareKeyboard.instance;
    if (keyboard.isAltPressed) return KeyEventResult.ignored;
    final command = keyboard.isControlPressed || keyboard.isMetaPressed;
    final editing =
        FocusManager.instance.primaryFocus?.context
            ?.findAncestorWidgetOfExactType<EditableText>() !=
        null;
    if ((command && event.logicalKey == LogicalKeyboardKey.keyK) ||
        (!command &&
            !editing &&
            !keyboard.isShiftPressed &&
            event.logicalKey == LogicalKeyboardKey.slash)) {
      _lookup();
      return KeyEventResult.handled;
    }
    return KeyEventResult.ignored;
  }

  @override
  Widget build(BuildContext context) => CallbackShortcuts(
    bindings: {
      const SingleActivator(LogicalKeyboardKey.keyO, control: true): _import,
      const SingleActivator(LogicalKeyboardKey.keyN, control: true): () =>
          _wizard(create: true),
      const SingleActivator(LogicalKeyboardKey.keyS, control: true): () {
        if (page == _Page.sheet) _export();
      },
    },
    child: Focus(
      autofocus: true,
      onKeyEvent: _lookupShortcut,
      child: Scaffold(
        body: SafeArea(
          child: Column(
            children: [
              DecoratedBox(
                decoration: BoxDecoration(
                  color: context.v4Color(recess),
                  border: Border(
                    bottom: BorderSide(color: context.v4Color(hairline)),
                  ),
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 18,
                    vertical: 8,
                  ),
                  child: Row(
                    children: [
                      IconButton(
                        tooltip: l('首页', 'Home'),
                        onPressed: busy || page == _Page.wizard
                            ? null
                            : () => _goto(_Page.home),
                        icon: Image.asset(
                          'assets/ledger-icon.png',
                          width: 27,
                          height: 27,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          l('D&D 5e 角色管理器', 'D&D 5e Character Manager'),
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w800),
                        ),
                      ),
                      TextButton(
                        onPressed: busy || page == _Page.wizard
                            ? null
                            : () => _goto(_Page.roster),
                        child: Text(l('角色列表', 'Characters')),
                      ),
                      TextButton(
                        onPressed: busy || page == _Page.wizard
                            ? null
                            : page == _Page.sheet
                            ? _lookup
                            : () => _goto(_Page.reference),
                        child: Text(l('规则速查', 'Rules lookup')),
                      ),
                      TextButton(
                        onPressed: busy || page == _Page.wizard
                            ? null
                            : _import,
                        child: Text(l('导入存档', 'Import save')),
                      ),
                      IconButton(
                        onPressed: widget.toggleTheme,
                        icon: Icon(
                          Theme.of(context).brightness == Brightness.light
                              ? Icons.dark_mode_outlined
                              : Icons.light_mode_outlined,
                        ),
                        tooltip:
                            Theme.of(context).brightness == Brightness.light
                            ? l('切换黑曜暗色主题', 'Switch to obsidian dark theme')
                            : l('切换羊皮浅色主题', 'Switch to parchment light theme'),
                      ),
                      IconButton(
                        onPressed: widget.toggleLanguage,
                        tooltip: l('Switch to English', '切换为中文'),
                        icon: Text(l('EN', '中文')),
                      ),
                    ],
                  ),
                ),
              ),
              Expanded(
                child: Stack(
                  children: [
                    if (Theme.of(context).brightness == Brightness.dark)
                      Positioned.fill(
                        key: const ValueKey('workbench-texture'),
                        child: IgnorePointer(
                          child: Opacity(
                            opacity: .18,
                            child: Image.asset(
                              'assets/charcoal-leather.webp',
                              repeat: ImageRepeat.repeat,
                              alignment: Alignment.topLeft,
                            ),
                          ),
                        ),
                      ),
                    Positioned.fill(
                      key: const ValueKey('workbench-content'),
                      child: Scrollbar(
                        controller: scroll,
                        child: SingleChildScrollView(
                          controller: scroll,
                          padding: const EdgeInsets.fromLTRB(22, 17, 22, 26),
                          child: Center(
                            child: ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 1370),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  if (busy)
                                    const LinearProgressIndicator(minHeight: 2),
                                  if (error != null)
                                    Padding(
                                      padding: const EdgeInsets.only(
                                        bottom: 10,
                                      ),
                                      child: V4Panel(
                                        child: note(error!, color: danger),
                                      ),
                                    ),
                                  switch (page) {
                                    _Page.home => NativeHome(
                                      roster: roster,
                                      lastOpened: recentCharacter,
                                      busy: busy,
                                      showRoster: () => _goto(_Page.roster),
                                      create: () => _wizard(create: true),
                                      open: (id, {profile = false}) =>
                                          _openRecord(
                                            id,
                                            initialTab: profile ? 1 : 0,
                                          ),
                                    ),
                                    _Page.roster => _roster(),
                                    _Page.sheet => _sheet(character!),
                                    _Page.reference => NativeReference(
                                      engine: widget.engine,
                                    ),
                                    _Page.wizard => NativeWizard(
                                      engine: widget.engine,
                                      character: character,
                                      advancing: advancing,
                                      initialStep: wizardStep,
                                      onSaved: _open,
                                      onCancel: () => _goto(wizardReturn),
                                    ),
                                  },
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );

  Widget _roster() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      _rosterBanner(),
      const SizedBox(height: 12),
      FutureBuilder(
        future: roster,
        builder: (context, snapshot) {
          if (snapshot.hasError)
            return V4Panel(child: note('${snapshot.error}', color: danger));
          if (!snapshot.hasData) return const LinearProgressIndicator();
          final rows = records(snapshot.data);
          if (rows.isEmpty)
            return V4Panel(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  PanelTitle(Icons.people_outline, l('角色列表', 'Characters')),
                  const SizedBox(height: 9),
                  note(
                    l(
                      '创建新角色，或导入现有 V4 角色存档。',
                      'Create a character or import an existing V4 save.',
                    ),
                  ),
                  const SizedBox(height: 9),
                  actionButton(
                    l('载入演示角色', 'Load demo character'),
                    busy ? null : _demo,
                  ),
                ],
              ),
            );
          return NativeRoster(
            rows: rows,
            busy: busy,
            open: (row) => _openRecord(row['id']),
            edit: _editRoster,
            copy: _copyRoster,
            export: _export,
            remove: _remove,
          );
        },
      ),
    ],
  );

  Widget _rosterBanner() => V4ArtworkPanel(
    padding: const EdgeInsets.all(24),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        heading(
          l('角色管理', 'Character management'),
          subtitle: l('D&D 5e · 2014 规则', 'D&D 5e · 2014 rules'),
        ),
        const SizedBox(height: 14),
        Wrap(
          spacing: 8,
          runSpacing: 7,
          children: [
            actionButton(
              l('创建角色', 'Create character'),
              busy ? null : () => _wizard(create: true),
              primary: true,
            ),
            actionButton(
              l('导入现有存档', 'Import existing save'),
              busy ? null : _import,
            ),
          ],
        ),
      ],
    ),
  );

  Future<void> _editRoster(Json row) => _run(() async {
    final record = jsonMap(
      await widget.engine.call('/characters/${row['id']}'),
    );
    if (!mounted) return;
    setState(() {
      character = record;
      tab = 0;
    });
    _wizard(start: 2);
  });

  Future<void> _copyRoster(Json row) => _run(() async {
    final copy = jsonMap(
      await widget.engine.call(
        '/characters/${row['id']}/copy',
        method: 'POST',
        body: {},
      ),
    );
    if (!mounted) return;
    setState(() => roster = _getRoster());
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(l('已复制角色 ${copy['name']}', 'Copied as ${copy['name']}')),
      ),
    );
  });

  Future<void> _remove(Json row) async {
    if (!await confirm(
      context,
      l('删除角色', 'Delete character'),
      l(
        '将从本机角色列表删除 ${row['name']}。',
        'Remove ${row['name']} from this device?',
      ),
      action: l('删除', 'Delete'),
    ))
      return;
    await _run(() async {
      await widget.engine.call('/characters/${row['id']}', method: 'DELETE');
      if (mounted) setState(() => roster = _getRoster());
    });
  }

  Character _profile(Json row) {
    final mapped = {
      ...row,
      '_classes': row['classes'],
      '_level_choices': row['levelChoices'],
      '_spells': row['spells'],
      '_features': row['features'],
      '_rule_choices': row['ruleChoices'],
      'computed_snapshot_json':
          jsonMap(row['derived'])['snapshot'] ?? row['computed_snapshot_json'],
    };
    return Character.parse(
      _encode({'format': 'dnd5e-character', 'version': 2, 'character': mapped}),
    );
  }

  Widget _sheet(Json row) {
    final model = _profile(row);
    final tabs = [
      l('战斗', 'Combat'),
      l('角色档案', 'Profile'),
      l('法术簿', 'Spellbook'),
      l('背包', 'Inventory'),
      l('特性', 'Features'),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        CharacterBanner(character: model, catalog: widget.catalog),
        const SizedBox(height: 10),
        V4Panel(
          child: Wrap(
            spacing: 8,
            runSpacing: 7,
            children: [
              actionButton(
                l('编辑角色', 'Edit character'),
                busy ? null : () => _wizard(),
              ),
              actionButton(
                l('升级', 'Level up'),
                busy || model.level >= 20 ? null : () => _wizard(advance: true),
              ),
              actionButton(l('导出存档', 'Export save'), busy ? null : _export),
              actionButton(
                l('修改笔记', 'Edit notes'),
                busy ? null : () => _editNotes(row),
              ),
              Tag('${l('护甲', 'AC')} ${model.armor}'),
              actionButton(
                '${l('先攻', 'Initiative')} ${signed(model.initiative)}',
                busy ? null : () => _initiative(row['id']),
              ),
              Tag(
                '${l('生命', 'HP')} ${model.hp}/${model.maxHp}',
                color: success,
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        V4Panel(
          padding: const EdgeInsets.all(8),
          child: Wrap(
            spacing: 8,
            runSpacing: 5,
            children: [
              for (final (i, label) in tabs.indexed)
                ChoiceChip(
                  label: Text(label),
                  selected: tab == i,
                  onSelected: (_) => _selectTab(i),
                ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        switch (tab) {
          1 => Profile(
            character: model,
            catalog: widget.catalog,
            portraitControls: Wrap(
              spacing: 8,
              runSpacing: 7,
              children: [
                OutlinedButton.icon(
                  icon: const Icon(Icons.photo_camera_outlined, size: 17),
                  label: Text(l('更换头像', 'Change portrait')),
                  onPressed: busy ? null : _choosePortrait,
                ),
                if (row['portrait_data_url'] != null)
                  actionButton(
                    l('移除头像', 'Remove portrait'),
                    busy
                        ? null
                        : () async {
                            if (await _patch({'portrait_data_url': null}) &&
                                mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text(l('头像已移除', 'Portrait removed')),
                                ),
                              );
                            }
                          },
                  ),
              ],
            ),
            onRollSkill: busy
                ? null
                : (skill) => _startSkillCheck(row['id'], skill),
          ),
          3 => NativeInventory(
            key: ValueKey(row['id']),
            command: _command,
            character: row,
            engine: widget.engine,
            action: _action,
            busy: busy,
          ),
          4 => NativeFeatures(
            key: ValueKey(row['id']),
            character: row,
            engine: widget.engine,
          ),
          _ => NativeCombat(
            key: ValueKey(row['id']),
            engine: widget.engine,
            character: row,
            action: _action,
            command: _command,
            reincarnate: _reincarnate,
            repairSorcererLearning: _repairSorcererLearning,
            editCharacter: _wizard,
            patch: _patch,
            busy: busy,
            spellbook: tab == 2,
            openSpellbook: () => _selectTab(2),
            openCombat: () => _selectTab(0),
          ),
        },
      ],
    );
  }

  Future<void> _startSkillCheck(Object? id, String skill) async {
    final path = '/desktop/combat/$id';
    Json? checks;
    final loaded = await _run(() async {
      final view = jsonMap(await widget.engine.call(path));
      checks = jsonMap(view['checks']);
      if (jsonMap(checks?['abilityCheck'])['blocked'] == true)
        throw StateError(
          l(
            '当前角色状态无法进行检定。',
            'The character cannot make a check in their current state.',
          ),
        );
      if (!jsonMap(checks?['skills']).containsKey(skill))
        throw StateError(
          l('没有找到该技能的检定规则。', 'No check rules were found for that skill.'),
        );
    });
    if (!loaded || !mounted || character?['id'] != id) return;
    await openAbilityCheck(
      context,
      checks: checks!,
      initial: skill,
      preview: (selection) async => jsonMap(
        await widget.engine.call(
          '$path/ability-check-plan',
          method: 'POST',
          body: selection,
        ),
      ),
      command: (ability, selection) async {
        if (!mounted || character?['id'] != id) return false;
        final ok = await _command(ability, selection);
        if (ok && mounted) {
          _top();
          setState(() => tab = 0);
        }
        return ok;
      },
    );
  }

  Future<void> _initiative(Object? id) async {
    Future<dynamic> load() => widget.engine.call('/desktop/combat/$id');
    var view = load();
    var pending = false;
    await showDialog<void>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, update) {
          Future<bool> run(Future<bool> Function() operation) async {
            if (pending) return false;
            update(() => pending = true);
            final ok = await operation();
            if (context.mounted) {
              update(() {
                pending = false;
                if (ok) view = load();
              });
            }
            return ok;
          }

          return AlertDialog(
            title: Text(l('先攻', 'Initiative')),
            content: SizedBox(
              width: 500,
              child: FutureBuilder(
                future: view,
                builder: (context, snapshot) {
                  if (snapshot.hasError)
                    return note(
                      l(
                        '先攻状态加载失败：${snapshot.error}',
                        'Unable to load initiative: ${snapshot.error}',
                      ),
                      color: danger,
                    );
                  if (!snapshot.hasData) return const LinearProgressIndicator();
                  return SingleChildScrollView(
                    child: NativeInitiative(
                      view: jsonMap(snapshot.data),
                      command: (ability, fields) =>
                          run(() => _command(ability, fields)),
                      turnMode: (mode) => run(() {
                        final combat = jsonMap(character?['combat_state_json']);
                        return _patch({
                          'combat_state_json': _encode({
                            ...combat,
                            'turnMode': mode,
                          }),
                        });
                      }),
                      busy:
                          pending ||
                          snapshot.connectionState == ConnectionState.waiting,
                      quick: true,
                    ),
                  );
                },
              ),
            ),
            actions: [
              actionButton(
                l('关闭', 'Close'),
                pending ? null : () => Navigator.of(context).pop(),
              ),
            ],
          );
        },
      ),
    );
  }

  Future<void> _editNotes(Json row) async {
    String value = row['notes'] as String? ?? '';
    final result = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l('角色笔记', 'Character notes')),
        content: SizedBox(
          width: 540,
          child: TextFormField(
            initialValue: value,
            maxLines: 8,
            onChanged: (next) => value = next,
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text(l('取消', 'Cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(l('保存', 'Save')),
          ),
        ],
      ),
    );
    if (result != true || !mounted) return;
    await _run(() async {
      final response = jsonMap(
        await widget.engine.call(
          '/characters/${row['id']}',
          method: 'PUT',
          revision: row['revision'] as int?,
          body: {'notes': value},
        ),
      );
      if (mounted) setState(() => character = response);
    });
  }
}

String _encode(Json value) => jsonEncode(value);
