import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/desktop_preferences.dart';
import '../lib/native_app.dart';
import '../lib/native_wizard.dart';
import '../lib/portrait_file.dart';
import '../lib/rules_client.dart';
import '../lib/theme.dart';
import 'native_cleric_bard_test.dart' show press;

Future<void> _launch(
  WidgetTester tester,
  RulesClient worker, [
  DesktopPreferences? preference,
]) async {
  await tester.runAsync(() async {
    await tester.pumpWidget(
      NativeV4App(engine: Future.value(worker), preferences: preference),
    );
    await rootBundle.loadString('assets/catalog.json');
    await tester.pump();
  });
  await tester.pumpAndSettle();
}

void main() {
  testWidgets(
    'V4 roster sorts and filters multiclass cards and edits, copies and exports their own records',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(1400, 1000);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      final worker = _RosterWorker();
      await _launch(tester, worker);
      final fighter = find.byKey(const ValueKey('roster-card-1'));
      final wizard = find.byKey(const ValueKey('roster-card-2'));
      Future<void> activate(Finder target) async {
        await tester.ensureVisible(target);
        await tester.tap(target);
        await tester.pumpAndSettle();
      }

      expect(
        tester.getTopLeft(fighter).dx,
        lessThan(tester.getTopLeft(wizard).dx),
      );
      await activate(
        find.ancestor(
          of: find.text('角色排序方式'),
          matching: find.byWidgetPredicate(
            (widget) => widget is DropdownButtonFormField,
          ),
        ),
      );
      await activate(find.text('等级从高到低').last);
      expect(
        tester.getTopLeft(wizard).dx,
        lessThan(tester.getTopLeft(fighter).dx),
      );
      await activate(find.widgetWithText(ChoiceChip, '吟游诗人'));
      expect(fighter, findsNothing);
      expect(wizard, findsOneWidget);

      final search = find.widgetWithText(TextField, '搜索角色');
      await tester.enterText(search, 'Mira Wizard');
      await tester.pumpAndSettle();
      expect(wizard, findsOneWidget);
      const dialog = BasicMessageChannel<String>(
        'dnd.prototype.files',
        StringCodec(),
      );
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      String? requested;
      messenger.setMockDecodedMessageHandler(dialog, (command) async {
        requested = command;
        return '';
      });
      addTearDown(() => messenger.setMockDecodedMessageHandler(dialog, null));
      await activate(find.byTooltip('导出 星辉'));
      expect(requested, 'save\n星辉.dnd5e.json');
      expect(worker.paths, contains('/characters/2/export'));
      await activate(find.byTooltip('复制 星辉'));
      expect(find.byKey(const ValueKey('roster-card-3')), findsOneWidget);
      expect(wizard, findsOneWidget);
      expect(find.byType(NativeWizard), findsNothing);
      await activate(find.byTooltip('编辑 星辉'));
      final editor = tester.widget<NativeWizard>(find.byType(NativeWizard));
      expect(editor.character?['id'], 2);
      expect(editor.initialStep, 2);
      expect(worker.paths, contains('/desktop/wizard/2'));
    },
  );

  testWidgets(
    'V4 rule lookup searches across categories without leaving the sheet',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1400, 1000));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final worker = _ReferenceWorker();
      await _launch(tester, worker);
      await press(tester, '打开角色');

      final sheetSearch = find.byType(TextField).first;
      await tester.ensureVisible(sheetSearch);
      await tester.tap(sheetSearch);
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(LogicalKeyboardKey.slash);
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing);

      await tester.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
      await tester.sendKeyEvent(LogicalKeyboardKey.keyK);
      await tester.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
      await tester.pumpAndSettle();
      final dialog = find.byType(AlertDialog);
      expect(dialog, findsOneWidget);
      final search = find.descendant(
        of: dialog,
        matching: find.byType(TextField),
      );
      final editable = find.descendant(
        of: search,
        matching: find.byType(EditableText),
      );
      expect(tester.widget<EditableText>(editable).focusNode.hasFocus, isTrue);
      await tester.enterText(search, '短剑 phb');
      await tester.pumpAndSettle();
      expect(find.text('短剑 · 装备'), findsOneWidget);
      expect(find.text('短剑条目详情'), findsOneWidget);
      expect(worker.paths, contains('/rules/reference/equipment/shortsword'));
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(dialog, findsNothing);

      await press(tester, '角色档案');
      await tester.sendKeyEvent(LogicalKeyboardKey.slash);
      await tester.pumpAndSettle();
      expect(dialog, findsOneWidget);
      await press(tester, '关闭速查');
      expect(dialog, findsNothing);
      expect(
        tester
            .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, '角色档案'))
            .selected,
        isTrue,
      );
    },
  );

  testWidgets(
    'Language changes the profile and bilingual rule lookup in place',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1400, 1000));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final worker = _ReferenceWorker();
      final preference = _MemoryPreference();
      await _launch(tester, worker, preference);
      await press(tester, '打开角色');
      await press(tester, '角色档案');
      await tester.tap(find.byTooltip('Switch to English'));
      await tester.pumpAndSettle();
      expect(preference.language, DesktopLanguage.english);
      expect(
        tester
            .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, 'Profile'))
            .selected,
        isTrue,
      );
      const fileDialog = BasicMessageChannel<String>(
        'dnd.prototype.files',
        StringCodec(),
      );
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      String? dialogCommand;
      messenger.setMockDecodedMessageHandler(fileDialog, (command) async {
        dialogCommand = command;
        return '';
      });
      addTearDown(
        () => messenger.setMockDecodedMessageHandler(fileDialog, null),
      );
      await press(tester, 'Change portrait');
      expect(dialogCommand, 'en\nportrait');
      expect(find.text('Human'), findsOneWidget);
      expect(find.text('Fighter'), findsOneWidget);
      final strength = find.widgetWithText(OutlinedButton, 'Strength');
      await tester.ensureVisible(strength);
      await tester.tap(strength);
      await tester.pumpAndSettle();
      expect(find.text('Strength · 10'), findsOneWidget);
      expect(find.text('Base score'), findsOneWidget);
      expect(
        Localizations.localeOf(
          tester.element(find.byType(AlertDialog)),
        ).languageCode,
        'en',
      );
      await press(tester, 'Close');

      await press(tester, 'Inventory');
      expect(find.text('Shortsword ×1'), findsOneWidget);
      final item = find.widgetWithText(ExpansionTile, 'Shortsword ×1');
      expect(
        find.descendant(of: item, matching: find.text('Equipped')),
        findsOneWidget,
      );
      expect(find.widgetWithText(ChoiceChip, 'Equipped'), findsOneWidget);
      await press(tester, 'Profile');
      await press(tester, 'Rules lookup');
      final search = find.widgetWithText(
        TextField,
        'Search rule names, sources, or groups',
      );
      await tester.enterText(search, '短剑 weapons handbook');
      await tester.pumpAndSettle();
      expect(find.text('Shortsword · Equipment'), findsOneWidget);
      expect(find.text('A light melee weapon.'), findsOneWidget);
      expect(find.text('Weapons'), findsOneWidget);
      expect(find.text('Player’s Handbook 2014'), findsOneWidget);
      expect(find.text('Damage · 1d6'), findsOneWidget);
      await press(tester, 'Close lookup');
      expect(
        tester
            .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, 'Profile'))
            .selected,
        isTrue,
      );

      await tester.pumpWidget(const SizedBox.shrink());
      await _launch(tester, worker, preference);
      expect(find.text('D&D 5e Character Manager'), findsOneWidget);
      await tester.tap(find.byTooltip('切换为中文'));
      await tester.pumpAndSettle();
      expect(preference.language, DesktopLanguage.chinese);
      expect(find.text('打开角色'), findsOneWidget);
    },
  );

  testWidgets('Parchment changes the roster, sheet and detail popup', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(1400, 1000));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final worker = _ReferenceWorker(extraCharacter: true);
    final preference = _MemoryPreference();
    await _launch(tester, worker, preference);

    ThemeData shellTheme() =>
        Theme.of(tester.element(find.text('D&D 5e 角色管理器', findRichText: true)));
    Future<void> toggle(String tooltip) async {
      await tester.tap(find.byTooltip(tooltip));
      await tester.pumpAndSettle();
    }

    expect(shellTheme().brightness, Brightness.dark);
    await toggle('切换羊皮浅色主题');
    expect(shellTheme().scaffoldBackgroundColor, const Color(0xfff3ede2));
    expect(shellTheme().colorScheme.onSurface, const Color(0xff1e1914));
    expect(shellTheme().colorScheme.primary, const Color(0xff8e5c1f));
    expect(preference.mode, ThemeMode.light);
    final card = find.byKey(const ValueKey('roster-card-2'));
    expect(Theme.of(tester.element(card)).brightness, Brightness.light);
    final open = find.descendant(of: card, matching: find.text('打开角色'));
    await tester.ensureVisible(open);
    await tester.tap(open);
    await tester.pumpAndSettle();
    expect(worker.paths, contains('/characters/2'));
    final hp = find.byIcon(Icons.favorite_border);
    expect(tester.widget<Icon>(hp).color, const Color(0xff1b6d4a));
    final saveDetails = find.byTooltip('敏捷豁免明细');
    await tester.ensureVisible(saveDetails);
    await tester.tap(saveDetails);
    await tester.pumpAndSettle();
    final saveTitle = find.text('敏捷豁免 +2');
    expect(
      tester.widget<Text>(saveTitle).style?.color,
      const Color(0xff8e5c1f),
    );
    expect(
      Theme.of(
        tester.element(saveTitle),
      ).menuTheme.style?.backgroundColor?.resolve({}),
      const Color(0xfffffdf9),
    );
    await tester.tap(find.byTooltip('关闭'));
    await tester.pumpAndSettle();

    await press(tester, '角色档案');
    final score = find.widgetWithText(OutlinedButton, '力量');
    await tester.ensureVisible(score);
    await tester.tap(score);
    await tester.pumpAndSettle();
    final dialog = find.byType(AlertDialog);
    final details = Theme.of(tester.element(dialog));
    expect(details.dialogTheme.backgroundColor, const Color(0xfffffdf9));
    expect(
      tester.widget<Text>(find.text('初始属性')).style?.color,
      const Color(0xff66594a),
    );
    await press(tester, '关闭');

    await toggle('切换黑曜暗色主题');
    expect(shellTheme().scaffoldBackgroundColor, background);
    expect(preference.mode, ThemeMode.dark);
    expect(
      tester
          .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, '角色档案'))
          .selected,
      isTrue,
    );
    await toggle('切换羊皮浅色主题');
    await tester.pumpWidget(const SizedBox.shrink());
    await _launch(tester, worker, preference);
    expect(shellTheme().brightness, Brightness.light);
  });

  test(
    'Portable theme and language preferences survive queued updates',
    () async {
      final directory = Directory.systemTemp.createTempSync('dnd-theme-');
      final file = File(
        '${directory.path}${Platform.pathSeparator}theme-mode.txt',
      );
      final languageFile = File(
        '${directory.path}${Platform.pathSeparator}language.txt',
      );
      try {
        final store = DesktopPreferences(directory.path);
        expect(store.loadTheme(), ThemeMode.dark);
        expect(store.loadLanguage(), DesktopLanguage.chinese);
        await Future.wait([
          store.saveTheme(ThemeMode.dark),
          store.saveLanguage(DesktopLanguage.english),
          store.saveTheme(ThemeMode.light),
        ]);
        expect(DesktopPreferences(directory.path).loadTheme(), ThemeMode.light);
        expect(
          DesktopPreferences(directory.path).loadLanguage(),
          DesktopLanguage.english,
        );
        await store.saveTheme(ThemeMode.dark);
        expect(DesktopPreferences(directory.path).loadTheme(), ThemeMode.dark);
        await file.writeAsString('invalid');
        await languageFile.writeAsString('invalid');
        expect(DesktopPreferences(directory.path).loadTheme(), ThemeMode.dark);
        expect(
          DesktopPreferences(directory.path).loadLanguage(),
          DesktopLanguage.chinese,
        );
      } finally {
        if (file.existsSync()) file.deleteSync();
        if (languageFile.existsSync()) languageFile.deleteSync();
        directory.deleteSync();
      }
    },
  );

  testWidgets('Profile chooses, crops, and removes a portable avatar', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(1400, 1000));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final directory = Directory.systemTemp.createTempSync('dnd-avatar-');
    final source = File(
      '${directory.path}${Platform.pathSeparator}portrait.png',
    );
    final invalid = File(
      '${directory.path}${Platform.pathSeparator}not-a-picture.png',
    );
    const channel = BasicMessageChannel<String>(
      'dnd.prototype.files',
      StringCodec(),
    );
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    String? chosen;
    messenger.setMockDecodedMessageHandler(channel, (command) async {
      expect(command, 'portrait');
      return chosen ?? '';
    });
    addTearDown(() {
      messenger.setMockDecodedMessageHandler(channel, null);
      if (source.existsSync()) source.deleteSync();
      if (invalid.existsSync()) invalid.deleteSync();
      directory.deleteSync();
    });
    final worker = _ReferenceWorker();
    await _launch(tester, worker);
    await press(tester, '打开角色');
    await press(tester, '角色档案');
    await press(tester, '更换头像');
    expect(worker.portraitWrites, isEmpty);

    await tester.runAsync(() async {
      final recorder = ui.PictureRecorder();
      final canvas = Canvas(recorder);
      for (final (index, color) in [
        Colors.red,
        const Color(0xff005500),
        Colors.blue,
      ].indexed) {
        canvas.drawRect(
          Rect.fromLTWH(300.0 * index, 0, 300, 300),
          Paint()..color = color,
        );
      }
      final scene = recorder.endRecording();
      final wide = await scene.toImage(900, 300);
      try {
        final png = (await wide.toByteData(format: ui.ImageByteFormat.png))!;
        await source.writeAsBytes(png.buffer.asUint8List());
      } finally {
        wide.dispose();
        scene.dispose();
      }
      await invalid.writeAsString('fake PNG file');
      await expectLater(readPortrait(invalid.path), throwsFormatException);
      chosen = source.path;
      final picker = find.text('更换头像');
      await tester.ensureVisible(picker);
      await tester.tap(picker);
      for (
        var attempt = 0;
        attempt < 800 && worker.portraitWrites.isEmpty;
        attempt++
      ) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
      }
      final stored = worker.portraitWrites.single as String;
      expect(stored, startsWith('data:image/png;base64,'));
      expect(stored.length, lessThanOrEqualTo(1500000));
      final codec = await ui.instantiateImageCodec(
        base64Decode(stored.split(',').last),
      );
      final rendered = (await codec.getNextFrame()).image;
      try {
        expect((rendered.width, rendered.height), (512, 512));
        final pixels = (await rendered.toByteData())!;
        for (final x in [10, 256, 502]) {
          expect(pixels.getUint32(4 * (256 * 512 + x)), 0x005500ff);
        }
      } finally {
        rendered.dispose();
        codec.dispose();
      }
    });
    await tester.pumpAndSettle();
    expect(find.text('角色头像已更新'), findsOneWidget);
    await press(tester, '移除头像');
    expect(worker.portraitWrites, hasLength(2));
    expect(worker.portraitWrites.last, isNull);
    expect(find.text('移除头像'), findsNothing);
  });
}

