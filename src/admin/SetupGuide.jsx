// Dashboard → Stores & screens → Setup guide: how to set up a new tablet or TV,
// with the laptop commands ready to copy.
import React, { useState } from 'react';
import { Check, Copy, Plus } from 'lucide-react';
import { C, MONO, Data, Text, Btn } from '../ui/kit.jsx';
import { Sheet, Segmented, Notice } from './dui.jsx';

function Cmd({ children }) {
  const [ok, setOk] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(children); setOk(true); setTimeout(() => setOk(false), 1800); } catch { window.prompt('Copy this', children); }
  };
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', background: C.ch, color: C.wh, minWidth: 0 }}>
      <code style={{ ...MONO, flex: 1, minWidth: 0, padding: '12px 14px', fontSize: 13, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'all' }}>{children}</code>
      <button type="button" onClick={copy} aria-label="Copy command" style={{ flex: 'none', width: 48, border: 0, borderLeft: '1px solid #3A3A36', background: 'transparent', color: C.wh, display: 'grid', placeItems: 'center', cursor: 'pointer' }}>{ok ? <Check size={16} /> : <Copy size={16} />}</button>
    </div>
  );
}

const P = ({ children }) => <Text size={15} lh={1.5}>{children}</Text>;
const Note = ({ children }) => <Text size={13} color={C.clay} lh={1.5}>{children}</Text>;

function Steps({ list }) {
  const [done, setDone] = useState({});
  return (
    <div>
      {list.map(([title, body], i) => (
        <div key={title} style={{ display: 'flex', gap: 14, padding: '18px 0', borderTop: `1px solid ${C.line}` }}>
          <button type="button" role="checkbox" aria-checked={Boolean(done[i])} aria-label={`Step ${i + 1} done`} onClick={() => setDone((x) => ({ ...x, [i]: !x[i] }))}
            style={{ ...MONO, flex: 'none', width: 32, height: 32, border: `1px solid ${done[i] ? C.ok : C.ch}`, background: done[i] ? C.ok : C.wh, color: done[i] ? C.wh : C.ch, fontSize: 13, display: 'grid', placeItems: 'center', cursor: 'pointer' }}>{done[i] ? <Check size={16} /> : i + 1}</button>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Text size={18} weight={500} lh={1.3} color={done[i] ? C.clay : C.ch}>{title}</Text>
            {!done[i] && body}
          </div>
        </div>
      ))}
    </div>
  );
}

function Fold({ title, children }) {
  return (
    <details style={{ borderTop: `1px solid ${C.line}`, padding: '14px 0' }}>
      <summary style={{ cursor: 'pointer', listStyle: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}><Text size={15} weight={500} lh={1.3}>{title}</Text><Plus size={16} /></summary>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 12 }}>{children}</div>
    </details>
  );
}

