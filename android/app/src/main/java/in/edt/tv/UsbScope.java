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
import com.serenegiant.usb.UVCParam;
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
    private volatile int attempt = 0;          // which way of starting the camera we're trying (see ways())
    private android.content.SharedPreferences prefs;
    private volatile List<Size> sizes;
    private volatile String key = "";
    private volatile int[] current;
    private volatile boolean passJpeg = false;
    private volatile byte[] lastJpeg;
    private volatile boolean retrying = false;
    private volatile boolean raw = false;       // thermal camera: frames go to the page untouched
    private volatile int vendor = 0;
    private volatile String descHex = "";
    private static final int VENDOR_HIKMICRO = 11231;
    private final java.util.ArrayList<int[]> descSizes = new java.util.ArrayList<>(); // {type, w, h} from the camera's descriptors
    private final java.util.ArrayDeque<String> log = new java.util.ArrayDeque<>();
    private android.graphics.SurfaceTexture dummy;

    private synchronized void note(String m) {
        log.addLast((SystemClock.uptimeMillis() / 1000 % 10000) + "s " + m);
        while (log.size() > 70) log.removeFirst();
    }

    UsbScope(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    void start() {
        prefs = activity.getSharedPreferences("usbscope", 0);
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
        key = d.getVendorId() + ":" + d.getProductId();
        vendor = d.getVendorId();
        raw = vendor == VENDOR_HIKMICRO;
        attempt = 0;
        sizes = null; // never carry one camera's sizes over to the next
        state = "asking";
        emit();
        try { helper.selectDevice(d); } catch (Throwable t) { state = "error"; emit(); }
    }

    private final ICameraHelper.StateCallback callback = new ICameraHelper.StateCallback() {
        @Override public void onAttach(UsbDevice d) { note("attach video=" + isVideo(d)); if (isVideo(d) && !"open".equals(state)) select(d); }
        @Override public void onDeviceOpen(UsbDevice d, boolean isFirstOpen) {
            note("device open (permission ok)");
            if (attempt == 0) { descSizes.clear(); note("usb: " + describeUsb(d)); }
            openWith(attempt);
        }
        @Override public void onCameraOpen(UsbDevice d) {
            try {
                List<Size> got = helper.getSupportedSizeList();
                if (got != null && !got.isEmpty()) sizes = got;
                int formats = -1;
                try { formats = helper.getSupportedFormatList() == null ? -1 : helper.getSupportedFormatList().size(); } catch (Throwable ignored) { }
                retrying = false;
                note("camera open (way " + attempt + "), formats " + formats + ", sizes: " + describe(got));
                frameCount = 0;
                // JPEG cameras: take each picture exactly as the camera sends it.
                passJpeg = !raw && current != null && current[0] == 7;
                helper.setFrameCallback(frames, raw || passJpeg ? UVCCamera.PIXEL_FORMAT_RAW : UVCCamera.PIXEL_FORMAT_NV21);
                if (dummy == null) { dummy = new android.graphics.SurfaceTexture(false); dummy.setDefaultBufferSize(640, 480); }
                try { helper.addSurface(dummy, false); } catch (Throwable ignored) { }
                helper.startPreview();
                helper.setFrameCallback(frames, raw || passJpeg ? UVCCamera.PIXEL_FORMAT_RAW : UVCCamera.PIXEL_FORMAT_NV21);
                Size s = helper.getPreviewSize();
                if (s != null && s.width > 0) { width = s.width; height = s.height; }
                else if (current != null) { width = current[1]; height = current[2]; }
                state = "open";
                main.removeCallbacks(watchdog);
                main.postDelayed(watchdog, 4000);
            } catch (Throwable t) {
                note("start failed: " + t);
                main.removeCallbacks(watchdog);
                main.postDelayed(watchdog, 300);
            }
            emit();
        }
        @Override public void onCameraClose(UsbDevice d) { last = null; if (!retrying && "open".equals(state)) { state = "none"; emit(); } }
        @Override public void onDeviceClose(UsbDevice d) { }
        @Override public void onDetach(UsbDevice d) { last = null; state = "none"; emit(); }
        @Override public void onCancel(UsbDevice d) { note("usb permission refused"); state = "denied"; emit(); }
        @Override public void onError(UsbDevice d, CameraException e) { note("error: " + e); state = "error"; emit(); }
    };

    // Ways to start a camera, tried in order until frames arrive:
    // {frame type (7 MJPEG, 5 YUYV), width, height, quirks (128 = fix USB bandwidth for cheap cameras)}.
    private int[][] ways() {
        java.util.ArrayList<int[]> w = new java.util.ArrayList<>();
        String saved = prefs == null ? null : prefs.getString("way2:" + key, null);
        if (saved != null && !raw) {
            String[] p = saved.split(",");
            try { w.add(new int[] { Integer.parseInt(p[0]), Integer.parseInt(p[1]), Integer.parseInt(p[2]), Integer.parseInt(p[3]) }); } catch (Exception ignored) { }
        }
        Size best = pickSize(sizes);
        if (best != null && !raw) { w.add(new int[] { best.type, best.width, best.height, 0 }); w.add(new int[] { best.type, best.width, best.height, 128 }); }
        // Sizes the camera itself lists: JPEG 1920x1080 first (sharp and still smooth over USB 2), then the nearest sizes.
        java.util.ArrayList<int[]> d = new java.util.ArrayList<>();
        for (int[] z : descSizes) { boolean dup = false; for (int[] y : d) if (y[0] == z[0] && y[1] == z[1] && y[2] == z[2]) dup = true; if (!dup) d.add(z); }
        // A thermal camera: its biggest frame first (that one carries the temperature data).
        if (raw) d.sort((a, b) -> Integer.compare(thermalRank(a), thermalRank(b))); else d.sort((a, b) -> Integer.compare(score(a), score(b)));
        for (int[] z : d) if (z[1] <= 2048) { w.add(new int[] { z[0], z[1], z[2], 0, z[3] }); w.add(new int[] { z[0], z[1], z[2], 128, z[3] }); }
        w.add(new int[] { 7, 640, 480, 0 });
        w.add(new int[] { 7, 640, 480, 128 });
        w.add(new int[] { 5, 640, 480, 128 });
        w.add(new int[] { 7, 1280, 720, 128 });
        w.add(new int[] { 7, 1920, 1080, 128 });
        w.add(new int[] { 7, 1280, 960, 128 });
        w.add(new int[] { 5, 320, 240, 128 });
        w.add(new int[] { 7, 320, 240, 128 });
        return w.toArray(new int[0][]);
    }

    // Thermal camera: the 256-wide frame that carries the temperature range first, then the rest by size.
    private static int thermalRank(int[] z) {
        if (z[1] == 256 && z[2] == 344) return 0;
        if (z[1] == 256 && z[2] == 196) return 1;
        return 1_000_000_000 - z[1] * z[2];
    }

    private static int score(int[] z) {
        int area = z[1] * z[2];
        int ideal = z[0] == 7 ? 1920 * 1080 : 1280 * 720;
        return Math.abs(area - ideal) + (z[0] == 7 ? 0 : 5_000_000);
    }

    private void openWith(int k) {
        int[][] all = ways();
        if (k >= all.length) { retrying = false; note("no way of starting gave a picture"); state = "noframes"; emit(); return; }
        int[] w = all[k];
        current = w;
        note("try way " + k + ": " + (w[0] == 7 ? "MJPEG " : "YUYV ") + w[1] + "x" + w[2] + (w[3] != 0 ? " +bandwidth fix" : "") + (w.length > 4 ? " @" + w[4] : ""));
        try {
            int f = w.length > 4 ? w[4] : 30;
            java.util.ArrayList<Integer> fps = new java.util.ArrayList<>();
            fps.add(f);
            UVCParam param = new UVCParam(new Size(w[0], w[1], w[2], f, fps), w[3]);
            width = w[1]; height = w[2];
            helper.openCamera(param);
            // If the camera never reports back, move on to the next way.
            main.removeCallbacks(watchdog);
            main.postDelayed(watchdog, 6000);
        } catch (Throwable t) {
            note("open failed: " + t);
            main.postDelayed(watchdog, 300);
        }
    }

    // No picture 4 s after starting: close and try the next way.
    private final Runnable watchdog = () -> {
        if (helper == null || frameCount > 0) return;
        if (!"open".equals(state) && !"asking".equals(state) && !"error".equals(state) && !retrying) return;
        note("no frames with way " + attempt + nativeErrors());
        retrying = true;
        try { helper.stopPreview(); } catch (Throwable ignored) { }
        try { helper.closeCamera(); } catch (Throwable ignored) { }
        attempt++;
        main.postDelayed(() -> openWith(attempt), 900);
    };

    // What the camera says about its video (formats, frame sizes, endpoint types), from its raw USB descriptors.
    private String describeUsb(UsbDevice d) {
        android.hardware.usb.UsbDeviceConnection c = null;
        try {
            android.hardware.usb.UsbManager um = (android.hardware.usb.UsbManager) activity.getSystemService(android.content.Context.USB_SERVICE);
            c = um.openDevice(d);
            if (c == null) return "can't open";
            byte[] r = c.getRawDescriptors();
            if (r == null) return "no descriptors";
            StringBuilder hx = new StringBuilder();
            for (int k = 0; k < r.length && k < 1400; k++) hx.append(String.format("%02x", r[k] & 0xff));
            descHex = hx.toString();
            StringBuilder b = new StringBuilder();
            int cls = -1, sub = -1, alt = 0;
            for (int i = 0; i + 1 < r.length; ) {
                int len = r[i] & 0xff, type = r[i + 1] & 0xff;
                if (len < 2 || i + len > r.length) break;
                if (type == 0x01 && len >= 18) b.append("usb").append(Integer.toHexString((r[i + 3] & 0xff)) ).append('.').append(Integer.toHexString(r[i + 2] & 0xff)).append(' ');
                else if (type == 0x04 && len >= 9) {
                    cls = r[i + 5] & 0xff; sub = r[i + 6] & 0xff; alt = r[i + 3] & 0xff;
                    b.append("|if").append(r[i + 2] & 0xff).append('.').append(alt).append(" c").append(cls).append('/').append(sub).append(' ');
                } else if (type == 0x05 && len >= 7 && cls == 14) {
                    int at = r[i + 3] & 3; int mps = (r[i + 4] & 0xff) | ((r[i + 5] & 0xff) << 8);
                    b.append(at == 1 ? "iso" : at == 2 ? "bulk" : at == 3 ? "int" : "ctl").append(mps & 0x7ff);
                    if ((mps >> 11) != 0) b.append('x').append(1 + (mps >> 11));
                    b.append(' ');
                } else if (type == 0x24 && cls == 14 && sub == 2 && len >= 3) {
                    int st = r[i + 2] & 0xff;
                    if (st == 0x04) b.append("FMT-YUV ");
                    else if (st == 0x06) b.append("FMT-MJPEG ");
                    else if (st == 0x10) b.append("FMT-FRAMEBASED ");
                    else if (st == 0x12) b.append("FMT-STREAM ");
                    else if ((st == 0x05 || st == 0x07 || st == 0x11) && len >= 9) {
                        int w = (r[i + 5] & 0xff) | ((r[i + 6] & 0xff) << 8), h = (r[i + 7] & 0xff) | ((r[i + 8] & 0xff) << 8);
                        b.append(w).append('x').append(h).append(' ');
                        int fps = 30;
                        if (len >= 25) {
                            long iv = (r[i + 21] & 0xffL) | ((r[i + 22] & 0xffL) << 8) | ((r[i + 23] & 0xffL) << 16) | ((r[i + 24] & 0xffL) << 24);
                            if (iv > 0) fps = (int) Math.max(1, Math.round(1e7 / iv));
                            b.append('@').append(fps).append(' ');
                        }
                        if (st != 0x11) descSizes.add(new int[] { st, w, h, fps });
                    } else if (st != 0x01 && st != 0x0d) b.append("st").append(Integer.toHexString(st)).append(' ');
                }
                i += len;
            }
            String out = b.toString().trim();
            return out.length() > 700 ? out.substring(0, 700) : out;
        } catch (Throwable t) {
            return "error " + t;
        } finally {
            if (c != null) try { c.close(); } catch (Throwable ignored) { }
        }
    }

    private static String describe(List<Size> list) {
        if (list == null) return "none";
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < list.size() && i < 8; i++) { Size z = list.get(i); b.append(z.width).append('x').append(z.height).append('/').append(z.type).append(' '); }
        return b.toString().trim();
    }

    // What the camera library itself printed (this app's own system log), for fixing it remotely.
    private org.json.JSONArray nativeLog() {
        org.json.JSONArray out = new org.json.JSONArray();
        try {
            Process pr = Runtime.getRuntime().exec(new String[] { "logcat", "-d", "-t", "1500", "-v", "tag" });
            java.io.BufferedReader rd = new java.io.BufferedReader(new java.io.InputStreamReader(pr.getInputStream()));
            java.util.ArrayDeque<String> keep = new java.util.ArrayDeque<>();
            java.util.regex.Pattern want = java.util.regex.Pattern.compile("(?i)uvc|libusb|usbfs|USBMonitor|CameraHelper|CameraInternal|negotiate|altsetting|streaming");
            String line;
            while ((line = rd.readLine()) != null) {
                if (!want.matcher(line).find()) continue;
                keep.addLast(line.length() > 200 ? line.substring(0, 200) : line);
                while (keep.size() > 45) keep.removeFirst();
            }
            rd.close();
            pr.destroy();
            for (String l : keep) out.put(l);
        } catch (Throwable t) {
            out.put("logcat failed: " + t);
        }
        return out;
    }

    // New warnings/errors the camera library printed since the last look (short).
    private final java.util.HashSet<String> seenLines = new java.util.HashSet<>();
    private String nativeErrors() {
        StringBuilder b = new StringBuilder();
        try {
            Process pr = Runtime.getRuntime().exec(new String[] { "logcat", "-d", "-t", "800", "-v", "time" });
            java.io.BufferedReader rd = new java.io.BufferedReader(new java.io.InputStreamReader(pr.getInputStream()));
            java.util.regex.Pattern want = java.util.regex.Pattern.compile("^\\S+ \\S+ [EWF]/(libUVCCamera|libuvc|libusb|UVCCamera|UVCPreview|DEBUG)");
            java.util.ArrayList<String> fresh = new java.util.ArrayList<>();
            String line;
            while ((line = rd.readLine()) != null) {
                if (!want.matcher(line).find() || !seenLines.add(line)) continue;
                int at = line.indexOf("]:");
                String msg = at > 0 ? line.substring(at + 2) : line.substring(Math.min(line.length(), 19));
                int br = line.indexOf('*');
                String where = br > 0 && at > br ? line.substring(br + 1, at) : "";
                fresh.add((where + " " + msg).trim());
            }
            rd.close();
            pr.destroy();
            if (seenLines.size() > 4000) seenLines.clear();
            for (int i = Math.max(0, fresh.size() - 6); i < fresh.size(); i++) { String m = fresh.get(i); b.append(" | ").append(m.length() > 230 ? m.substring(0, 230) : m); }
        } catch (Throwable t) {
            b.append(" | logcat failed");
        }
        return b.toString();
    }

    String debug() {
        try {
            JSONObject o = new JSONObject(status());
            o.put("frames", frameCount);
            o.put("attempt", attempt);
            o.put("log", new org.json.JSONArray(new java.util.ArrayList<>(log)));
            if (frameCount == 0 && !"none".equals(state)) { o.put("desc", descHex); o.put("native", nativeLog()); }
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
                // JPEG frames (type 7) up to 1920x1080: the scope sends them ready-made, so they cost the tablet little.
                if (pass == 0 && (s.type != 7 || s.width > 1920 || s.height > 1080)) continue;
                if (pass == 1 && (s.width > 1600 || s.height > 1200)) continue;
                if (best == null || s.width * s.height > best.width * best.height) best = s;
            }
        }
        return best;
    }

    private final IFrameCallback frames = this::onFrame;

    private void onFrame(java.nio.ByteBuffer buf) {
        if (passJpeg) { onJpeg(buf); return; }
        int n = buf.remaining();
        byte[] b = new byte[n];
        buf.get(b);
        last = b;
        if (frameCount++ == 0) {
            note("first frame: " + n + " bytes, preview " + width + "x" + height);
            int[] w = current;
            if (w != null && prefs != null) prefs.edit().putString("way2:" + key, w[0] + "," + w[1] + "," + w[2] + "," + w[3]).apply();
        }
        if (raw) {
            // Thermal camera: the page decodes the bytes (picture + temperatures) itself.
            if (!streaming || encoding) return;
            long t = SystemClock.uptimeMillis();
            if (t - lastSent < rawGap) return;
            lastSent = t;
            encoding = true;
            final int fw = width, fh = height;
            encoder.execute(() -> {
                try {
                    String data = Base64.encodeToString(b, 0, rawMax > 0 && b.length == 176128 ? Math.min(rawMax, b.length) : b.length, Base64.NO_WRAP);
                    if (streaming) main.post(() -> web.evaluateJavascript("window.__edtScopeRaw&&window.__edtScopeRaw('" + data + "'," + fw + "," + fh + ")", null));
                } finally {
                    encoding = false;
                }
            });
            return;
        }
        // Size from the frame itself, in case the reported size is out of date.
        if (n != width * height * 3 / 2) {
            boolean fixed = false;
            if (sizes != null) for (Size z : sizes) if (z.width * z.height * 3 / 2 == n) { width = z.width; height = z.height; fixed = true; break; }
            if (!fixed) for (int[] z : new int[][] { {640,480},{1280,720},{1920,1080},{1280,960},{320,240},{800,600},{1024,768},{1600,1200} }) {
                if (z[0] * z[1] * 3 / 2 == n) { width = z[0]; height = z[1]; break; }
            }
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

    // A JPEG camera's frame: the picture, then padding, then the picture's length in the last four bytes.
    private void onJpeg(java.nio.ByteBuffer buf) {
        int n = buf.remaining();
        if (n < 16) return;
        int at = buf.position();
        int len = (buf.get(at + n - 4) & 0xff) | ((buf.get(at + n - 3) & 0xff) << 8) | ((buf.get(at + n - 2) & 0xff) << 16) | ((buf.get(at + n - 1) & 0xff) << 24);
        if (len < 4 || len > n - 4) { if (frameCount++ == 0) note("first frame has no length (" + n + " bytes)"); return; }
        boolean first = frameCount++ == 0;
        long now = SystemClock.uptimeMillis();
        // Keep about 7 a second; the rest are skipped without being copied.
        if (!first && now - lastSent < 140) return;
        byte[] b = new byte[len];
        buf.get(b);
        if ((b[0] & 0xff) != 0xff || (b[1] & 0xff) != 0xd8) { if (first) note("first frame is not a JPEG: " + Integer.toHexString(b[0] & 0xff) + Integer.toHexString(b[1] & 0xff) + ", " + len + " bytes"); return; }
        lastSent = now;
        lastJpeg = b;
        if (first) {
            try {
                android.graphics.BitmapFactory.Options o = new android.graphics.BitmapFactory.Options();
                o.inJustDecodeBounds = true;
                android.graphics.BitmapFactory.decodeByteArray(b, 0, len, o);
                if (o.outWidth > 0) { width = o.outWidth; height = o.outHeight; }
            } catch (Throwable ignored) { }
            note("first frame: JPEG " + len + " bytes, " + width + "x" + height);
            int[] w = current;
            if (w != null && prefs != null) prefs.edit().putString("way2:" + key, w[0] + "," + w[1] + "," + w[2] + "," + w[3]).apply();
            emit();
        }
        if (!streaming || encoding) return;
        encoding = true;
        encoder.execute(() -> {
            try {
                String jpg = Base64.encodeToString(b, Base64.NO_WRAP);
                if (streaming) main.post(() -> web.evaluateJavascript("window.__edtScopeFrame&&window.__edtScopeFrame('" + jpg + "')", null));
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
            o.put("vendor", vendor);
            o.put("raw", raw);
            return o.toString();
        } catch (Exception e) {
            return "{\"state\":\"error\"}";
        }
    }

    // Thermal camera: how often a frame goes to the page, and how much of a 256x344 frame it needs.
    private volatile int rawGap = 230;
    private volatile int rawMax = 0;
    void rate(int gapMs, int maxBytes) { rawGap = Math.max(40, gapMs); rawMax = maxBytes; }

    void stream(boolean on) { streaming = on; if (on) note("page asked for live view, frames so far " + frameCount); }

    /** A sharp JPEG of the newest frame (base64), or "" if there is none. */
    String capture() {
        if (passJpeg) { byte[] j = lastJpeg; return j == null ? "" : Base64.encodeToString(j, Base64.NO_WRAP); }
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
