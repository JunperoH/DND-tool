import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'character.dart';
import 'combat.dart';
import 'profile.dart';
import 'save_files.dart';
import 'spellbook.dart';
import 'theme.dart';

Future<void> runPrototype(List<String> args) async {
  WidgetsFlutterBinding.ensureInitialized();
  final model = loadDemo();
  if (args.length == 2 && args.first == '--smoke-export') {
    try {
      final combat = await model;
      final spell = combat.spells.firstWhere(
        (spell) => spell.id == 'arms-of-hadar',
      );
      final cast = combat.cast(spell, combat.available(spell).first);
      combat.markSave(cast, success: false);
      final damage = combat.rollDamage(cast);
      if (damage < 2 || combat.character.usedSlots.first != 1)
        throw StateError('Cast did not resolve');
      await SaveFiles.write(combat.character, args.last);
      exit(0);
    } catch (error) {
      stderr.writeln(error);
      exit(1);
    }
  }
  runApp(V4App(model: model));
}

Future<Combat> loadDemo() async {
  final assets = await Future.wait([
    rootBundle.loadString('assets/catalog.json'),
    rootBundle.loadString('assets/demo.dnd5e.json'),
  ]);
  return Combat(
    Character.parse(assets.last),
    RulesCatalog(jsonMap(assets.first)),
  );
}

class V4App extends StatelessWidget {
  const V4App({super.key, required this.model, this.files = const SaveFiles()});
  final Future<Combat> model;
  final SaveFiles files;

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'D&D 5e · 角色管理器 V4',
    debugShowCheckedModeBanner: false,
    theme: v4Theme(),
    home: FutureBuilder<Combat>(
      future: model,
      builder: (context, snapshot) {
        if (snapshot.hasError)
          return Scaffold(
            body: Center(child: Text('无法加载原型资料：${snapshot.error}')),
          );
        return snapshot.hasData
            ? _CharacterConsole(combat: snapshot.data!, files: files)
            : const Scaffold(body: Center(child: CircularProgressIndicator()));
      },
    ),
  );
}

enum Page { profile, spells, battle }

class _CharacterConsole extends StatefulWidget {
  const _CharacterConsole({required this.combat, required this.files});
  final Combat combat;
  final SaveFiles files;

  @override
  State<_CharacterConsole> createState() => _CharacterConsoleState();
}

class _CharacterConsoleState extends State<_CharacterConsole> {
  late Combat combat = widget.combat;
  Page page = Page.profile;
  CastResolution? cast;
  bool busy = false;
  final scroll = ScrollController();

  @override
  void dispose() {
    scroll.dispose();
    super.dispose();
  }

  void openPage(Page value) {
    if (page == value) return;
    if (scroll.hasClients) scroll.jumpTo(0);
    setState(() => page = value);
  }

