package in.edt.tv;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.UUID;

/**
 * Bluetooth lights (LED strips under the products). This class only finds nearby
 * Bluetooth devices and passes bytes to them; what the bytes mean is decided by the
 * page, so new kinds of light never need an app update.
 */
@SuppressLint("MissingPermission")
class BleLights {
    static final int REQ = 44;
    private final Activity activity;
    private final WebView web;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final LinkedHashMap<String, Object[]> found = new LinkedHashMap<>(); // address → {name, rssi}
    private final HashMap<String, Link> links = new HashMap<>();
    private final ArrayDeque<String> log = new ArrayDeque<>();
    private final long born = System.currentTimeMillis();
    private boolean scanning = false;
    private boolean wantScan = false;
    private ScanCallback scanCb;

    BleLights(Activity activity, WebView web) { this.activity = activity; this.web = web; }

    private void note(String s) {
        synchronized (log) { log.addLast(((System.currentTimeMillis() - born) / 1000) + "s " + s); while (log.size() > 40) log.removeFirst(); }
    }

    private boolean allowed() {
        if (Build.VERSION.SDK_INT >= 31) {
            return activity.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED
                    && activity.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
        }
        return activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void ask() {
        if (Build.VERSION.SDK_INT >= 31) activity.requestPermissions(new String[] { Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT }, REQ);
        else activity.requestPermissions(new String[] { Manifest.permission.ACCESS_FINE_LOCATION }, REQ);
    }

    void onPermission() {
        note("permission " + (allowed() ? "granted" : "refused"));
        if (allowed() && wantScan) scan(); else emit();
        wantScan = false;
    }

    private BluetoothAdapter adapter() {
        try {
            BluetoothManager m = (BluetoothManager) activity.getSystemService(Context.BLUETOOTH_SERVICE);
            return m == null ? null : m.getAdapter();
        } catch (Throwable t) { return null; }
    }

    /** Look for nearby Bluetooth devices for a few seconds, then tell the page. */
    void scan() {
        main.post(() -> {
            try {
                if (!allowed()) { wantScan = true; note("asking for permission"); ask(); return; }
                BluetoothAdapter a = adapter();
                if (a == null || !a.isEnabled()) { note("bluetooth is off"); emit(); return; }
                if (scanning) return;
                BluetoothLeScanner s = a.getBluetoothLeScanner();
                if (s == null) { note("no scanner"); emit(); return; }
                scanCb = new ScanCallback() {
                    @Override public void onScanResult(int type, ScanResult r) {
                        try {
                            BluetoothDevice d = r.getDevice();
                            String name = r.getScanRecord() == null ? null : r.getScanRecord().getDeviceName();
                            if (name == null) { try { name = d.getName(); } catch (Throwable ignored) { } }
                            synchronized (found) {
                                // A light can send its name in one packet and not the next: keep the name once seen.
                                Object[] was = found.get(d.getAddress());
                                if ((name == null || name.isEmpty()) && was != null) name = (String) was[0];
                                found.put(d.getAddress(), new Object[] { name == null ? "" : name, r.getRssi() });
                            }
                        } catch (Throwable ignored) { }
                    }
                    @Override public void onScanFailed(int code) { note("scan failed " + code); scanning = false; emit(); }
                };
                synchronized (found) { found.clear(); }
                scanning = true;
                // Stop half-made connections so the radio only searches.
                for (Link l : links.values()) if ("connecting".equals(l.state)) { l.drop(); l.tries = 0; }
                // Full-speed search: the low-power default can miss a light that only advertises now and then.
                android.bluetooth.le.ScanSettings set = new android.bluetooth.le.ScanSettings.Builder()
                        .setScanMode(android.bluetooth.le.ScanSettings.SCAN_MODE_LOW_LATENCY).build();
                s.startScan(null, set, scanCb);
                note("scan started");
                main.postDelayed(() -> {
                    try { s.stopScan(scanCb); } catch (Throwable ignored) { }
                    scanning = false;
                    note("scan done, " + found.size() + " devices");
                    for (Link l : links.values()) if (!l.queue.isEmpty() && "idle".equals(l.state)) l.pump();
                    emit();
                }, 14000);
            } catch (Throwable t) { scanning = false; note("scan error " + t); emit(); }
        });
    }

    /** Send one or more comma-separated hex frames to a characteristic of a device, connecting first if needed. */
    void write(String address, String uuid, String frames) {
        main.post(() -> {
            try {
                if (!allowed()) { note("write without permission"); ask(); return; }
                String key = address.toUpperCase();
                Link l = links.get(key);
                if (l == null) { l = new Link(key); links.put(key, l); }
                l.uuid = UUID.fromString(uuid);
                if (l.queue.size() > 24) l.queue.clear(); // never fall far behind
                for (String f : frames.split(",")) { byte[] b = hex(f.trim()); if (b.length > 0) l.queue.addLast(b); }
                l.tries = 0;
                l.pump();
            } catch (Throwable t) { note("write error " + t); }
        });
    }

    private static byte[] hex(String s) {
        int n = s.length() / 2;
        byte[] b = new byte[n];
        for (int i = 0; i < n; i++) b[i] = (byte) Integer.parseInt(s.substring(i * 2, i * 2 + 2), 16);
        return b;
    }

    private class Link extends BluetoothGattCallback {
        final String address;
        final ArrayDeque<byte[]> queue = new ArrayDeque<>();
        BluetoothGatt gatt;
        BluetoothGattCharacteristic ch;
        UUID uuid;
        String state = "idle"; // idle | connecting | ready | nochar
        String chars = "";
        boolean busy = false;
        int tries = 0;
        long sent = 0;

        Link(String address) { this.address = address; }

        void pump() {
            if ("idle".equals(state)) { connect(); return; }
            if (!"ready".equals(state) || busy || queue.isEmpty() || gatt == null) return;
            if (ch == null || !ch.getUuid().equals(uuid)) { ch = find(uuid); if (ch == null) { state = "nochar"; note(address + " has no " + uuid); queue.clear(); return; } }
            byte[] b = queue.pollFirst();
            try {
                boolean quiet = (ch.getProperties() & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0;
                ch.setWriteType(quiet ? BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE : BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
                ch.setValue(b);
                busy = gatt.writeCharacteristic(ch);
                if (busy) sent++;
            } catch (Throwable t) { busy = false; note(address + " write failed " + t); }
            // Safety net: some phones never call back for writes without a response.
            main.postDelayed(() -> { busy = false; pump(); }, 70);
        }

        BluetoothGattCharacteristic find(UUID u) {
            for (BluetoothGattService s : gatt.getServices()) { BluetoothGattCharacteristic c = s.getCharacteristic(u); if (c != null) return c; }
            return null;
        }

        void connect() {
            // Connecting while searching makes the search miss lights: wait for it to finish.
            if (scanning) { main.postDelayed(this::connect, 3000); return; }
            try {
                BluetoothAdapter a = adapter();
                if (a == null || !a.isEnabled()) { note("bluetooth is off"); return; }
                if (tries++ > 3) { note(address + " gave up connecting"); queue.clear(); return; }
                state = "connecting";
                note(address + " connecting");
                final BluetoothGatt mine = gatt = a.getRemoteDevice(address).connectGatt(activity, false, this, BluetoothDevice.TRANSPORT_LE);
                main.postDelayed(() -> { if ("connecting".equals(state) && gatt == mine) { note(address + " connect timed out"); drop(); if (!queue.isEmpty()) pump(); } }, 12000);
            } catch (Throwable t) { state = "idle"; note(address + " connect error " + t); }
        }

        void drop() {
            try { if (gatt != null) { gatt.disconnect(); gatt.close(); } } catch (Throwable ignored) { }
            gatt = null; ch = null; busy = false; state = "idle";
        }

        @Override public void onConnectionStateChange(BluetoothGatt g, int status, int now) {
            main.post(() -> {
                if (g != gatt) { try { g.close(); } catch (Throwable ignored) { } return; }
                if (now == BluetoothProfile.STATE_CONNECTED) { note(address + " connected"); try { g.discoverServices(); } catch (Throwable t) { drop(); } }
                else if (now == BluetoothProfile.STATE_DISCONNECTED) {
                    note(address + " disconnected (" + status + ")");
                    drop();
                    if (!queue.isEmpty()) main.postDelayed(this::pump, 600);
                    emit();
                }
            });
        }

        @Override public void onServicesDiscovered(BluetoothGatt g, int status) {
            main.post(() -> {
                if (g != gatt) return;
                StringBuilder b = new StringBuilder();
                try { for (BluetoothGattService s : g.getServices()) for (BluetoothGattCharacteristic c : s.getCharacteristics()) b.append(c.getUuid().toString(), 4, 8).append('/').append(c.getProperties()).append(' '); } catch (Throwable ignored) { }
                chars = b.toString().trim();
                state = "ready";
                tries = 0;
                note(address + " ready: " + chars);
                emit();
                pump();
            });
        }

        @Override public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int status) {
            main.post(() -> { busy = false; pump(); });
        }
    }

    /** Forget every connection except these lights (comma-separated), e.g. devices only tried once. */
    void keep(String addresses) {
        main.post(() -> {
            java.util.HashSet<String> want = new java.util.HashSet<>();
            for (String a : String.valueOf(addresses).split(",")) if (!a.trim().isEmpty()) want.add(a.trim().toUpperCase());
            java.util.Iterator<java.util.Map.Entry<String, Link>> it = links.entrySet().iterator();
            int n = 0;
            while (it.hasNext()) {
                java.util.Map.Entry<String, Link> e = it.next();
                if (want.contains(e.getKey().toUpperCase())) continue;
                e.getValue().queue.clear(); e.getValue().drop(); it.remove(); n++;
            }
            if (n > 0) note("forgot " + n + " devices that aren't lights");
        });
    }

    String status() {
        try {
            JSONObject o = new JSONObject();
            BluetoothAdapter a = adapter();
            o.put("allowed", allowed());
            o.put("on", a != null && a.isEnabled());
            o.put("scanning", scanning);
            JSONArray f = new JSONArray();
            synchronized (found) {
                for (String k : found.keySet()) { Object[] v = found.get(k); JSONObject d = new JSONObject(); d.put("address", k); d.put("name", v[0]); d.put("rssi", v[1]); f.put(d); }
            }
            o.put("found", f);
            JSONArray ls = new JSONArray();
            for (Link l : links.values()) { JSONObject d = new JSONObject(); d.put("address", l.address); d.put("state", l.state); d.put("chars", l.chars); d.put("sent", l.sent); ls.put(d); }
            o.put("links", ls);
            JSONArray lg = new JSONArray();
            synchronized (log) { for (String s : log) lg.put(s); }
            o.put("log", lg);
            return o.toString();
        } catch (Throwable t) { return "{}"; }
    }

    private void emit() {
        final String s = status();
        main.post(() -> { try { web.evaluateJavascript("window.__edtBle && window.__edtBle(" + s + ")", null); } catch (Throwable ignored) { } });
    }
}
