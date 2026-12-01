import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_class_actions.dart';
import '../lib/native_combat.dart';
import '../lib/native_death_saves.dart';
import '../lib/native_saving_throws.dart';
import '../lib/native_ui.dart';
import '../lib/rules_client.dart';
import '../lib/theme.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;
import 'native_sorcerer_learning_test.dart' show pick;

void main() {
  final fixture = Platform.environment['DND_FLUTTER_SAVE_FIXTURE'];
  Json scenario(String key) =>
      jsonMap(jsonMap(File(fixture!).readAsStringSync())[key]);

  Future<void> setup(WidgetTester tester) async {
    await tester.binding.setSurfaceSize(const Size(1260, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));
  }

  testWidgets(
    'English saving throw details send only the signed modifier',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(627, 900);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.runAsync(() async {
        final geist = FontLoader('Geist')
          ..addFont(rootBundle.load('assets/fonts/Geist-Variable.ttf'));
        final mono = FontLoader('JetBrains Mono')
          ..addFont(rootBundle.load('assets/fonts/JetBrainsMono-Variable.ttf'));
        await Future.wait([geist.load(), mono.load()]);
      });
      final commands = Commands();
      await tester.pumpWidget(
        MaterialApp(
          theme: v4Theme(),
          locale: const Locale('en'),
          localizationsDelegates: const [DesktopLanguage.delegate],
          home: Scaffold(
            body: NativeSavingThrowRibbon(
              plan: jsonMap(scenario('fighter')['plan']),
              command: commands.run,
              busy: false,
            ),
          ),
        ),
      );
      final first = find.byKey(const ValueKey('quick-save-str'));
      final last = find.byKey(const ValueKey('quick-save-cha'));
      expect(tester.getTopLeft(last).dy, tester.getTopLeft(first).dy);
      final advanced = find.byTooltip('Advanced save');
      expect(
        tester.getRect(advanced).bottom,
        lessThan(tester.getRect(first).top),
      );
      await tester.tap(find.byTooltip('Dexterity save details'));
      await tester.pumpAndSettle();
      expect(find.text('Ability modifier'), findsOneWidget);
      expect(find.text('DC'), findsNothing);
      await tester.enterText(
        find.widgetWithText(TextField, 'Other modifier'),
        '-3',
      );
      await tester.pumpAndSettle();
      await press(tester, 'Roll');
      commands.check('roll-saving-throw', {'save': 'dex', 'otherModifier': -3});
    },
    skip: fixture == null,
  );

  testWidgets(
    'Ribbon details, modifier, numeric keys and R are scoped to the open battle',
    (tester) async {
      await setup(tester);
      final fighter = scenario('fighter');
      final commands = Commands();
      final unrelated = FocusNode();
      addTearDown(unrelated.dispose);
      var plan = jsonMap(fighter['plan']);
      late StateSetter refresh;
      final pending = Completer<bool>();
      final focus = FocusNode();
      addTearDown(focus.dispose);
      await tester.pumpWidget(
        MaterialApp(
          theme: v4Theme(),
          home: Scaffold(
            body: StatefulBuilder(
              builder: (context, redraw) {
                refresh = redraw;
                return Column(
                  children: [
                    NativeSavingThrowRibbon(
                      plan: plan,
                      busy: false,
                      command: (ability, fields) async {
                        await commands.run(ability, fields);
                        if (fields['save'] == 'wis') return pending.future;
                        return true;
                      },
                    ),
                    Focus(focusNode: focus, child: const Text('战斗')),
                    TextField(
                      focusNode: unrelated,
                      decoration: const InputDecoration(labelText: '战斗笔记'),
                    ),
                    TextButton(
                      onPressed: () => showDialog<void>(
                        context: context,
                        builder: (context) => AlertDialog(
                          actions: [
                            TextButton(
                              onPressed: () => Navigator.pop(context),
                              child: const Text('关弹窗'),
                            ),
                          ],
                        ),
                      ),
                      child: const Text('打开其他弹窗'),
                    ),
                  ],
                );
              },
            ),
          ),
        ),
      );
      focus.requestFocus();
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(LogicalKeyboardKey.keyR);
      expect(commands.calls, isEmpty);
      await tester.sendKeyEvent(LogicalKeyboardKey.digit2);
      await tester.pumpAndSettle();
      commands.check('roll-saving-throw', {'save': 'dex', 'otherModifier': 0});

      await tester.tap(find.byKey(const ValueKey('save-details-dex')));
      await tester.pumpAndSettle();
      expect(find.text('属性调整'), findsOneWidget);
      expect(find.text('熟练加值'), findsOneWidget);
      expect(find.text('DC'), findsNothing);
      final field = find.widgetWithText(TextField, '其他调整');
      await tester.enterText(field, '+101');
      await tester.pumpAndSettle();
      final submit = find.widgetWithText(FilledButton, '掷骰');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await tester.enterText(field, '-3');
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(LogicalKeyboardKey.digit4);
      await tester.sendKeyEvent(LogicalKeyboardKey.keyR);
      expect(commands.calls, hasLength(1));
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      commands.check('roll-saving-throw', {'save': 'dex', 'otherModifier': -3});

      focus.requestFocus();
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(LogicalKeyboardKey.keyR);
      await tester.pumpAndSettle();
      commands.check('roll-saving-throw', {'save': 'dex', 'otherModifier': -3});
      await tester.sendKeyDownEvent(LogicalKeyboardKey.digit5);
      await tester.sendKeyRepeatEvent(LogicalKeyboardKey.digit5);
      await tester.sendKeyUpEvent(LogicalKeyboardKey.digit5);
      await tester.sendKeyEvent(LogicalKeyboardKey.digit3);
      expect(commands.calls, hasLength(4));
      pending.complete(false);
      await tester.pumpAndSettle();

      unrelated.requestFocus();
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(LogicalKeyboardKey.digit4);
      expect(commands.calls, hasLength(4));
      await press(tester, '打开其他弹窗');
      await tester.sendKeyEvent(LogicalKeyboardKey.digit4);
      expect(commands.calls, hasLength(4));
      await press(tester, '关弹窗');
      focus.requestFocus();
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(LogicalKeyboardKey.keyR);
      await tester.pumpAndSettle();
      commands.check('roll-saving-throw', {'save': 'dex', 'otherModifier': -3});
      expect(commands.calls, hasLength(5));
      refresh(() => plan = jsonMap(fighter['stunned']));
      await tester.pumpAndSettle();
      await tester.sendKeyEvent(LogicalKeyboardKey.keyR);
      await tester.sendKeyEvent(LogicalKeyboardKey.digit1);
      expect(commands.calls, hasLength(5));
      await tester.sendKeyEvent(LogicalKeyboardKey.numpad3);
      await tester.pumpAndSettle();
      commands.check('roll-saving-throw', {'save': 'con', 'otherModifier': 0});
      expect(commands.calls, hasLength(6));
    },
    skip: fixture == null,
  );

  testWidgets(
    'Advanced save uses visible danger, balance and mental cancellation',
    (tester) async {
      await setup(tester);
      final commands = Commands();
      Future<void> open(Json plan) async {
        await showPanel(
          tester,
          Builder(
            builder: (context) => OutlinedButton(
              onPressed: () => openAdvancedSavingThrow(
                context,
                plan: plan,
                command: commands.run,
              ),
              child: const Text('高级豁免'),
            ),
          ),
        );
        await press(tester, '高级豁免');
      }

      final fighterPlan = jsonMap(scenario('fighter')['plan']);
      await open(fighterPlan);
      expect(find.textContaining('2d20 取低'), findsOneWidget);
      await press(tester, '能看见造成本次敏捷豁免的效果');
      expect(find.textContaining('本次投掷 · 1d20'), findsOneWidget);
      await press(tester, '取消');

      final clockPlan = jsonMap(scenario('clockwork')['plan']);
      await open(clockPlan);
      expect(find.textContaining('2d20 取低'), findsOneWidget);
      await press(
        tester,
        '恢复平衡 · 能看见自己 · 消耗反应与 1 次（剩余 ${clockPlan['restoreBalance']} 次）',
      );
      await enter(tester, '其他调整', '+6');
      expect(find.textContaining('本次投掷 · 1d20'), findsOneWidget);
      expect(find.text('DC'), findsNothing);
      await press(tester, '掷骰');
      commands.check('roll-saving-throw', {
        'save': 'dex',
        'saveMode': 'normal',
        'visibleEffect': false,
        'otherModifier': 6,
        'context': '',
        'restoreBalance': {'visible': true},
      });

      final psychicPlan = jsonMap(scenario('psychic')['plan']);
      await open(psychicPlan);
      final wis = jsonMap(savingThrowOptions(psychicPlan)['wis']);
      await pick<String>(tester, '豁免属性', '感知 ${signed(integer(wis['total']))}');
      await pick<String>(tester, '心灵防御 · 本次抵抗的效果', '恐慌');
      expect(find.textContaining('2d20 取高'), findsOneWidget);
      await pick<String>(tester, '其他优势／劣势', '劣势');
      expect(find.textContaining('本次投掷 · 1d20'), findsOneWidget);
      await enter(tester, '其他调整', '-1');
      await press(tester, '掷骰');
      commands.check('roll-saving-throw', {
        'save': 'wis',
        'saveMode': 'disadvantage',
        'visibleEffect': false,
        'mentalEffect': 'frightened',
        'otherModifier': -1,
        'context': '',
      });
    },
    skip: fixture == null,
  );

  testWidgets(
    'Both class sources reroll a selected original die and Monk can reroll a failed death save',
    (tester) async {
      await setup(tester);
      final commands = Commands();
      for (final (id, actor, clazz, label, supply, option, index) in [
        (
          'indomitable',
          'fighter',
          'fighter',
          '不屈',
          '消耗 1 次不屈并重掷',
          '第 2 颗 · 16',
          1,
        ),
        ('diamond-soul', 'monk', 'monk', '金刚魂', '消耗 1 气并重掷', '第 2 颗 · 13', 1),
      ]) {
        final state = scenario(actor);
        await showPanel(
          tester,
          NativeClassAction(
            action: {'classAbility': id, 'classId': clazz, 'name': label},
            character: jsonMap(state['character']),
            view: {'savingThrows': state['plan']},
            command: commands.run,
            busy: false,
          ),
        );
        await press(tester, '重掷失败的豁免');
        final reroll = records(jsonMap(state['plan'])['rerolls']).first;
        expect(find.textContaining('沿用原加值与掷骰方式'), findsOneWidget);
        await press(tester, '确认本次豁免已失败，并采用重掷结果');
        await pick<int>(tester, '选择重掷的原骰', option);
        final submit = find.widgetWithText(FilledButton, supply);
        expect(tester.widget<FilledButton>(submit).onPressed, isNull);
        await press(tester, '确认本次豁免已失败，并采用重掷结果');
        await press(tester, supply);
        commands.check(id, {
          'save': reroll['save'],
          'failedSave': true,
          'sourceRollId': reroll['id'],
          'dieIndex': index,
        });
      }
      await showPanel(
        tester,
        NativeDeathSaves(
          view: jsonMap(scenario('monk')['deathView']),
          command: commands.run,
          action: (_) async => true,
          busy: false,
        ),
      );
      await press(tester, '金刚魂 · 重掷死亡豁免');
      expect(find.textContaining('尚未登记'), findsOneWidget);
      await press(tester, '消耗 1 气并重掷');
      commands.check('diamond-soul', {'save': 'death', 'failedSave': true});
    },
    skip: fixture == null,
  );

  testWidgets(
    'Character battle displays its saved total and disabling the tab removes its shortcuts',
    (tester) async {
      await setup(tester);
      final actor = scenario('fighter');
      final plan = jsonMap(actor['plan']);
      final latest = jsonMap(plan['latest']);
      final character = jsonMap(actor['character']);
      final engine = _SaveWorker('${character['id']}', plan);
      final commands = Commands();
      Future<bool> unused(Json _) async => true;
      Future<void> show(bool spellbook) => showPanel(
        tester,
        NativeCombat(
          key: ValueKey(spellbook),
          engine: engine,
          character: character,
          spellbook: spellbook,
          action: unused,
          patch: unused,
          command: commands.run,
          reincarnate: unused,
          repairSorcererLearning: unused,
          editCharacter: () {},
          busy: false,
        ),
      );
      await show(false);
      expect(
        find.text('${latest['name']} · ${latest['total']}'),
        findsOneWidget,
      );
      await tester.sendKeyEvent(LogicalKeyboardKey.digit2);
      await tester.pumpAndSettle();
      commands.check('roll-saving-throw', {'save': 'dex', 'otherModifier': 0});
      await show(true);
      expect(find.byKey(const ValueKey('quick-save-dex')), findsNothing);
      await tester.sendKeyEvent(LogicalKeyboardKey.digit2);
      expect(commands.calls, hasLength(1));
    },
    skip: fixture == null,
  );
}

class _SaveWorker implements RulesClient {
  _SaveWorker(this.characterId, this.plan);
  final String characterId;
  final Json plan;

  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Object? body,
    int? revision,
    int? buildRevision,
  }) async {
    if (path == '/desktop/combat/$characterId') return {'savingThrows': plan};
    throw StateError('Unexpected test route $method $path');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