  void notice(String message) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));

  Future<void> useFiles({required bool export}) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      if (export) {
        final path = await widget.files.export(combat.character);
        if (mounted && path != null) notice('已导出角色存档\n$path');
      } else {
        final character = await widget.files.open();
        if (!mounted || character == null) return;
        if (scroll.hasClients) scroll.jumpTo(0);
        setState(() {
          combat = Combat(character, combat.catalog);
          cast = null;
          page = Page.profile;
        });
        notice('已打开 ${character.name}');
      }
    } on FormatException catch (error) {
      if (mounted) notice('无法打开角色存档：${error.message}');
    } catch (error) {
      if (mounted) notice('${export ? '导出' : '打开'}失败：$error');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void performCast(Spell spell, Slot? slot) {
    try {
      setState(() => cast = combat.cast(spell, slot));
      openPage(Page.battle);
    } on StateError catch (error) {
      notice('${error.message}');
    }
  }

  @override
  Widget build(BuildContext context) {
    final character = combat.character;
    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.keyO, control: true): () =>
            useFiles(export: false),
        const SingleActivator(LogicalKeyboardKey.keyS, control: true): () =>
            useFiles(export: true),
      },
      child: Focus(
        autofocus: true,
        child: Scaffold(
          body: SafeArea(
            child: Column(
              children: [
                DecoratedBox(
                  decoration: const BoxDecoration(
                    color: recess,
                    border: Border(bottom: BorderSide(color: hairline)),
                  ),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 19,
                      vertical: 8,
                    ),
                    child: Row(
                      children: [
                        Image.asset(
                          'assets/ledger-icon.png',
                          width: 28,
                          height: 28,
                        ),
                        const SizedBox(width: 9),
                        const Expanded(
                          child: Text(
                            'D&D 5e 角色管理器',
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w800,
                            ),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        TextButton.icon(
                          onPressed: busy
                              ? null
                              : () => useFiles(export: false),
                          icon: const Icon(
                            Icons.folder_open_outlined,
                            size: 17,
                          ),
                          label: const Text('打开角色'),
                        ),
                        const SizedBox(width: 8),
                        OutlinedButton.icon(
                          onPressed: busy ? null : () => useFiles(export: true),
                          icon: const Icon(Icons.download_rounded, size: 17),
                          label: const Text('导出存档'),
                        ),
                      ],
                    ),
                  ),
                ),
                Expanded(
                  child: Stack(
                    children: [
                      Positioned.fill(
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
                        child: Scrollbar(
                          controller: scroll,
                          child: SingleChildScrollView(
                            controller: scroll,
                            padding: const EdgeInsets.fromLTRB(22, 18, 22, 26),
                            child: Center(
                              child: ConstrainedBox(
                                constraints: const BoxConstraints(
                                  maxWidth: 1370,
                                ),
                                child: Column(
                                  crossAxisAlignment:
                                      CrossAxisAlignment.stretch,
                                  children: [
                                    CharacterBanner(
                                      character: character,
                                      catalog: combat.catalog,
                                    ),
                                    const SizedBox(height: 12),
                                    _summary(character),
                                    const SizedBox(height: 12),
                                    _tabs(),
                                    const SizedBox(height: 14),
                                    switch (page) {
                                      Page.profile => Profile(
                                        character: character,
                                        catalog: combat.catalog,
                                      ),
                                      Page.spells => Spellbook(
                                        key: ObjectKey(combat),
                                        combat: combat,
                                        onCast: performCast,
                                      ),
                                      Page.battle => Battle(
                                        combat: combat,
                                        selected: cast,
                                        selectCast: (value) =>
                                            setState(() => cast = value),
                                        update: setState,
                                        openSpells: () => openPage(Page.spells),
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
  }

  Widget _summary(Character character) => V4Panel(
    padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 10),
    child: Wrap(
      spacing: 17,
      runSpacing: 7,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        _stat(
          Icons.favorite_border,
          '生命',
          '${character.hp} / ${character.maxHp}',
          color: success,
        ),
        if (character.tempHp > 0)
          Tag('+${character.tempHp} 临时生命', color: arcane),
        _stat(Icons.shield_outlined, '护甲', '${character.armor}'),
        _stat(Icons.flash_on_outlined, '先攻', signed(character.initiative)),
        _stat(Icons.directions_walk_outlined, '移动', '${character.speed} 尺'),
        _stat(
          Icons.workspace_premium_outlined,
          '熟练',
          signed(character.proficiency),
        ),
      ],
    ),
  );

  Widget _stat(
    IconData icon,
    String label,
    String value, {
    Color color = brass,
  }) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(icon, size: 18, color: color),
      const SizedBox(width: 5),
      Text(label, style: const TextStyle(color: muted)),
      const SizedBox(width: 6),
      Text(
        value,
        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
      ),
    ],
  );

  Widget _tabs() => DecoratedBox(
    decoration: BoxDecoration(
      color: panel,
      border: Border.all(color: hairline),
      borderRadius: BorderRadius.circular(8),
    ),
    child: Row(
      children: [
        for (final (value, icon, label) in [
          (Page.profile, Icons.person_outline, '角色档案'),
          (Page.spells, Icons.auto_stories_outlined, '法术簿'),
          (Page.battle, Icons.flash_on_outlined, '战斗'),
        ])
          Expanded(
            child: Material(
              color: Colors.transparent,
              child: InkWell(
                onTap: () => openPage(value),
                child: Container(
                  padding: const EdgeInsets.symmetric(vertical: 11),
                  decoration: BoxDecoration(
                    color: page == value ? const Color(0xff302719) : null,
                    border: Border(
                      bottom: BorderSide(
                        color: page == value ? brass : Colors.transparent,
                        width: 2,
                      ),
                    ),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(icon, size: 18, color: page == value ? gold : muted),
                      const SizedBox(width: 7),
                      Text(
                        label,
                        style: TextStyle(
                          color: page == value ? gold : muted,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
      ],
    ),
  );
}
