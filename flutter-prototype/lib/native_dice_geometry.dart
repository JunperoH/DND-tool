part of 'native_dice_roll.dart';

_Vertex _scale(_Vertex v, double factor) =>
    _vertex(v.x * factor, v.y * factor, v.z * factor);
_Vertex _add(_Vertex a, _Vertex b) => _vertex(a.x + b.x, a.y + b.y, a.z + b.z);
double _length(_Vertex v) => math.sqrt(_dot(v, v));
_Vertex _unit(_Vertex v) => _scale(v, 1 / _length(v));
_Vertex _average(Iterable<_Vertex> vertices) =>
    _scale(vertices.reduce(_add), 1 / vertices.length);
_Vertex _normal(List<_Vertex> vertices, List<int> face) => _unit(
  _cross(
    _difference(vertices[face[1]], vertices[face[0]]),
    _difference(vertices[face[2]], vertices[face[0]]),
  ),
);

List<int> _around(List<int> indices, List<_Vertex> points, _Vertex axis) {
  final guide = axis.z.abs() < .8 ? _vertex(0, 0, 1) : _vertex(0, 1, 0);
  final right = _unit(_cross(guide, axis));
  final down = _cross(axis, right);
  double angle(int i) =>
      math.atan2(_dot(points[i], down), _dot(points[i], right));
  return indices..sort((a, b) => angle(a).compareTo(angle(b)));
}

_Mesh _dual(_Mesh original) {
  final vertices = [
    for (final face in original.faces)
      _scale(
        _normal(original.vertices, face),
        1 /
            _dot(
              _normal(original.vertices, face),
              original.vertices[face.first],
            ),
      ),
  ];
  return _mesh(vertices, [
    for (final (index, point) in original.vertices.indexed)
      _around(
        [
          for (final (faceIndex, face) in original.faces.indexed)
            if (face.contains(index)) faceIndex,
        ],
        vertices,
        _unit(point),
      ),
  ]);
}

_Mesh _pentagonalAntiprism() {
  const step = math.pi * 2 / 5;
  final height = math.sqrt(
    math.pow(math.sin(step / 2), 2) - math.pow(math.sin(step / 4), 2),
  );
  return _mesh(
    [
      for (final top in [true, false])
        for (var index = 0; index < 5; index++)
          _vertex(
            math.cos((index + (top ? 0 : .5)) * step),
            math.sin((index + (top ? 0 : .5)) * step),
            top ? height : -height,
          ),
    ],
    [
      [0, 1, 2, 3, 4],
      [5, 6, 7, 8, 9],
      for (var i = 0; i < 5; i++) ...[
        [i, (i + 1) % 5, i + 5],
        [i, i + 5, (i + 4) % 5 + 5],
      ],
    ],
  );
}

_Mesh _coin() => _mesh(
  [
    for (final z in [.16, -.16])
      for (var i = 0; i < 14; i++)
        _vertex(
          math.cos(i * 2 * math.pi / 14),
          math.sin(i * 2 * math.pi / 14),
          z,
        ),
  ],
  [
    [for (var i = 0; i < 14; i++) i],
    [for (var i = 14; i < 28; i++) i],
    for (var i = 0; i < 14; i++) [i, (i + 1) % 14, 14 + (i + 1) % 14, 14 + i],
  ],
);

typedef _Mark = ({
  int value,
  _Vertex center,
  _Vertex right,
  _Vertex down,
  double size,
});
typedef _Facet = ({List<int> corners, _Vertex normal, List<_Mark> marks});
typedef _DiceShape = ({List<_Vertex> vertices, List<_Facet> facets});

List<int> _faceNumbers(_Mesh mesh) {
  final normals = [for (final face in mesh.faces) _normal(mesh.vertices, face)];
  final numbers = List.filled(normals.length, 0);
  var number = 1;
  for (var i = 0; i < normals.length; i++) {
    if (numbers[i] != 0) continue;
    final opposite = normals.indexWhere(
      (normal) => _dot(normal, normals[i]) < -.999,
    );
    numbers[i] = number++;
    if (opposite >= 0) numbers[opposite] = normals.length + 1 - numbers[i];
  }
  return numbers;
}

