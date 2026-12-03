import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../lib/character.dart';
import '../../lib/desktop_language.dart';
import '../../lib/desktop_preferences.dart';
import '../../lib/native_app.dart';
import '../../lib/native_combat_activity.dart';
import '../../lib/native_combat_workspace.dart';
import '../../lib/native_ui.dart' show records;
import '../../lib/rules_client.dart';

bool get bundledRulesMissing =>
    Platform.environment['DND_FLUTTER_RULES_DIR'] == null;

class LiveCombat {
  LiveCombat(this.tester, this.data, this.engine, this.mobile, this.language)
    : preferences = language.isEnglish
          ? _LanguagePreferences(data.path, language)
          : null;

  final WidgetTester tester;
  final Directory data;
  final bool mobile;
  final DesktopLanguage language;
  final DesktopPreferences? preferences;
  RulesClient engine;
  late int characterId;

  static Future<void> run(
    WidgetTester tester,
    Future<void> Function(LiveCombat) exercise, {
    bool mobile = false,
    DesktopLanguage language = DesktopLanguage.chinese,
  }) async {
    tester.view.physicalSize = mobile
        ? const Size(430, 920)
        : const Size(1480, 1060);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final data = (await tester.runAsync(
      () => Directory.systemTemp.createTemp('dnd-flutter-combat-'),
    ))!;
    LiveCombat? journey;
    try {
      final engine = (await tester.runAsync(
        () => RulesClient.start(dataDirectory: data.path),
      ))!;
      journey = LiveCombat(tester, data, engine, mobile, language);
      await exercise(journey);
    } finally {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.runAsync(() async {
        await journey?.engine.close();
        await data.delete(recursive: true);
      });
    }
  }

  Future<void> open(
    Json payload, {
    List<(String, Json)> setup = const [],
  }) async {
    final saved = (await tester.runAsync(() async {
      var actor = jsonMap(
        await engine.call('/characters', method: 'POST', body: payload),
      );
      for (final (action, selection) in setup) {
        actor = await engine.command(actor, action, selection);
      }
      return actor;
    }))!;
    characterId = saved['id'] as int;
    await _openSheet();
  }

  Future<void> _openSheet() async {
    await tester.runAsync(() async {
      await rootBundle.loadString('assets/catalog.json');
      await tester.pumpWidget(
        NativeV4App(
          engine: Future.value(engine),
          mobile: mobile,
          preferences: preferences,
        ),
      );
    });
    await tap(find.text(text('打开角色列表', 'Open character list')));
    await tap(find.text(text('打开角色', 'Open character')));
    await waitFor(
      find.text(text('行动与法术', 'Actions & spells')),
      description: 'live combat projection',
    );
  }

  String text(String zh, String en) => language.text(zh, en);

  Future<void> restart() async {
    await tester.pumpWidget(const SizedBox.shrink());
    engine = (await tester.runAsync(() async {
      await engine.close();
      return RulesClient.start(dataDirectory: data.path);
    }))!;
    await _openSheet();
  }

  Future<Json> character() async => (await tester.runAsync(
    () async => jsonMap(await engine.call('/characters/$characterId')),
  ))!;

  Future<Json> combat() async => (await tester.runAsync(
    () async => jsonMap(await engine.call('/desktop/combat/$characterId')),
  ))!;

  Future<List<Json>> casts(String spellId) async => records(
    (await combat())['casts'],
  ).where((cast) => cast['spellId'] == spellId).toList();

  Future<void> searchFor(String query) async {
    final search = find.byWidgetPredicate(
      (widget) =>
          widget is TextField &&
          widget.decoration?.hintText ==
              text(
                '搜索武器、法术、特性或伤害类型',
                'Search weapons, spells, features or damage',
              ),
    );
    if (search.evaluate().isEmpty) {
      await tap(find.byTooltip(text('搜索行动与法术', 'Search actions & spells')));
    }
    await waitFor(search);
    await tester.enterText(search, query);
    await tester.pump();
  }

  Future<void> enter(
    String label,
    String value, {
    required Finder inWidget,
  }) async {
    final input = find.descendant(
      of: inWidget,
      matching: find.byWidgetPredicate(
        (widget) =>
            widget is TextField && widget.decoration?.labelText == label,
      ),
    );
    await waitFor(input);
    await tester.ensureVisible(input);
    await tester.enterText(input, value);
    await tester.pump();
  }

  Future<void> chooseSlot(String label) async {
    final workspace = find.byType(NativeCombatWorkspace);
    await tap(
      find.descendant(
        of: workspace,
        matching: find.byType(DropdownButtonFormField<String>),
      ),
    );
    await tap(find.textContaining(label).hitTestable().last);
  }

  Future<void> castTwice() async {
    final workspace = find.byType(NativeCombatWorkspace);
    final cast = find.descendant(of: workspace, matching: find.text('施放'));
    await tap(cast, twice: true);
    await waitFor(
      find.textContaining('已施放'),
      description: 'successful cast receipt',
    );
  }

  Future<void> openLog() async {
    final activityTab = find.widgetWithText(ChoiceChip, text('战报', 'Activity'));
    if (activityTab.evaluate().isEmpty) {
      await tap(find.text(text('检定 · 战报', 'Checks & log')));
    }
    if (find.byType(NativeCombatActivity).evaluate().isEmpty) {
      await tap(activityTab);
    }
    await tap(find.text(text('查看记录', 'View activity')));
  }

  Future<void> tap(Finder target, {bool twice = false}) async {
    await waitFor(target);
    await tester.ensureVisible(target);
    await tester.pump();
    expect(target.hitTestable(), findsOneWidget);
    await tester.tap(target);
    if (twice) await tester.tap(target);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 350));
    if (tester.takeException() case final error?) {
      fail('After tapping $target: $error');
    }
  }

  Future<void> waitFor(
    Finder target, {
    String? description,
    bool absent = false,
  }) async {
    for (var attempt = 0; attempt < 160; attempt++) {
      if (target.evaluate().isEmpty == absent) return;
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 30)),
      );
      await tester.pump(const Duration(milliseconds: 30));
    }
    fail(
      'Timed out waiting for ${description ?? target}${absent ? ' to disappear' : ''}',
    );
  }
}

class _LanguagePreferences extends DesktopPreferences {
  _LanguagePreferences(super.dataDirectory, this.language);

  final DesktopLanguage language;

  @override
  DesktopLanguage loadLanguage() => language;

  @override
  Future<void> saveRecentCharacter(int id) async {}
}
