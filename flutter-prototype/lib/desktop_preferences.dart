import 'dart:io';

import 'package:flutter/material.dart';

import 'desktop_language.dart';

class DesktopPreferences {
  DesktopPreferences(this.dataDirectory);

  final String dataDirectory;
  Future<void> _writes = Future.value();

  File _file(String name) =>
      File('$dataDirectory${Platform.pathSeparator}$name');

  ThemeMode loadTheme() =>
      _read('theme-mode.txt') == 'light' ? ThemeMode.light : ThemeMode.dark;

  DesktopLanguage loadLanguage() => _read('language.txt') == 'en'
      ? DesktopLanguage.english
      : DesktopLanguage.chinese;

  bool loadDiceAnimation() => _read('dice-animation.txt') != 'off';

  int? loadRecentCharacter() =>
      int.tryParse(_read('recent-character.txt') ?? '');

  Future<void> saveTheme(ThemeMode mode) => _write('theme-mode.txt', mode.name);

  Future<void> saveLanguage(DesktopLanguage language) =>
      _write('language.txt', language.locale.languageCode);

  Future<void> saveDiceAnimation(bool enabled) =>
      _write('dice-animation.txt', enabled ? 'on' : 'off');

  Future<void> saveRecentCharacter(int id) =>
      _write('recent-character.txt', '$id');

  String? _read(String name) {
    try {
      return _file(name).readAsStringSync().trim();
    } on FileSystemException {
      return null;
    }
  }

  Future<void> _write(String name, String value) {
    final file = _file(name);
    _writes = _writes.then((_) async {
      try {
        await file.parent.create(recursive: true);
        await file.writeAsString(value, flush: true);
      } on FileSystemException {
        // In-session preferences also work when the data directory is read-only.
      }
    });
    return _writes;
  }
}
