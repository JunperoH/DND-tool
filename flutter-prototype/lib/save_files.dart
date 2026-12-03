import 'dart:convert';
import 'dart:io';

import 'package:flutter/services.dart';

import 'android_platform.dart';
import 'character.dart';
import 'desktop_language.dart';
import 'portrait_file.dart';

class SaveFiles {
  const SaveFiles();
  static const _dialog = BasicMessageChannel<String>(
    'dnd.prototype.files',
    StringCodec(),
  );

  Future<Character?> open() async {
    if (Platform.isAndroid) {
      final bytes = await androidPlatform.invokeMethod<Uint8List>('open');
      return bytes == null ? null : Character.parse(utf8.decode(bytes));
    }
    final path = await _pick('open');
    if (path == null) return null;
    return Character.parse(await File(path).readAsString());
  }

  Future<String?> export(Character character) async {
    final name = _exportName(character.name);
    if (Platform.isAndroid) {
      return _saveAndroid(
        '$name.dnd5e.json',
        character.exportJson(DateTime.now()),
      );
    }
    final path = await _pick('save\n$name.dnd5e.json');
    if (path == null) return null;
    await write(character, path);
    return path;
  }

  static Future<void> write(Character character, String path) => File(
    path,
  ).writeAsString(character.exportJson(DateTime.now()), flush: true);

  Future<Json?> openDocument({
    DesktopLanguage language = DesktopLanguage.chinese,
  }) async {
    if (Platform.isAndroid) {
      final bytes = await androidPlatform.invokeMethod<Uint8List>('open');
      return bytes == null ? null : jsonMap(utf8.decode(bytes));
    }
    final path = await _pick('open', language: language);
    if (path == null) return null;
    return jsonMap(await File(path).readAsString());
  }

  Future<String?> openPortrait({
    DesktopLanguage language = DesktopLanguage.chinese,
  }) async {
    if (Platform.isAndroid) {
      final bytes = await androidPlatform.invokeMethod<Uint8List>('portrait');
      return bytes == null
          ? null
          : readPortraitBytes(bytes, language: language);
    }
    final path = await _pick('portrait', language: language);
    if (path == null) return null;
    return readPortrait(path, language: language);
  }

  Future<String?> exportDocument(
    Json document,
    String name, {
    DesktopLanguage language = DesktopLanguage.chinese,
  }) async {
    final safe = _exportName(name);
    final contents = jsonEncode(document);
    if (Platform.isAndroid) return _saveAndroid('$safe.dnd5e.json', contents);
    final path = await _pick('save\n$safe.dnd5e.json', language: language);
    if (path == null) return null;
    await File(path).writeAsString(contents, flush: true);
    return path;
  }

  // Leave room for the suffix on Windows even when the name uses surrogate pairs.
  static String _exportName(String name) => String.fromCharCodes(
    name
        .replaceAll(RegExp(r'[\\/:*?"<>|\x00-\x1f]'), '_')
        .trim()
        .runes
        .take(100),
  );

  static Future<String?> _saveAndroid(String name, String contents) =>
      androidPlatform.invokeMethod<String>('save', {
        'name': name,
        'contents': Uint8List.fromList(utf8.encode(contents)),
      });

  static Future<String?> _pick(
    String command, {
    DesktopLanguage language = DesktopLanguage.chinese,
  }) async {
    final result = await _dialog.send(
      language.isEnglish ? 'en\n$command' : command,
    );
    if (result == null || result.isEmpty) return null;
    if (result.startsWith(':dialog-error:')) {
      final code = result.split(':').last;
      throw FileSystemException(
        language.text(
          'Windows 文件对话框错误 $code',
          'Windows file dialog error $code',
        ),
      );
    }
    return result;
  }
}