export default function SetupGuide({ onClose, onAdd }) {
  const [kind, setKind] = useState('tablet');
  const add = <div><Btn kind="dark" h={44} icon={<Plus size={16} />} onClick={onAdd}>Add screen</Btn></div>;
  return (
    <Sheet title="Set up a new screen" eyebrow="Setup guide" onClose={onClose} width={720}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Segmented value={kind} onChange={setKind} options={[['tablet', 'Tablet'], ['tv', 'TV']]} />
        {kind === 'tablet' ? <>
          <Notice>About 15 minutes. You need the tablet, a laptop and a USB cable. Tap a number when a step is done.</Notice>
          <Steps list={[
            ['Start with no accounts on the tablet', <>
              <P>Use a new or factory-reset tablet and skip the Google and Mi sign-in. On a tablet already in use, remove every account in Settings → Accounts.</P>
              <Note>Step 5 fails if even one account is left. Connect the tablet to the store Wi-Fi now.</Note>
            </>],
            ['Turn on USB debugging', <>
              <P>Settings → About tablet: tap <b>OS version</b> (or Build number) 7 times. Then Additional settings → Developer options: turn on <b>USB debugging</b>.</P>
              <Note>On Xiaomi, also turn on “USB debugging (Security settings)” if it’s there. It may ask for a Mi login: sign in, turn it on, then sign out again.</Note>
            </>],
            ['Get the laptop ready (first time only)', <>
              <P>Mac: run this in Terminal.</P>
              <Cmd>brew install android-platform-tools</Cmd>
              <Note>Windows: download “SDK Platform-Tools” from developer.android.com and open a terminal in that folder.</Note>
              <P>Connect the tablet with the cable and tap <b>Allow</b> on it. This should list one device:</P>
              <Cmd>adb devices</Cmd>
            </>],
            ['Install the app', <>
              <div><a href="/app.apk" style={{ color: C.ch }}><Text size={15}>Download EDT-Offline.apk</Text></a></div>
              <Cmd>adb install -r ~/Downloads/EDT-Offline.apk</Cmd>
            </>],
            ['Lock it to the app (device owner)', <>
              <Cmd>adb shell dpm set-device-owner in.edt.tv/.AdminReceiver</Cmd>
              <P>It should answer <b>Success</b>. This gives the kiosk lock, updates without any taps, and the screen on and off times.</P>
            </>],
            ['Allow camera, location and Bluetooth', <>
              <Cmd>{'adb shell "pm grant in.edt.tv android.permission.CAMERA; pm grant in.edt.tv android.permission.ACCESS_FINE_LOCATION; pm grant in.edt.tv android.permission.BLUETOOTH_SCAN; pm grant in.edt.tv android.permission.BLUETOOTH_CONNECT"'}</Cmd>
              <Note>Or on the tablet: Settings → Apps → EDT Offline → Permissions. The hair scope and thermal camera don’t work without the Camera permission.</Note>
            </>],
            ['Pair it with the dashboard', <>
              <P>Open EDT Offline on the tablet. It shows a 6-letter code. Press Add screen, type the code, pick Tablet and its store.</P>
              {add}
            </>],
            ['Choose what it shows', <>
              <P>On the tablet’s page here: modules, welcome style and loop, what a touch opens, orientation, brightness, linked TV, and <b>Screen on &amp; off</b> times. Press Save.</P>
              <Note>Check that the page says “Silent updates: on” and “Kiosk lock: on”.</Note>
            </>],
            ['Plug in the extras and test', <>
              <P>Hair scope or thermal camera: plug it in, open the test, tap Allow if asked. Lights: Lights section → Add more lights, with the light apps closed on nearby phones.</P>
              <P>Leave the tablet on its charger, then turn USB debugging off.</P>
            </>],
          ]} />
          <div style={{ marginTop: 8 }}>
            <Data size={11} color={C.ch}>If something goes wrong</Data>
            <div style={{ marginTop: 10 }}>
              <Fold title="“There are already some accounts on the device”"><P>An account is still signed in. Remove it in Settings → Accounts, or factory reset, then run step 5 again.</P></Fold>
              <Fold title="“There are already several users on the device”"><P>Remove the guest or second user, Second space (Xiaomi), Secure Folder (Samsung) or a work profile, then run step 5 again.</P></Fold>
              <Fold title="“Not allowed” or a security error on Xiaomi"><P>Turn on “USB debugging (Security settings)” in Developer options (step 2), then sign out of the Mi account and try again.</P></Fold>
              <Fold title="The tablet isn’t listed by adb devices"><P>Try another cable (some only charge), unlock the tablet, and look for the Allow pop-up.</P></Fold>
              <Fold title="The hair scope or thermal camera isn’t found"><P>Check the Camera permission (step 6), then unplug it and plug it in again. Tap Allow when the tablet asks.</P></Fold>
              <Fold title="How do staff leave the kiosk lock?"><P>Hold the top-right corner of the tablet for 3 seconds, enter the staff password, then App settings. Or use “Turn kiosk lock off” on the tablet’s page here. No internet? After pressing Unlock the tablet offers a number; get the code for it on the tablet’s page here, under Unlock without internet.</P></Fold>
              <Fold title="Removing a tablet for good"><P>Use “Release device” on its page, then Remove. Release gives up the lock and silent updates, and getting them back means doing steps 1 to 5 again.</P></Fold>
            </div>
          </div>
        </> : (
          <Steps list={[
            ['Install the app on the TV', <><P>In the TV’s browser (or the Downloader app) open this address and install it. Allow installs from that app if the TV asks.</P><Cmd>store.edtlife.com/app.apk</Cmd></>],
            ['Pair it with the dashboard', <><P>Open EDT Offline. The TV shows a 6-letter code. Press Add screen, type the code, pick TV and its store.</P>{add}</>],
            ['Choose what it plays', <P>On the TV’s page here: style, loop, times of day, and “Standby outside store hours”.</P>],
            ['Link it to a tablet', <P>Open the tablet’s page → Attract loop &amp; TV → Linked TV. Products opened on the tablet then show on this TV.</P>],
            ['Check updates', <Note>On the remote, press MENU (or hold OK for 2 seconds) and enter the staff password for app settings. App updates ask for one OK on the TV.</Note>],
          ]} />
        )}
      </div>
    </Sheet>
  );
}
