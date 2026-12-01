package com.junperoh.dnd5e;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.provider.OpenableColumns;

import androidx.annotation.NonNull;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import io.flutter.embedding.android.FlutterActivity;
import io.flutter.embedding.engine.FlutterEngine;
import io.flutter.plugin.common.MethodChannel;

public final class MainActivity extends FlutterActivity {
    private static final String CHANNEL = "dnd.prototype.android";
    private static final int FILE_REQUEST = 52;
    private static final Object RULES_LOCK = new Object();
    private final ExecutorService storage = Executors.newSingleThreadExecutor();
    private MethodChannel.Result fileResult;
    private byte[] writing;
    private int readLimit;
    private DiceSurface diceSurface;

    @Override
    public void configureFlutterEngine(@NonNull FlutterEngine engine) {
        super.configureFlutterEngine(engine);
        diceSurface = new DiceSurface(this, engine.getDartExecutor().getBinaryMessenger());
        new MethodChannel(engine.getDartExecutor().getBinaryMessenger(), CHANNEL)
            .setMethodCallHandler((call, result) -> {
                switch (call.method) {
                    case "dataDirectory":
                        result.success(new File(getFilesDir(), "Data-Flutter").getPath());
                        break;
                    case "rules":
                        runStorage(result, this::prepareRules);
                        break;
                    case "open":
                        openFile(false, result);
                        break;
                    case "portrait":
                        openFile(true, result);
                        break;
                    case "save":
                        String title = call.argument("name");
                        byte[] contents = call.argument("contents");
                        if (title == null || contents == null) {
                            result.error("arguments", null, null);
                            break;
                        }
                        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE)
                            .setType("application/json")
                            .putExtra(Intent.EXTRA_TITLE, title);
                        pickFile(intent, contents, 0, result);
                        break;
                    default:
                        result.notImplemented();
                }
            });
    }

    private Map<String, String> prepareRules() throws IOException {
        synchronized (RULES_LOCK) {
            String version;
            try (InputStream input = getAssets().open("dnd-rules.version")) {
                version = new String(read(input, 64), StandardCharsets.US_ASCII).trim();
            }
            if (!version.matches("[a-f0-9]{64}")) {
                throw new IOException("Invalid rules package stamp");
            }
            File directory = new File(getCodeCacheDir(), version);
            File ready = new File(directory, ".ready");
            if (!ready.exists()) {
                ensureDirectory(directory);
                try (ZipInputStream zip = new ZipInputStream(getAssets().open("dnd-rules.zip"))) {
                    for (ZipEntry entry; (entry = zip.getNextEntry()) != null; ) {
                        File file = new File(directory, entry.getName()).getCanonicalFile();
                        if (!file.getPath().startsWith(directory.getCanonicalPath() + File.separator)) {
                            throw new IOException("Invalid rules package path");
                        }
                        if (entry.isDirectory()) {
                            ensureDirectory(file);
                        } else {
                            ensureDirectory(file.getParentFile());
                            try (OutputStream output = new FileOutputStream(file)) {
                                copy(zip, output, Integer.MAX_VALUE);
                            }
                        }
                        zip.closeEntry();
                    }
                }
                if (!ready.createNewFile()) throw new IOException("Cannot mark rules package ready");
            }
            Map<String, String> paths = new HashMap<>();
            paths.put("runtime", directory.getPath());
            paths.put("executable", new File(getApplicationInfo().nativeLibraryDir, "libdnd_rules.so").getPath());
            paths.put("temporary", getCacheDir().getPath());
            return paths;
        }
    }

    private static void ensureDirectory(File directory) throws IOException {
        if (!directory.isDirectory() && !directory.mkdirs()) {
            throw new IOException("Cannot create " + directory);
        }
    }

    private void openFile(boolean portrait, MethodChannel.Result result) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(portrait ? "image/*" : "*/*");
        if (!portrait) {
            intent.putExtra(Intent.EXTRA_MIME_TYPES,
                new String[] {"application/json", "text/plain", "application/octet-stream"});
        }
        int limit = portrait ? 5 * 1024 * 1024 + 1 : 32 * 1024 * 1024;
        pickFile(intent, null, limit, result);
    }

    private void pickFile(Intent intent, byte[] contents, int limit, MethodChannel.Result result) {
        if (fileResult != null) {
            result.error("picker_busy", null, null);
            return;
        }
        fileResult = result;
        writing = contents;
        readLimit = limit;
        try {
            startActivityForResult(intent, FILE_REQUEST);
        } catch (RuntimeException error) {
            fileResult = null;
            writing = null;
            result.error("picker", error.getMessage(), null);
        }
    }

    @Override
    protected void onActivityResult(int request, int status, Intent data) {
        super.onActivityResult(request, status, data);
        if (request != FILE_REQUEST || fileResult == null) return;
        MethodChannel.Result result = fileResult;
        byte[] contents = writing;
        int limit = readLimit;
        fileResult = null;
        writing = null;
        Uri uri = data == null ? null : data.getData();
        if (status != Activity.RESULT_OK || uri == null) {
            result.success(null);
            return;
        }
        runStorage(result, () -> {
            if (contents == null) {
                try (InputStream input = getContentResolver().openInputStream(uri)) {
                    if (input == null) throw new IOException("Cannot open document");
                    return read(input, limit);
                }
            }
            try (OutputStream output = getContentResolver().openOutputStream(uri, "wt")) {
                if (output == null) throw new IOException("Cannot save document");
                output.write(contents);
            }
            try (var cursor = getContentResolver().query(uri,
                    new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) return cursor.getString(0);
            } catch (RuntimeException ignored) {
                // A provider can persist a document without exposing its display name.
            }
            return uri.toString();
        });
    }

    private static byte[] read(InputStream input, int limit) throws IOException {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        copy(input, output, limit);
        return output.toByteArray();
    }

    private static void copy(InputStream input, OutputStream output, int limit) throws IOException {
        byte[] buffer = new byte[16384];
        int remaining = limit;
        for (int count; (count = input.read(buffer)) != -1; ) {
            if (count > remaining) throw new IOException("File is too large");
            output.write(buffer, 0, count);
            remaining -= count;
        }
    }

    private interface StorageCall {
        Object run() throws IOException;
    }

    private void runStorage(MethodChannel.Result result, StorageCall call) {
        storage.execute(() -> {
            try {
                result.success(call.run());
            } catch (IOException | RuntimeException error) {
                result.error("storage", error.getMessage(), null);
            }
        });
    }

    @Override
    protected void onDestroy() {
        if (diceSurface != null) diceSurface.close();
        storage.shutdown();
        super.onDestroy();
    }
}
