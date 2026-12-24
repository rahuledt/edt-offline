# EDT Offline

The store app for EDT retail: store tablets and TVs, the phone booth, and the online dashboard at **https://edt-offline.vercel.app** (Vercel project `edt-offline`). React + Vite, Vercel functions, Supabase. The anime generator tool is a separate repo.

One Android app (**EDT Offline**) for every store TV and tablet, managed from **https://edt-offline.vercel.app**.

| Where | What |
|---|---|
| `/` (edt-offline) | Dashboard: stores, devices (pair, name, settings, live controls), products (Shopify + your edits + videos), media uploads |
| EDT Offline app → `/device` | A TV or a tablet. First launch shows a pairing code; pair it in the dashboard; it then runs whatever you set |
| `/booth` | Anime booth on a phone. From the QR on a TV in booth mode the portrait also appears on that TV; without it, it's phone-only |

**TVs:** a playlist of videos, slides, the anime booth or standby. When someone taps a product on the linked tablet, the TV plays that product's video (or shows its image, price and key points) and then goes back to its playlist. New booth portraits briefly take over (optional). Videos are saved on the TV so playback survives internet drops, and the TV starts from its last settings when offline.
**Tablets:** product picker, anime booth, or both. Each tablet is linked to one TV.
**Every device has its own ID** (shown as a pairing code until paired). Dashboard changes reach devices within a second (Supabase Realtime), with a one-minute heartbeat as backup. Website deploys reach every device on their own.

### One-time setup

