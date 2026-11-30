import 'package:flutter/material.dart';

const background = Color(0xff0d0c0b);
const recess = Color(0xff131110);
const panel = Color(0xff181614);
const raised = Color(0xff211e1a);
const ink = Color(0xfff2eadc);
const muted = Color(0xffa59884);
const brass = Color(0xffd5ac64);
const gold = Color(0xffe4bd74);
const frame = Color(0xff52432c);
const hairline = Color(0xff372d20);
const arcane = Color(0xff7fb2f0);
const arcaneSurface = Color(0x701f385c);
const arcaneEdge = Color(0x617fb2f0);
const violet = Color(0xffc09ef5);
const success = Color(0xff70c9a0);
const danger = Color(0xffee897e);
const dangerSurface = Color(0xff321815);
const warning = Color(0xffefb868);
const warningSurface = Color(0xff2f2111);
const warningEdge = Color(0x6befb868);
const selection = Color(0xff302719);
const popover = Color(0xff24201b);

const _bodyFallback = ['PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC'];

TextStyle v4HeadingStyle(double size) => TextStyle(
  fontFamily: 'Cinzel',
  fontFamilyFallback: const ['Noto Serif SC', 'Songti SC', 'SimSun', 'Georgia'],
  fontSize: size,
  fontWeight: FontWeight.w700,
  fontVariations: const [FontVariation('wght', 700)],
);

TextStyle v4NumericStyle(double size, {FontWeight weight = FontWeight.w600}) =>
    TextStyle(
      fontFamily: 'JetBrains Mono',
      fontFamilyFallback: const ['Geist', ..._bodyFallback],
      fontSize: size,
      fontWeight: weight,
      fontFeatures: const [FontFeature.tabularFigures()],
      fontVariations: [FontVariation('wght', weight.value.toDouble())],
    );

const _onGold = Color(0xff1d140a);
const _selectionInk = Color(0xfff6dfad);
const _inputBorder = Color(0x47d5ac64);
const _focusRing = Color(0xfff0cc86);
final _parchment = {
  background: Color(0xfff3ede2),
  recess: Color(0xffebe3d5),
  panel: Color(0xfffaf6ef),
  raised: Color(0xffffffff),
  popover: Color(0xfffffdf9),
  ink: Color(0xff1e1914),
  muted: Color(0xff66594a),
  brass: Color(0xff966424),
  gold: Color(0xff8e5c1f),
  frame: Color(0x61825c29),
  hairline: Color(0x2e5e4524),
  arcane: Color(0xff2159a3),
  arcaneSurface: Color(0xffe7f0fb),
  arcaneEdge: Color(0x4d2159a3),
  violet: Color(0xff6237a8),
  success: Color(0xff1b6d4a),
  danger: Color(0xffa93228),
  dangerSurface: Color(0xfffbe8e6),
  warning: Color(0xff9a5d0e),
  warningSurface: Color(0xfffbf0db),
  warningEdge: Color(0x579a5d0e),
  selection: Color(0xffefe4cf),
  _onGold: Color(0xfffffaf0),
  _selectionInk: Color(0xff5c3b10),
  _inputBorder: Color(0x526e502a),
  _focusRing: Color(0xffa66c22),
};

Color _resolveColor(Brightness brightness, Color token) =>
    brightness == Brightness.light ? _parchment[token] ?? token : token;

extension V4Colors on BuildContext {
  Color v4Color(Color token) => _resolveColor(Theme.of(this).brightness, token);
}

final _obsidianTheme = _buildTheme(Brightness.dark);
final _parchmentTheme = _buildTheme(Brightness.light);

ThemeData v4Theme([Brightness brightness = Brightness.dark]) =>
    brightness == Brightness.light ? _parchmentTheme : _obsidianTheme;

