import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'android_platform.dart';
import 'character.dart';

typedef RolledDie = ({int sides, int value});

typedef RollHighlight = ({
  int face,
  String kind,
  String name,
  String nameEn,
  bool negative,
});

class DiceBatch {
  const DiceBatch(this.dice, {this.highlight, this.animate = true});

  final List<RolledDie> dice;
  final RollHighlight? highlight;
  final bool animate;
}

class RulesError implements Exception {
  RulesError(this.status, this.message);
  final int status;
  final String message;
  @override
  String toString() => message;
}

class RulesClient {
  RulesClient._(this._worker, this.dataDirectory, this._onDice) {
    _worker.stdout
        .transform(utf8.decoder)
        .transform(const LineSplitter())
        .listen(_receive, onError: (Object error) => _failed(error.toString()));
    _worker.stderr.transform(utf8.decoder).listen((text) {
      _diagnostic = (_diagnostic + text);
      if (_diagnostic.length > 1024)
        _diagnostic = _diagnostic.substring(_diagnostic.length - 1024);
    });
    _worker.exitCode.then((code) => _failed('规则引擎已退出（$code）\n$_diagnostic'));
  }
  final Process _worker;
  final void Function(DiceBatch)? _onDice;
  final String dataDirectory;
  final _ready = Completer<void>();
  final _waiting = <int, Completer<dynamic>>{};
  int _serial = 0;
  String _diagnostic = '';
  String? _closed;
  Future<void>? _closing;

  static String get defaultDataDirectory =>
      Platform.environment['DND_FLUTTER_DATA_DIR'] ??
      '${File(Platform.resolvedExecutable).parent.path}${Platform.pathSeparator}Data-Flutter';

  static Future<RulesClient> start({
    String? dataDirectory,
    void Function(DiceBatch)? onDice,
  }) async {
    final launchedFrom = File(Platform.resolvedExecutable).parent.path;
    final String runtime;
    final String executable;
    String? temporary;
    if (Platform.isAndroid) {
      final paths = await androidPlatform.invokeMapMethod<String, String>(
        'rules',
      );
      runtime = paths!['runtime']!;
      executable = paths['executable']!;
      temporary = paths['temporary'];
    } else {
      runtime =
          Platform.environment['DND_FLUTTER_RULES_DIR'] ??
          '$launchedFrom${Platform.pathSeparator}rules';
      executable = '$runtime/node.exe';
    }
    final data = dataDirectory ?? defaultDataDirectory;
    await Directory(data).create(recursive: true);
    final exe = File(executable);
    if (!await exe.exists()) throw RulesError(500, '规则引擎文件缺失，请重新解压或运行便携 EXE。');
    final worker = await Process.start(
      exe.absolute.path,
      ['app/server/desktop.cjs'],
      workingDirectory: runtime,
      environment: {
        if (temporary != null) 'TMPDIR': temporary,
        'CHARACTERS_DB_PATH': File('$data/characters.db').absolute.path,
        'DND5E_DB_PATH': File('$runtime/dnd5e.db').absolute.path,
        'NODE_OPTIONS': '',
        'NODE_PATH': '',
      },
    );
    final client = RulesClient._(worker, data, onDice);
    try {
      await client._ready.future.timeout(const Duration(seconds: 20));
      return client;
    } catch (_) {
      worker.kill();
      rethrow;
    }
  }

  void _receive(String line) {
    final message = jsonMap(line);
    if (message['ready'] == true) {
      if (!_ready.isCompleted) _ready.complete();
      return;
    }
    final call = _waiting.remove(message['id']);
    if (call == null) return;
    final status = message['status'] as int? ?? 500;
    final body = message['body'];
    if (status >= 200 && status < 300) {
      call.complete(body);
      if (_onDice != null) {
        final highlight = switch (message['rollHighlight']) {
          {
            'face': final int face,
            'kind': final String kind,
            'name': final String name,
            'nameEn': final String nameEn,
            'negative': final bool negative,
          }
              when face >= 1 && face <= 20 =>
            (
              face: face,
              kind: kind,
              name: name,
              nameEn: nameEn,
              negative: negative,
            ),
          _ => null,
        };
        final dice = <RolledDie>[];
        for (final entry in jsonList(message['dice'])) {
          if (entry case {
            'sides': final int sides,
            'value': final int value,
          } when sides > 1 && value >= 1 && value <= sides) {
            dice.add((sides: sides, value: value));
          }
        }
        if (dice.isNotEmpty || highlight != null) {
          _onDice(
            DiceBatch(dice, highlight: highlight, animate: dice.isNotEmpty),
          );
        }
      }
    } else {
      final details = body is Json ? body['details'] : null;
      final error = body is Json ? body['error'] : body;
      call.completeError(
        RulesError(
          status,
          '${error ?? '规则引擎请求失败'}${details == null ? '' : '\n$details'}',
        ),
      );
    }
  }

  void _failed(String message) {
    _closed = message;
    final error = RulesError(500, message);
    if (!_ready.isCompleted) _ready.completeError(error);
    for (final item in _waiting.values) {
      item.completeError(error);
    }
    _waiting.clear();
  }

  Future<dynamic> call(
    String path, {
    String method = 'GET',
    Object? body,
    int? revision,
    int? buildRevision,
  }) {
    if (_closed case final message?)
      return Future.error(RulesError(500, message));
    if (_closing != null) {
      return Future.error(RulesError(500, '规则引擎正在退出'));
    }
    final id = ++_serial;
    final pending = _waiting[id] = Completer<dynamic>();
    _worker.stdin.writeln(
      jsonEncode({
        'id': id,
        'method': method,
        'path': '/api$path',
        if (body != null) 'body': body,
        if (revision != null) 'revision': revision,
        if (buildRevision != null) 'buildRevision': buildRevision,
      }),
    );
    return pending.future;
  }

  Future<Json> action(Json character, Json action) async => jsonMap(
    await call(
      '/characters/${character['id']}/actions',
      method: 'POST',
      body: action,
    ),
  );

  Future<Json> command(
    Json character,
    String ability, [
    Json selection = const {},
  ]) => action(
    character,
    classActionBody(character, ability, selection, requestId: requestId()),
  );

  Future<void> close() => _closing ??= _close();

  Future<void> _close() async {
    try {
      await _worker.stdin.close();
    } finally {
      await _worker.exitCode;
    }
  }
}

Json classActionBody(
  Json character,
  String ability,
  Json selection, {
  required String requestId,
}) => {
  'type': 'resolveClassAction',
  'tabletopResults': true,
  'expectedRevision': character['revision'],
  'requestId': requestId,
  'selection': {'ability': ability, ...selection},
};

String requestId() {
  final random = Random.secure();
  final bytes = List.generate(16, (_) => random.nextInt(256));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  final hex = bytes
      .map((byte) => byte.toRadixString(16).padLeft(2, '0'))
      .join();
  return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
}