class _MemoryPreference implements DesktopPreferences {
  ThemeMode mode = ThemeMode.dark;
  DesktopLanguage language = DesktopLanguage.chinese;
  int? recent;

  @override
  ThemeMode loadTheme() => mode;

  @override
  Future<void> saveTheme(ThemeMode value) async {
    mode = value;
  }

  @override
  DesktopLanguage loadLanguage() => language;

  @override
  Future<void> saveLanguage(DesktopLanguage value) async {
    language = value;
  }

  @override
  int? loadRecentCharacter() => recent;

  @override
  Future<void> saveRecentCharacter(int id) async {
    recent = id;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _RosterWorker extends _ReferenceWorker {
  bool copied = false;
  static const wizard = {
    'id': 2,
    'revision': 1,
    'name': '星辉',
    'player_name': 'Mira',
    'level': 5,
    'race_id': 'human',
    'class_id': 'wizard',
    'raceName': {'zh': '人类', 'en': 'Human'},
    'classNames': [
      {'zh': '法师', 'en': 'Wizard'},
      {'zh': '吟游诗人', 'en': 'Bard'},
    ],
    'status': {'hp': 7, 'maxHp': 22, 'tempHp': 3, 'life': 'alive'},
  };

  @override
  String get dataDirectory => Directory.systemTemp.path;

  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Object? body,
    int? revision,
    int? buildRevision,
  }) async {
    paths.add(path);
    return switch (path) {
      '/characters?view=status' => [
        _ReferenceWorker.character,
        wizard,
        if (copied) {...wizard, 'id': 3, 'name': '星辉副本'},
      ],
      '/characters/2' => wizard,
      '/characters/2/export' => {
        'format': 'dnd5e-character',
        'character': wizard,
      },
      '/characters/2/copy' => _copy(),
      '/desktop/wizard/2' => {
        'draft': {
          'classes': [
            {'classId': 'wizard', 'level': 5},
          ],
        },
        'catalogue': {},
        'buildRevision': 1,
      },
      '/desktop/wizard/options?id=2' => <String, dynamic>{},
      _ => throw StateError('Unexpected test route $method $path'),
    };
  }