ThemeData _buildTheme(Brightness brightness) {
  Color tone(Color token) => _resolveColor(brightness, token);
  final scheme = brightness == Brightness.light
      ? const ColorScheme.light()
      : const ColorScheme.dark();
  return ThemeData(
    brightness: brightness,
    useMaterial3: true,
    scaffoldBackgroundColor: tone(background),
    canvasColor: tone(popover),
    colorScheme: scheme.copyWith(
      primary: tone(gold),
      onPrimary: tone(_onGold),
      secondary: tone(brass),
      secondaryContainer: tone(selection),
      onSecondaryContainer: tone(_selectionInk),
      surface: tone(panel),
      surfaceContainerHigh: tone(popover),
      surfaceContainerHighest: tone(recess),
      onSurface: tone(ink),
      onSurfaceVariant: tone(muted),
      outline: tone(frame),
      outlineVariant: tone(hairline),
      error: tone(danger),
    ),
    fontFamily: 'Geist',
    fontFamilyFallback: _bodyFallback,
    dividerColor: tone(hairline),
    dividerTheme: DividerThemeData(
      color: tone(hairline),
      space: 24,
      thickness: 1,
    ),
    inputDecorationTheme: InputDecorationTheme(
      isDense: true,
      filled: true,
      fillColor: tone(recess),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(7),
        borderSide: BorderSide(color: tone(_inputBorder)),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(7),
        borderSide: BorderSide(color: tone(_inputBorder)),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(7),
        borderSide: BorderSide(color: tone(_focusRing), width: 2),
      ),
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(0, 42),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(7)),
        textStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: tone(gold),
        side: BorderSide(color: tone(frame)),
        minimumSize: const Size(0, 40),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(7)),
      ),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: tone(popover),
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: tone(frame)),
      ),
      shadowColor: brightness == Brightness.light
          ? const Color(0x3820160a)
          : const Color(0x9e000000),
    ),
    menuTheme: MenuThemeData(
      style: MenuStyle(
        backgroundColor: WidgetStatePropertyAll(tone(popover)),
        surfaceTintColor: const WidgetStatePropertyAll(Colors.transparent),
      ),
    ),
  );
}

/// The fixed brass and arcane lighting behind the V4 workbench.
class V4WorkbenchBackdrop extends StatelessWidget {
  const V4WorkbenchBackdrop({super.key});

  @override
  Widget build(BuildContext context) => IgnorePointer(
    child: CustomPaint(
      painter: _WorkbenchLighting(
        context.v4Color(brass),
        context.v4Color(arcane),
      ),
    ),
  );
}

class _WorkbenchLighting extends CustomPainter {
  const _WorkbenchLighting(this.brassLight, this.arcaneLight);

  final Color brassLight;
  final Color arcaneLight;

  @override
  void paint(Canvas canvas, Size size) {
    void glow(Offset center, Size radii, Color color, double stop) {
      const bounds = Rect.fromLTRB(-1, -1, 1, 1);
      final shader = RadialGradient(
        radius: .5,
        colors: [color, color.withValues(alpha: 0)],
        stops: [0, stop],
      ).createShader(bounds);
      canvas.save();
      canvas.translate(center.dx, center.dy);
      canvas.scale(radii.width, radii.height);
      canvas.drawRect(bounds, Paint()..shader = shader);
      canvas.restore();
    }

    canvas.save();
    canvas.clipRect(Offset.zero & size);
    glow(
      Offset(size.width * .14, -size.height * .06),
      const Size(1024, 544),
      brassLight.withValues(alpha: .08),
      .65,
    );
    glow(
      Offset(size.width * .88, 0),
      const Size(800, 448),
      arcaneLight.withValues(alpha: .05),
      .62,
    );
    canvas.restore();
  }

  @override
  bool shouldRepaint(_WorkbenchLighting previous) =>
      brassLight != previous.brassLight || arcaneLight != previous.arcaneLight;
}

class V4Panel extends StatelessWidget {
  const V4Panel({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(18),
    this.borderColor = hairline,
    this.surfaceColor = panel,
  });
  final Widget child;
  final EdgeInsets padding;
  final Color borderColor;
  final Color surfaceColor;

  @override
  Widget build(BuildContext context) {
    final light = Theme.of(context).brightness == Brightness.light;
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: context.v4Color(surfaceColor),
        border: Border.all(color: context.v4Color(borderColor)),
        borderRadius: BorderRadius.circular(10),
        boxShadow: [
          if (light)
            const BoxShadow(
              color: Color(0x142d2010),
              offset: Offset(0, 1),
              blurRadius: 4,
            )
          else
            const BoxShadow(
              color: Color(0x47000000),
              offset: Offset(0, 2),
              blurRadius: 8,
            ),
        ],
      ),
      child: Stack(
        fit: StackFit.passthrough,
        children: [
          Positioned(
            left: 9,
            right: 9,
            top: 0,
            height: 1,
            child: ColoredBox(
              color: light ? const Color(0xccffffff) : const Color(0x0efff0ce),
            ),
          ),
          Padding(padding: padding, child: child),
        ],
      ),
    );
  }
}

