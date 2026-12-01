import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'desktop_language.dart';

const _fileLimit = 5 * 1024 * 1024;
const _portraitSize = 512;

Future<String> readPortrait(
  String path, {
  DesktopLanguage language = DesktopLanguage.chinese,
}) async {
  final file = await File(path).open();
  late Uint8List bytes;
  try {
    bytes = await file.read(_fileLimit + 1);
  } finally {
    await file.close();
  }
  return readPortraitBytes(bytes, language: language);
}

Future<String> readPortraitBytes(
  Uint8List bytes, {
  DesktopLanguage language = DesktopLanguage.chinese,
}) async {
  if (bytes.length > _fileLimit)
    throw FormatException(
      language.text(
        '头像图片须小于或等于 5 MB。',
        'The portrait must be 5 MB or smaller.',
      ),
    );
  if (!_supported(bytes)) {
    throw FormatException(
      language.text(
        '请选择 PNG、JPEG 或 WebP 图片。',
        'Choose a PNG, JPEG, or WebP image.',
      ),
    );
  }
  try {
    return await _cropPortrait(bytes);
  } on Exception {
    throw FormatException(
      language.text('无法读取这张头像图片。', 'Unable to read the portrait image.'),
    );
  }
}

bool _supported(Uint8List bytes) {
  bool at(List<int> signature, [int start = 0]) {
    if (bytes.length < start + signature.length) return false;
    for (var index = 0; index < signature.length; index++) {
      if (bytes[start + index] != signature[index]) return false;
    }
    return true;
  }

  return at(const [137, 80, 78, 71, 13, 10, 26, 10]) ||
      at(const [255, 216, 255]) ||
      (at(const [82, 73, 70, 70]) && at(const [87, 69, 66, 80], 8));
}

Future<String> _cropPortrait(Uint8List bytes) async {
  final buffer = await ui.ImmutableBuffer.fromUint8List(bytes);
  ui.ImageDescriptor? descriptor;
  ui.Codec? codec;
  ui.Image? original, result;
  ui.Picture? picture;
  try {
    final source = descriptor = await ui.ImageDescriptor.encoded(buffer);
    // Bound decoding work while retaining enough detail for the central square.
    final shorter = min(source.width, source.height);
    final longer = max(source.width, source.height);
    final scale = min(1.0, min(_portraitSize / shorter, 4096 / longer));
    codec = await source.instantiateCodec(
      targetWidth: max(1, (source.width * scale).round()),
      targetHeight: max(1, (source.height * scale).round()),
    );
    original = (await codec.getNextFrame()).image;
    final recorder = ui.PictureRecorder();
    final edge = min(original.width, original.height).toDouble();
    ui.Canvas(recorder).drawImageRect(
      original,
      ui.Rect.fromLTWH(
        (original.width - edge) / 2,
        (original.height - edge) / 2,
        edge,
        edge,
      ),
      ui.Rect.fromLTWH(
        0,
        0,
        _portraitSize.toDouble(),
        _portraitSize.toDouble(),
      ),
      ui.Paint()..filterQuality = ui.FilterQuality.medium,
    );
    picture = recorder.endRecording();
    result = await picture.toImage(_portraitSize, _portraitSize);
    final png = await result.toByteData(format: ui.ImageByteFormat.png);
    if (png == null) throw const FormatException('头像图片编码失败。');
    return 'data:image/png;base64,${base64Encode(png.buffer.asUint8List(png.offsetInBytes, png.lengthInBytes))}';
  } finally {
    result?.dispose();
    picture?.dispose();
    original?.dispose();
    codec?.dispose();
    descriptor?.dispose();
    buffer.dispose();
  }
}
