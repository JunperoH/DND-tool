import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/native_concentration.dart';
import '../lib/native_infusion_attunement.dart';
import '../lib/native_infusions.dart';
import '../lib/native_initiative.dart';
import '../lib/native_mind_sharpener.dart';
import '../lib/native_ui.dart' show records, ruleName;
import '../lib/native_winding_path.dart';
import 'native_cleric_bard_test.dart' show Commands, enter, press, showPanel;
import 'native_sorcerer_learning_test.dart' show pick;

void main() {
  final file = Platform.environment['DND_FLUTTER_INFUSIONS_FIXTURE'];
  final fixture = file == null
      ? <String, dynamic>{}
      : jsonMap(jsonDecode(File(file).readAsStringSync()));
  Json scenario(String name) => jsonMap(fixture[name]);
  Json binding(String name) =>
      records(infusionPlan(scenario(name))['bindings']).first;
  void primary(WidgetTester tester, String label, {required bool enabled}) {
    final button = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, label),
    );
    expect(button.onPressed != null, enabled);
  }

  Future<void> desktop(WidgetTester tester) async {
    await tester.binding.setSurfaceSize(const Size(1250, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));
  }

  testWidgets(
    'Infusing boots and a helm uses dedicated equipment confirmations',
    (tester) async {
      await desktop(tester);
      final commands = Commands();
      var rests = 0;
      Widget panel(String name) => NativeInfusions(
        view: scenario(name),
        command: commands.run,
        busy: false,
        openRest: () => rests++,
      );
      await showPanel(tester, panel('closedRest'));
      primary(tester, '为物品注法', enabled: false);
      await press(tester, '前往长休');
      expect(rests, 1);
      await showPanel(tester, panel('choose'));
      final plan = infusionPlan(scenario('choose'));
      Json item(String kind, String name) {
        final learned = records(
          plan['known'],
        ).singleWhere((row) => row['id'] == kind);
        return records(
          learned['items'],
        ).singleWhere((row) => ruleName(row) == name);
      }

      const boots = 'boots-of-the-winding-path';
      const helm = 'helm-of-awareness';
      final boot = item(boots, '验收靴');
      final helmet = item(helm, '验收盔');
      final restId = jsonMap(plan['state'])['restId'];
      const contact = '确认在本次长休结束时接触这件非魔法物品，并确认列出的替换';

      await pick<String>(tester, '已知注法', '折返之靴');
      await pick<String>(tester, '目标物品', '验收靴 ×2');
      expect(find.text('本次从堆叠拆出一件物品，其他物品仍保留。'), findsOneWidget);
      await press(tester, contact);
      primary(tester, '为物品注法', enabled: false);
      await press(tester, '确认物品是一双靴子或奥术护甲的靴子组件');
      await press(tester, '为物品注法');
      commands.check('infuse-item', {
        'kind': boots,
        'itemKey': boot['itemKey'],
        'restId': restId,
        'nonmagical': true,
        'touched': true,
        'endedIds': <String>[],
        'attuneNow': false,
        'bootsConfirmed': true,
      });

      await pick<String>(tester, '已知注法', '警觉头盔');
      await pick<String>(tester, '目标物品', '验收盔 ×1');
      await press(tester, contact);
      primary(tester, '为物品注法', enabled: false);
      await press(tester, '确认物品是头盔或奥术护甲的头盔组件');
      await press(tester, '施加注法时立即调谐');
      await enter(tester, '其他已调谐物品（每行一件）', '甲\n乙\n丙\n丁');
      primary(tester, '为物品注法', enabled: false);
      await enter(tester, '其他已调谐物品（每行一件）', '同名戒指\n同名戒指');
      await press(tester, '为物品注法');
      commands.check('infuse-item', {
        'kind': helm,
        'itemKey': helmet['itemKey'],
        'restId': restId,
        'nonmagical': true,
        'touched': true,
        'endedIds': <String>[],
        'attuneNow': true,
        'helmetConfirmed': true,
        'otherAttunedItems': ['同名戒指', '同名戒指'],
      });
    },
    skip: file == null,
  );

  testWidgets(
    'Boots and initiative panels send the correct attunement credentials',
    (tester) async {
      await desktop(tester);
      final commands = Commands();
      var rests = 0;
      Widget boots(String name) => NativeWindingPath(
        view: scenario(name),
        command: commands.run,
        busy: false,
        openRest: () => rests++,
      );
      await showPanel(tester, boots('unattuned'));
      await press(tester, '前往短休');
      expect(rests, 1);
      await showPanel(tester, boots('shortRest'));
      await press(tester, '完成短休调谐');
      await press(tester, '本次完整短休专注并接触此物品');
      await enter(tester, '其他已调谐物品（每行一件）', '同名戒指\n同名戒指');
      await press(tester, '完成调谐');
      commands.check('attune-infusion', {
        'infusionId': binding('shortRest')['id'],
        'restId': binding('shortRest')['restId'],
        'focusedOnItem': true,
        'otherAttunedItems': ['同名戒指', '同名戒指'],
      });
      await showPanel(tester, boots('attuned'));
      await press(tester, '解除调谐');
      await press(tester, '确认上述情况已实际发生');
      primary(tester, '记录解除调谐', enabled: false);
      await pick<String>(tester, '解除调谐原因', '距离超限至少 24 小时');
      primary(tester, '记录解除调谐', enabled: false);
      await press(tester, '确认上述情况已实际发生');
      await press(tester, '记录解除调谐');
      commands.check('end-infusion-attunement', {
        'infusionId': binding('attuned')['id'],
        'reason': 'distance',
        'confirmed': true,
      });
      await showPanel(tester, boots('releaseReady'));
      await press(tester, '解除调谐');
      await press(tester, '确认上述情况已实际发生');
      await press(tester, '记录解除调谐');
      commands.check('end-infusion-attunement', {
        'infusionId': binding('releaseReady')['id'],
        'reason': 'released',
        'confirmed': true,
        'restId': binding('releaseReady')['restId'],
      });

      final helm = scenario('helm');
      await showPanel(
        tester,
        NativeInitiative(
          view: helm,
          command: commands.run,
          busy: false,
          turnMode: (_) async => true,
        ),
      );
      expect(find.text('警觉头盔 · 先攻优势 · 免于突袭'), findsOneWidget);
      await press(tester, '解除调谐');
      await pick<String>(tester, '解除调谐原因', '他人已调谐');
      await press(tester, '确认上述情况已实际发生');
      await press(tester, '记录解除调谐');
      commands.check('end-infusion-attunement', {
        'infusionId': jsonMap(jsonMap(helm['initiative'])['helm'])['id'],
        'reason': 'other-creature',
        'confirmed': true,
      });
    },
    skip: file == null,
  );

  testWidgets(
    'Mind Sharpener respects failed-save timing and records each dawn',
    (tester) async {
      await desktop(tester);
      final commands = Commands();
      Json mind(String name) => jsonMap(scenario(name)['mindSharpener']);
      Widget focus(String name) => NativeConcentration(
        check: jsonMap(scenario(name)['concentrationCheck']),
        mindSharpener: mind(name),
        command: commands.run,
        busy: false,
      );
      Widget mindPanel(String name) => NativeMindSharpener(
        plan: mind(name),
        command: commands.run,
        busy: false,
        classPanel: true,
      );
      const spend = '消耗反应与 1 充能，保持专注';
      await showPanel(tester, focus('unworn'));
      expect(find.text('需要穿戴该物品。'), findsOneWidget);
      expect(find.text(spend), findsNothing);
      await showPanel(tester, mindPanel('late'));
      expect(find.text('投掷这次豁免时未记录穿戴此物品。'), findsOneWidget);
      primary(tester, spend, enabled: false);
      await showPanel(tester, focus('ready'));
      final check = jsonMap(mind('ready')['check']);
      await press(tester, spend);
      expect(
        find.textContaining('原结果 ${check['total']} / DC ${check['dc']}'),
        findsOneWidget,
      );
      await press(tester, '保持专注');
      commands.check('mind-sharpener', {
        'checkId': check['id'],
        'resultId': check['resultId'],
        'infusionId': records(mind('ready')['items']).single['id'],
        'stillResolving': true,
      });
      await showPanel(tester, focus('saved'));
      expect(find.textContaining('已保持专注'), findsOneWidget);
      expect(find.textContaining('将原失败改为成功'), findsOneWidget);
      expect(find.textContaining('骰面 1'), findsOneWidget);
      await showPanel(tester, mindPanel('saved'));
      await press(tester, '记录黎明并恢复充能');
      await press(tester, '记录黎明');
      commands.check('infusion-dawn', {
        'expectedDawn': mind('saved')['dawn'],
        'nextDawn': true,
      });
      await showPanel(tester, mindPanel('dawn'));
      expect(find.textContaining('· d4 2'), findsOneWidget);
      await showPanel(tester, mindPanel('fullDawn'));
      expect(find.textContaining('· d4 2'), findsNothing);
      expect(find.textContaining('物品充能已满'), findsOneWidget);
    },
    skip: file == null,
  );
}
