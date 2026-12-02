// Service worker for the owner app.
// 1. Push notifications (open the right screen when tapped).
// 2. Works with a weak or no signal in the van: the team's screens (Today, Calendar, visits,
//    clients…) are kept as they were last seen. A screen comes from the network when it answers
//    within a moment; when the network is down or clearly slow, the saved copy shows, marked with
//    its time, and the page puts the live one in place once the network has answered (no reload).
//    Nothing is kept for the client pages, logins or anything sent (payments, bookings always
//    need the network).

const PAGES = "woofers-pages-v2";
const STATIC = "woofers-static-v1";
// Only screens to look at (never forms: an old copy of a form could save old data).
const OWNER = /^\/(today|calendar|requests|waitlist|clients|appointments\/[0-9a-f-]{36}|clients\/[0-9a-f-]{36})$/;
// How long to wait for the network before showing the saved copy: a working network answers
// well within it, so the saved copy (older data) only shows when the network is clearly slow.
const WAIT_MS = 1200;
const MAX_PAGES = 80;
// In development (sw.js?dev=1) built files keep their names while they change: never keep them.
const DEV = new URL(self.location.href).searchParams.get("dev") === "1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("woofers-") && k !== PAGES && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Screens shown from the saved copy while the network was slow: url → the network's answer
// ("live" once it has answered, "offline" if it failed). The page asks for it (below).
const late = new Map();

self.addEventListener("message", (event) => {
  const m = event.data;
  if (m?.type !== "live?" || !event.source) return;
  const answer = late.get(m.url);
  // Unknown (this worker was restarted since): the page fetches the live one itself.
  event.waitUntil((answer ?? Promise.resolve("unknown")).then((state) => event.source.postMessage({ type: state, url: m.url })));
});

async function keep(request, response) {
  const cache = await caches.open(PAGES);
  await cache.put(request.url, response);
  const keys = await cache.keys();
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_PAGES))) await cache.delete(old);
}

// The saved copy says so at the top (written into the page, so it shows even before the app's
// code has started). The app's notice takes over once it runs, from what the script below says
// (React drops the written notice when it takes over the page).
async function withNotice(saved, offline) {
  const at = saved.headers.get("date");
  const when = at ? new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : null;
  const text = `${offline ? "📴 Offline" : "📶 Weak signal"} · ${when ? `saved copy from ${when}` : "showing what's saved"}${offline ? "" : " · updating…"}`;
  const info = `<script>self.__woofersSavedCopy=${JSON.stringify({ at, offline })}</script>`;
  const banner = info + `<div id="woofers-saved-copy" role="status" style="position:fixed;left:0;right:0;top:0;z-index:60;display:flex;justify-content:center;padding:calc(env(safe-area-inset-top) + 8px) 16px 0;pointer-events:none">` +
    `<p style="margin:0;border-radius:999px;background:#132039;color:#f7e7a1;font:700 12px system-ui;padding:6px 16px;box-shadow:0 4px 12px rgb(0 0 0/.25);outline:1px solid #d4af37">${text}</p></div>`;
  const html = (await saved.text()).replace(/<body([^>]*)>/, (m) => m + banner);
  const headers = new Headers(saved.headers);
  headers.delete("content-length");
  return new Response(html, { status: 200, headers });
}

const OFFLINE_PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline · Woofers</title><body style="font-family:system-ui;background:#f3f5f8;color:#132039;padding:2rem;text-align:center">
<h1 style="font-size:1.4rem">You're offline</h1><p>This screen wasn't saved on this phone yet.</p>
<p>Open Today once with signal and the day's visits are kept for the road.</p>
<p><a href="/today" style="color:#12305a;font-weight:700">Try Today</a></p></body>`;

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Logging out (or in) forgets every saved screen.
  if (req.mode === "navigate" && url.pathname === "/login") {
    event.waitUntil(caches.delete(PAGES));
    return;
  }

  // Built files never change (their names do): from the phone first.
  if (url.pathname.startsWith("/_next/static/") && !DEV) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  const warm = req.headers.get("x-woofers-warm") === "1";
  if (!OWNER.test(url.pathname) || (req.mode !== "navigate" && !warm)) return;

  event.respondWith((async () => {
    // The page shows as it arrives; the copy is saved alongside, without holding it up.
    const network = fetch(req).then((res) => {
      if (res.ok && (res.headers.get("content-type") || "").includes("text/html") && !res.redirected) {
        event.waitUntil(keep(req, res.clone()).catch(() => null));
      }
      return res;
    });
    if (warm) return network;
    const saved = await caches.match(req.url, { ignoreVary: true });
    if (!saved) {
      return network.catch(() => new Response(OFFLINE_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
    }
    // Network first, but don't keep the groomer waiting: after a moment, the saved copy.
    const answer = await Promise.race([
      network.then((res) => ({ res }), () => ({ offline: true })),
      new Promise((r) => setTimeout(() => r({ slow: true }), WAIT_MS)),
    ]);
    if (answer.res) return answer.res;
    if (answer.slow) {
      // The page asks when the network has answered, then puts the live screen in place.
      const state = network.then(() => "live", () => "offline");
      late.set(req.url, state);
      event.waitUntil(state.then(() => setTimeout(() => late.delete(req.url), 60_000)));
    }
    return withNotice(saved, !answer.slow);
  })());
});

// ---------- Push notifications ----------

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Woofers", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Woofers Dog Spa", {
      body: data.body || "",
      icon: "/apple-icon.png",
      badge: "/apple-icon.png",
      data: { url: data.url || "/today" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/today", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if ("focus" in w) {
          w.navigate(url);
          return w.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
