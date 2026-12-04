package in.edt.tv;

import android.app.Activity;
import android.graphics.ImageFormat;
import android.graphics.Rect;
import android.graphics.YuvImage;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Base64;
import android.webkit.WebView;

import com.herohan.uvcapp.CameraException;
import com.herohan.uvcapp.CameraHelper;
import com.herohan.uvcapp.ICameraHelper;
import com.serenegiant.usb.IFrameCallback;
import com.serenegiant.usb.Size;
import com.serenegiant.usb.UVCCamera;
import com.serenegiant.utils.UVCUtils;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * USB trichoscope (any UVC camera) for the SUKI hair test.
 *
 * Many tablets (Xiaomi included) don't pass USB cameras to apps, so the web
 * page can't see the scope. This class talks to the scope over USB itself
 * (libuvc via UVCAndroid), streams small JPEG frames into the page for the
 * live view, and returns a sharp JPEG when the page captures a close-up.
 *
 * Page side: window.__edtScope(status) on changes, window.__edtScopeFrame(b64)
 * while streaming; EDTApp.scopeStatus/scopeStream/scopeCapture/scopeConnect.
 */
final class UsbScope {
    private final Activity activity;
    private final WebView web;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService encoder = Executors.newSingleThreadExecutor();
    private ICameraHelper helper;

    private volatile String state = "none"; // none | asking | open | denied | error
    private volatile String name = "";
    private volatile int width = 0;
    private volatile int height = 0;
    private volatile byte[] last;
    private volatile boolean streaming = false;
    private volatile boolean encoding = false;
    private long lastSent = 0;
    private volatile int frameCount = 0;
    private volatile int attempt = 0;          // 0 = best size, 1 = camera's own default + a preview surface
    private volatile List<Size> sizes;
    private final java.util.ArrayDeque<String> log = new java.util.ArrayDeque<>();
    private android.graphics.SurfaceTexture dummy;

    private synchronized void note(String m) {
        log.addLast((SystemClock.uptimeMillis() / 1000 % 10000) + "s " + m);
        while (log.size() > 14) log.removeFirst();
    }

    UsbScope(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    void start() {
        try {
            UVCUtils.init(activity.getApplication());
            helper = new CameraHelper();
            helper.setStateCallback(callback);
            // Scopes already plugged in when the app starts.
            main.postDelayed(this::connect, 1500);
        } catch (Throwable t) {
            state = "error";
        }
    }

    void release() {
        streaming = false;
        try { if (helper != null) helper.release(); } catch (Throwable ignored) { }
        helper = null;
        encoder.shutdownNow();
    }

    /** Looks for a plugged-in scope and asks for USB access if needed. */
    void connect() {
        if (helper == null || "open".equals(state) || "asking".equals(state)) return;
        try {
            List<UsbDevice> list = helper.getDeviceList();
            note("connect: " + (list == null ? "no list" : list.size() + " usb device(s)"));
            if (list == null) return;
            for (UsbDevice d : list) {
                if (isVideo(d)) { select(d); return; }
            }
        } catch (Throwable ignored) { }
    }

    private void select(UsbDevice d) {
        note("select " + label(d) + " vid=" + d.getVendorId() + " pid=" + d.getProductId());
        name = label(d);
        state = "asking";
        emit();
        try { helper.selectDevice(d); } catch (Throwable t) { state = "error"; emit(); }
    }

    private final ICameraHelper.StateCallback callback = new ICameraHelper.StateCallback() {
        @Override public void onAttach(UsbDevice d) { note("attach video=" + isVideo(d)); if (isVideo(d) && !"open".equals(state)) select(d); }
        @Override public void onDeviceOpen(UsbDevice d, boolean isFirstOpen) {
            note("device open (permission ok)");
            try { helper.openCamera(); } catch (Throwable t) { note("openCamera failed: " + t); state = "error"; emit(); }
        }
        @Override public void onCameraOpen(UsbDevice d) {
            try {
                sizes = helper.getSupportedSizeList();
                note("camera open, sizes: " + describe(sizes));
                frameCount = 0;
                // Frames are asked for before and after starting, as libraries differ.
                helper.setFrameCallback(frames, UVCCamera.PIXEL_FORMAT_NV21);
                if (attempt == 0) {
                    Size best = pickSize(sizes);
                    if (best != null) { helper.setPreviewSize(best); note("size " + best.width + "x" + best.height + " type " + best.type); }
                } else {
                    // Safe mode: camera's own default size, and a hidden preview surface.
                    if (dummy == null) { dummy = new android.graphics.SurfaceTexture(false); dummy.setDefaultBufferSize(640, 480); }
                    helper.addSurface(dummy, false);
                    note("safe mode: default size + preview surface");
                }
                helper.startPreview();
                helper.setFrameCallback(frames, UVCCamera.PIXEL_FORMAT_NV21);
                Size s = helper.getPreviewSize();
                if (s != null) { width = s.width; height = s.height; }
                state = "open";
                main.postDelayed(watchdog, 5000);
            } catch (Throwable t) {
                note("start failed: " + t);
                state = "error";
            }
            emit();
        }
        @Override public void onCameraClose(UsbDevice d) { last = null; if ("open".equals(state)) { state = "none"; emit(); } }
        @Override public void onDeviceClose(UsbDevice d) { }
        @Override public void onDetach(UsbDevice d) { last = null; state = "none"; emit(); }
        @Override public void onCancel(UsbDevice d) { note("usb permission refused"); state = "denied"; emit(); }
        @Override public void onError(UsbDevice d, CameraException e) { note("error: " + e); state = "error"; emit(); }
    };

    // No picture 5 s after starting: try once more in safe mode.
    private final Runnable watchdog = () -> {
        if (!"open".equals(state) || frameCount > 0 || helper == null) return;
        if (attempt == 0) {
            attempt = 1;
            note("no frames in 5 s — restarting in safe mode");
            try { helper.stopPreview(); } catch (Throwable ignored) { }
            try { helper.closeCamera(); } catch (Throwable ignored) { }
            main.postDelayed(() -> { try { helper.openCamera(); } catch (Throwable t) { note("reopen failed: " + t); } }, 800);
        } else {
            note("still no frames in safe mode");
            state = "noframes";
            emit();
        }
    };

    private static String describe(List<Size> list) {
        if (list == null) return "none";
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < list.size() && i < 8; i++) { Size z = list.get(i); b.append(z.width).append('x').append(z.height).append('/').append(z.type).append(' '); }
        return b.toString().trim();
    }

