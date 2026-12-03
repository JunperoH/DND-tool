import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'character.dart';
import 'desktop_language.dart';
import 'desktop_preferences.dart';
import 'dice_surface.dart';
import 'native_combat.dart';
import 'native_combat_workspace.dart';
import 'native_dice_overlay.dart';
import 'native_features.dart';
import 'native_home.dart';
import 'native_initiative.dart';
import 'native_inventory.dart';
import 'native_reference.dart';
import 'native_roster.dart';
import 'native_sheet_header.dart';
import 'native_stat_overrides.dart';
import 'native_ui.dart';
import 'native_wizard.dart';
import 'profile.dart';
import 'rules_client.dart';
import 'save_files.dart';
import 'theme.dart';

const _appName = 'DND面团助手';
const _desktopVersion = String.fromEnvironment('DND_DESKTOP_VERSION');

class NativeV4App extends StatefulWidget {
  const NativeV4App({
    super.key,
    required this.engine,
    this.dice,
    this.diceSurface,
    this.preferences,
    this.mobile = false,
    this.windowsClose = false,
  });
  final Future<RulesClient> engine;
  final ValueListenable<DiceBatch>? dice;
  final DiceSurface? diceSurface;
  final DesktopPreferences? preferences;
  final bool mobile;
  final bool windowsClose;
  @override
  State<NativeV4App> createState() => _NativeV4AppState();
}

class _NativeV4AppState extends State<NativeV4App> {
  static const _closeChannel = BasicMessageChannel<String>(
    'dnd.prototype.lifecycle',
    StringCodec(),
  );
  final _workbench = GlobalKey<_WorkbenchState>();
  late Future<(RulesClient, RulesCatalog)> ready = _load();
  late ThemeMode themeMode = widget.preferences?.loadTheme() ?? ThemeMode.dark;
  late DesktopLanguage language =
      widget.preferences?.loadLanguage() ?? DesktopLanguage.chinese;
  late bool diceAnimation = widget.preferences?.loadDiceAnimation() ?? true;

  @override
  void initState() {
    super.initState();
    if (widget.windowsClose) {
      _closeChannel.setMessageHandler((message) async {
        if (message != 'close') return 'unsupported';
        await _workbench.currentState?.finishBeforeExit();
        try {
          await widget.engine
              .then((client) => client.close())
              .timeout(const Duration(seconds: 5));
        } catch (error) {
          debugPrint('Rules engine shutdown did not finish: $error');
        }
        return 'ready';
      });
    }
  }

  @override
  void dispose() {
    if (widget.windowsClose) _closeChannel.setMessageHandler(null);
    super.dispose();
  }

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

  void _toggleDiceAnimation() {
    setState(() => diceAnimation = !diceAnimation);
    unawaited(widget.preferences?.saveDiceAnimation(diceAnimation));
  }

  Future<(RulesClient, RulesCatalog)> _load() async => (
    await widget.engine,
    RulesCatalog(jsonMap(await rootBundle.loadString('assets/catalog.json'))),
  );

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: _desktopVersion.isEmpty ? _appName : '$_appName $_desktopVersion',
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
    builder: widget.dice == null
        ? null
        : (context, child) => NativeDiceOverlay(
            rolls: widget.dice!,
            surface: widget.diceSurface,
            animationEnabled: diceAnimation,
            child: child!,
          ),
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
          key: _workbench,
          engine: engine,
          catalog: catalog,
          preferences: widget.preferences,
          mobile: widget.mobile,
          toggleTheme: _toggleTheme,
          toggleLanguage: _toggleLanguage,
          diceAnimation: diceAnimation,
          toggleDiceAnimation: _toggleDiceAnimation,
        );
      },
    ),
  );
}

enum _Page { home, roster, sheet, wizard, reference }

class _Workbench extends StatefulWidget {
  const _Workbench({
    super.key,
    required this.engine,
    required this.catalog,
    required this.preferences,
    required this.mobile,
    required this.toggleTheme,
    required this.toggleLanguage,
    required this.diceAnimation,
    required this.toggleDiceAnimation,
  });
  final RulesClient engine;
  final RulesCatalog catalog;
  final DesktopPreferences? preferences;
  final bool mobile;
  final VoidCallback toggleTheme;
  final VoidCallback toggleLanguage;
  final bool diceAnimation;
  final VoidCallback toggleDiceAnimation;
  @override
  State<_Workbench> createState() => _WorkbenchState();
}

class _WorkbenchState extends State<_Workbench> {
  static const files = SaveFiles();
  _Page page = _Page.home;
  Json? character;
  late int? recentCharacter = widget.preferences?.loadRecentCharacter();
  bool busy = false;
  Completer<void>? _operationDone;
  bool _closing = false;
  final _inventoryRemovals = <int, InventoryRemoval>{};
  bool advancing = false;
  int? wizardStep;
  var wizardKey = GlobalKey<NativeWizardState>();
  var combatKey = GlobalKey<NativeCombatState>();
  _Page wizardReturn = _Page.roster;
  int tab = 0;
  int restRequest = 0;
  ({int sequence, String skill})? checkRequest;
  final tabOffsets = <int, double>{};
  final visitedSheetTabs = <int>{};
  String? error;
  late Future<dynamic> roster = _getRoster();
  final scroll = ScrollController();

