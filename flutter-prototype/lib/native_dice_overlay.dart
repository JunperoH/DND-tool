import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'desktop_language.dart';
import 'native_dice_roll.dart';
import 'rules_client.dart';
import 'theme.dart';

void showNativeDice(BuildContext context, int sides, List<int> values) {
  context.findAncestorStateOfType<_NativeDiceOverlayState>()?._showDice([
    for (final value in values) (sides: sides, value: value),
  ]);
}

class NativeDiceOverlay extends StatefulWidget {
  const NativeDiceOverlay({
    super.key,
    required this.rolls,
    required this.child,
    this.animationEnabled = true,
  });

  final ValueListenable<List<RolledDie>> rolls;
  final Widget child;
  final bool animationEnabled;

  @override
  State<NativeDiceOverlay> createState() => _NativeDiceOverlayState();
}

class _NativeDiceOverlayState extends State<NativeDiceOverlay>
    with SingleTickerProviderStateMixin {
  AnimationController? _tumble;
  NativeDiceRollPainter? _painter;
  List<RolledDie> _dice = const [];
  Timer? _dismiss;
  bool _showTray = false;
  bool _rolling = false;

  AnimationController _animation() => _tumble ??=
      AnimationController(
        vsync: this,
        duration: const Duration(milliseconds: 680),
      )..addStatusListener((status) {
        if (status == AnimationStatus.completed && _rolling)
          setState(_showResult);
      });

  @override
  void initState() {
    super.initState();
    widget.rolls.addListener(_show);
  }

  @override
  void didUpdateWidget(covariant NativeDiceOverlay oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.rolls != widget.rolls) {
      oldWidget.rolls.removeListener(_show);
      widget.rolls.addListener(_show);
    }
    if (oldWidget.animationEnabled && !widget.animationEnabled) _hideTray();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) _hideTray();
  }

  void _hideTray() {
    _showTray = false;
    final wasRolling = _rolling;
    _stopRolling();
    if (wasRolling) _showResult();
  }

  void _show() => _showDice(widget.rolls.value);

  void _showDice(List<RolledDie> dice) {
    if (dice.isEmpty) return;
    final animate =
        widget.animationEnabled && !MediaQuery.disableAnimationsOf(context);
    _dismiss?.cancel();
    _stopRolling();
    setState(() {
      _dice = dice;
      _showTray = animate;
      _rolling = animate;
      if (animate) {
        final animation = _animation();
        _painter = NativeDiceRollPainter(animation, dice, [
          context.v4Color(gold),
          context.v4Color(arcane),
          context.v4Color(violet),
          context.v4Color(success),
          context.v4Color(warning),
        ]);
        animation.forward(from: 0);
      } else {
        _showResult();
      }
    });
  }

  void _stopRolling() {
    _tumble?.stop();
    _painter?.dispose();
    _painter = null;
    _rolling = false;
  }

  void _showResult() {
    _rolling = false;
    _dismiss = Timer(const Duration(milliseconds: 2300), () {
      setState(() {
        _stopRolling();
        _dice = const [];
      });
    });
  }

  @override
  void dispose() {
    widget.rolls.removeListener(_show);
    _dismiss?.cancel();
    _stopRolling();
    _tumble?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Stack(
    fit: StackFit.expand,
    children: [
      widget.child,
      if (_dice.isNotEmpty)
        Positioned.fill(
          child: IgnorePointer(
            child: LayoutBuilder(
              builder: (context, bounds) {
                final tray = nativeDiceTrayBounds(bounds.biggest);
                return Stack(
                  fit: StackFit.expand,
                  children: [
                    if (_showTray)
                      Positioned.fromRect(
                        rect: tray,
                        child: RepaintBoundary(child: _tray(context)),
                      ),
                    if (_painter case final painter?)
                      RepaintBoundary(
                        child: CustomPaint(
                          key: const ValueKey('dice-canvas'),
                          painter: painter,
                          willChange: _rolling,
                        ),
                      ),
                    if (!_rolling)
                      if (_showTray)
                        Positioned.fromRect(
                          rect: Rect.fromLTRB(
                            tray.left + tray.width * .195,
                            tray.top + tray.height * .64,
                            tray.right - tray.width * .195,
                            tray.bottom - tray.height * .10,
                          ),
                          child: Align(
                            child: FittedBox(
                              fit: BoxFit.scaleDown,
                              child: SizedBox(
                                width: tray.width * .61,
                                child: _result(context, inTray: true),
                              ),
                            ),
                          ),
                        )
                      else
                        Align(
                          alignment: nativeDiceAlignment,
                          child: _result(context),
                        ),
                  ],
                );
              },
            ),
          ),
        ),
    ],
  );

  Widget _tray(BuildContext context) => CustomPaint(
    key: const ValueKey('dice-tray'),
    painter: NativeDiceTrayPainter(
      surface: context.v4Color(recess).withValues(alpha: .74),
      felt: context.v4Color(raised).withValues(alpha: .16),
      rim: context.v4Color(brass).withValues(alpha: .78),
    ),
  );

  Widget _result(BuildContext context, {bool inTray = false}) {
    final title = context.l('掷骰结果', 'Dice results');
    final shown = _dice.take(12);
    final remaining = _dice.length - shown.length;
    final label = Text(
      title,
      style: TextStyle(
        fontWeight: FontWeight.w700,
        color: context.v4Color(brass),
      ),
    );
    final badges = Wrap(
      alignment: WrapAlignment.center,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 6,
      runSpacing: 6,
      children: [
        if (inTray) label,
        for (final die in shown)
          DecoratedBox(
            decoration: BoxDecoration(
              color: context.v4Color(recess),
              border: Border.all(color: context.v4Color(frame)),
              borderRadius: BorderRadius.circular(7),
            ),
            child: Padding(
              padding: EdgeInsets.symmetric(
                horizontal: 7,
                vertical: inTray ? 2 : 4,
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                spacing: 6,
                children: [
                  V4Text(
                    'd${die.sides}',
                    color: muted,
                    style: v4NumericStyle(11),
                  ),
                  V4Text(
                    '${die.value}',
                    color: gold,
                    style: v4NumericStyle(
                      inTray ? 17 : 23,
                      weight: FontWeight.w800,
                    ),
                  ),
                ],
              ),
            ),
          ),
        if (remaining > 0)
          V4Text('+$remaining', color: muted, style: v4NumericStyle(12)),
      ],
    );
    return Semantics(
      key: const ValueKey('dice-result'),
      liveRegion: true,
      label:
          '$title · ${shown.map((die) => 'd${die.sides} ${die.value}').join(', ')}'
          '${remaining == 0 ? '' : ', +$remaining'}',
      excludeSemantics: true,
      child: inTray
          ? Material(type: MaterialType.transparency, child: badges)
          : Padding(
              padding: const EdgeInsets.all(16),
              child: Material(
                elevation: 8,
                color: context.v4Color(panel),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                  side: BorderSide(color: context.v4Color(brass)),
                ),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 492),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 10,
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      spacing: 6,
                      children: [label, badges],
                    ),
                  ),
                ),
              ),
            ),
    );
  }
}
