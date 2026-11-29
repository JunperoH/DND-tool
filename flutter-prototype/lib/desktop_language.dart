import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

enum DesktopLanguage {
  chinese(Locale('zh')),
  english(Locale('en'));

  const DesktopLanguage(this.locale);

  final Locale locale;

  bool get isEnglish => this == english;
  String text(String zh, String en) => isEnglish ? en : zh;

  static const delegate = _DesktopLanguageDelegate();
  static const supportedLocales = [Locale('zh'), Locale('en')];
}

class _DesktopLanguageDelegate extends LocalizationsDelegate<DesktopLanguage> {
  const _DesktopLanguageDelegate();

  @override
  bool isSupported(Locale locale) => DesktopLanguage.supportedLocales.any(
    (value) => value.languageCode == locale.languageCode,
  );

  @override
  Future<DesktopLanguage> load(Locale locale) => SynchronousFuture(
    locale.languageCode == 'en'
        ? DesktopLanguage.english
        : DesktopLanguage.chinese,
  );

  @override
  bool shouldReload(_DesktopLanguageDelegate old) => false;
}

extension DesktopCopy on BuildContext {
  DesktopLanguage get language =>
      Localizations.of<DesktopLanguage>(this, DesktopLanguage) ??
      DesktopLanguage.chinese;

  String l(String zh, String en) => language.text(zh, en);
}