  String l(String zh, String en) => context.l(zh, en);

  Future<dynamic> _getRoster() => widget.engine.call('/characters?view=status');

  @override
  void dispose() {
    for (final removal in _inventoryRemovals.values) {
      removal.dispose();
    }
    scroll.dispose();
    super.dispose();
  }

  void _top() {
    if (scroll.hasClients) scroll.jumpTo(0);
  }

  void _selectTab(int value, {bool showTop = false}) {
    if (tab == value) return;
    if (scroll.hasClients) tabOffsets[tab] = scroll.offset;
    _top();
    setState(() {
      visitedSheetTabs.add(tab);
      tab = value;
      restRequest = 0;
    });
    final offset = showTop ? 0.0 : tabOffsets[value] ?? 0.0;
    if (offset > 0) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && page == _Page.sheet && tab == value && scroll.hasClients)
          scroll.jumpTo(offset.clamp(0.0, scroll.position.maxScrollExtent));
      });
    }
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

  Future<void> finishBeforeExit() async {
    _closing = true;
    await _operationDone?.future;
  }

  Future<bool> _run(Future<void> Function() body) async {
    if (busy || _closing) return false;
    final operation = _operationDone = Completer<void>();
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
      _operationDone = null;
      operation.complete();
    }
  }

  InventoryRemoval _inventoryRemoval(int characterId) =>
      _inventoryRemovals.putIfAbsent(
        characterId,
        () => InventoryRemoval(
          (itemId) => _removeInventoryFor(characterId, itemId),
        ),
      );

  Future<bool> _removeInventoryFor(int characterId, int itemId) async {
    while (_operationDone != null) {
      await _operationDone!.future;
    }
    if (!mounted || !_inventoryRemovals.containsKey(characterId)) return false;
    return _run(() async {
      final result = await widget.engine.action(
        {'id': characterId},
        {'type': 'removeInventory', 'itemId': itemId},
      );
      if (mounted && character?['id'] == characterId) {
        setState(() => character = result);
      }
    });
  }

  void _open(Json value, {int initialTab = 0}) {
    if (!mounted) return;
    setState(() {
      if (character?['id'] != value['id']) {
        combatKey = GlobalKey<NativeCombatState>();
      }
      character = value;
      tab = initialTab;
      restRequest = 0;
      checkRequest = null;
      tabOffsets.clear();
      visitedSheetTabs.clear();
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
      wizardKey = GlobalKey<NativeWizardState>();
      advancing = advance;
      wizardStep = start;
      wizardReturn = create ? _Page.roster : page;
      if (create) character = null;
    });
    _goto(_Page.wizard);
  }

  void _navigate(VoidCallback destination) {
    if (busy) return;
    final wizard = wizardKey.currentState;
    if (page == _Page.wizard && wizard != null) {
      unawaited(wizard.leave(destination: destination));
    } else {
      destination();
    }
  }

  void _createFromNavigation() {
    if (page == _Page.wizard && character == null) return;
    _navigate(() => _wizard(create: true));
  }

  void _showPage(_Page next) {
    if (page != next) _navigate(() => _goto(next));
  }

  void _lookup() {
    if (ModalRoute.of(context)?.isCurrent != true) return;
    if (widget.mobile) {
      _mobileLookup();
      return;
    }
    showDialog<void>(
      context: context,
      builder: (dialog) {
        final height = (MediaQuery.sizeOf(dialog).height * .88 - 69).clamp(
          0.0,
          635.0,
        );
        return AlertDialog(
          semanticLabel: l('规则速查', 'Rules lookup'),
          insetPadding: const EdgeInsets.symmetric(
            horizontal: 16,
            vertical: 12,
          ),
          clipBehavior: Clip.antiAlias,
          backgroundColor: dialog.v4Color(panel),
          titlePadding: EdgeInsets.zero,
          contentPadding: EdgeInsets.zero,
          title: DecoratedBox(
            decoration: BoxDecoration(
              color: dialog.v4Color(popover),
              border: Border(bottom: BorderSide(color: dialog.v4Color(frame))),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      l('规则速查', 'Rules lookup'),
                      style: v4HeadingStyle(18),
                    ),
                  ),
                  IconButton.outlined(
                    tooltip: l('关闭速查', 'Close lookup'),
                    onPressed: () => Navigator.of(dialog).pop(),
                    icon: const Icon(Icons.close, size: 19),
                  ),
                ],
              ),
            ),
          ),
          content: SizedBox(
            width: 768,
            height: height,
            child: NativeReference(engine: widget.engine, quick: true),
          ),
        );
      },
    );
  }

  void _mobileLookup() {
    final width = MediaQuery.sizeOf(context).width;
    if (width < 600) {
      showModalBottomSheet<void>(
        context: context,
        useSafeArea: true,
        isScrollControlled: true,
        showDragHandle: true,
        backgroundColor: context.v4Color(panel),
        builder: (sheet) => Padding(
          padding: EdgeInsets.only(
            bottom: MediaQuery.viewInsetsOf(sheet).bottom,
          ),
          child: FractionallySizedBox(
            heightFactor: .90,
            child: _mobileLookupPanel(sheet),
          ),
        ),
      );
    } else {
      showGeneralDialog<void>(
        context: context,
        barrierDismissible: true,
        barrierLabel: l('关闭速查', 'Close lookup'),
        pageBuilder: (dialog, _, _) => SafeArea(
          child: Padding(
            padding: EdgeInsets.only(
              bottom: MediaQuery.viewInsetsOf(dialog).bottom,
            ),
            child: Align(
              alignment: AlignmentDirectional.centerEnd,
              child: SizedBox(
                width: 420,
                height: double.infinity,
                child: _mobileLookupPanel(dialog),
              ),
            ),
          ),
        ),
      );
    }
  }

  Widget _mobileLookupPanel(BuildContext dialog) => Material(
    color: context.v4Color(panel),
    child: Column(
      children: [
        ListTile(
          title: Text(l('规则速查', 'Rules lookup'), style: v4HeadingStyle(18)),
          trailing: IconButton(
            tooltip: l('关闭速查', 'Close lookup'),
            onPressed: () => Navigator.of(dialog).pop(),
            icon: const Icon(Icons.close),
          ),
        ),
        Expanded(
          child: NativeReference(
            engine: widget.engine,
            quick: true,
            autofocus: false,
          ),
        ),
      ],
    ),
  );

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
      const SingleActivator(
        LogicalKeyboardKey.keyO,
        control: true,
        includeRepeats: false,
      ): () =>
          _navigate(_import),
      const SingleActivator(
        LogicalKeyboardKey.keyN,
        control: true,
        includeRepeats: false,
      ): _createFromNavigation,
      const SingleActivator(
        LogicalKeyboardKey.keyS,
        control: true,
        includeRepeats: false,
      ): () {
        if (page == _Page.sheet) _export();
      },
    },
    child: Focus(
      autofocus: true,
      onKeyEvent: _lookupShortcut,
      child: widget.mobile
          ? _mobileShell()
          : Scaffold(
              body: SafeArea(
                child: LayoutBuilder(
                  builder: (context, bounds) {
                    final compact = bounds.maxWidth < 768;
                    final showNavigation = page != _Page.sheet;
                    return Column(
                      children: [
                        if (showNavigation) _topBar(compact),
                        Expanded(
                          child: Stack(
                            children: [
                              const Positioned.fill(
                                child: V4WorkbenchBackdrop(),
                              ),
                              Positioned.fill(
                                key: const ValueKey('workbench-content'),
                                child: _currentPage(),
                              ),
                            ],
                          ),
                        ),
                        if (showNavigation && compact)
                          DecoratedBox(
                            key: const ValueKey('workbench-bottom-navigation'),
                            decoration: BoxDecoration(
                              color: context.v4Color(recess),
                              border: Border(
                                top: BorderSide(
                                  color: context.v4Color(hairline),
                                ),
                              ),
                            ),
                            child: Padding(
                              padding: const EdgeInsets.fromLTRB(6, 5, 6, 4),
                              child: _primaryNavigation(stacked: true),
                            ),
                          ),
                      ],
                    );
                  },
                ),
              ),
            ),
    ),
  );

  Widget _mobileShell() => PopScope(
    canPop: page == _Page.home && !busy,
    onPopInvokedWithResult: (didPop, _) {
      if (didPop || busy) return;
      if (page == _Page.sheet &&
          combatKey.currentState?.dismissMobileOverlay() == true)
        return;
      switch (page) {
        case _Page.wizard:
          _navigate(() => _goto(wizardReturn));
        case _Page.sheet:
          _goto(_Page.roster);
        case _Page.roster:
        case _Page.reference:
          _goto(_Page.home);
        case _Page.home:
          break;
      }
    },
    child: Scaffold(
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, bounds) {
            final keyboard = MediaQuery.viewInsetsOf(context).bottom > 0;
            final wizard = page == _Page.wizard;
            final sheet = page == _Page.sheet;
            final lowHeight = bounds.maxHeight < 480;
            final rail =
                bounds.maxWidth >= 600 ||
                (bounds.maxWidth >= 480 && lowHeight && !keyboard);
            final destinations = sheet
                ? [
                    for (final (index, chinese, english, icon, field)
                        in nativeSheetTabs)
                      (
                        index,
                        l(chinese, field == 'inventory' ? 'Pack' : english),
                        icon,
                      ),
                  ]
                : [
                    (0, l('首页', 'Home'), Icons.explore_outlined),
                    (1, l('角色', 'Characters'), Icons.article_outlined),
                    (2, l('速查', 'Rules'), Icons.menu_book_outlined),
                  ];
            final selected = sheet
                ? destinations.indexWhere(
                    (destination) => destination.$1 == tab,
                  )
                : switch (page) {
                    _Page.roster => 1,
                    _Page.reference => 2,
                    _ => 0,
                  };
            final ValueChanged<int>? select = busy
                ? null
                : sheet
                ? (index) => _selectTab(destinations[index].$1)
                : (index) {
                    _showPage(
                      [_Page.home, _Page.roster, _Page.reference][index],
                    );
                  };
            return Row(
              children: [
                if (rail && !wizard)
                  NavigationRail(
                    key: const ValueKey('android-navigation-rail'),
                    backgroundColor: context.v4Color(recess),
                    selectedIndex: selected,
                    onDestinationSelected: select,
                    scrollable: true,
                    minWidth: 72,
                    groupAlignment: -1,
                    labelType: lowHeight
                        ? NavigationRailLabelType.selected
                        : NavigationRailLabelType.all,
                    destinations: [
                      for (final (_, label, icon) in destinations)
                        NavigationRailDestination(
                          icon: Tooltip(message: label, child: Icon(icon)),
                          label: Text(label, maxLines: 1),
                        ),
                    ],
                  ),
                Expanded(
                  key: const ValueKey('android-workbench'),
                  child: Column(
                    children: [
                      if (!wizard && !sheet) _mobileTopBar(),
                      Expanded(
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            const V4WorkbenchBackdrop(),
                            _currentPage(),
                          ],
                        ),
                      ),
                      if (!rail && !wizard && !keyboard)
                        NavigationBar(
                          key: const ValueKey('android-bottom-navigation'),
                          height: 64,
                          backgroundColor: context.v4Color(recess),
                          selectedIndex: selected,
                          onDestinationSelected: select,
                          labelBehavior:
                              MediaQuery.textScalerOf(context).scale(12) > 16
                              ? NavigationDestinationLabelBehavior
                                    .onlyShowSelected
                              : NavigationDestinationLabelBehavior.alwaysShow,
                          destinations: [
                            for (final (_, label, icon) in destinations)
                              NavigationDestination(
                                icon: Icon(icon),
                                label: label,
                              ),
                          ],
                        ),
                    ],
                  ),
                ),
              ],
            );
          },
        ),
      ),
    ),
  );

  Widget _mobileTopBar() => Material(
    color: context.v4Color(recess),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8),
      child: Row(
        children: [
          Expanded(child: _brand()),
          IconButton(
            tooltip: l('创建角色', 'Create character'),
            onPressed: busy ? null : _createFromNavigation,
            icon: const Icon(Icons.person_add_alt_1_outlined),
          ),
          IconButton(
            tooltip: l('导入存档', 'Import save'),
            onPressed: busy ? null : () => _navigate(_import),
            icon: const Icon(Icons.file_upload_outlined),
          ),
          _displaySettings(),
        ],
      ),
    ),
  );

  CheckedPopupMenuItem<String> _diceAnimationItem() => CheckedPopupMenuItem(
    value: 'dice-animation',
    checked: widget.diceAnimation,
    child: Text(l('骰子滚动动画', 'Dice rolling animation')),
  );

  List<PopupMenuEntry<String>> _displayPreferenceItems() => [
    PopupMenuItem(value: 'theme', child: Text(l('切换深浅主题', 'Switch theme'))),
    PopupMenuItem(
      value: 'language',
      child: Text(l('Switch to English', '切换为中文')),
    ),
    _diceAnimationItem(),
  ];

  void _displayPreference(String action) {
    if (action == 'theme') widget.toggleTheme();
    if (action == 'language') widget.toggleLanguage();
    if (action == 'dice-animation') widget.toggleDiceAnimation();
  }

  Widget _displaySettings() => PopupMenuButton<String>(
    tooltip: l('显示设置', 'Display settings'),
    onSelected: _displayPreference,
    itemBuilder: (_) => _displayPreferenceItems(),
    style: widget.mobile ? null : _sheetIconStyle,
    icon: const Icon(Icons.settings_outlined, size: 18),
  );

  Widget _topBar(bool compact) => DecoratedBox(
    key: const ValueKey('workbench-topbar'),
    decoration: BoxDecoration(
      color: context.v4Color(recess),
      border: Border(bottom: BorderSide(color: context.v4Color(hairline))),
    ),
    child: Center(
      heightFactor: 1,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 1312),
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: compact ? 12 : 24),
          child: SizedBox(
            height: 58,
            child: Row(
              children: [
                Expanded(child: _brand()),
                if (!compact) ...[
                  const SizedBox(width: 8),
                  _primaryNavigation(stacked: false),
                  const SizedBox(width: 12),
                ],
                IconButton(
                  style: _sheetIconStyle,
                  icon: const Icon(Icons.menu_book_outlined, size: 18),
                  tooltip: l('规则速查', 'Rules lookup'),
                  onPressed: busy ? null : () => _showPage(_Page.reference),
                ),
                IconButton(
                  style: _sheetIconStyle,
                  icon: const Icon(Icons.file_upload_outlined, size: 18),
                  tooltip: l('导入存档', 'Import save'),
                  onPressed: busy ? null : () => _navigate(_import),
                ),
                _themeButton(compact: true),
                _languageButton(compact: true),
                _displaySettings(),
              ],
            ),
          ),
        ),
      ),
    ),
  );

  Widget _brand() => Tooltip(
    message: l('首页', 'Home'),
    child: TextButton(
      onPressed: busy ? null : () => _showPage(_Page.home),
      style: TextButton.styleFrom(
        foregroundColor: context.v4Color(ink),
        padding: EdgeInsets.zero,
      ),
      child: Row(
        children: [
          Container(
            width: 34,
            height: 34,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(7),
              border: Border.all(color: context.v4Color(frame)),
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [context.v4Color(raised), context.v4Color(recess)],
              ),
            ),
            child: Image.asset('assets/ledger-icon.png', width: 22, height: 22),
          ),
          const SizedBox(width: 9),
          Flexible(
            child: Text(
              _appName,
              overflow: TextOverflow.ellipsis,
              maxLines: 1,
              style: v4HeadingStyle(16),
            ),
          ),
          if (_desktopVersion.isNotEmpty) ...[
            const SizedBox(width: 8),
            const Tag(_desktopVersion, numeric: true),
          ],
        ],
      ),
    ),
  );

  Widget _primaryNavigation({required bool stacked}) {
    final active = switch (page) {
      _Page.wizard when character != null => _Page.roster,
      _ => page,
    };
    final routes = [
      (_Page.home, 'open-home', l('首页', 'Home'), Icons.explore_outlined),
      (
        _Page.roster,
        'open-roster',
        l('角色列表', 'Characters'),
        Icons.article_outlined,
      ),
      (
        _Page.wizard,
        'open-create',
        l('创建角色', 'Create'),
        Icons.person_add_alt_1_outlined,
      ),
    ];
    final colors = Theme.of(context).colorScheme;
    final buttons = [
      for (final (route, key, label, icon) in routes)
        Semantics(
          key: ValueKey(key),
          selected: active == route,
          child: TextButton(
            onPressed: busy
                ? null
                : route == _Page.wizard
                ? _createFromNavigation
                : () => _showPage(route),
            style: TextButton.styleFrom(
              foregroundColor: active == route
                  ? (stacked ? colors.primary : colors.onSecondaryContainer)
                  : context.v4Color(muted),
              backgroundColor: active == route
                  ? (stacked
                        ? colors.primary.withValues(alpha: .1)
                        : colors.secondaryContainer)
                  : null,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(7),
              ),
              minimumSize: Size(0, stacked ? 52 : 36),
              padding: EdgeInsets.symmetric(horizontal: stacked ? 4 : 12),
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              textStyle: TextStyle(
                fontSize: stacked ? 12 : 13,
                fontWeight: FontWeight.w600,
              ),
            ),
            child: Flex(
              direction: stacked ? Axis.vertical : Axis.horizontal,
              mainAxisSize: MainAxisSize.min,
              spacing: stacked ? 3 : 7,
              children: [
                Icon(icon, size: stacked ? 18 : 16),
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ),
        ),
    ];
    return Semantics(
      key: ValueKey(
        stacked ? 'workbench-compact-links' : 'workbench-wide-links',
      ),
      container: true,
      label: l('主导航', 'Primary navigation'),
      child: Row(
        mainAxisSize: stacked ? MainAxisSize.max : MainAxisSize.min,
        spacing: 4,
        children: [
          for (final button in buttons)
            if (stacked) Expanded(child: button) else button,
        ],
      ),
    );
  }

  Widget _pageScroll(Widget content, {Widget? header}) {
    final screen = MediaQuery.sizeOf(context);
    final mobileSheet = widget.mobile && header != null;
    final padding = header == null
        ? EdgeInsets.symmetric(
            horizontal: screen.width < 640 ? 16 : 24,
            vertical: 24,
          )
        : EdgeInsets.symmetric(
            horizontal: nativeSheetInset(screen.width),
          ).copyWith(
            top: mobileSheet && screen.height < 480 ? 4 : 12,
            bottom: mobileSheet ? 14 : 72,
          );
    final body = Center(
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: header == null ? 1370 : nativeSheetMaxWidth,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (busy) const LinearProgressIndicator(minHeight: 2),
            if (error != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: V4Panel(child: note(error!, color: danger)),
              ),
            content,
          ],
        ),
      ),
    );
    return Scrollbar(
      controller: scroll,
      child: CustomScrollView(
        key: const ValueKey('workbench-page-scroll'),
        controller: scroll,
        slivers: [
          if (header != null) PinnedHeaderSliver(child: header),
          SliverPadding(
            padding: padding,
            sliver: mobileSheet
                ? SliverLayoutBuilder(
                    builder: (context, constraints) => SliverToBoxAdapter(
                      child: CombatViewport(
                        height:
                            constraints.viewportMainAxisExtent -
                            constraints.precedingScrollExtent -
                            padding.bottom,
                        child: body,
                      ),
                    ),
                  )
                : SliverToBoxAdapter(child: body),
          ),
        ],
      ),
    );
  }

  Widget _currentPage() => switch (page) {
    _Page.home => _pageScroll(
      NativeHome(
        roster: roster,
        lastOpened: recentCharacter,
        busy: busy,
        showRoster: () => _goto(_Page.roster),
        create: () => _wizard(create: true),
        open: (id, {profile = false}) =>
            _openRecord(id, initialTab: profile ? 1 : 0),
      ),
    ),
    _Page.roster => _pageScroll(_roster()),
    _Page.sheet => _characterSheet(character!),
    _Page.reference => _pageScroll(NativeReference(engine: widget.engine)),
    _Page.wizard => NativeWizard(
      key: wizardKey,
      engine: widget.engine,
      mobile: widget.mobile,
      character: character,
      advancing: advancing,
      initialStep: wizardStep,
      onSaved: _open,
      onCancel: () => _goto(wizardReturn),
    ),
  };

  Widget _roster() => Center(
    child: ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 1152),
      child: FutureBuilder(
        future: roster,
        builder: (context, snapshot) {
          final rows = records(snapshot.data);
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _rosterHeader(snapshot.hasData ? rows.length : null),
              const SizedBox(height: 18),
              if (snapshot.hasError)
                V4Panel(
                  child: Column(
                    children: [
                      note(
                        l(
                          '角色列表未能载入，请检查本地服务后重试。',
                          'Characters could not be loaded. Check the local service and try again.',
                        ),
                        color: danger,
                      ),
                      const SizedBox(height: 8),
                      actionButton(
                        l('重新载入', 'Reload characters'),
                        () => setState(() => roster = _getRoster()),
                      ),
                    ],
                  ),
                )
              else if (!snapshot.hasData)
                const LinearProgressIndicator()
              else if (rows.isEmpty)
                _emptyRoster()
              else
                NativeRoster(
                  rows: rows,
                  busy: busy,
                  open: (row) => _openRecord(row['id']),
                  edit: _editRoster,
                  copy: _copyRoster,
                  export: _export,
                ),
            ],
          );
        },
      ),
    ),
  );

  Widget _rosterHeader(int? count) => V4Panel(
    padding: const EdgeInsets.all(20),
    child: Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 20,
      runSpacing: 10,
      children: [
        Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Wrap(
              spacing: 9,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                const V4Icon(Icons.article_outlined, color: brass, size: 22),
                Semantics(
                  header: true,
                  child: Text(
                    l('角色列表', 'Characters'),
                    style: v4HeadingStyle(24),
                  ),
                ),
                if (count != null) Tag('$count', color: brass, numeric: true),
              ],
            ),
            const SizedBox(height: 4),
            note(
              l(
                '查看、复制或继续编辑已经保存的角色；也可以导入由本工具导出的角色 JSON。',
                'Review, copy, or continue editing saved characters, or import a character JSON exported by this tool.',
              ),
            ),
          ],
        ),
        Wrap(
          spacing: 7,
          runSpacing: 7,
          children: [
            OutlinedButton.icon(
              onPressed: busy ? null : _import,
              icon: const Icon(Icons.file_upload_outlined, size: 16),
              label: Text(l('导入 JSON', 'Import JSON')),
            ),
            _newCharacterButton(),
          ],
        ),
      ],
    ),
  );

  Widget _emptyRoster() => V4Panel(
    padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 45),
    child: Column(
      children: [
        const V4Icon(Icons.article_outlined, color: brass, size: 34),
        const SizedBox(height: 10),
        Text(
          l('还没有保存的角色', 'No saved characters yet'),
          style: v4HeadingStyle(20),
        ),
        const SizedBox(height: 8),
        Text(
          l(
            '从规则来源开始，按步骤完成第一张角色卡；保存后可在这里继续升级、复制或导出。',
            'Choose your rules and build your first character. Return here to level up, copy, or export it.',
          ),
          style: TextStyle(color: context.v4Color(muted)),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 15),
        Wrap(
          alignment: WrapAlignment.center,
          spacing: 7,
          runSpacing: 7,
          children: [
            _newCharacterButton(),
            actionButton(
              l('载入演示角色', 'Load demo character'),
              busy ? null : _demo,
            ),
          ],
        ),
      ],
    ),
  );

  Widget _newCharacterButton() => FilledButton.icon(
    onPressed: busy ? null : () => _wizard(create: true),
    icon: const Icon(Icons.person_add_alt_1_outlined, size: 16),
    label: Text(l('创建角色', 'Create character')),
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

  Future<void> _copyRoster(Json row, {bool openCopy = false}) => _run(() async {
    final copy = jsonMap(
      await widget.engine.call(
        '/characters/${row['id']}/copy',
        method: 'POST',
        body: {},
      ),
    );
    if (!mounted) return;
    if (openCopy) {
      _open(copy);
    } else {
      setState(() => roster = _getRoster());
    }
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
      if (!mounted) return;
      _inventoryRemovals.remove(row['id'])?.dispose();
      if (page == _Page.sheet && character?['id'] == row['id']) {
        setState(() => character = null);
        _goto(_Page.roster);
      } else {
        setState(() => roster = _getRoster());
      }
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

  Widget _themeButton({bool compact = false}) {
    final light = Theme.of(context).brightness == Brightness.light;
    return IconButton(
      onPressed: widget.toggleTheme,
      style: compact ? _sheetIconStyle : null,
      icon: Icon(
        light ? Icons.dark_mode_outlined : Icons.light_mode_outlined,
        size: 19,
      ),
      tooltip: light
          ? l('切换黑曜暗色主题', 'Switch to obsidian dark theme')
          : l('切换羊皮浅色主题', 'Switch to parchment light theme'),
    );
  }

  Widget _languageButton({bool compact = false}) => IconButton(
    onPressed: widget.toggleLanguage,
    style: compact ? _sheetIconStyle : null,
    tooltip: l('Switch to English', '切换为中文'),
    icon: Text(l('EN', '中文')),
  );

  ButtonStyle get _sheetIconStyle => IconButton.styleFrom(
    minimumSize: const Size.square(34),
    padding: EdgeInsets.zero,
    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
  );

  Widget _sheetHeader(Json row, Character model, Widget overview) {
    return NativeSheetHeader(
      character: model,
      catalog: widget.catalog,
      record: row,
      tab: tab,
      onTab: _selectTab,
      back: busy ? null : () => _goto(_Page.roster),
      overview: overview,
      mobile: widget.mobile,
      utilities: ({required compact, required showShortcut}) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (!compact && !widget.mobile)
            IconButton(
              onPressed: busy ? null : () => _goto(_Page.home),
              tooltip: l('首页', 'Home'),
              icon: const Icon(Icons.home_outlined, size: 19),
            ),
          if (compact || widget.mobile)
            IconButton(
              key: const ValueKey('sheet-rule-lookup'),
              onPressed: busy ? null : _lookup,
              style: widget.mobile ? null : _sheetIconStyle,
              tooltip: l('规则速查（快捷键 /）', 'Rules lookup (press /)'),
              icon: const V4Icon(
                Icons.menu_book_outlined,
                color: brass,
                size: 16,
              ),
            )
          else
            Tooltip(
              message: l('规则速查（快捷键 /）', 'Rules lookup (press /)'),
              child: OutlinedButton(
                key: const ValueKey('sheet-rule-lookup'),
                onPressed: busy ? null : _lookup,
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(0, 34),
                  padding: const EdgeInsets.symmetric(horizontal: 9),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const V4Icon(
                      Icons.menu_book_outlined,
                      color: brass,
                      size: 15,
                    ),
                    const SizedBox(width: 5),
                    Text(l('规则速查', 'Rules lookup')),
                    if (showShortcut) ...[
                      const SizedBox(width: 6),
                      Container(
                        key: const ValueKey('sheet-rule-lookup-key'),
                        padding: const EdgeInsets.symmetric(horizontal: 4),
                        decoration: BoxDecoration(
                          color: context.v4Color(recess),
                          border: Border.all(color: context.v4Color(hairline)),
                          borderRadius: BorderRadius.circular(3),
                        ),
                        child: V4Text(
                          '/',
                          color: muted,
                          style: v4NumericStyle(10),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          if (!widget.mobile) ...[
            _themeButton(compact: compact),
            _languageButton(compact: compact),
          ],
          PopupMenuButton<String>(
            enabled: !busy,
            style: compact && !widget.mobile ? _sheetIconStyle : null,
            tooltip: l('角色管理菜单', 'Manage character'),
            icon: const Icon(Icons.more_horiz, size: 20),
            itemBuilder: (_) => [
              PopupMenuItem(
                value: 'edit',
                child: Text(l('编辑角色', 'Edit character')),
              ),
              PopupMenuItem(
                value: 'advance',
                enabled: model.level < 20,
                child: Text(l('升级', 'Level up')),
              ),
              PopupMenuItem(
                value: 'rest',
                child: Text(l('短休 / 长休', 'Short / Long Rest')),
              ),
              PopupMenuItem(
                value: 'notes',
                child: Text(l('修改笔记', 'Edit notes')),
              ),
              PopupMenuItem(
                value: 'copy',
                child: Text(l('复制角色', 'Copy character')),
              ),
              PopupMenuItem(
                value: 'export',
                child: Text(l('导出存档', 'Export save')),
              ),
              if (widget.mobile) ...[
                const PopupMenuDivider(),
                ..._displayPreferenceItems(),
              ] else
                _diceAnimationItem(),
              const PopupMenuDivider(),
              PopupMenuItem(
                value: 'delete',
                child: V4Text(l('删除角色', 'Delete character'), color: danger),
              ),
            ],
            onSelected: (action) {
              switch (action) {
                case 'edit':
                  _wizard(start: 2);
                case 'advance':
                  _wizard(advance: true);
                case 'rest':
                  _openCombatAtTop();
                  setState(() => restRequest++);
                case 'notes':
                  _editNotes(row);
                case 'copy':
                  _copyRoster(row, openCopy: true);
                case 'export':
                  _export();
                case 'delete':
                  _remove(row);
                case 'theme':
                case 'language':
                case 'dice-animation':
                  _displayPreference(action);
              }
            },
          ),
        ],
      ),
    );
  }

  void _openCombatAtTop() {
    if (tab == 0) {
      _top();
    } else {
      _selectTab(0, showTop: true);
    }
  }

  Widget _characterSheet(Json row) {
    final model = _profile(row);
    return NativeCombat(
      key: widget.mobile ? combatKey : ValueKey(row['id']),
      mobile: widget.mobile,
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
      battleVisible: tab == 0,
      restRequest: restRequest,
      checkRequest: checkRequest,
      openSpellbook: () => _selectTab(2),
      openCombat: _openCombatAtTop,
      onInitiative: busy ? null : () => _initiative(row['id']),
      overviewStats: model,
      sheetLayout: (overview, combat, view) => _pageScroll(
        _sheetTab(row, model, combat, jsonMap(view['profileProjection'])),
        header: _sheetHeader(row, model, overview),
      ),
    );
  }

  Widget _sheetTab(
    Json row,
    Character model,
    Widget combat,
    Json profileProjection,
  ) {
    Widget panel(int section) => switch (section) {
      1 => Profile(
        key: ValueKey(row['id']),
        character: model,
        catalog: widget.catalog,
        projection: profileProjection,
        loadAbilityHistory: () async => jsonMap(
          await widget.engine.call(
            '/desktop/profile/${row['id']}/ability-history',
          ),
        ),
        managementControls: Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            FilledButton.icon(
              icon: const Icon(Icons.edit_outlined, size: 16),
              label: Text(l('编辑角色', 'Edit character')),
              onPressed: busy ? null : () => _wizard(start: 2),
            ),
            OutlinedButton.icon(
              icon: const Icon(Icons.copy_outlined, size: 16),
              label: Text(l('复制', 'Copy')),
              onPressed: busy ? null : () => _copyRoster(row, openCopy: true),
            ),
            OutlinedButton.icon(
              icon: const Icon(Icons.download_outlined, size: 16),
              label: Text(l('导出', 'Export')),
              onPressed: busy ? null : _export,
            ),
            OutlinedButton.icon(
              icon: const Icon(Icons.delete_outline, size: 16),
              label: V4Text(l('删除', 'Delete'), color: danger),
              onPressed: busy ? null : () => _remove(row),
            ),
          ],
        ),
        onChoosePortrait: _choosePortrait,
        portraitBusy: busy,
        onRemovePortrait: row['portrait_data_url'] == null
            ? null
            : () async {
                if (await _patch({'portrait_data_url': null}) && mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(content: Text(l('头像已移除', 'Portrait removed'))),
                  );
                }
              },
        onRollSkill: busy ? null : _startSkillCheck,
        overrideControls: NativeStatOverrides(
          key: ValueKey(row['id']),
          character: model,
          busy: busy,
          action: _action,
        ),
      ),
      3 => NativeInventory(
        key: ValueKey(row['id']),
        command: _command,
        character: row,
        engine: widget.engine,
        action: _action,
        busy: busy,
        removal: _inventoryRemoval(integer(row['id'])),
      ),
      4 => NativeFeatures(
        key: ValueKey(row['id']),
        character: row,
        engine: widget.engine,
      ),
      _ => combat,
    };
    return Stack(
      children: [
        combat,
        for (final section in const [1, 3, 4])
          if (section == tab || visitedSheetTabs.contains(section))
            Visibility(
              key: ValueKey(section),
              maintainState: true,
              visible: section == tab,
              child: panel(section),
            ),
      ],
    );
  }

  void _startSkillCheck(String skill) {
    _selectTab(0);
    setState(() {
      checkRequest = (
        sequence: (checkRequest?.sequence ?? 0) + 1,
        skill: skill,
      );
    });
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
