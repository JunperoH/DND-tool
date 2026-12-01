import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter/material.dart';

import 'rules_client.dart';

part 'native_dice_geometry.dart';

const nativeDiceAlignment = Alignment(0, -.12);
const _hexagonAspect = .8660254037844386;

Rect nativeDiceTrayBounds(Size size) {
  final width = math.min(
    392.0,
    math.min(size.width * .90, size.height * .62 / _hexagonAspect),
  );
  return nativeDiceAlignment.inscribe(
    Size(width, width * _hexagonAspect),
    Offset.zero & size,
  );
}

class NativeDiceTrayPainter extends CustomPainter {
  const NativeDiceTrayPainter({
    required this.surface,
    required this.rim,
    required this.felt,
  });

  final Color surface, rim, felt;

  Path _hexagon(Rect rect) => Path()
    ..addPolygon([
      Offset(rect.left + rect.width * .25, rect.top),
      Offset(rect.right - rect.width * .25, rect.top),
      Offset(rect.right, rect.center.dy),
      Offset(rect.right - rect.width * .25, rect.bottom),
      Offset(rect.left + rect.width * .25, rect.bottom),
      Offset(rect.left, rect.center.dy),
    ], true);

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    final width = size.width - 2;
    final outer = _hexagon(
      Rect.fromCenter(
        center: size.center(Offset.zero),
        width: width,
        height: width * _hexagonAspect,
      ),
    );
    final inner = _hexagon(
      Rect.fromCenter(
        center: size.center(Offset.zero),
        width: width * .95,
        height: width * .95 * _hexagonAspect,
      ),
    );
    canvas.drawShadow(outer, const Color(0x68000000), 5, true);
    canvas.drawPath(outer, Paint()..color = surface);
    canvas.drawPath(inner, Paint()..color = felt);
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeJoin = StrokeJoin.round;
    canvas.drawPath(
      outer,
      line
        ..color = rim
        ..strokeWidth = 1.5,
    );
    canvas.drawPath(
      inner,
      line
        ..color = rim.withValues(alpha: .29)
        ..strokeWidth = 1,
    );
  }

  @override
  bool shouldRepaint(covariant NativeDiceTrayPainter oldDelegate) =>
      surface != oldDelegate.surface ||
      rim != oldDelegate.rim ||
      felt != oldDelegate.felt;
}

typedef _Vertex = ({double x, double y, double z});
typedef _Mesh = ({List<_Vertex> vertices, List<List<int>> faces});

_Vertex _vertex(double x, double y, double z) => (x: x, y: y, z: z);
_Vertex _difference(_Vertex a, _Vertex b) =>
    _vertex(a.x - b.x, a.y - b.y, a.z - b.z);
_Vertex _cross(_Vertex a, _Vertex b) => _vertex(
  a.y * b.z - a.z * b.y,
  a.z * b.x - a.x * b.z,
  a.x * b.y - a.y * b.x,
);
double _dot(_Vertex a, _Vertex b) => a.x * b.x + a.y * b.y + a.z * b.z;

_Mesh _mesh(List<_Vertex> vertices, List<List<int>> faces) {
  final radius = vertices.map((v) => math.sqrt(_dot(v, v))).reduce(math.max);
  return (
    vertices: [
      for (final v in vertices)
        _vertex(v.x / radius, v.y / radius, v.z / radius),
    ],
    faces: [
      for (final face in faces)
        if (_dot(
              _cross(
                _difference(vertices[face[1]], vertices[face[0]]),
                _difference(vertices[face[2]], vertices[face[0]]),
              ),
              vertices[face[0]],
            ) >
            0)
          face
        else
          face.reversed.toList(),
    ],
  );
}

_Mesh _doublePyramid(int corners) => _mesh(
  [
    for (var i = 0; i < corners; i++)
      _vertex(
        math.cos(i * 2 * math.pi / corners),
        math.sin(i * 2 * math.pi / corners),
        0,
      ),
    _vertex(0, 0, 1.04),
    _vertex(0, 0, -1.04),
  ],
  [
    for (var i = 0; i < corners; i++) ...[
      [i, (i + 1) % corners, corners],
      [i, (i + 1) % corners, corners + 1],
    ],
  ],
);

final _tetrahedron = _mesh(
  [
    _vertex(1, 1, 1),
    _vertex(-1, -1, 1),
    _vertex(-1, 1, -1),
    _vertex(1, -1, -1),
  ],
  [
    [0, 1, 2],
    [0, 3, 1],
    [0, 2, 3],
    [1, 3, 2],
  ],
);
final _cube = _mesh(
  [
    for (final z in [-1.0, 1.0])
      for (final y in [-1.0, 1.0])
        for (final x in [-1.0, 1.0]) _vertex(x, y, z),
  ],
  [
    [0, 1, 3, 2],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 3, 7, 5],
  ],
);
final _octahedron = _doublePyramid(4);
const _phi = 1.61803398875;
final _icosahedron = _mesh(
  [
    _vertex(-1, _phi, 0),
    _vertex(1, _phi, 0),
    _vertex(-1, -_phi, 0),
    _vertex(1, -_phi, 0),
    _vertex(0, -1, _phi),
    _vertex(0, 1, _phi),
    _vertex(0, -1, -_phi),
    _vertex(0, 1, -_phi),
    _vertex(_phi, 0, -1),
    _vertex(_phi, 0, 1),
    _vertex(-_phi, 0, -1),
    _vertex(-_phi, 0, 1),
  ],
  [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ],
);

