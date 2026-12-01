package com.junperoh.dnd5e;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.util.Log;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ConsoleMessage;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.widget.FrameLayout;
import java.util.Arrays;
import io.flutter.plugin.common.BasicMessageChannel;
import io.flutter.plugin.common.BinaryMessenger;
import io.flutter.plugin.common.StringCodec;

final class DiceSurface {
    private static final String PAGE = "file:///android_asset/dnd-dice/index.html";
    private final Activity activity;
    private final BasicMessageChannel<String> channel;
    private WebView view;
    private boolean ready;
    private boolean unavailable;
    private int generation;

    DiceSurface(Activity activity, BinaryMessenger messenger) {
        this.activity = activity;
        channel = new BasicMessageChannel<>(messenger, "dnd.prototype.dice", StringCodec.INSTANCE);
        channel.setMessageHandler((message, reply) -> reply.reply(handle(message)));
    }

    private String handle(String message) {
        if (message == null) return null;
        if ("warm".equals(message)) {
            if (view == null && !unavailable) create();
            return unavailable ? null : "ok";
        }
        if ("hide".equals(message)) {
            generation++;
            if (ready) view.evaluateJavascript("window.dndHide()", null);
            return "ok";
        }
        if (!ready || !message.startsWith("roll\n")) return null;
        String[] parts = message.split("\n", 3);
        if (parts.length != 3) return null;
        String[] bounds = parts[1].split(",");
        if (bounds.length != 4) return null;
        try {
            int[] placement = new int[bounds.length];
            for (int index = 0; index < bounds.length; index++) {
                placement[index] = Integer.parseInt(bounds[index]);
            }
            WebView surface = view;
            int roll = ++generation;
            surface.postOnAnimation(() -> {
                if (surface == view && ready && roll == generation) {
                    surface.evaluateJavascript(
                        "window.dndRoll({...(" + parts[2] + "),bounds:" + Arrays.toString(placement) + "})", null);
                }
            });
            return "ok";
        } catch (NumberFormatException error) {
            return null;
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void create() {
        try {
            view = new WebView(activity) {
                @Override public boolean dispatchTouchEvent(MotionEvent event) { return false; }
                @Override public boolean dispatchGenericMotionEvent(MotionEvent event) { return false; }
            };
            view.setFocusable(false);
            view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
            view.setBackgroundColor(Color.TRANSPARENT);
            view.getSettings().setJavaScriptEnabled(true);
            view.getSettings().setBlockNetworkLoads(true);
            view.getSettings().setAllowFileAccess(false);
            view.getSettings().setAllowContentAccess(false);
            view.setWebChromeClient(new WebChromeClient() {
                @Override public boolean onConsoleMessage(ConsoleMessage message) {
                    if (message.message().startsWith("Dice Box")) Log.w("DndDice", message.message());
                    return true;
                }
            });
            view.addJavascriptInterface(new Object() {
                @JavascriptInterface public void post(String event) {
                    activity.runOnUiThread(() -> {
                        if (view == null || !event.matches("ready|unavailable|(done|error):[0-9]+")) return;
                        Log.d("DndDice", event);
                        if ("ready".equals(event)) ready = true;
                        if ("unavailable".equals(event)) unavailable = true;
                        channel.send(event);
                    });
                }
            }, "DndDice");
            view.setWebViewClient(new WebViewClient() {
                @Override public boolean shouldOverrideUrlLoading(WebView source, WebResourceRequest request) {
                    return !PAGE.equals(request.getUrl().toString());
                }

                @Override public boolean onRenderProcessGone(WebView source, RenderProcessGoneDetail detail) {
                    unavailable = true;
                    closeView();
                    channel.send("unavailable");
                    return true;
                }
            });
            // Keep a stable browser viewport and resize only the scene in CSS.
            activity.addContentView(view, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            view.loadUrl(PAGE);
        } catch (RuntimeException error) {
            unavailable = true;
            closeView();
        }
    }

    private void closeView() {
        ready = false;
        if (view == null) return;
        if (view.getParent() instanceof ViewGroup) ((ViewGroup) view.getParent()).removeView(view);
        view.destroy();
        view = null;
    }

    void close() {
        channel.setMessageHandler(null);
        closeView();
    }
}
