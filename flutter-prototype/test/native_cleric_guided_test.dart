import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/character.dart';
import '../lib/desktop_language.dart';
import '../lib/native_cast_settlement.dart';
import '../lib/native_ui.dart';
import '../lib/native_weapon_strike.dart';
import '../lib/theme.dart';
import 'native_cleric_bard_test.dart' show Commands, press;

const _guided = 'Guided Strike +10 before ruling on the hit';

void main() {
  final fixture = Platform.environment['DND_FLUTTER_GUIDED_FIXTURE'];
  if (fixture == null) {
    test(
      'guided strike desktop fixture',
      () {},
      skip: 'generate desktop-cleric-domains.test.ts fixture first',
    );
    return;
  }
  final data = jsonMap(File(fixture).readAsStringSync());
  Future<void> show(WidgetTester tester, Widget child) async {
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('en'),
        localizationsDelegates: const [DesktopLanguage.delegate],
        theme: v4Theme(),
        home: Scaffold(body: SingleChildScrollView(child: child)),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets(
    'the spell attack accepts Guided Strike only before ruling and keeps its original id for damage',
    (tester) async {
      final commands = Commands();
      Future<void> cast(String stage) => show(
        tester,
        NativeCastSettlement(
          cast: jsonMap(data[stage]),
          command: commands.run,
          busy: false,
          language: DesktopLanguage.english,
        ),
      );
      final instance = records(
        jsonMap(jsonMap(data['openSpell'])['rolls'])['instances'],
      ).first;
      final attack = jsonMap(instance['attack']);
      await cast('openSpell');
      await press(tester, _guided);
      commands.check('guided-strike', {
        'self': true,
        'sourceId': attack['id'],
        'beforeOutcome': true,
      });

      await cast('guidedSpell');
      expect(find.text(_guided), findsNothing);
      expect(
        find.text(
          'Guided Strike · ${attack['total']} + 10 = ${integer(attack['total']) + 10}',
        ),
        findsOneWidget,
      );
      await press(tester, 'Hit');
      final (_, fields) = commands.calls.last;
      expect(commands.calls.last.$1, 'spell-roll-outcome');
      expect(fields, containsPair('attackId', attack['id']));
      await cast('olderCast');
      expect(find.text(_guided), findsNothing);
    },
  );

  testWidgets(
    'the matching weapon attack offers Guided Strike with the same original result',
    (tester) async {
      final commands = Commands();
      final view = jsonMap(data['openWeapon']);
      final staff = records(
        view['actions'],
      ).firstWhere((action) => action['sourceId'] == 'quarterstaff');
      await show(
        tester,
        NativeWeaponStrike(
          row: staff,
          view: view,
          command: commands.run,
          busy: false,
        ),
      );
      final id = records(view['history']).first['id'];
      await press(tester, _guided);
      commands.check('guided-strike', {
        'self': true,
        'sourceId': id,
        'beforeOutcome': true,
      });
    },
  );
}
