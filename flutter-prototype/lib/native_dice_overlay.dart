import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'desktop_language.dart';
import 'dice_surface.dart';
import 'rules_client.dart';
import 'theme.dart';

void showNativeDice(BuildContext context, int sides, List<int> values) {
  final face = values.singleOrNull;
  context.findAncestorStateOfType<_NativeDiceOverlayState>()?._show(
    DiceBatch(
      [for (final value in values) (sides: sides, value: value)],
      highlight: sides == 20 && (face == 20 || face == 1)
          ? (
              face: face!,
              kind: 'natural',
              name: '',
              nameEn: '',
              negative: face == 1,
            )
          : null,
    ),
  );
}

class NativeDiceOverlay extends StatefulWidget {
  const NativeDiceOverlay({
    super.key,
    required this.rolls,
    required this.child,
    this.surface,
    this.animationEnabled = true,
  });

  final ValueListenable<DiceBatch> rolls;
  final Widget child;
  final DiceSurface? surface;
  final bool animationEnabled;

  @override
  State<NativeDiceOverlay> createState() => _NativeDiceOverlayState();
}

class _NativeDiceOverlayState extends State<NativeDiceOverlay>
    with WidgetsBindingObserver {
  DiceBatch? _batch;
  Rect? _tray;
  Size? _screenAtRoll;
  double? _scaleAtRoll;
  bool _rolling = false;
  Timer? _dismiss;
  int _generation = 0;

  bool get _motion =>
      widget.animationEnabled && !MediaQuery.disableAnimationsOf(context);

  void _onRoll() => _show(widget.rolls.value);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.rolls.addListener(_onRoll);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_motion) {
      widget.surface?.warm();
    } else {
      _useResultOnly();
    }
  }

  @override
  void didUpdateWidget(covariant NativeDiceOverlay oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.rolls != widget.rolls) {
      oldWidget.rolls.removeListener(_onRoll);
      widget.rolls.addListener(_onRoll);
    }
    if (oldWidget.surface != widget.surface) oldWidget.surface?.hide();
    if (_motion) {
      widget.surface?.warm();
    } else {
      _useResultOnly();
    }
  }

  @override
  void didChangeMetrics() {
    if (_tray == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted &&
          _tray != null &&
          (_screenAtRoll != MediaQuery.sizeOf(context) ||
              _scaleAtRoll != MediaQuery.devicePixelRatioOf(context))) {
        setState(_useResultOnly);
      }
    });
  }

  void _useResultOnly() {
    if (_tray == null) return;
    _generation++;
    _tray = null;
    widget.surface?.hide();
    _reveal();
  }

  void _show(DiceBatch batch) {
    if (batch.dice.isEmpty && batch.highlight == null) return;
    final generation = ++_generation;
    final surface = widget.surface;
    final screen = MediaQuery.sizeOf(context);
    final scale = MediaQuery.devicePixelRatioOf(context);
    final roll =
        _motion &&
        batch.animate &&
        surface != null &&
        screen.width >= 200 &&
        screen.height >= 210;
    _dismiss?.cancel();
    setState(() {
      _batch = batch;
      _rolling = roll;
      _tray = roll ? _bounds(screen) : null;
      _screenAtRoll = screen;
      _scaleAtRoll = scale;
    });
    if (!roll) {
      surface?.hide();
      _reveal();
      return;
    }
    unawaited(() async {
      final finished = await surface.play(_tray!, scale, batch);
      if (!mounted || generation != _generation) return;
      setState(() {
        if (!finished) {
          _tray = null;
          surface.hide();
        }
        _reveal();
      });
    }());
  }

  Rect _bounds(Size screen) {
    const hexRatio = .8660254037844386;
    final maxHeight = math.min(screen.height * .52, 350.0);
    final width = math.min(
      math.min(screen.width - 32, 530.0),
      maxHeight / hexRatio,
    );
    final height = width * hexRatio;
    return Rect.fromLTWH(
      (screen.width - width) / 2,
      math.max(12, (screen.height - height - 126) * .42),
      width,
      height,
    );
  }

  void _reveal() {
    _rolling = false;
    _dismiss?.cancel();
    final hold = _batch?.highlight == null ? 2300 : 3400;
    _dismiss = Timer(Duration(milliseconds: hold), () {
      widget.surface?.hide();
      setState(() {
        _batch = null;
        _tray = null;
      });
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    widget.rolls.removeListener(_onRoll);
    _dismiss?.cancel();
    widget.surface?.hide();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final batch = _batch;
    return Stack(
      fit: StackFit.expand,
      children: [
        widget.child,
        if (batch != null && !_rolling)
          Positioned.fill(
            child: IgnorePointer(
              child: _tray == null
                  ? Align(
                      alignment: const Alignment(0, -.12),
                      child: _result(context, batch),
                    )
                  : Align(
                      alignment: Alignment.topCenter,
                      child: Padding(
                        padding: EdgeInsets.only(top: _tray!.bottom + 6),
                        child: _result(context, batch),
                      ),
                    ),
            ),
          ),
      ],
    );
  }

  Widget _result(BuildContext context, DiceBatch batch) {
    final highlight = batch.highlight;
    final l = context.l;
    final title = switch (highlight?.kind) {
      'critical-hit' => l('重击', 'Critical hit'),
      'automatic-miss' => l('大失败 · 自动未命中', 'Critical miss · Automatic miss'),
      'save-success' => l('豁免大成功', 'Critical save success'),
      'save-failure' => l('豁免大失败', 'Critical save failure'),
      'death-success' => l('死亡豁免 · 恢复 1 HP', 'Death save · Regain 1 HP'),
      'death-failure' => l('死亡豁免 · 计两次失败', 'Death save · Two failures'),
      'natural' => l('天然 ${highlight!.face}', 'Natural ${highlight!.face}'),
      _ => l('掷骰结果', 'Dice results'),
    };
    final name = highlight == null
        ? ''
        : (context.language.isEnglish ? highlight.nameEn : highlight.name);
    final color = highlight?.negative == true ? danger : brass;
    final accent = context.v4Color(color);
    final shown = batch.dice.take(highlight == null ? 12 : 5);
    final remaining = batch.dice.length - shown.length;
    final description = highlight == null
        ? shown.map((die) => 'd${die.sides} ${die.value}').join(', ')
        : [if (name.isNotEmpty) name, 'd20 ${highlight.face}'].join(' · ');
    final content = ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 460),
      child: Material(
        elevation: 8,
        color: context.v4Color(panel),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: accent, width: highlight == null ? 1 : 2),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 9),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            spacing: 4,
            children: [
              Text(
                title,
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: accent,
                  fontSize: highlight == null ? 15 : 21,
                  fontWeight: FontWeight.w800,
                ),
              ),
              if (highlight != null)
                Text(
                  description,
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                )
              else
                Wrap(
                  alignment: WrapAlignment.center,
                  spacing: 6,
                  runSpacing: 3,
                  children: [
                    for (final die in shown)
                      V4Text(
                        'd${die.sides} ${die.value}',
                        color: gold,
                        style: v4NumericStyle(15, weight: FontWeight.w700),
                      ),
                    if (remaining > 0)
                      V4Text(
                        '+$remaining',
                        color: muted,
                        style: v4NumericStyle(12),
                      ),
                  ],
                ),
            ],
          ),
        ),
      ),
    );
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: Semantics(
        key: const ValueKey('dice-result'),
        liveRegion: true,
        label: '$title · $description',
        excludeSemantics: true,
        child: highlight != null && _motion
            ? TweenAnimationBuilder<double>(
                key: ValueKey(_generation),
                tween: Tween(begin: 1.0, end: 0.0),
                duration: const Duration(milliseconds: 650),
                curve: Curves.easeOutCubic,
                builder: (context, pulse, child) => DecoratedBox(
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(14),
                    boxShadow: [
                      BoxShadow(
                        color: accent.withValues(alpha: pulse * .68),
                        blurRadius: 28 * pulse,
                      ),
                    ],
                  ),
                  child: child,
                ),
                child: content,
              )
            : content,
      ),
    );
  }
}
