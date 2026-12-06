package in.edt.tv;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Updates the app itself from inside the app (no Play Store, no file manager):
 * downloads the newest APK from our own site and hands it to Android's package
 * installer. Android shows one "Update" confirmation; staff tap it once.
 * The first time, Android asks to allow "Install unknown apps" for EDT Offline.
 */
public final class Updater {
    private Updater() { }

    public static void install(Activity activity, String apkUrl, boolean deviceOwner) {
        if (!apkUrl.startsWith(BuildConfig.APP_URL.replace("/device", "/"))) {
            toast(activity, "Update link not trusted");
            return;
        }
        // As device owner the update installs silently; otherwise Android asks staff once.
        if (!deviceOwner && !activity.getPackageManager().canRequestPackageInstalls()) {
            toast(activity, "Allow EDT Offline to install updates, then tap Update again");
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.getPackageName()));
            try { activity.startActivity(i); } catch (Exception ignored) { }
            return;
        }
        toast(activity, "Downloading update…");
        new Thread(() -> {
            try {
                PackageInstaller installer = activity.getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(activity.getPackageName());
                if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                int id = installer.createSession(params);
                try (PackageInstaller.Session session = installer.openSession(id)) {
                    HttpURLConnection c = (HttpURLConnection) new URL(apkUrl).openConnection();
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(60000);
                    try (InputStream in = c.getInputStream(); OutputStream out = session.openWrite("edt-offline.apk", 0, -1)) {
                        byte[] buf = new byte[65536];
                        int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                        session.fsync(out);
                    }
                    Intent done = new Intent(activity, InstallResult.class);
                    int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                    PendingIntent pi = PendingIntent.getBroadcast(activity, id, done, flags);
                    session.commit(pi.getIntentSender());
                }
            } catch (Exception e) {
                activity.runOnUiThread(() -> toast(activity, "Update failed: " + e.getMessage()));
            }
        }).start();
    }

    private static void toast(Context c, String m) { Toast.makeText(c, m, Toast.LENGTH_LONG).show(); }

    /** Android asks for the user's OK through this; we show its confirm screen. */
    public static class InstallResult extends BroadcastReceiver {
        @Override
        public void onReceive(Context context, Intent intent) {
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if (confirm != null) {
                    confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    try { context.startActivity(confirm); } catch (Exception ignored) { }
                }
            } else if (status == PackageInstaller.STATUS_SUCCESS) {
                // The new version is in: open it again straight away (a silent update
                // otherwise leaves the tablet on the lock screen or launcher).
                Intent open = new Intent(context, MainActivity.class);
                open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                try { context.startActivity(open); } catch (Exception ignored) { }
            } else {
                String msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                Toast.makeText(context, "Update not installed" + (msg != null ? ": " + msg : ""), Toast.LENGTH_LONG).show();
            }
        }
    }
}
