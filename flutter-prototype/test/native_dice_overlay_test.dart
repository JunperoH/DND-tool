import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../lib/dice_surface.dart';
import '../lib/native_dice_overlay.dart';
import '../lib/rules_client.dart';

const critical = DiceBatch(
  [(sides: 20, value: 19), (sides: 20, value: 11)],
  highlight: (
    face: 19,
    kind: 'critical-hit',
    name: '长剑',
    nameEn: 'Longsword',
    negative: false,
  ),
);
const saveFailure = DiceBatch(
  [(sides: 20, value: 1), (sides: 20, value: 20)],
  highlight: (
    face: 1,
    kind: 'save-failure',
    name: '感知豁免',
    nameEn: 'WIS saving throw',
    negative: true,
  ),
);

class TestSurface extends DiceSurface {
  Completion? request;
  int hides = 0;

  @override
  void warm() {}

  @override
  Future<bool> play(Rect bounds, double scale, DiceBatch batch) {
    final complete = Completer<bool>();
    request = (bounds: bounds, roll: batch, complete: complete);
    return complete.future;
  }

  @override
  void hide() => hides++;
}

typedef Completion = ({Rect bounds, DiceBatch roll, Completer<bool> complete});

void main() {
  testWidgets(
    'bounded dice surface passes through controls and shows the retained critical roll',
    (tester) async {
      final surface = TestSurface();
      final rolls = ValueNotifier(const DiceBatch([]));
      addTearDown(rolls.dispose);
      var pressed = false;
      await tester.pumpWidget(
        MaterialApp(
          home: NativeDiceOverlay(
            rolls: rolls,
            surface: surface,
            child: Align(
              child: TextButton(
                onPressed: () => pressed = true,
                child: const Text('Continue'),
              ),
            ),
          ),
        ),
      );
      rolls.value = critical;
      await tester.pump();
      final request = surface.request!;
      expect(request.roll, same(critical));
      expect(request.bounds.width, lessThan(800));
      expect(
        request.bounds.height / request.bounds.width,
        closeTo(.8660254, .00001),
      );
      expect(find.byKey(const ValueKey('dice-result')), findsNothing);
      tester.binding.handleMetricsChanged();
      await tester.pump();
      expect(
        surface.hides,
        0,
        reason:
            'A metric notification without a resize keeps the tray running.',
      );
      await tester.tap(find.text('Continue'));
      expect(pressed, isTrue);
      request.complete.complete(true);
      await tester.pump();
      expect(find.text('重击'), findsOneWidget);
      expect(find.text('长剑 · d20 19'), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 3500));
      expect(find.text('重击'), findsNothing);
      expect(surface.hides, 1);
    },
  );

  testWidgets(
    'reduced motion immediately shows the final saving throw outcome',
    (tester) async {
      final surface = TestSurface();
      final rolls = ValueNotifier(const DiceBatch([]));
      addTearDown(rolls.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: MediaQuery(
            data: const MediaQueryData(disableAnimations: true),
            child: NativeDiceOverlay(
              rolls: rolls,
              surface: surface,
              child: const SizedBox.expand(),
            ),
          ),
        ),
      );
      rolls.value = saveFailure;
      await tester.pump();
      expect(find.text('豁免大失败'), findsOneWidget);
      expect(find.text('感知豁免 · d20 1'), findsOneWidget);
      expect(surface.request, isNull);
      expect(tester.binding.hasScheduledFrame, isFalse);
      await tester.pump(const Duration(milliseconds: 3500));
    },
  );

  testWidgets(
    'an unavailable browser falls back and an old roll cannot replace the result',
    (tester) async {
      final surface = TestSurface();
      final rolls = ValueNotifier(const DiceBatch([]));
      addTearDown(rolls.dispose);
      await tester.pumpWidget(
        MaterialApp(
          home: NativeDiceOverlay(
            rolls: rolls,
            surface: surface,
            child: const SizedBox.expand(),
          ),
        ),
      );
      rolls.value = critical;
      await tester.pump();
      final first = surface.request!;
      rolls.value = saveFailure;
      await tester.pump();
      surface.request!.complete.complete(false);
      await tester.pump();
      first.complete.complete(true);
      await tester.pump();
      expect(find.text('豁免大失败'), findsOneWidget);
      expect(find.text('重击'), findsNothing);
      await tester.pump(const Duration(milliseconds: 3500));
    },
  );
}
