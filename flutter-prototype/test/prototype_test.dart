import 'dart:convert';
import 'dart:io';

import 'package:dnd_v4_prototype/character.dart';
import 'package:dnd_v4_prototype/combat.dart';
import 'package:dnd_v4_prototype/prototype_app.dart';
import 'package:dnd_v4_prototype/save_files.dart';
import 'package:dnd_v4_prototype/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

Combat demo({int Function(int)? dice}) => Combat(
  Character.parse(File('assets/demo.dnd5e.json').readAsStringSync()),
  RulesCatalog(jsonMap(File('assets/catalog.json').readAsStringSync())),
  rollDie: dice ?? (_) => 3,
);

Spell spell(Combat combat, String id) =>
    combat.spells.singleWhere((spell) => spell.id == id);

class TestFiles extends SaveFiles {
  String? saved;
  @override
  Future<String> export(Character character) async {
    saved = character.exportJson(DateTime.utc(2026, 11, 28));
    return '角色.dnd5e.json';
  }
}

void main() {
  testWidgets('V4 text roles have bundled fonts for offline use', (
    tester,
  ) async {
    expect(v4Theme().textTheme.bodyMedium?.fontFamily, 'Geist');
    expect(v4HeadingStyle(24).fontFamily, 'Cinzel');
    expect(v4HeadingStyle(24).fontFamilyFallback?.first, 'Noto Serif SC');
    expect(v4NumericStyle(14).fontFamily, 'JetBrains Mono');

    await tester.runAsync(() async {
      final fonts = jsonList(
        jsonDecode(await rootBundle.loadString('FontManifest.json')),
      );
      for (final (family, basename) in const [
        ('Geist', 'Geist'),
        ('Cinzel', 'Cinzel'),
        ('Noto Serif SC', 'NotoSerifSC'),
        ('JetBrains Mono', 'JetBrainsMono'),
      ]) {
        final entry = fonts
            .map(jsonMap)
            .singleWhere((font) => font['family'] == family);
        final asset =
            jsonMap(jsonList(entry['fonts']).single)['asset'] as String;
        final data = await rootBundle.load(asset);
        expect(data.getUint32(0), anyOf(0x00010000, 0x4f54544f));
        final license = await rootBundle.loadString(
          'assets/font-licenses/$basename-OFL.txt',
        );
        expect(license, contains('SIL OPEN FONT LICENSE'));
      }
    });
  });

  test('Each Eldritch Blast attack owns its own immediate damage roll', () {
    final dice = [14, 7, 1, 20, 6, 7].iterator;
    final combat = demo(
      dice: (_) {
        dice.moveNext();
        return dice.current;
      },
    );
    final cast = combat.cast(spell(combat, 'eldritch-blast'), null);
    expect(cast.strikes, 3);
    combat.rollAttack(cast);
    combat.markAttack(cast, hit: true);
    expect(combat.rollDamage(cast), 11);
    expect(cast.strike, 2);
    combat.rollAttack(cast);
    expect(cast.strike, 3);
    combat.rollAttack(cast);
    expect(combat.rollDamage(cast), 17);
    expect(cast.step, StepKind.done);
  });

  test(
    'Save damage, independent pools, and export preserve V4 document data',
    () {
      final combat = demo();
      final hadar = spell(combat, 'arms-of-hadar');
      for (var castIndex = 0; castIndex < 4; castIndex++) {
        final cast = combat.cast(hadar, combat.available(hadar).first);
        combat.markSave(cast, success: castIndex == 0);
        expect(combat.rollDamage(cast), castIndex == 0 ? 3 : 6);
      }
      expect(
        combat.available(hadar).any((slot) => !slot.pact && slot.level == 1),
        isFalse,
      );
      final pact = combat.available(hadar).firstWhere((slot) => slot.pact);
      final armor = combat.cast(spell(combat, 'armor-of-agathys'), pact);
      expect(combat.character.tempHp, 15);
      combat.retaliate(armor);
      expect(combat.log.first.summary, contains('15 寒冷伤害'));
      combat.changeHp(-16);
      expect(combat.character.hp, 83);
      final exported = Character.parse(
        combat.character.exportJson(DateTime.utc(2026, 11, 28)),
      );
      expect(exported.spellRows, combat.character.spellRows);
      expect(exported.levelChoices, combat.character.levelChoices);
      expect(exported.usedSlots[0], 4);
      expect(exported.pactUsed, 1);
      expect(exported.hp, 83);
    },
  );

  test('Hunger of Hadar triggers cold and acid at their own times', () {
    final combat = demo();
    final hazard = spell(combat, 'hunger-of-hadar');
    final cast = combat.cast(hazard, combat.available(hazard).first);
    expect(combat.log.length, 1);
    combat.hazardStart(cast);
    expect(combat.log.first.summary, contains('寒冷伤害'));
    combat.hazardEnd(cast);
    combat.markSave(cast, success: true);
    expect(cast.step, StepKind.done);
    combat.hazardEnd(cast);
    combat.markSave(cast, success: false);
    expect(combat.rollDamage(cast), 6);
    expect(combat.log.first.summary, contains('强酸'));
    combat.endConcentration(cast);
    expect(cast.concentrating, isFalse);
  });

  testWidgets(
    'Profile, cast and export are reachable through the main console',
    (tester) async {
      tester.view.physicalSize = const Size(1320, 920);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final combat = demo();
      final files = TestFiles();
      await tester.pumpWidget(V4App(model: Future.value(combat), files: files));
      await tester.pumpAndSettle();
      expect(find.text('伊莱恩'), findsOneWidget);
      final charisma = find.byKey(const ValueKey('profile-ability-cha'));
      await tester.tap(charisma);
      await tester.pumpAndSettle();
      expect(find.text('术士 Lv.4 提升'), findsOneWidget);
      await tester.tap(charisma);
      await tester.pumpAndSettle();
      await tester.tap(find.text('法术簿'));
      await tester.pumpAndSettle();
      final hadar = spell(combat, 'arms-of-hadar');
      await tester.tap(find.text(hadar.name));
      await tester.pumpAndSettle();
      await tester.tap(find.text('施放'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('豁免失败'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('掷伤害'));
      await tester.pumpAndSettle();
      expect(find.textContaining('= 6 黯蚀伤害'), findsOneWidget);
      await tester.tap(find.text('导出存档'));
      await tester.pumpAndSettle();
      expect(Character.parse(files.saved!).usedSlots.first, 1);
      expect(tester.takeException(), isNull);
    },
  );
}
