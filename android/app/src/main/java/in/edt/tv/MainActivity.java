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

    private WebView web;
    private SharedPreferences prefs;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private long lastBack = 0;
    private long okDownAt = 0;
    private boolean pageFailed = false;
    private PermissionRequest pendingPermission;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences("edt", MODE_PRIVATE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        createWebView();
        loadApp();
        watchNetwork();
        // As device owner the app locks itself in by default; otherwise only if staff turned it on.
        if (prefs.getBoolean("kiosk", isOwner())) handler.postDelayed(this::enterKiosk, 1500);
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

        setContentView(web);
        hideSystemUi();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code != CAMERA_REQ || pendingPermission == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
            pendingPermission.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        } else {
            pendingPermission.deny();
        }
        pendingPermission = null;
    }

    private void loadApp() {
        handler.removeCallbacksAndMessages(null);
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
                d.addPersistentPreferredActivity(a, home, new ComponentName(this, MainActivity.class));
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
    }

    private boolean inKiosk() {
        ActivityManager am = getSystemService(ActivityManager.class);
        return am != null && am.getLockTaskModeState() != ActivityManager.LOCK_TASK_MODE_NONE;
    }

    /** Remote / MENU key: ask the web app for the staff PIN first. */
    private void openStaffFromKey() {
        if (pageFailed) { if (!inKiosk()) showSettings(); return; }
        web.evaluateJavascript("window.__edtOpenStaff ? (window.__edtOpenStaff(), 1) : 0", r -> { if ("0".equals(r) && !inKiosk()) showSettings(); });
    }

    /** Called from the web app (window.EDTApp). */
    private class Bridge {
        @JavascriptInterface public String appVersion() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public void openSettings() { runOnUiThread(MainActivity.this::showSettings); }
        @JavascriptInterface public boolean isKiosk() { return inKiosk(); }
        @JavascriptInterface public int appVersionCode() { return BuildConfig.VERSION_CODE; }
        @JavascriptInterface public boolean isDeviceOwner() { return isOwner(); }
        /** Downloads the newest app build from our site and asks Android to install it. */
        @JavascriptInterface public void installUpdate(String url) {
            runOnUiThread(() -> { if (inKiosk() && !isOwner()) exitKiosk(); Updater.install(MainActivity.this, url, isOwner()); });
        }
    }

    private void hideSystemUi() {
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
                .setNeutralButton(isOwner() ? "Release device" : "Reload", (d, w) -> {
                    if (!isOwner()) { loadApp(); return; }
                    new AlertDialog.Builder(this)
                            .setTitle("Release this device?")
                            .setMessage("Turns off the locked kiosk so the app can be uninstalled or the tablet used normally. Set it up again with adb.")
                            .setPositiveButton("Release", (d2, w2) -> {
                                prefs.edit().putBoolean("kiosk", false).apply();
                                exitKiosk();
                                try { dpm().clearDeviceOwnerApp(getPackageName()); } catch (Exception ignored) { }
                                Toast.makeText(this, "Released", Toast.LENGTH_LONG).show();
                            })
                            .setNegativeButton("Cancel", null)
                            .show();
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    @Override
    protected void onResume() {
        super.onResume();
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
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
