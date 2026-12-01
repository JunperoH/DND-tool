import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_ability_check.dart';
import '../lib/native_checks.dart';
import '../lib/native_ui.dart';
import '../lib/profile.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;
import 'native_sorcerer_learning_test.dart' show pick;

void main() {
  final fixtureFile = Platform.environment['DND_FLUTTER_ABILITY_FIXTURE'];
  Json scenario(String key) =>
      jsonMap(jsonMap(File(fixtureFile!).readAsStringSync())[key]);

  Future<void> showChecks(WidgetTester tester, Widget panel) async {
    await tester.binding.setSurfaceSize(const Size(1150, 920));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await showPanel(tester, panel);
  }

  testWidgets(
    'Hunter and Favored Enemy use the same preview as the fear penalty',
    (tester) async {
      final ranger = scenario('ranger');
      final checks = jsonMap(ranger['view']);
      final current = jsonMap(checks['abilityCheck']);
      final plan = jsonMap(ranger['trackPlan']);
      final commands = Commands();
      final requests = <Json>[];
      await showChecks(
        tester,
        NativeChecks(
          view: {'checks': checks},
          command: commands.run,
          busy: false,
          preview: (selection) async {
            requests.add(selection);
            if (selection['fearSourceVisible'] == true &&
                selection['markSearch'] != null &&
                selection['favoredEnemy'] != null)
              return plan;
            return {
              'mode': 'normal',
              'originalMode': 'normal',
              'bonus': 4,
              'floor': 1,
            };
          },
        ),
      );
      await press(tester, '属性与技能检定');
      await pick<String>(tester, '检定项目', '求生（感知）');
      await press(tester, '本次正在寻找猎人印记的目标 · 兽人斥候');
      await press(tester, '恐慌来源在视线内');
      await pick<String>(tester, '宿敌检定', '追踪 · 兽人');
      final submit = find.widgetWithText(FilledButton, '掷检定');
      expect(tester.widget<FilledButton>(submit).onPressed, isNotNull);
      expect(jsonMap(requests.last['favoredEnemy'])['target'], '桌上目标');
      await enter(tester, '本次宿敌目标名称（选填）', '兽人斥候');
      expect(
        find.text('本次投掷 · 1d20 ${signed(integer(plan['bonus']))}'),
        findsOneWidget,
      );
      expect(requests.last['expectedRevision'], current['revision']);
      await press(tester, '掷检定');
      commands.check('roll-ability-check', {
        'attribute': 'wis',
        'skill': 'survival',
        'mode': 'normal',
        'fearSourceVisible': true,
        'sightBased': false,
        'markSearch': {...jsonMap(current['hunter']), 'findingTarget': true},
        'favoredEnemy': {
          'target': '兽人斥候',
          'type': 'humanoid',
          'race': '兽人',
          'purpose': 'track',
          'confirmed': true,
        },
        'extraBonus': 0,
        'extraReason': '',
        'context': '寻找兽人斥候',
      });
      await showPanel(
        tester,
        NativeCheckResult(
          check: jsonMap(ranger['tracked']),
          command: commands.run,
          busy: false,
        ),
      );
      expect(find.text('猎人印记 · 兽人斥候 · 优势来源'), findsOneWidget);
      expect(find.text('宿敌 · 兽人斥候 · 追踪'), findsOneWidget);
    },
    skip: fixtureFile == null,
  );

  testWidgets(
    'Clockwork balance binds the original roll and Magical Guidance requires confirmation',
    (tester) async {
      final clock = scenario('clockwork');
      final commands = Commands();
      final checks = jsonMap(clock['view']);
      final uses = jsonMap(checks['abilityCheck'])['restoreBalance'];
      await showChecks(
        tester,
        NativeChecks(
          view: {'checks': checks},
          busy: false,
          command: commands.run,
          preview: (selection) async {
            if (selection['restoreBalance'] != null)
              return jsonMap(clock['balancedPlan']);
            if (selection['mode'] == 'disadvantage')
              return jsonMap(clock['frustratedPlan']);
            return {
              'mode': 'normal',
              'originalMode': 'normal',
              'bonus': 0,
              'floor': 1,
            };
          },
        ),
      );
      await press(tester, '属性与技能检定');
      await pick<String>(tester, '检定项目', '游说（魅力）');
      await pick<String>(tester, '掷骰方式', '劣势');
      expect(find.textContaining('2d20 取低'), findsOneWidget);
      await press(tester, '恢复平衡 · 能看见自己 · 消耗反应与 1 次（剩余 $uses 次）');
      expect(find.textContaining('本次投掷 · 1d20'), findsOneWidget);
      await press(tester, '掷检定');
      expect(commands.calls.single.$2['attribute'], 'cha');
      expect(commands.calls.single.$2['restoreBalance'], {'visible': true});
      expect(commands.calls.single.$2.containsKey('dc'), isFalse);

      final failed = jsonMap(clock['failed']);
      final check = records(failed['records']).last;
      await showPanel(
        tester,
        NativeMagicalGuidance(
          checks: failed,
          preview: (_) async => {},
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '魔法指引 · 重掷');
      final submit = find.widgetWithText(FilledButton, '消耗 1 术法点并重掷');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '本次检定失败，仍在处理原结果');
      await press(tester, '消耗 1 术法点并重掷');
      commands.check('magical-guidance', {
        'checkId': check['id'],
        'resultId': jsonMap(check['original'])['id'],
        'dieIndex': 0,
        'stillResolving': true,
      });
      await showPanel(
        tester,
        NativeCheckResult(
          check: jsonMap(clock['rerolled']),
          command: commands.run,
          busy: false,
          guidance: true,
          guidancePoints: 4,
        ),
      );
      expect(find.text('魔法指引已消耗 1 术法点，使用重掷后的结果。'), findsOneWidget);
      expect(find.text('魔法指引 · 重掷'), findsNothing);
    },
    skip: fixtureFile == null,
  );

  testWidgets(
    'the dock keeps older checks and rerolls one confirmed original die in place',
    (tester) async {
      final failed = jsonMap(scenario('clockwork')['failed']);
      final latest = records(failed['records']).last;
      final original = {
        ...jsonMap(latest['original']),
        'dice': [3, 9],
      };
      final commands = Commands();
      await showChecks(
        tester,
        NativeChecks(
          view: {
            'checks': {
              ...failed,
              'records': [
                for (var index = 1; index <= 4; index++)
                  {
                    ...latest,
                    'id': 'previous-$index',
                    'name': '较早检定 $index',
                    'opportunity': false,
                  },
                {...latest, 'original': original},
              ],
            },
          },
          inline: true,
          command: commands.run,
          busy: false,
        ),
      );
      final submit = find.widgetWithText(FilledButton, '消耗 1 点 · 重掷');
      expect(submit, findsNothing);
      await press(tester, '检定记录');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      expect(find.text('更多检定记录 · 2'), findsOneWidget);
      expect(find.textContaining('较早检定 1'), findsNothing);
      await press(tester, '更多检定记录 · 2');
      expect(find.textContaining('较早检定 1'), findsOneWidget);
      await pick<int>(tester, '选择重掷的 d20', '2 · 9');
      await press(tester, '检定记录');
      expect(submit, findsNothing);
      await press(tester, '检定记录');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '仍在结算这次失败检定，并采用新结果');
      await press(tester, '消耗 1 点 · 重掷');
      commands.check('magical-guidance', {
        'checkId': latest['id'],
        'resultId': original['id'],
        'dieIndex': 1,
        'stillResolving': true,
      });
      expect(find.byType(AlertDialog), findsNothing);
    },
    skip: fixtureFile == null,
  );

  testWidgets(
    'a dragon name is optional and an old preview cannot replace the latest edit',
    (tester) async {
      final draconic = scenario('dragon');
      final checks = jsonMap(draconic['view']);
      final oldPlan = Completer<Json>();
      final commands = Commands();
      final calls = <Json>[];
      final character = Character.parse(
        jsonEncode({
          'format': 'dnd5e-character',
          'version': 2,
          'character': {
            'name': '龙族术士',
            'level': 5,
            'class_id': 'sorcerer',
            'computed_snapshot_json': {
              'abilityScores': {'str': 14, 'cha': 16},
              'skillBonuses': {'persuasion': 6},
              'skillProficiencies': ['persuasion'],
            },
          },
        }),
      );
      await showChecks(
        tester,
        Builder(
          builder: (context) => Profile(
            character: character,
            catalog: RulesCatalog({
              'skills': {'persuasion': '游说'},
            }),
            onRollSkill: (skill) => openAbilityCheck(
              context,
              checks: checks,
              initial: skill,
              command: commands.run,
              preview: (fields) async {
                calls.add(fields);
                if (calls.length == 1) return oldPlan.future;
                return jsonMap(draconic['dragonPlan']);
              },
            ),
          ),
        ),
      );
      final strength = find.byKey(const ValueKey('profile-ability-str'));
      await tester.tap(strength);
      await tester.pumpAndSettle();
      expect(find.text('力量构成'), findsOneWidget);
      expect(calls, isEmpty);
      await tester.tap(strength);
      await tester.pumpAndSettle();
      final shortcut = find.byKey(const ValueKey('profile-skill-persuasion'));
      await tester.ensureVisible(shortcut);
      await tester.tap(shortcut);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 350));
      expect(calls.single['skill'], 'persuasion');
      await press(tester, '本次魅力检定正在与龙互动');
      final submit = find.widgetWithText(FilledButton, '掷检定');
      expect(tester.widget<FilledButton>(submit).onPressed, isNotNull);
      expect(jsonMap(calls.last['dragonInteraction'])['target'], '桌上目标');
      await enter(tester, '互动的龙名称（选填）', '青铜龙');
      expect(find.text('龙族先祖 · 熟练贡献 +3'), findsOneWidget);
      oldPlan.complete({
        'mode': 'normal',
        'originalMode': 'normal',
        'bonus': 99,
        'floor': 1,
      });
      await tester.pumpAndSettle();
      expect(find.textContaining('+99'), findsNothing);
      await press(tester, '掷检定');
      expect(commands.calls.single.$2['dragonInteraction'], {
        'target': '青铜龙',
        'dragon': true,
      });
    },
    skip: fixtureFile == null,
  );

  testWidgets(
    'Wild Surge sight option appears only on Perception and is stored in the receipt',
    (tester) async {
      final wild = scenario('wild');
      final commands = Commands();
      await showChecks(
        tester,
        NativeChecks(
          view: {'checks': wild['view']},
          command: commands.run,
          busy: false,
          preview: (selection) async => selection['sightBased'] == true
              ? jsonMap(wild['visualPlan'])
              : {
                  'mode': 'normal',
                  'originalMode': 'normal',
                  'bonus': 4,
                  'floor': 1,
                },
        ),
      );
      await press(tester, '属性与技能检定');
      const visual = '本次察觉依赖视觉 · 狂野浪涌提供优势';
      await press(tester, visual);
      expect(find.textContaining('2d20 取高'), findsOneWidget);
      await pick<String>(tester, '检定项目', '调查（智力）');
      expect(find.text(visual), findsNothing);
      await pick<String>(tester, '检定项目', '察觉（感知）');
      expect(
        tester
            .widget<CheckboxListTile>(
              find.widgetWithText(CheckboxListTile, visual),
            )
            .value,
        isFalse,
      );
      await press(tester, visual);
      await press(tester, '掷检定');
      expect(commands.calls.single.$2['sightBased'], isTrue);
      await showPanel(
        tester,
        NativeCheckResult(
          check: jsonMap(wild['perceived']),
          command: commands.run,
          busy: false,
        ),
      );
      expect(find.text('狂野浪涌 · 视觉察觉优势已计入最终掷骰。'), findsOneWidget);
    },
    skip: fixtureFile == null,
  );

  testWidgets(
    'Genius distinguishes tracking on the sheet from a Hex target check',
    (tester) async {
      final genius = scenario('genius');
      final commands = Commands();
      await showChecks(
        tester,
        NativeChecks(
          view: jsonMap(genius['self']),
          command: commands.run,
          busy: false,
        ),
      );
      await press(tester, '灵光一闪 · 追加检定加值');
      expect(find.text('目标距离（至多 30 尺）'), findsNothing);
      await press(tester, '仍在结算本次结果，尚未应用后续效果');
      await press(tester, '消耗反应并追加');
      expect(commands.calls.single.$2['otherTarget'], isNull);
      final selfCheck = records(
        jsonMap(genius['self']['checks'])['records'],
      ).last;
      expect(
        jsonMap(commands.calls.single.$2['source'])['checkId'],
        selfCheck['id'],
      );

      final target = jsonMap(genius['otherCheck']);
      await showPanel(
        tester,
        NativeCheckResult(
          check: target,
          command: commands.run,
          busy: false,
          geniusPlan: jsonMap(genius['otherPlan']),
        ),
      );
      await press(tester, '灵光一闪 · 追加检定加值');
      expect(find.text('检定生物 · 对方守卫'), findsOneWidget);
      final submit = find.widgetWithText(FilledButton, '消耗反应并追加');
      await enter(tester, '目标距离（至多 30 尺）', '15');
      await press(tester, '仍在结算本次结果，尚未应用后续效果');
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      await press(tester, '可以看见该目标');
      await press(tester, '消耗反应并追加');
      commands.check('flash-of-genius-after', {
        'source': {
          'kind': 'check',
          'checkId': target['id'],
          'resultId': jsonMap(target['original'])['id'],
        },
        'stillResolving': true,
        'otherTarget': {'distance': 15.0, 'visible': true},
      });
    },
    skip: fixtureFile == null,
  );
}
