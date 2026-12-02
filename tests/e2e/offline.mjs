// Weak or no signal in the van, end to end. Run after slice.mjs (Maria's visit), with
// DATABASE_URL. Today with signal → the service worker saves Today and the day's visits →
// offline: Today and the visit still open (with the "Offline" notice); a screen never opened
// shows the offline page; back online, everything is live again. A slow network (the server
// waking up): after a moment the saved copy shows, marked with its time and usable, and the live
// page replaces it in place when it arrives (no reload: nothing tapped or scrolled is lost).
// Needs a PRODUCTION build for the notices and the slow case (OFFLINE_NOTICE=1 there).
// Usage: [OFFLINE_NOTICE=1] [RELAY_PORT=3099] node tests/e2e/offline.mjs [baseUrl] [screenshotDir]
import net from "node:net";
import { chromium } from "playwright";
import postgres from "postgres";

// The browser's own "offline" switch doesn't reach the service worker, so the test talks to the
// app through a small relay it can cut, like the signal dropping in the van.
const TARGET = new URL(process.argv[2] ?? "http://localhost:3000");
const PORT = Number(process.env.RELAY_PORT ?? 3099);
const sockets = new Set();
let relay;
// Slow: until this time, the server's answers are held back (like a server waking up).
let wakeAt = 0;
const signal = (on) => new Promise((done) => {
  if (!on) {
    for (const s of sockets) s.destroy();
    sockets.clear();
    return relay.close(() => done());
  }
  relay = net.createServer((c) => {
    const up = net.connect(Number(TARGET.port || 80), TARGET.hostname);
    sockets.add(c).add(up);
    c.pipe(up);
    // The server's answer is held in one queue and passed on in order once it's "awake" (separate
    // timers firing in the same millisecond can run out of order and scramble the answer). The
    // browser's side closes only after the queue is empty, or a held answer would be cut off.
    const queue = [];
    let timer = null;
    let upDone = false;
    const end = () => { c.destroy(); up.destroy(); };
    const flush = () => {
      timer = null;
      if (Date.now() < wakeAt) { timer = setTimeout(flush, wakeAt - Date.now()); return; }
      while (queue.length && !c.destroyed) c.write(queue.shift());
      if (upDone) end();
    };
    up.on("data", (d) => {
      queue.push(d);
      if (!timer) flush();
    });
    c.on("error", end).on("close", end);
    up.on("error", end).on("close", () => {
      upDone = true;
      if (!timer) flush();
    });
  }).listen(PORT, "127.0.0.1", () => done());
});
await signal(true);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.argv[3];
const db = postgres(process.env.DATABASE_URL);
const [{ id, date, client }] = await db`select id, client_id as client, to_char(start_at at time zone 'America/Los_Angeles', 'YYYY-MM-DD') as date
                                        from appointments order by created_at limit 1`;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
});
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
const step = (msg) => console.log(`✓ ${msg}`);
const fail = (msg) => {
  throw new Error(msg);
};

await page.goto(`${BASE}/login`);
await page.fill('input[name="email"]', "owner@example.com");
await page.fill('input[name="password"]', "correct horse battery");
await page.click('button[type="submit"]');
await page.waitForURL(/\/today/);
await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 30_000 }).catch(async () => {
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 30_000 });
});
// Open the visit's day (with signal): Today is kept, and its visits are saved in the background.
await page.goto(`${BASE}/today?date=${date}`);
await page.getByText("Maria Lopez").first().waitFor();
const saved = (path) => page.evaluate(async (p) => {
  const cache = await caches.open("woofers-pages-v2");
  return !!(await cache.match(location.origin + p, { ignoreVary: true }));
}, path);
for (let i = 0; i < 40 && !(await saved(`/appointments/${id}`)); i++) await page.waitForTimeout(500);
if (!(await saved(`/appointments/${id}`))) fail("the day's visit should be saved for offline");
if (!(await saved(`/today?date=${date}`))) fail("Today should be saved for offline");
step("with signal: Today and the day's visit are saved on the phone");

await signal(false);
await page.goto(`${BASE}/appointments/${id}`);
await page.getByText("Maria Lopez").first().waitFor();
// The notice needs the app's code saved too, which only a production build does (the dev
// server's files change under the same names, so they're never kept): OFFLINE_NOTICE=1 there.
// The screen's code runs on a saved copy too (the tab bar answers taps).
const usable = (ms) => page.waitForFunction(() => {
  const tab = document.querySelector('nav[aria-label="Main"] a[href="/clients"]');
  return tab && Object.keys(tab).some((k) => k.startsWith("__reactProps"));
}, null, { timeout: ms });
if (process.env.OFFLINE_NOTICE) {
  await page.getByText(/📴 Offline/).waitFor();
  await usable(5000).catch(() => fail("offline: the saved visit's code should run (saved with it)"));
  await page.waitForTimeout(1000);
  if (!(await page.getByText("Maria Lopez").first().isVisible())) fail("offline: the saved visit should stay on screen once its code runs");
}
if (SHOTS) await page.screenshot({ path: `${SHOTS}/O01-offline-visit.png` });
await page.goto(`${BASE}/today?date=${date}`);
await page.getByText("Maria Lopez").first().waitFor();
step("offline: the visit and Today still open, with the Offline notice");

await page.goto(`${BASE}/clients?never=opened`);
await page.getByRole("heading", { name: "You're offline" }).waitFor();
step("offline: a screen never opened shows the offline page");

await signal(true);
await page.goto(`${BASE}/appointments/${id}`);
await page.getByText("Maria Lopez").first().waitFor();
if (process.env.OFFLINE_NOTICE && (await page.getByText(/📴 Offline/).count())) fail("back online, the notice should be gone");
step("back online: live again");

if (process.env.OFFLINE_NOTICE) {
  // Today seen with signal (saved again), then something changes on the server.
  await page.goto(`${BASE}/today?date=${date}`);
  await page.getByText("Maria Lopez").first().waitFor();
  await page.waitForTimeout(500);
  await db`update clients set last_name = 'Lopez Live' where id = ${client}`;
  // The server takes 4 s to answer, longer than the wait for the network.
  wakeAt = Date.now() + 4000;
  const t0 = Date.now();
  await page.goto(`${BASE}/today?date=${date}`, { waitUntil: "commit" });
  const notice = page.getByText(/saved copy from \d{1,2}:\d{2}/).first();
  await notice.waitFor({ timeout: 10_000 }).catch(() => fail("slow network: the saved copy should show, marked with its time"));
  const shown = Date.now() - t0;
  if (shown > 2500) fail(`slow network: the saved copy should show within 2.5 s, not ${shown} ms`);
  // Usable: the screen's code runs on the saved copy (the tab bar answers taps).
  await usable(3000).catch(() => fail("slow network: the saved copy should be usable (its code running)"));
  await page.evaluate(() => { window.__samePage = true; });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/O02-slow-saved-copy.png` });
  step(`slow network: the saved copy shows after ${shown} ms, marked with its time, and is usable`);
  await page.getByText("Maria Lopez Live").first().waitFor({ timeout: 15_000 })
    .catch(() => fail("slow network: the live page should replace the saved copy when it arrives"));
  if (!(await page.evaluate(() => window.__samePage === true))) fail("slow network: the live page should come in place, not with a reload");
  await page.getByText(/saved copy from/).waitFor({ state: "detached", timeout: 5000 })
    .catch(() => fail("slow network: the saved-copy notice should go once the live page is in"));
  step(`slow network: the live page replaced it in place after ${Date.now() - t0} ms`);
}

await db.end();
await browser.close();
await signal(false);
console.log("All good.");
