import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'android_platform.dart';
import 'character.dart';

class RulesError implements Exception {
  RulesError(this.status, this.message);
  final int status;
  final String message;
  @override
  String toString() => message;
}

class RulesClient {
  RulesClient._(this._worker, this.dataDirectory) {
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
  final String dataDirectory;
  final _ready = Completer<void>();
  final _waiting = <int, Completer<dynamic>>{};
  int _serial = 0;
  String _diagnostic = '';
  String? _closed;

  static String get defaultDataDirectory =>
      Platform.environment['DND_FLUTTER_DATA_DIR'] ??
      '${File(Platform.resolvedExecutable).parent.path}${Platform.pathSeparator}Data-Flutter';

  static Future<RulesClient> start({String? dataDirectory}) async {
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
    final client = RulesClient._(worker, data);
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
  ]) => action(character, {
    'type': 'resolveClassAction',
    'expectedRevision': character['revision'],
    'requestId': requestId(),
    'selection': {'ability': ability, ...selection},
  });

  Future<void> close() async {
    await _worker.stdin.close();
  }
}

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