1. **Supabase** (free): create a project at supabase.com.
   - SQL Editor → paste `supabase/schema.sql` → Run.
   - Then run, with your email: `insert into staff (email) values ('you@edtworld.com');`
   - Authentication → Users → **Add user** with that email and a password (that's your dashboard login). Turn **off** "Allow new users to sign up" under Authentication → Sign In / Providers.
2. **Vercel → project `edt-offline`** → Settings → Environment Variables (Production), then redeploy. Also copy `GEMINI_API_KEY` from the generator project (the booth uses it):
   | Name | Value (Supabase → Project Settings → API) |
   |---|---|
   | `VITE_SUPABASE_URL` | Project URL |
   | `VITE_SUPABASE_ANON_KEY` | anon / publishable key |
   | `SUPABASE_URL` | Project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role / secret key — **server only, never share** |
   | `SHOPIFY_STORE_URL` | optional, default `https://edtworld.com` |
3. **Dashboard** (edt-offline.vercel.app): sign in → Stores → add your stores → Products → **Sync from Shopify**, switch on what tablets should show, attach videos → Media → upload brand films and slides.
4. **Devices:** install `EDT-Offline.apk` (GitHub → Releases → `tv-app`) on each TV and tablet → it shows a code → dashboard → Devices → **Add device** → code, TV or tablet, name, store. For a tablet, pick its linked TV.

### Staff on site
- Tablet: hold the **top-right corner 3 s** → staff password → reload, reset & re-pair, **App settings** (kiosk lock, auto-start).
- TV remote: **MENU** (or hold OK 2 s) → kiosk lock, auto-start, reload.
- Dashboard → a device → **Identify** flashes its name on screen.

### Limits worth knowing
- Supabase free: 50 MB per uploaded file, 1 GB storage, 5 GB downloads a month (TVs download each video once). Pro ($25/mo) lifts these.
- Free projects pause after a week with no activity — devices heartbeat every minute, so a live project stays awake.
- Vercel's free Hobby plan is for non-commercial use; in-store use needs Vercel Pro.

### Older routes
`/tv`, `/kiosk`, `/remote` are the first version (direct Wi-Fi link by room name, no dashboard). They still work.

## Deploy

Same flow as the previous version — push the updated files to your existing GitHub repo, Vercel auto-redeploys. The serverless function and env variable (`GEMINI_API_KEY`) are unchanged.

If this is a fresh deploy:

1. `npm install`
2. Push to GitHub
3. Vercel → import repo → add env variable `GEMINI_API_KEY` → deploy

## Brand

- Fonts: IBM Plex Sans (UI) + IBM Plex Mono (labels, buttons, mono-spaced details)
- Palette tokens in `src/App.jsx` under `BRAND`: Everyday Black, Everyday White, Extraordinary Mist, Extraordinary Dune, Extraordinary Clay, Extraordinary Orange
- Logo inlined as SVG component (`EdtBadge`) — scales cleanly, no asset to load

## Saturation

Slider boosts saturation 80–160% (default 115%). Applied via canvas `filter: saturate(N%)` after the image returns from Gemini, so adjustments are instant. The downloaded and printed versions use the current slider value.

## Print mode

Native browser print, not a print-on-demand service. When the user clicks PRINT:
1. CSS `@media print` activates the print stylesheet in `src/index.css`
2. Everything except `#print-frame` is hidden
3. Paper size is set to A6 portrait via `@page`
4. The print frame is positioned at exact 105×148mm
5. The user's print dialog opens — they pick their printer

The downloaded high-res PNG is built on a separate 300 DPI canvas so quality holds for external print shops too.

## Cost

~$0.04 per generation. Saturation changes are free (browser-side).


## Store app v2 (redesign)

- **Tablet** (`/device`, role tablet): attract loop → home → Products · Watch · SUKI hair test · Anime portrait. Hold the top-right corner 3 s → staff password → switch loops, feature a product, control the TV, update the app.
- **TV** (`/device`, role tv): plays its loop (default + time-of-day schedule + standby hours). Takeovers: portrait > hair routine > product / customer video.
- **Phone**: `/booth` (anime portrait from the TV's QR), `/routine?t=…` (SUKI routine from the tablet's QR).
- **Dashboard** (`/`): Overview, Stores & screens, Video library (Instagram / website / uploads / links), Loops (curated or assorted), Products, Hair tests (leads export), Portraits.

Optional environment variables (Vercel → edt-offline):

| Variable | What for |
|---|---|
| `INSTAGRAM_ACCESS_TOKEN` | Import reels — token from the Meta app’s “API setup with Unified login” (`instagram_business_basic`); no Facebook Page needed |
| `INSTAGRAM_USER_ID` | Optional — only for the older Facebook Login setup |
| `SHOPIFY_ADMIN_TOKEN` + `SHOPIFY_ADMIN_DOMAIN` | Also list videos in Shopify Files (UGC), not only product-page videos |
| `LEADS_WEBHOOK_URL` | Forward consented hair-test leads (e.g. the Google Apps Script the website quiz uses) |
| `STAFF_PASSWORD` | Optional: changes the staff password (capitals only) without a code change |
| `HAIR_MODEL` | Gemini model that reads the scope close-ups (default `gemini-3.5-flash`) |

Hair-test close-ups go to the private `hairtests` bucket and are deleted after 24 hours. Readings are levels (light / medium / full, 0–3), never medical claims.

The trichoscope must show up as a camera on the tablet (USB "UVC" scope). If the tablet doesn't list it in the hair test's camera chips, that tablet can't use a USB camera.

### App updates

Website changes reach every screen by themselves (they check `/version.json`). The Android shell only changes rarely; each signed build is copied to `/app.apk` + `/app.json`, and staff update from the tablet's staff panel or the dashboard (Update app) — Android asks for one tap. This needs the `EDT_TV_KEYSTORE_BASE64` / `EDT_TV_KEYSTORE_PASSWORD` repository secrets so every build has the same signature.

## Kiosk lock (store tablets and TVs)

Best: make EDT Offline the **device owner** once per device (needs a laptop with adb, and no Google/Mi account on the device while you run it):

```
adb install EDT-Offline.apk            # or install from /app.apk
adb shell dpm set-device-owner in.edt.tv/.AdminReceiver
```

Then the app locks itself in: no status bar, Home and Recents do nothing, no lock screen, the screen stays on while charging, and app updates install silently. Leaving needs the staff password (staff panel → App settings → turn off Kiosk lock, or Release device before uninstalling). Without device owner the app falls back to Android screen pinning.

## Team attendance

Hidden on purpose: on a store tablet long-press the **EDT logo** for 2 s → name → PIN → selfie. Dashboard → bottom of the sidebar → **Team attendance**. Selfies are private and deleted after 60 days (`ATTENDANCE_PHOTO_DAYS`).

## Insights, offers, send to my phone, compare, reviews

- **Insights** (dashboard): visits, products opened, videos, hair tests, portraits, busy hours, store comparison and offer leads (CSV). Tablets send anonymous taps in small batches (`events` table) — no names or photos.
- **Offers** (dashboard): *Price offer* (lower in-store price on tablets/TV, struck-through old price), *Banner* (welcome/home screen + TV), *Phone code* (store-only Shopify discount code for Send to my phone). Start/end times switch them on and off.
- **Send to my phone** (tablet product page): QR → `/go` page on the customer's phone with the product, the store code (after a mobile number, if the offer asks) and an edtworld.com link that applies the code (`/discount/<code>?redirect=…`, with UTM tags per store). Links are signed so they can't be edited to another store.
- **Compare** (tablet): rows from Dashboard → Products → Compare; a product can also be compared with a typical alternative.
- **Reviews**: rating and count are read from each product page when products sync; featured Loox reviews (4★+) were imported from Shopify and can be hidden per product. Stars show once a product has 5+ reviews.

## Promoters: sales, targets, time off

- **Tablet** (long-press the EDT logo 2 s — a bar shows it's opening → name → PIN): **Check in / out** (selfie, time and the tablet's location) or **My dashboard**. Checking out asks for the day's report: units sold per product, people spoken to, competitor notes. The dashboard shows the monthly target and progress, month-by-month and all-time sales, the month's attendance calendar, and leave / week-off requests with their status.
- **Dashboard → Team**: Attendance (with a map link per check-in), Sales (promoters against target, by product, daily reports and competitor notes, CSV), Time off (approve / reject), Promoters (monthly target in units or ₹, store; moving a promoter to another store is saved in their store history).
- Week off: one day per Monday–Sunday week. Leave: up to 30 days per request. Location needs app 1.0.12+ and the tablet's location switched on.

## Updates, alerts and recovery

- **Updates:** dashboard → Stores & screens → pick a *test screen*. New website versions then reach only that screen until someone presses **Send to all stores**; **Go back** returns every screen to the version before (kept on the screen, `public/sw.js`). With no test screen, all screens follow the newest. The server API is always the newest, so changes to `api/` must keep working with the version before.
- **Alerts and summary:** `api/cron.js` runs every 10 minutes (Vercel cron): offline alerts during each store's hours, hourly clean-up (hair close-ups 24 h, portraits 30 days, selfies 60 days), summary at 09:30 IST. Notifications are browser push; staff switch them on per device on Overview.
- **Recovery:** `src/device/recover.jsx` reloads a broken screen and reports it (`device_errors`); `index.html` restarts a screen whose app never started.
- **No internet:** the staff password can't be checked, so the tablet shows a number and the dashboard gives the matching one-time code (tablet's page → Unlock without internet).
