import 'dart:io';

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
  runApp(
    NativeV4App(
      engine: engine,
      dice: dice,
      diceSurface: Platform.isWindows || Platform.isAndroid
          ? DiceSurface()
          : null,
      mobile: Platform.isAndroid,
      windowsClose: Platform.isWindows,
      preferences: dataDirectory == null
          ? null
          : DesktopPreferences(dataDirectory),
    ),
  );
}