_DiceShape _beveled(_Mesh mesh, int sides) {
  final values = _faceNumbers(mesh);
  final vertices = <_Vertex>[];
  final facets = <_Facet>[];
  final corners = List.generate(mesh.vertices.length, (_) => <int>[]);
  final edges = <(int, int), (int, int)>{};

  void addFacet(List<int> indices, [List<_Mark> marks = const []]) {
    final normal = _normal(vertices, indices);
    facets.add((
      corners: _dot(normal, vertices[indices.first]) > 0
          ? indices
          : indices.reversed.toList(),
      normal: _dot(normal, vertices[indices.first]) > 0
          ? normal
          : _scale(normal, -1),
      marks: marks,
    ));
  }

  for (final (faceIndex, face) in mesh.faces.indexed) {
    final center = _average(face.map((index) => mesh.vertices[index]));
    final normal = _normal(mesh.vertices, face);
    final inset = <int>[];
    for (final index in face) {
      inset.add(vertices.length);
      corners[index].add(vertices.length);
      vertices.add(
        _add(
          mesh.vertices[index],
          _scale(_difference(center, mesh.vertices[index]), .105),
        ),
      );
    }
    final marks = <_Mark>[];
    if (sides == 4) {
      for (final corner in face) {
        final towardCenter = _difference(center, mesh.vertices[corner]);
        final down = _unit(towardCenter);
        marks.add((
          value: corner + 1,
          center: _add(mesh.vertices[corner], _scale(towardCenter, .59)),
          right: _cross(down, normal),
          down: down,
          size: .31,
        ));
      }
    } else if (sides != 2 || faceIndex < 2) {
      final edge = _difference(mesh.vertices[face[1]], mesh.vertices[face[0]]);
      final margin = [
        for (var i = 0; i < face.length; i++)
          _length(
                _cross(
                  _difference(center, mesh.vertices[face[i]]),
                  _difference(
                    mesh.vertices[face[(i + 1) % face.length]],
                    mesh.vertices[face[i]],
                  ),
                ),
              ) /
              _length(
                _difference(
                  mesh.vertices[face[(i + 1) % face.length]],
                  mesh.vertices[face[i]],
                ),
              ),
      ].reduce(math.min);
      final right = _unit(edge);
      marks.add((
        value: sides == 2
            ? faceIndex + 1
            : sides == 3
            ? (values[faceIndex] - 1) % 3 + 1
            : values[faceIndex],
        center: center,
        right: right,
        down: _cross(normal, right),
        size: (sides == 6 ? 1.38 : 1.12) * margin,
      ));
    }
    addFacet(inset, marks);
    for (var i = 0; i < face.length; i++) {
      final next = (i + 1) % face.length;
      final neighboring = edges[(face[next], face[i])];
      if (neighboring == null) {
        edges[(face[i], face[next])] = (inset[i], inset[next]);
      } else {
        addFacet([inset[i], inset[next], neighboring.$1, neighboring.$2]);
      }
    }
  }
  for (final (index, point) in mesh.vertices.indexed) {
    addFacet(_around(corners[index], vertices, _unit(point)));
  }
  return (vertices: vertices, facets: facets);
}

final _shapes = <int, _DiceShape>{};
_DiceShape _diceShape(int sides) => _shapes.putIfAbsent(sides, () {
  final mesh = switch (sides) {
    2 => _coin(),
    3 || 6 => _cube,
    4 => _tetrahedron,
    8 => _octahedron,
    10 => _dual(_pentagonalAntiprism()),
    12 => _dual(_icosahedron),
    _ => _icosahedron,
  };
  return _beveled(mesh, sides);
});

class _PreparedDie {
  _PreparedDie(int sides, int actual, this.tint, {this.percentTens = false})
    : pips = sides == 6,
      d10 = sides == 10 {
    final shape = _diceShape(sides);
    final targetValue = actual <= shape.facets.length && sides <= 20
        ? actual
        : 20;
    final target = shape.facets.firstWhere(
      (face) => face.marks.any((mark) => mark.value == targetValue),
    );
    final top = target.marks.firstWhere((mark) => mark.value == targetValue);
    _Vertex orient(_Vertex p) =>
        _vertex(_dot(p, top.right), _dot(p, top.down), _dot(p, target.normal));
    vertices = [for (final point in shape.vertices) orient(point)];
    facets = [
      for (final face in shape.facets)
        (
          corners: face.corners,
          normal: orient(face.normal),
          marks: [
            for (final mark in face.marks)
              (
                value: mark.value == targetValue ? actual : mark.value,
                center: orient(mark.center),
                right: orient(mark.right),
                down: orient(mark.down),
                size: mark.size,
              ),
          ],
        ),
    ];
  }

  final Color tint;
  final bool pips, percentTens, d10;
  late final List<_Vertex> vertices;
  late final List<_Facet> facets;
}
