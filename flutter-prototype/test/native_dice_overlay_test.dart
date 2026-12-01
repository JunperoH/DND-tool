import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/native_dice_overlay.dart';
import '../lib/native_dice_roll.dart';
import '../lib/rules_client.dart';

void main() {
  testWidgets(
    'full-screen dice land in the tray and leave controls interactive',
    (tester) async {
      final rolls = ValueNotifier<List<RolledDie>>(const []);
      addTearDown(rolls.dispose);
      var pressed = false;
      await tester.pumpWidget(
        MaterialApp(
          home: NativeDiceOverlay(
            rolls: rolls,
            child: Align(
              alignment: Alignment.center,
              child: TextButton(
                onPressed: () => pressed = true,
                child: const Text('Continue'),
              ),
            ),
          ),
        ),
      );
      final tray = find.byKey(const ValueKey('dice-tray'));
      final flight = find.byKey(const ValueKey('dice-canvas'));
      final result = find.byKey(const ValueKey('dice-result'));
      expect(tray, findsNothing);
      rolls.value = [(sides: 20, value: 17), (sides: 6, value: 3)];
      await tester.pump();
      expect(tester.getSize(flight), const Size(800, 600));
      final traySize = tester.getSize(tray);
      expect(traySize.height / traySize.width, closeTo(.8660254, .0001));
      final painter =
          tester.widget<CustomPaint>(tray).painter as NativeDiceTrayPainter;
      expect(painter.surface.a, lessThan(1));
      expect(result, findsNothing);
      await tester.tap(find.text('Continue'));
      expect(pressed, isTrue);
      await tester.pump(const Duration(milliseconds: 700));
      expect(tester.widget<CustomPaint>(flight).willChange, isFalse);
      expect(tray, findsOneWidget);
      expect(tester.getRect(tray).contains(tester.getCenter(result)), isTrue);
      expect(find.text('17'), findsOneWidget);
      expect(find.text('3'), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 2400));
      expect(result, findsNothing);
      expect(tray, findsNothing);
    },
  );

  testWidgets('reduced motion shows the result immediately', (tester) async {
    final rolls = ValueNotifier<List<RolledDie>>(const []);
    addTearDown(rolls.dispose);
    await tester.pumpWidget(
      MaterialApp(
        home: MediaQuery(
          data: const MediaQueryData(disableAnimations: true),
          child: NativeDiceOverlay(
            rolls: rolls,
            child: const SizedBox.expand(),
          ),
        ),
      ),
    );
    rolls.value = [(sides: 20, value: 19)];
    await tester.pump();
    expect(find.text('19'), findsOneWidget);
    expect(find.byKey(const ValueKey('dice-canvas')), findsNothing);
    expect(find.byKey(const ValueKey('dice-tray')), findsNothing);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('switching dice animation off shows the result without motion', (
    tester,
  ) async {
    final rolls = ValueNotifier<List<RolledDie>>(const []);
    addTearDown(rolls.dispose);
    Future<void> show(bool enabled) => tester.pumpWidget(
      MaterialApp(
        home: NativeDiceOverlay(
          rolls: rolls,
          animationEnabled: enabled,
          child: const SizedBox.expand(),
        ),
      ),
    );

    await show(true);
    rolls.value = [(sides: 20, value: 7)];
    await tester.pump();
    expect(find.byKey(const ValueKey('dice-canvas')), findsOneWidget);
    await show(false);
    expect(find.text('7'), findsOneWidget);
    expect(find.byKey(const ValueKey('dice-tray')), findsNothing);

    rolls.value = [(sides: 6, value: 4), (sides: 6, value: 1)];
    await tester.pump();
    expect(find.text('7'), findsNothing);
    expect(find.text('4'), findsOneWidget);
    expect(find.text('1'), findsOneWidget);
    expect(find.byKey(const ValueKey('dice-canvas')), findsNothing);
    expect(tester.binding.hasScheduledFrame, isFalse);
    await tester.pump(const Duration(milliseconds: 2400));
    expect(find.byKey(const ValueKey('dice-result')), findsNothing);
  });
}
