// Today opens on the visit that's next, end to end. Run after slice.mjs, with DATABASE_URL.
// The owner finishes the 1 PM visit at 3 PM and comes back to Today: the card shown (and its pin)
// must be the 3 PM visit, not the 9 AM one. Today: 9:00 and 13:00 done, 15:00 and 17:00 booked →
// the 3rd card (15:00) is the current one. With every visit done → the last one. Another day →
// the first one. This test's rows are removed at the end.
// Usage: node tests/e2e/today-focus.mjs [baseUrl]
import { chromium } from "playwright";
import postgres from "postgres";

const BASE = process.argv[2] ?? "http://localhost:3000";
const db = postgres(process.env.DATABASE_URL);
const step = (msg) => console.log(`✓ ${msg}`);
const fail = (msg) => {
  throw new Error(msg);
};
const TZ = "America/Los_Angeles";
const la = (k) => new Date(Date.now() + k * 86_400_000).toLocaleDateString("en-CA", { timeZone: TZ });
const at = (date, time) => db`select (${date}::date + ${time}::time) at time zone ${TZ} as t`.then(([r]) => r.t);
const [{ biz, owner }] = await db`select b.id as biz, s.id as owner from businesses b join staff s on s.business_id = b.id
                                  where b.booking_slug = 'woofers' and s.role = 'owner' limit 1`;
const cleanUp = async () => {
  const ids = (await db`select id from clients where business_id = ${biz} and last_name = 'Focustest'`).map((r) => r.id);
  await db`delete from appointments where client_id = any(${ids})`;
  await db`delete from clients where id = any(${ids})`;
};
await cleanUp();

const TODAY = la(0);
const OTHER = la(20);
// Other visits on these days would change the order: this test needs the days to itself.
await db`delete from appointments where staff_id = ${owner}
           and ((start_at at time zone ${TZ})::date = ${TODAY}::date or (start_at at time zone ${TZ})::date = ${OTHER}::date)`;
const [{ id: client }] = await db`insert into clients (business_id, first_name, last_name, phone, zip)
  values (${biz}, 'Fay', 'Focustest', '+16505550501', '94063') returning id`;
const spots = [[37.563, -122.322], [37.555, -122.31], [37.548, -122.3], [37.54, -122.29]];
const visit = async (date, from, to, status, i) => {
  const [a] = await db`insert into appointments (business_id, client_id, staff_id, start_at, end_at, status, zip, lat, lng)
    values (${biz}, ${client}, ${owner}, ${await at(date, from)}, ${await at(date, to)}, ${status}, '94063', ${spots[i][0]}, ${spots[i][1]})
    returning id`;
  return a.id;
};
const ids = [
  await visit(TODAY, "09:00", "11:00", "completed", 0),
  await visit(TODAY, "13:00", "15:00", "completed", 1),
  await visit(TODAY, "15:00", "17:00", "confirmed", 2),
  await visit(TODAY, "17:00", "18:30", "confirmed", 3),
];
await visit(OTHER, "09:00", "11:00", "confirmed", 0);
await visit(OTHER, "13:00", "15:00", "confirmed", 1);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
// The card in view: the one marked current (the first card isn't marked, so "1." then).
const current = async () => {
  await page.getByRole("list", { name: "Visits" }).waitFor();
  await page.waitForTimeout(800);
  return page.evaluate(() => {
    const c = document.querySelector('[role="listitem"][aria-current="true"]');
    return c ? c.textContent.match(/(\d+)\./)?.[1] ?? "?" : "1";
  });
};
try {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', "owner@example.com");
  await page.fill('input[name="password"]', "correct horse battery");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/today/);

  await page.goto(`${BASE}/today?view=map`);
  if ((await current()) !== "3") fail(`Today should open on the 3 PM visit (card 3), shows card ${await current()}`);
  const box = await page.locator('[role="listitem"][aria-current="true"]').boundingBox();
  if (!box || box.x < 0 || box.x + box.width > 390) fail("the 3 PM card should be in view");
  step("Today opens on the next visit (3 PM, card 3), in view");

  await db`update appointments set status = 'completed' where id = any(${ids})`;
  await page.goto(`${BASE}/today?view=map`);
  if ((await current()) !== "4") fail(`with every visit done, Today should show the last one (card 4), shows ${await current()}`);
  step("with every visit done, Today shows the last one");

  await page.goto(`${BASE}/today?date=${OTHER}&view=map`);
  if ((await current()) !== "1") fail(`another day should open on its first visit, shows ${await current()}`);
  step("another day opens on its first visit");

  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("today-focus: all good");
} finally {
  await browser.close();
  await cleanUp();
  await db.end();
}
