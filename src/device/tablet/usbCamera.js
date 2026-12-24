// Android only lets an app use a USB camera (hair scope, thermal camera) when the
// app also holds the ordinary Camera permission; without it, USB access is refused
// at once and nothing is shown on screen. Opening the tablet's own camera for a
// moment makes Android ask for that permission; then the USB camera can be tried again.
// Returns true when the Camera permission is there.
export async function askCameraPermission() {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    s.getTracks().forEach((t) => t.stop());
    return true;
  } catch (e) {
    return !(e?.name === 'NotAllowedError' || e?.name === 'SecurityError');
  }
}
