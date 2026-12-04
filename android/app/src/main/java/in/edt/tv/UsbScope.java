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
            if (list == null) return;
            for (UsbDevice d : list) {
                if (isVideo(d)) { select(d); return; }
            }
        } catch (Throwable ignored) { }
    }

    private void select(UsbDevice d) {
        name = label(d);
        state = "asking";
        emit();
        try { helper.selectDevice(d); } catch (Throwable t) { state = "error"; emit(); }
    }

    private final ICameraHelper.StateCallback callback = new ICameraHelper.StateCallback() {
        @Override public void onAttach(UsbDevice d) { if (isVideo(d) && !"open".equals(state)) select(d); }
        @Override public void onDeviceOpen(UsbDevice d, boolean isFirstOpen) {
            try { helper.openCamera(); } catch (Throwable t) { state = "error"; emit(); }
        }
        @Override public void onCameraOpen(UsbDevice d) {
            try {
                Size best = pickSize(helper.getSupportedSizeList());
                if (best != null) helper.setPreviewSize(best);
                helper.startPreview();
                Size s = helper.getPreviewSize();
                if (s != null) { width = s.width; height = s.height; }
                helper.setFrameCallback(frames, UVCCamera.PIXEL_FORMAT_NV21);
                state = "open";
            } catch (Throwable t) {
                state = "error";
            }
            emit();
        }
        @Override public void onCameraClose(UsbDevice d) { last = null; if ("open".equals(state)) { state = "none"; emit(); } }
        @Override public void onDeviceClose(UsbDevice d) { }
        @Override public void onDetach(UsbDevice d) { last = null; state = "none"; emit(); }
        @Override public void onCancel(UsbDevice d) { state = "denied"; emit(); }
        @Override public void onError(UsbDevice d, CameraException e) { state = "error"; emit(); }
    };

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

    void stream(boolean on) { streaming = on; }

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
