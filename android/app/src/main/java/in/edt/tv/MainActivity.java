package in.edt.tv;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.ActivityManager;
import android.app.AlertDialog;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Build;
import android.provider.Settings;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkRequest;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.ViewGroup;
import android.net.Uri;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

/**
 * EDT Offline — one app for store TVs and tablets.
 * It is a thin full-screen shell around the web app at /device: the device
 * shows a pairing code, you pair it in the online dashboard, and from then on
 * everything (role, content, updates) comes from the website. Website deploys
 * reach every device automatically; this shell rarely needs reinstalling.
 *
 * Staff settings (kiosk lock, auto-start, reload):
 *   TV remote: MENU, or hold OK for 2 s
 *   Tablet:    hold the top-right corner for 3 s → PIN → App settings
 *   BACK twice exits (blocked while kiosk lock is on).
 */
public class MainActivity extends Activity {
    private static final int RETRY_MS = 5000;
    private static final int CAMERA_REQ = 42;
    private static final int LOCATION_REQ = 43;
    private String pendingGeoOrigin;
    private android.webkit.GeolocationPermissions.Callback pendingGeo;

    private WebView web;
    private UsbScope scope; // USB trichoscope for the SUKI hair test
    private BleLights lights; // Bluetooth LED strips under the products
    private SharedPreferences prefs;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private long lastBack = 0;
    private long okDownAt = 0;
    private boolean pageFailed = false;
    private PermissionRequest pendingPermission;
    // In-app website viewer (product pages on edtworld.com), drawn over the app.
    private FrameLayout root;
    private LinearLayout pageBox;
    private WebView page;
    private String pageRoot = "";
    private long lastTouch = 0;
    private long pageIdleMs = 90000;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Show over the lock screen and wake the screen, so a restart (update,
        // power cut) comes straight back to the store app.
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true); }
        else getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON | android.view.WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        prefs = getSharedPreferences("edt", MODE_PRIVATE);
        // Brightness as last set from the dashboard (Stores & screens → tablet → Screen brightness).
        int bright = prefs.getInt("brightness", -1);
        if (bright > 0) { android.view.WindowManager.LayoutParams lp = getWindow().getAttributes(); lp.screenBrightness = Math.min(1f, bright / 100f); getWindow().setAttributes(lp); }
        // Start the way this tablet was last set (Stores & screens → tablet → Screen orientation).
        String o = prefs.getString("orientation", "auto");
        if ("portrait".equals(o)) setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);
        else if ("landscape".equals(o)) setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        createWebView();
        loadApp();
        watchNetwork();
        // As device owner the app locks itself in by default; otherwise only if staff turned it on.
        if (prefs.getBoolean("kiosk", isOwner())) handler.postDelayed(this::enterKiosk, 1500);
        else if (isOwner()) exitKiosk();   // undo a home-screen lock left over from an older build
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void createWebView() {
        WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // videos play with sound, no tap needed
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " EDTOffline/" + BuildConfig.VERSION_NAME);

        web.addJavascriptInterface(new Bridge(), "EDTApp");
        scope = new UsbScope(this, web);
        lights = new BleLights(this, web);
        scope.start();

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                // The anime booth needs the camera. Only our own site asks.
                runOnUiThread(() -> {
                    String origin = String.valueOf(request.getOrigin());
                    if (!BuildConfig.APP_URL.startsWith(origin.replaceAll("/$", ""))) { request.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    } else {
                        pendingPermission = request;
                        requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA_REQ);
                    }
                });
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, android.webkit.GeolocationPermissions.Callback callback) {
                // Team check-in saves where the tablet is. Only our own site may ask.
                if (!BuildConfig.APP_URL.startsWith(String.valueOf(origin).replaceAll("/$", ""))) { callback.invoke(origin, false, false); return; }
                if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                        || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                    callback.invoke(origin, true, false);
                } else {
                    pendingGeoOrigin = origin; pendingGeo = callback;
                    requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, LOCATION_REQ);
                }
            }
        });

        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) showOfflineAndRetry();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (!url.startsWith("data:")) pageFailed = false;
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                recreate(); // the page crashed (e.g. out of memory) — rebuild
                return true;
            }
        });

        root = new FrameLayout(this);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        hideSystemUi();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code == BleLights.REQ) { if (lights != null) lights.onPermission(); return; }
        if (code == LOCATION_REQ) {
            boolean ok = false;
            for (int r : results) if (r == PackageManager.PERMISSION_GRANTED) ok = true;
            if (pendingGeo != null) pendingGeo.invoke(pendingGeoOrigin, ok, false);
            pendingGeo = null;
            return;
        }
        if (code != CAMERA_REQ || pendingPermission == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
            pendingPermission.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        } else {
            pendingPermission.deny();
        }
        pendingPermission = null;
    }

    // The app moved from edt-offline.vercel.app to store.edtlife.com. Browser
    // storage belongs to one address, so the first start opens a small page on
    // the old address that hands this screen's pairing to the app, then the new
    // address picks it up (see deviceApi.js).
    private static final String OLD_SITE = "https://edt-offline.vercel.app";

    private void loadApp() {
        handler.removeCallbacksAndMessages(null);
        if (!prefs.getBoolean("moved", false) && !BuildConfig.APP_URL.startsWith(OLD_SITE)) {
            web.loadUrl(OLD_SITE + "/migrate.html");
            handler.postDelayed(() -> { if (!prefs.getBoolean("moved", false)) { prefs.edit().putBoolean("moved", true).apply(); loadApp(); } }, 15000);
            return;
        }
        web.loadUrl(BuildConfig.APP_URL + "?app=" + BuildConfig.VERSION_NAME);
    }

    private void showOfflineAndRetry() {
        pageFailed = true;
        String html = "<html><body style='margin:0;background:#000;color:#ede9e5;font-family:sans-serif;"
                + "display:flex;align-items:center;justify-content:center;height:100vh'>"
                + "<div style='text-align:center'><div style='font-size:5vh;font-weight:600'>EDT Offline</div>"
                + "<div style='font-size:2.4vh;opacity:.6;margin-top:2vh'>Waiting for internet… retrying</div></div></body></html>";
        web.loadData(html, "text/html", "utf-8");
        handler.postDelayed(this::loadApp, RETRY_MS);
    }

    private void watchNetwork() {
        try {
            ConnectivityManager cm = getSystemService(ConnectivityManager.class);
            if (cm == null) return;
            cm.registerNetworkCallback(new NetworkRequest.Builder().build(), new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network network) {
                    if (pageFailed) handler.post(MainActivity.this::loadApp);
                }
            });
        } catch (Exception ignored) { }
    }

    // ---------------- kiosk lock ----------------
    // Device owner (set once with adb): real kiosk — no status bar, no Home or
    // Recents, no lock screen, screen stays on while charging, and the app is
    // the home screen. Leaving needs the staff PIN (staff panel → App settings).
    // Without device owner: Android screen pinning (staff can unpin).
    private DevicePolicyManager dpm() { return (DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE); }
    private ComponentName admin() { return new ComponentName(this, AdminReceiver.class); }
    boolean isOwner() {
        DevicePolicyManager d = dpm();
        return d != null && d.isDeviceOwnerApp(getPackageName());
    }

    private void enterKiosk() {
        if (isOwner()) {
            DevicePolicyManager d = dpm();
            ComponentName a = admin();
            try {
                d.setLockTaskPackages(a, new String[]{getPackageName()});
                if (Build.VERSION.SDK_INT >= 28) d.setLockTaskFeatures(a, DevicePolicyManager.LOCK_TASK_FEATURE_NONE);
                d.setStatusBarDisabled(a, true);
                d.setKeyguardDisabled(a, true);
                d.setGlobalSetting(a, Settings.Global.STAY_ON_WHILE_PLUGGED_IN, String.valueOf(
                        BatteryManager.BATTERY_PLUGGED_AC | BatteryManager.BATTERY_PLUGGED_USB | BatteryManager.BATTERY_PLUGGED_WIRELESS));
                IntentFilter home = new IntentFilter(Intent.ACTION_MAIN);
                home.addCategory(Intent.CATEGORY_HOME);
                home.addCategory(Intent.CATEGORY_DEFAULT);
                setKioskHome(true);
                d.addPersistentPreferredActivity(a, home, new ComponentName(getPackageName(), getPackageName() + ".KioskHome"));
            } catch (Exception ignored) { }
        }
        try { startLockTask(); } catch (Exception e) {
            Toast.makeText(this, "Kiosk lock not available on this device", Toast.LENGTH_LONG).show();
        }
    }

    private void exitKiosk() {
        try { stopLockTask(); } catch (Exception ignored) { }
        if (isOwner()) {
            DevicePolicyManager d = dpm();
            ComponentName a = admin();
            try {
                d.setStatusBarDisabled(a, false);
                d.setKeyguardDisabled(a, false);
                d.clearPackagePersistentPreferredActivities(a, getPackageName());
            } catch (Exception ignored) { }
        }
        setKioskHome(false);
        showSystemUi();
    }

    private void releaseDevice() {
        prefs.edit().putBoolean("kiosk", false).apply();
        exitKiosk();
        try { dpm().clearDeviceOwnerApp(getPackageName()); } catch (Exception ignored) { }
        Toast.makeText(this, "Released from the dashboard", Toast.LENGTH_LONG).show();
    }

    /** Turns the app's home-screen role on (kiosk) or off (tablet's own launcher back). */
    private void setKioskHome(boolean on) {
        try {
            getPackageManager().setComponentEnabledSetting(
                    new ComponentName(getPackageName(), getPackageName() + ".KioskHome"),
                    on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                    PackageManager.DONT_KILL_APP);
        } catch (Exception ignored) { }
    }

    // Out in Android's Wi-Fi settings; lock again on return.
    private boolean relock = false, wentOut = false;
    private boolean kioskWanted() { return getSharedPreferences("edt", MODE_PRIVATE).getBoolean("kiosk", isOwner()); }

    private boolean inKiosk() {
        ActivityManager am = getSystemService(ActivityManager.class);
        return am != null && am.getLockTaskModeState() != ActivityManager.LOCK_TASK_MODE_NONE;
    }

    // ---------------- daily on/off times ----------------
    // The page decides when (see useSleep.js). As device owner the app switches the
    // screen off itself; otherwise the page is black and dim, and the screen goes off
    // after the tablet's own screen timeout. An alarm wakes it at opening time.
    private final Handler sleepHandler = new Handler(Looper.getMainLooper());
    private boolean sleeping = false;

    private void setWindowBrightness(float b) {
        WindowManager.LayoutParams lp = getWindow().getAttributes();
        lp.screenBrightness = b;
        getWindow().setAttributes(lp);
    }

    private void goToSleep(long until) {
        sleeping = true;
        WakeReceiver.schedule(this, until);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setWindowBrightness(0.01f);
        sleepHandler.removeCallbacksAndMessages(null);
        // A moment for the page to say it is asleep and to turn the lights off.
        sleepHandler.postDelayed(() -> {
            if (!sleeping || !isOwner()) return;
            try { dpm().lockNow(); } catch (Exception ignored) { }
        }, 4000);
    }

    private void wakeUp() {
        if (!sleeping) return;
        sleeping = false;
        sleepHandler.removeCallbacksAndMessages(null);
        WakeReceiver.cancel(this);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        int pct = prefs.getInt("brightness", -1);
        setWindowBrightness(pct > 0 ? Math.min(1f, pct / 100f) : WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE);
    }

    /** Remote / MENU key: ask the web app for the staff PIN first. */
    private void openStaffFromKey() {
        if (pageFailed) { if (!inKiosk()) showSettings(); return; }
        web.evaluateJavascript("window.__edtOpenStaff ? (window.__edtOpenStaff(), 1) : 0", r -> { if ("0".equals(r) && !inKiosk()) showSettings(); });
    }

    /** Called from the web app (window.EDTApp). */
    private class Bridge {
        @JavascriptInterface public String appVersion() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public String identity() { return prefs.getString("identity", ""); }
        @JavascriptInterface public void saveIdentity(String s) { prefs.edit().putString("identity", s == null ? "" : s).apply(); }
        @JavascriptInterface public void migrated() { runOnUiThread(() -> { prefs.edit().putBoolean("moved", true).apply(); loadApp(); }); }
        @JavascriptInterface public void openSettings() { runOnUiThread(MainActivity.this::showSettings); }
        /** Staff panel: Android's Wi-Fi settings. The kiosk lock comes back when staff return to the app. */
        @JavascriptInterface public void openWifi() { runOnUiThread(() -> {
            relock = inKiosk();
            if (relock) exitKiosk();
            try { startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS)); wentOut = true; } catch (Exception e) {
                if (relock) { relock = false; enterKiosk(); }
                Toast.makeText(MainActivity.this, "Wi-Fi settings didn't open", Toast.LENGTH_LONG).show();
            }
        }); }
        /** Only from a dashboard command: gives up device owner (silent updates, kiosk). */
        @JavascriptInterface public void releaseDevice() { runOnUiThread(MainActivity.this::releaseDevice); }
        @JavascriptInterface public boolean isKiosk() { return inKiosk(); }
        /** Dashboard command: kiosk lock on or off, same as the settings switch. */
        @JavascriptInterface public void setKiosk(boolean on) { runOnUiThread(() -> {
            prefs.edit().putBoolean("kiosk", on).apply();
            if (on) enterKiosk(); else exitKiosk();
            Toast.makeText(MainActivity.this, on ? "Kiosk lock on" : "Kiosk lock off", Toast.LENGTH_SHORT).show();
        }); }
        /** Off hours: screen off until this time (ms). False = someone touched the screen just now. */
        @JavascriptInterface public boolean sleepUntil(String at) {
            if (System.currentTimeMillis() - lastTouch < 60000) return false;
            try { final long t = (long) Double.parseDouble(at); runOnUiThread(() -> goToSleep(t)); return true; } catch (Exception e) { return false; }
        }
        @JavascriptInterface public void awake() { runOnUiThread(MainActivity.this::wakeUp); }
        @JavascriptInterface public int appVersionCode() { return BuildConfig.VERSION_CODE; }
        @JavascriptInterface public boolean isDeviceOwner() { return isOwner(); }
        /** Battery for the tablet's top bar: {"level":0-100,"charging":true|false}. */
        @JavascriptInterface public String battery() {
            try {
                Intent b = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                if (b == null) return "{}";
                int level = b.getIntExtra(BatteryManager.EXTRA_LEVEL, -1), scale = b.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                int status = b.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                boolean charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL;
                return "{\"level\":" + Math.round(level * 100f / Math.max(1, scale)) + ",\"charging\":" + charging + "}";
            } catch (Exception e) { return "{}"; }
        }
        /** Opens a page of our online store over the app (only that site; other links are blocked). */
        @JavascriptInterface public void openWeb(String url, String title, int idleSeconds) {
            runOnUiThread(() -> showPage(url, title, idleSeconds));
        }
        @JavascriptInterface public void closeWeb() { runOnUiThread(MainActivity.this::closePage); }
        // USB trichoscope (see UsbScope)
        @JavascriptInterface public String bleStatus() { return lights == null ? "{}" : lights.status(); }
        @JavascriptInterface public void bleScan() { if (lights != null) lights.scan(); }
        @JavascriptInterface public void bleKeep(String addresses) { if (lights != null) lights.keep(addresses); }
        /** Screen brightness for this app, 1-100 (%), or -1 to follow the tablet's own setting. */
        @JavascriptInterface public void setBrightness(int pct) {
            runOnUiThread(() -> {
                android.view.WindowManager.LayoutParams lp = getWindow().getAttributes();
                lp.screenBrightness = pct < 0 ? android.view.WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE : Math.max(0.01f, Math.min(1f, pct / 100f));
                getWindow().setAttributes(lp);
                prefs.edit().putInt("brightness", pct).apply();
            });
        }
        /** How this tablet is mounted: portrait, landscape, or auto (follow the sensor). */
        @JavascriptInterface public void setOrientation(String o) {
            runOnUiThread(() -> {
                int want = "portrait".equals(o) ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
                        : "landscape".equals(o) ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                        : android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
                if (getRequestedOrientation() != want) setRequestedOrientation(want);
                prefs.edit().putString("orientation", o).apply();
            });
        }
        @JavascriptInterface public void bleWrite(String address, String uuid, String frames) { if (lights != null) lights.write(address, uuid, frames); }
        @JavascriptInterface public String scopeStatus() { return scope == null ? "{\"state\":\"none\"}" : scope.status(); }
        @JavascriptInterface public void scopeStream(boolean on) { if (scope != null) scope.stream(on); }
        @JavascriptInterface public String scopeCapture() { return scope == null ? "" : scope.capture(); }
        @JavascriptInterface public String scopeDebug() { return scope == null ? "{}" : scope.debug(); }
        @JavascriptInterface public void scopeRate(int gapMs, int maxBytes) { if (scope != null) scope.rate(gapMs, maxBytes); }
        @JavascriptInterface public void scopeConnect() { runOnUiThread(() -> { if (scope != null) scope.connect(); }); }
        /** Downloads the newest app build from our site and asks Android to install it. */
        @JavascriptInterface public void installUpdate(String url) {
            runOnUiThread(() -> { if (inKiosk() && !isOwner()) exitKiosk(); Updater.install(MainActivity.this, url, isOwner()); });
        }
    }

    // ---------------- in-app website viewer ----------------
    private static String rootOf(String host) {
        if (host == null) return "";
        String[] p = host.toLowerCase().split("\\.");
        return p.length >= 2 ? p[p.length - 2] + "." + p[p.length - 1] : host.toLowerCase();
    }

    private boolean pageAllowed(Uri u) {
        if (u == null || u.getHost() == null) return false;
        String s = u.getScheme();
        if (!"https".equals(s) && !"http".equals(s)) return false;
        String h = u.getHost().toLowerCase();
        return h.equals(pageRoot) || h.endsWith("." + pageRoot);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void showPage(String url, String title, int idleSeconds) {
        Uri u = Uri.parse(url);
        String r = rootOf(u.getHost());
        if (r.isEmpty() || !("https".equals(u.getScheme()))) return;
        if (pageBox != null) closePage();
        pageRoot = r;
        pageIdleMs = Math.max(30, idleSeconds) * 1000L;
        lastTouch = System.currentTimeMillis();
        float dp = getResources().getDisplayMetrics().density;

        pageBox = new LinearLayout(this);
        pageBox.setOrientation(LinearLayout.VERTICAL);
        pageBox.setBackgroundColor(Color.WHITE);
        pageBox.setClickable(true);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.parseColor("#131313"));
        bar.setPadding((int) (12 * dp), 0, (int) (24 * dp), 0);
        TextView back = new TextView(this);
        back.setText("\u2190  BACK TO EDT");
        back.setTextColor(Color.WHITE);
        back.setTextSize(15);
        back.setLetterSpacing(0.06f);
        back.setTypeface(android.graphics.Typeface.MONOSPACE, android.graphics.Typeface.BOLD);
        back.setPadding((int) (16 * dp), 0, (int) (16 * dp), 0);
        back.setGravity(Gravity.CENTER_VERTICAL);
        back.setOnClickListener(v -> closePage());
        bar.addView(back, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT));
        TextView name = new TextView(this);
        name.setText(title == null || title.isEmpty() ? pageRoot : title);
        name.setTextColor(Color.parseColor("#B5AEA6"));
        name.setTextSize(14);
        name.setSingleLine(true);
        name.setGravity(Gravity.END | Gravity.CENTER_VERTICAL);
        bar.addView(name, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1));
        pageBox.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, (int) (64 * dp)));

        page = new WebView(this);
        WebSettings s = page.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setSupportMultipleWindows(false); // links that open a new tab stay here
        s.setMediaPlaybackRequiresUserGesture(true);
        page.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                if (pageAllowed(req.getUrl())) return false;
                Toast.makeText(MainActivity.this, "Only " + pageRoot + " opens here", Toast.LENGTH_SHORT).show();
                return true;
            }
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                closePage();
                return true;
            }
        });
        pageBox.addView(page, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        root.addView(pageBox, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        page.loadUrl(url);
        handler.postDelayed(pageIdleCheck, 5000);
    }

    private final Runnable pageIdleCheck = new Runnable() {
        @Override public void run() {
            if (pageBox == null) return;
            if (System.currentTimeMillis() - lastTouch > pageIdleMs) closePage();
            else handler.postDelayed(this, 5000);
        }
    };

    private void closePage() {
        handler.removeCallbacks(pageIdleCheck);
        if (pageBox == null) return;
        root.removeView(pageBox);
        try { page.stopLoading(); page.destroy(); } catch (Exception ignored) { }
        page = null;
        pageBox = null;
        web.evaluateJavascript("window.__edtWebClosed && window.__edtWebClosed()", null);
        hideSystemUi();
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        lastTouch = System.currentTimeMillis();
        return super.dispatchTouchEvent(ev);
    }

    private void showSystemUi() {
        if (isTablet()) web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
    }

    private boolean isTablet() {
        return (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_TYPE_MASK) != android.content.res.Configuration.UI_MODE_TYPE_TELEVISION;
    }

    private void hideSystemUi() {
        // Tablets with the kiosk lock off keep Android's bars so staff can go Home.
        if (isTablet() && !kioskWanted()) { showSystemUi(); return; }
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    // ---------------- remote control keys (TV) ----------------
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int code = e.getKeyCode();
        if (code == KeyEvent.KEYCODE_MENU || code == KeyEvent.KEYCODE_SETTINGS) {
            if (e.getAction() == KeyEvent.ACTION_UP) openStaffFromKey();
            return true;
        }
        if (code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER) {
            if (e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0) okDownAt = System.currentTimeMillis();
            if (e.getAction() == KeyEvent.ACTION_DOWN && okDownAt > 0 && System.currentTimeMillis() - okDownAt > 2000) {
                okDownAt = 0;
                openStaffFromKey();
                return true;
            }
        }
        if (code == KeyEvent.KEYCODE_BACK && pageBox != null) {
            if (e.getAction() == KeyEvent.ACTION_UP) { if (page != null && page.canGoBack()) page.goBack(); else closePage(); }
            return true;
        }
        if (code == KeyEvent.KEYCODE_BACK) {
            if (e.getAction() == KeyEvent.ACTION_UP && !inKiosk()) {
                long now = System.currentTimeMillis();
                if (now - lastBack < 2000) finish();
                else Toast.makeText(this, "Press BACK again to exit EDT Offline", Toast.LENGTH_SHORT).show();
                lastBack = now;
            }
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    private void showSettings() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad / 2, pad, 0);

        Switch kiosk = new Switch(this);
        kiosk.setText("Kiosk lock (customers can't leave the app)");
        kiosk.setChecked(prefs.getBoolean("kiosk", isOwner()));
        box.addView(kiosk);

        Switch autostart = new Switch(this);
        autostart.setText("Open EDT Offline when the device turns on");
        autostart.setChecked(prefs.getBoolean("autostart", true));
        box.addView(autostart);

        TextView ver = new TextView(this);
        ver.setText("\nApp " + BuildConfig.VERSION_NAME + (isOwner() ? " · locked kiosk (device owner)" : " · screen pinning") + " · content and updates come from the dashboard");
        ver.setAlpha(0.6f);
        box.addView(ver);

        new AlertDialog.Builder(this)
                .setTitle("EDT Offline settings")
                .setView(box)
                .setPositiveButton("Save", (d, w) -> {
                    prefs.edit().putBoolean("kiosk", kiosk.isChecked()).putBoolean("autostart", autostart.isChecked()).apply();
                    if (kiosk.isChecked()) enterKiosk(); else exitKiosk();
                })
                .setNeutralButton("Reload", (d, w) -> loadApp())
                .setNegativeButton("Cancel", null)
                .show();
    }

    @Override
    protected void onResume() {
        super.onResume();
        wakeUp();
        if (wentOut) { wentOut = false; if (relock && kioskWanted()) enterKiosk(); relock = false; }
        web.onResume();
        hideSystemUi();
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        sleepHandler.removeCallbacksAndMessages(null);
        if (scope != null) scope.release();
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