    String debug() {
        try {
            JSONObject o = new JSONObject(status());
            o.put("frames", frameCount);
            o.put("attempt", attempt);
            o.put("log", new org.json.JSONArray(new java.util.ArrayList<>(log)));
            return o.toString();
        } catch (Exception e) {
            return status();
        }
    }

    // The biggest picture up to ~1600 px wide, preferring MJPEG (smooth over USB 2).
    private static Size pickSize(List<Size> sizes) {
        if (sizes == null || sizes.isEmpty()) return null;
        Size best = null;
        for (int pass = 0; pass < 2 && best == null; pass++) {
            for (Size s : sizes) {
                if (s.width > 1600 || s.height > 1200) continue;
                if (pass == 0 && s.type != 7) continue; // 7 = MJPEG frames
                if (best == null || s.width * s.height > best.width * best.height) best = s;
            }
        }
        return best;
    }

    private final IFrameCallback frames = this::onFrame;

    private void onFrame(java.nio.ByteBuffer buf) {
        int n = buf.remaining();
        byte[] b = new byte[n];
        buf.get(b);
        last = b;
        if (frameCount++ == 0) note("first frame: " + n + " bytes, preview " + width + "x" + height);
        // Size from the frame itself, in case the reported size is out of date.
        if (n != width * height * 3 / 2 && sizes != null) {
            for (Size z : sizes) if (z.width * z.height * 3 / 2 == n) { width = z.width; height = z.height; break; }
        }
        if (!streaming || encoding) return;
        long now = SystemClock.uptimeMillis();
        if (now - lastSent < 140) return; // ~7 frames a second for the live view
        lastSent = now;
        encoding = true;
        encoder.execute(() -> {
            try {
                String jpg = jpeg(b, 45);
                if (jpg != null && streaming) {
                    main.post(() -> web.evaluateJavascript("window.__edtScopeFrame&&window.__edtScopeFrame('" + jpg + "')", null));
                }
            } finally {
                encoding = false;
            }
        });
    }

    private String jpeg(byte[] nv21, int quality) {
        int w = width, h = height;
        if (nv21 == null || w <= 0 || h <= 0 || nv21.length < w * h * 3 / 2) return null;
        try {
            YuvImage img = new YuvImage(nv21, ImageFormat.NV21, w, h, null);
            ByteArrayOutputStream out = new ByteArrayOutputStream(w * h / 4);
            img.compressToJpeg(new Rect(0, 0, w, h), quality, out);
            return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (Throwable t) {
            return null;
        }
    }

    // ---------- for the page ----------
    String status() {
        try {
            JSONObject o = new JSONObject();
            o.put("state", state);
            o.put("name", name);
            o.put("width", width);
            o.put("height", height);
            return o.toString();
        } catch (Exception e) {
            return "{\"state\":\"error\"}";
        }
    }

    void stream(boolean on) { streaming = on; if (on) note("page asked for live view, frames so far " + frameCount); }

    /** A sharp JPEG of the newest frame (base64), or "" if there is none. */
    String capture() {
        String s = jpeg(last, 92);
        return s == null ? "" : s;
    }

    private void emit() {
        String json = status();
        main.post(() -> web.evaluateJavascript("window.__edtScope&&window.__edtScope(" + json + ")", null));
    }

    private static boolean isVideo(UsbDevice d) {
        if (d == null) return false;
        if (d.getDeviceClass() == UsbConstants.USB_CLASS_VIDEO) return true;
        for (int i = 0; i < d.getInterfaceCount(); i++) {
            if (d.getInterface(i).getInterfaceClass() == UsbConstants.USB_CLASS_VIDEO) return true;
        }
        return false;
    }

    private static String label(UsbDevice d) {
        String p = null;
        try { p = d.getProductName(); } catch (Exception ignored) { }
        return p == null || p.trim().isEmpty() ? "USB scope" : p.trim();
    }
}
