// Sends the "here's the product you looked at" WhatsApp message through Sagepilot.
// Needs four settings on Vercel; without them nothing is sent and the tablet shows the QR instead.
//   SAGEPILOT_API_KEY        Settings → API Details → workspace API key
//   SAGEPILOT_WORKSPACE_ID   same page
//   SAGEPILOT_CHANNEL_ID     Settings → API Details → Channels (the WhatsApp number that sends)
//   SAGEPILOT_TEMPLATE       the approved template's exact name
// Optional: SAGEPILOT_TEMPLATE_BUTTON = cta (default: Sagepilot's dynamic button, gets the whole link)
//           | suffix (a plain WhatsApp URL button ending in {{1}}, gets the part after /go?) | none
const env = (k) => (process.env[k] || '').trim();

export const whatsappReady = () => Boolean(env('SAGEPILOT_API_KEY') && env('SAGEPILOT_WORKSPACE_ID') && env('SAGEPILOT_CHANNEL_ID') && env('SAGEPILOT_TEMPLATE'));

// phone: 10-digit Indian mobile. Template body: {{1}} first name, {{2}} product name.
export async function sendProductLink({ phone, name, productTitle, url }) {
  if (!whatsappReady()) return { status: 'off' };
  const button = env('SAGEPILOT_TEMPLATE_BUTTON') || 'cta';
  const parameters = [{ type: 'body', parameters: [{ type: 'text', text: (name || 'there').split(/\s+/)[0].slice(0, 40) }, { type: 'text', text: String(productTitle || 'product').slice(0, 60) }] }];
  if (button !== 'none') parameters.push({ type: 'button', sub_type: 'url', index: 0, parameters: [{ type: 'text', text: button === 'suffix' ? url.split('/go?')[1] || '' : encodeURIComponent(url) }] });
  const stop = new AbortController(); const t = setTimeout(() => stop.abort(), 9000);
  try {
    const r = await fetch('https://api.sagepilot.ai/send-whatsapp-template', {
      method: 'POST', signal: stop.signal,
      headers: { Authorization: `Bearer ${env('SAGEPILOT_API_KEY')}`, 'X-SP-Workspace-Id': env('SAGEPILOT_WORKSPACE_ID'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel_id: env('SAGEPILOT_CHANNEL_ID'), customer_phone: `91${phone}`, message_type: 'template', template_name: env('SAGEPILOT_TEMPLATE'), customer_name: name || 'Store visitor', parameter_type: 'list', parameters }),
    });
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* not JSON */ }
    if (r.ok && j?.success !== false) return { status: 'sent', id: j?.message_id || null };
    return { status: 'failed', error: `${r.status} ${(j?.message || j?.error || text || '').toString().slice(0, 300)}` };
  } catch (e) {
    return { status: 'failed', error: e.name === 'AbortError' ? 'Sagepilot took too long' : String(e.message || e).slice(0, 300) };
  } finally { clearTimeout(t); }
}