/// Draws numbered faces in their own planes and repaints only the floating layer.
class NativeDiceRollPainter extends CustomPainter {
  NativeDiceRollPainter(this.progress, List<RolledDie> dice, List<Color> colors)
    : super(repaint: progress) {
    for (final (index, die) in dice.take(5).indexed) {
      if (_dice.length == 5) break;
      final tint = colors[index % colors.length];
      if (die.sides == 100) {
        if (_dice.length + 2 > 5) break;
        final tens = (die.value % 100) ~/ 10;
        final units = die.value % 10;
        _dice.add(
          _PreparedDie(10, tens == 0 ? 10 : tens, tint, percentTens: true),
        );
        _dice.add(_PreparedDie(10, units == 0 ? 10 : units, tint));
      } else {
        _dice.add(_PreparedDie(die.sides, die.value, tint));
      }
    }
  }

  static const _perspective = .13;
  static const _pipPairs = [
    Offset(-1, 1),
    Offset(1, -1),
    Offset(-1, -1),
    Offset(1, 1),
    Offset(-1, 0),
    Offset(1, 0),
  ];
  final Animation<double> progress;
  final _dice = <_PreparedDie>[];
  final _fill = Paint();
  final _shadow = Paint();
  final _pip = Paint();
  final _path = Path();
  final _matrix = Float64List(16)
    ..[10] = 1
    ..[15] = 1;
  final _labels = <String, TextPainter>{};

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    final tray = nativeDiceTrayBounds(size);
    final radius = math.min(
      60.0,
      math.min(tray.height * .23, tray.width / (_dice.length * 1.85 + 1.55)),
    );
    final stagger = _dice.length > 1 ? .22 / (_dice.length - 1) : 0.0;
    for (final (index, die) in _dice.indexed) {
      final start = index * stagger;
      final t = ((progress.value - start) / (1 - start)).clamp(0.0, 1.0);
      final travel = 1 - Curves.easeOutCubic.transform(t);
      final restX =
          tray.center.dx + (index - (_dice.length - 1) / 2) * radius * 1.72;
      final x = restX + (size.width + radius * 1.45 - restX) * travel;
      if (x - radius * 1.2 > size.width) continue;
      final floor =
          tray.top + tray.height * .39 + (index.isOdd ? radius * .16 : 0);
      final drop =
          (1 - Curves.easeInQuad.transform((t / .39).clamp(0.0, 1.0))) *
          (tray.height * .70 + radius * .64);
      final bounce =
          math.sin(((t - .39) / .61).clamp(0.0, 1.0) * math.pi * 2).abs() *
          (1 - t) *
          radius *
          1.15;
      final lift = drop + bounce;
      final footprint = Offset(x, floor + radius * .60);
      final across = (footprint.dx - tray.center.dx).abs() + radius * .50;
      final down = (footprint.dy - tray.center.dy).abs() / (tray.height * .5);
      if (down < 1 && across < tray.width * (.5 - .25 * down)) {
        final opacity = (.35 - lift / radius * .18).clamp(.05, .35);
        _shadow.color = Colors.black.withValues(alpha: opacity * .60);
        canvas.drawOval(
          Rect.fromCenter(
            center: footprint,
            width: radius * 1.72,
            height: radius * .35,
          ),
          _shadow,
        );
        _shadow.color = Colors.black.withValues(alpha: opacity);
        canvas.drawOval(
          Rect.fromCenter(
            center: footprint.translate(0, -1),
            width: radius * 1.32,
            height: radius * .22,
          ),
          _shadow,
        );
      }
      _paintDie(
        canvas,
        die,
        Offset(x, floor - lift),
        radius,
        .28 + travel * math.pi * 2.8 - index * .033,
        -.17 + travel * math.pi * 2.4 + index * .061,
        travel * math.pi * 5.0 + (index.isOdd ? .10 : -.084),
      );
    }
  }

  void _paintDie(
    Canvas canvas,
    _PreparedDie die,
    Offset center,
    double radius,
    double angleX,
    double angleY,
    double angleZ,
  ) {
    final sinX = math.sin(angleX), cosX = math.cos(angleX);
    final sinY = math.sin(angleY), cosY = math.cos(angleY);
    final sinZ = math.sin(angleZ), cosZ = math.cos(angleZ);
    _Vertex rotate(_Vertex p) {
      final y = p.y * cosX - p.z * sinX;
      final afterX = p.y * sinX + p.z * cosX;
      final x = p.x * cosY + afterX * sinY;
      final z = -p.x * sinY + afterX * cosY;
      return _vertex(x * cosZ - y * sinZ, x * sinZ + y * cosZ, z);
    }

    final vertices = [for (final p in die.vertices) rotate(p)];
    final projection = [
      for (final p in vertices)
        Offset(p.x, p.y) * (radius / (1 - _perspective * p.z)),
    ];
    const light = (x: -.45, y: -.58, z: .68);
    const reflectedLight = (x: -.23, y: -.30, z: .926);
    canvas.save();
    canvas.translate(center.dx, center.dy);
    for (final facet in die.facets) {
      final normal = rotate(facet.normal);
      final towardView = _dot(
        normal,
        _difference(
          _vertex(0, 0, 1 / _perspective),
          vertices[facet.corners.first],
        ),
      );
      if (towardView <= 0) continue;
      final diffuse = _dot(normal, light).clamp(0.0, 1.0);
      final reflection = _dot(normal, reflectedLight).clamp(0.0, 1.0);
      final shine = math.pow(reflection, 7).toDouble();
      final shaded = Color.lerp(
        const Color(0xff151218),
        die.tint,
        .28 + .47 * diffuse,
      )!;
      _fill.color = Color.lerp(
        shaded,
        const Color(0xffffebcb),
        shine * (facet.marks.isEmpty ? .54 : .20),
      )!;
      _path.reset();
      _path.moveTo(
        projection[facet.corners.first].dx,
        projection[facet.corners.first].dy,
      );
      for (var i = 1; i < facet.corners.length; i++) {
        final point = projection[facet.corners[i]];
        _path.lineTo(point.dx, point.dy);
      }
      _path.close();
      canvas.drawPath(_path, _fill);
      if (normal.z < .23 || radius < 14) continue;
      for (final mark in facet.marks) {
        final point = rotate(mark.center);
        final right = rotate(mark.right);
        final down = rotate(mark.down);
        _paintMark(canvas, die, mark, point, right, down, radius);
      }
    }
    canvas.restore();
  }

  void _paintMark(
    Canvas canvas,
    _PreparedDie die,
    _Mark mark,
    _Vertex point,
    _Vertex right,
    _Vertex down,
    double radius,
  ) {
    TextPainter? label;
    if (!die.pips) {
      final value = die.percentTens
          ? (mark.value % 10 * 10).toString().padLeft(2, '0')
          : (die.d10 ? mark.value % 10 : mark.value).toString();
      label = _labels.putIfAbsent(
        value,
        () => TextPainter(
          text: TextSpan(
            text: value,
            style: TextStyle(
              fontFamily: 'Geist',
              fontSize: 48,
              height: 1.05,
              fontWeight: FontWeight.w800,
              color: const Color(0xffffecbe),
              decoration: value == '6' || value == '9'
                  ? TextDecoration.underline
                  : null,
              decorationColor: const Color(0xffffecbe),
              shadows: const [
                Shadow(color: Color(0xea26180c), offset: Offset(0, 2.6)),
              ],
            ),
          ),
          textDirection: TextDirection.ltr,
        )..layout(),
      );
    }
    final scale =
        mark.size / (label == null ? 1.0 : math.max(label.width, label.height));
    final depth = 1 - _perspective * point.z;
    final ratio = radius / depth;
    // This homogeneous transform projects both axes in the face plane.
    _matrix[0] = right.x * scale * ratio;
    _matrix[1] = right.y * scale * ratio;
    _matrix[3] = -_perspective * right.z * scale / depth;
    _matrix[4] = down.x * scale * ratio;
    _matrix[5] = down.y * scale * ratio;
    _matrix[7] = -_perspective * down.z * scale / depth;
    _matrix[12] = point.x * ratio;
    _matrix[13] = point.y * ratio;
    canvas.save();
    canvas.transform(_matrix);
    if (label != null) {
      label.paint(canvas, -label.size.center(Offset.zero));
    } else {
      _pip.color = const Color(0xff2b1c16);
      for (final center in [
        if (mark.value.isOdd) Offset.zero,
        ..._pipPairs.take(mark.value - mark.value % 2).map((p) => p * .31),
      ]) {
        canvas.drawCircle(center.translate(0, .017), .097, _pip);
      }
      _pip.color = const Color(0xffffecbe);
      for (final center in [
        if (mark.value.isOdd) Offset.zero,
        ..._pipPairs.take(mark.value - mark.value % 2).map((p) => p * .31),
      ]) {
        canvas.drawCircle(center, .075, _pip);
      }
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant NativeDiceRollPainter oldDelegate) => true;

  void dispose() {
    for (final label in _labels.values) {
      label.dispose();
    }
    _labels.clear();
  }
}
