package in.edt.tv;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.PowerManager;

/** Turns the screen back on at the tablet's "on" time (Dashboard → tablet → Screen on & off). */
public class WakeReceiver extends BroadcastReceiver {
    private static PendingIntent intent(Context c) {
        return PendingIntent.getBroadcast(c, 77, new Intent(c, WakeReceiver.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void schedule(Context c, long at) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        try {
            am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, null), intent(c)); // on time even in deep sleep
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent(c));
        }
    }

    static void cancel(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am != null) am.cancel(intent(c));
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context context, Intent i) {
        try {
            PowerManager pm = context.getSystemService(PowerManager.class);
            PowerManager.WakeLock w = pm.newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP, "edt:wake");
            w.acquire(20000);
        } catch (Exception ignored) { }
        try {
            context.startActivity(new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP));
        } catch (Exception ignored) { }
    }
}
