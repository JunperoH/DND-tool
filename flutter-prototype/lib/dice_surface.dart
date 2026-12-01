import 'dart:async';
import 'dart:convert';
import 'dart:ui';

import 'package:flutter/services.dart';

import 'rules_client.dart';

/// The bounded, non-interactive WebView used by the native runners.
class DiceSurface {
  static const _channel = BasicMessageChannel<String>(
    'dnd.prototype.dice',
    StringCodec(),
  );

  int _serial = 0;
  Completer<bool>? _available;
  Completer<bool>? _completion;

  void warm() {
    if (_available != null) return;
    final available = _available = Completer<bool>();
    _channel.setMessageHandler((event) async {
      if (event == 'ready' && !available.isCompleted) available.complete(true);
      if (event == 'unavailable') {
        if (!available.isCompleted) available.complete(false);
        _finish(false);
      }
      if (event == 'done:$_serial') _finish(true);
      if (event == 'error:$_serial') _finish(false);
      return '';
    });
    unawaited(() async {
      try {
        if (await _channel.send('warm') == 'ok') return;
      } catch (_) {
        // Launch on a machine without an embedded browser.
      }
      if (!available.isCompleted) available.complete(false);
    }());
  }

  Future<bool> play(Rect bounds, double scale, DiceBatch batch) async {
    hide();
    final id = _serial;
    warm();
    try {
      if (!await _available!.future.timeout(
            const Duration(milliseconds: 850),
            onTimeout: () => false,
          ) ||
          id != _serial) {
        return false;
      }
      final placement = [
        bounds.left,
        bounds.top,
        bounds.width,
        bounds.height,
      ].map((length) => (length * scale).round()).join(',');
      final roll = jsonEncode({
        'id': id,
        'dice': [
          for (final die in batch.dice)
            {'sides': die.sides, 'value': die.value},
        ],
        'effect': switch (batch.highlight?.negative) {
          true => 'negative',
          false => 'positive',
          null => '',
        },
      });
      final done = _completion = Completer<bool>();
      if (await _channel.send('roll\n$placement\n$roll') != 'ok') return false;
      return await done.future.timeout(
        const Duration(seconds: 5),
        onTimeout: () => false,
      );
    } on Exception {
      return false;
    }
  }

  void _finish(bool success) {
    final done = _completion;
    _completion = null;
    done?.complete(success);
  }

  void hide() {
    _serial++;
    _finish(false);
    if (_available != null) unawaited(_hideView());
  }

  Future<void> _hideView() async {
    try {
      await _channel.send('hide');
    } on Exception {
      // A fallback result can be displayed even if the web view is gone.
    }
  }
}
