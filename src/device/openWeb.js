// Opens a page of the online store inside the tablet app (native viewer in
// the EDT Offline app, 1.0.5+). In a plain browser it opens a new tab.
export const canOpenWeb = () => {
  const app = typeof window !== 'undefined' ? window.EDTApp : null;
  if (!app) return true;
  return typeof app.openWeb === 'function';
};

export function openWeb(url, title = '', idleSeconds = 90, onClose) {
  const app = window.EDTApp;
  if (app && typeof app.openWeb === 'function') {
    window.__edtWebClosed = () => { window.__edtWebClosed = null; onClose?.(); };
    app.openWeb(url, title, Math.round(idleSeconds));
    return true;
  }
  window.open(url, '_blank', 'noopener');
  onClose?.();
  return false;
}