class PanelTitle extends StatelessWidget {
  const PanelTitle(this.icon, this.title, {super.key, this.color = gold});
  final IconData icon;
  final String title;
  final Color color;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      V4Icon(icon, size: 19, color: color),
      const SizedBox(width: 9),
      Flexible(child: Text(title, style: v4HeadingStyle(17))),
    ],
  );
}

class V4ArtworkPanel extends StatelessWidget {
  const V4ArtworkPanel({super.key, required this.child, required this.padding});

  final Widget child;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    final light = Theme.of(context).brightness == Brightness.light;
    final scrim = light ? const Color(0xff1b1611) : background;
    return Container(
      width: double.infinity,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        border: Border.all(color: context.v4Color(frame)),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Stack(
        children: [
          Positioned.fill(
            child: Image.asset(
              'assets/river-ruins.webp',
              fit: BoxFit.cover,
              alignment: const Alignment(0, -.08),
            ),
          ),
          Positioned.fill(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: [
                    scrim,
                    scrim.withValues(alpha: .86),
                    scrim.withValues(alpha: .32),
                    scrim.withValues(alpha: .14),
                  ],
                  stops: const [.1, .44, .78, 1],
                ),
              ),
            ),
          ),
          Theme(
            data: v4Theme(),
            child: Material(
              type: MaterialType.transparency,
              child: Padding(padding: padding, child: child),
            ),
          ),
        ],
      ),
    );
  }
}

class Tag extends StatelessWidget {
  const Tag(this.text, {super.key, this.color = brass, this.numeric = false});
  final String text;
  final Color color;
  final bool numeric;

  @override
  Widget build(BuildContext context) {
    final tone = context.v4Color(color);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: tone.withValues(alpha: .09),
        border: Border.all(color: tone.withValues(alpha: .24)),
        borderRadius: BorderRadius.circular(5),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        child: Text(
          text,
          style: numeric
              ? v4NumericStyle(12).copyWith(color: tone)
              : TextStyle(
                  color: tone,
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
        ),
      ),
    );
  }
}

class V4Icon extends StatelessWidget {
  const V4Icon(this.icon, {super.key, this.size, required this.color});

  final IconData icon;
  final double? size;
  final Color color;

  @override
  Widget build(BuildContext context) =>
      Icon(icon, size: size, color: context.v4Color(color));
}

class V4Text extends StatelessWidget {
  const V4Text(this.text, {super.key, required this.color, this.style});

  final String text;
  final Color color;
  final TextStyle? style;

  @override
  Widget build(BuildContext context) => Text(
    text,
    style: (style ?? const TextStyle()).copyWith(color: context.v4Color(color)),
  );
}

class TwoColumns extends StatelessWidget {
  const TwoColumns({
    super.key,
    required this.left,
    required this.right,
    this.narrowRatio = 3,
    this.wideRatio = 5,
    this.wideDetailHeight,
    this.detailHeader,
  });
  final Widget left, right;
  final int narrowRatio, wideRatio;
  final double? wideDetailHeight;
  final Widget? detailHeader;

  Widget _detail(bool wide) {
    final height = wide ? wideDetailHeight : null;
    final header = detailHeader;
    if (header == null && height == null) return right;
    if (header == null) {
      return ConstrainedBox(
        constraints: BoxConstraints(maxHeight: height!),
        child: SingleChildScrollView(
          key: right.key,
          primary: false,
          child: right,
        ),
      );
    }
    const padding = EdgeInsets.all(14);
    final body = height == null
        ? Padding(padding: padding, child: right)
        : Flexible(
            child: SingleChildScrollView(
              key: right.key,
              primary: false,
              padding: padding,
              child: right,
            ),
          );
    final panel = V4Panel(
      padding: EdgeInsets.zero,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(padding: padding, child: header),
          const Divider(height: 1),
          body,
        ],
      ),
    );
    return height == null
        ? panel
        : ConstrainedBox(
            constraints: BoxConstraints(maxHeight: height),
            child: panel,
          );
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      if (constraints.maxWidth < 820) {
        return Column(
          children: [left, const SizedBox(height: 14), _detail(false)],
        );
      }
      return Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(flex: narrowRatio, child: left),
          const SizedBox(width: 14),
          Expanded(flex: wideRatio, child: _detail(true)),
        ],
      );
    },
  );
}
