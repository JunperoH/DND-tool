import 'dart:io';
import 'dart:ui' show AppExitResponse;

import 'package:flutter/material.dart';

import 'android_platform.dart';
import 'native_app.dart';
import 'rules_client.dart';
import 'native_smoke.dart';
import 'desktop_preferences.dart';
import 'dice_surface.dart';

Future<void> main(List<String> args) async {
  WidgetsFlutterBinding.ensureInitialized();
  if (args.length == 2 && args.first == '--smoke-export') {
    try {
      await smokeNativeRules(args.last);
      exit(0);
    } catch (error, stack) {
      stderr.writeln('$error\n$stack');
      exit(1);
    }
  }
  String? dataDirectory;
  final dice = ValueNotifier<DiceBatch>(const DiceBatch([]));
  late final Future<RulesClient> engine;
  try {
    dataDirectory = Platform.isAndroid
        ? await androidPlatform.invokeMethod<String>('dataDirectory')
        : RulesClient.defaultDataDirectory;
    if (dataDirectory == null)
      throw StateError('Android data directory unavailable');
    engine = RulesClient.start(
      dataDirectory: dataDirectory,
      onDice: (roll) => dice.value = roll,
    );
  } catch (error, stack) {
    engine = Future.error(error, stack);
  }
  if (Platform.isWindows) {
    Future<AppExitResponse>? exitRequest;
    AppLifecycleListener(
      onExitRequested: () => exitRequest ??= _closeWindowsRules(engine),
    );
  }
  runApp(
    NativeV4App(
      engine: engine,
      dice: dice,
      diceSurface: Platform.isWindows || Platform.isAndroid
          ? DiceSurface()
          : null,
      mobile: Platform.isAndroid,
      preferences: dataDirectory == null
          ? null
          : DesktopPreferences(dataDirectory),
    ),
  );
}

Future<AppExitResponse> _closeWindowsRules(Future<RulesClient> engine) async {
  try {
    await engine
        .then((client) => client.close())
        .timeout(const Duration(seconds: 5));
  } catch (error) {
    stderr.writeln('Rules engine shutdown did not finish: $error');
  }
  return AppExitResponse.exit;
}