  Json _copy() {
    copied = true;
    return {...wizard, 'id': 3, 'name': '星辉副本'};
  }
}

class _ReferenceWorker implements RulesClient {
  _ReferenceWorker({this.extraCharacter = false});

  final bool extraCharacter;
  final paths = <String>[];
  final portraitWrites = <Object?>[];
  static const character = {
    'id': 1,
    'revision': 1,
    'name': '规则速查验收',
    'level': 1,
    'max_hp': 9,
    'current_hp': 9,
    'race_id': 'human',
    'class_id': 'fighter',
    'input_json': {
      'baseAbilityScores': {'str': 10},
    },
    'inventory': [
      {
        'id': 1,
        'equipment_id': 'shortsword',
        'name_zh': '短剑',
        'name_en': 'Shortsword',
        'quantity': 1,
        'is_equipped': 1,
      },
    ],
  };
  static final other = {...character, 'id': 2, 'name': '主题切换验收'};

  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Object? body,
    int? revision,
    int? buildRevision,
  }) async {
    paths.add(path);
    if (path == '/characters/1' && method == 'PUT') {
      final portrait = (body as Map)['portrait_data_url'];
      portraitWrites.add(portrait);
      return {
        ...character,
        'portrait_data_url': portrait,
        'revision': revision! + 1,
      };
    }
    return switch (path) {
      '/characters?view=status' => [character, if (extraCharacter) other],
      '/characters/1' => character,
      '/characters/2' => other,
      '/desktop/inventory/1' => {
        'revision': 1,
        'totalWeight': 2,
        'capacity': 150,
      },
      '/desktop/combat/1' => <String, dynamic>{},
      '/desktop/combat/2' => {
        'savingThrows': {
          'options': {
            'dex': {'modifier': 2, 'total': 2},
          },
        },
      },
      '/rules/reference?directory=1' => [
        {
          'kind': 'spell',
          'id': 'fireball',
          'name_zh': '火球术',
          'name_en': 'Fireball',
          'level': 3,
          'source': 'phb',
        },
        {
          'kind': 'equipment',
          'id': 'shortsword',
          'name_zh': '短剑',
          'name_en': 'Shortsword',
          'source': 'phb',
          'sourceNameZh': '玩家手册 2014',
          'sourceNameEn': 'Player’s Handbook 2014',
          'directory': [
            {'id': 'weapon', 'zh': '武器', 'en': 'Weapons', 'order': 0},
            {
              'id': 'martial-melee',
              'zh': '军用近战武器',
              'en': 'Martial melee weapons',
              'order': 0,
            },
          ],
        },
      ],
      '/rules/reference/spell/fireball' => {
        'name_zh': '火球术',
        'description_zh': '火球术条目详情',
      },
      '/rules/reference/equipment/shortsword' => {
        'name_zh': '短剑',
        'name_en': 'Shortsword',
        'description_zh': '短剑条目详情',
        'description_en': 'A light melee weapon.',
        'damage_dice': '1d6',
      },
      _ => throw StateError('Unexpected test route $method $path'),
    };
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
