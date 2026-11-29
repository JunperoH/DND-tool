import 'dart:io';

import 'package:flutter/material.dart';

import 'native_app.dart';
import 'rules_client.dart';
import 'native_smoke.dart';
import 'desktop_preferences.dart';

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
  runApp(
    NativeV4App(
      engine: RulesClient.start(),
      preferences: DesktopPreferences(RulesClient.defaultDataDirectory),
    ),
  );
}
