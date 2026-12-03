package in.edt.tv;

import android.app.admin.DeviceAdminReceiver;

/**
 * Lets EDT Offline become the device owner of a store tablet/TV, so it can run
 * as a real kiosk: nobody can leave the app, open settings or pull down the
 * status bar without the staff PIN. Set once per device from a laptop:
 *   adb shell dpm set-device-owner in.edt.tv/.AdminReceiver
 */
public class AdminReceiver extends DeviceAdminReceiver { }
