// Accepting an online request opens a review screen first: the client, the services, the price and
// the date and time, which the groomer can change (the client agreed to another time on the phone).
// The client then gets one "booked" message, with the final time, and nothing about the old one.
// Run after slice.mjs, with DATABASE_URL set.
// Usage: node tests/e2e/accept-request.mjs [baseUrl]
import { chromium } from "playwright";
import postgres from "postgres";

const BASE = process.argv[2] ?? "http://localhost:3000";
const db = postgres(process.env.DATABASE_URL);
const step = (m) => console.log(`✓ ${m}`);
const fail = (m) => { throw new Error(m); };

const [{ biz, owner, tz }] = await db`select b.id as biz, s.id as owner, b.timezone as tz from businesses b join staff s on s.business_id = b.id
                                      where b.booking_slug = 'woofers' and s.role = 'owner' limit 1`;
const [svc] = await db`select id from services where business_id = ${biz} limit 1`;
const ymdIn = async (n) => (await db`select to_char((now() at time zone ${tz})::date + ${n}::int, 'YYYY-MM-DD') as d`)[0].d;
const at = (date, time) => db`select (${date}::date + ${time}::time) at time zone ${tz} as t`.then(([r]) => r.t);
const local = (id) => db`select to_char(start_at at time zone ${tz}, 'YYYY-MM-DD HH24:MI') as s, to_char(end_at at time zone ${tz}, 'HH24:MI') as e, status
                         from appointments where id = ${id}`.then(([r]) => r);

const cleanup = async () => {
  const ids = (await db`select id from clients where business_id = ${biz} and last_name = 'Accepttest'`).map((r) => r.id);
  if (!ids.length) return;
  await db`delete from messages where client_id = any(${ids})`;
  await db`delete from appointments where client_id = any(${ids})`;
  await db`delete from clients where id = any(${ids})`;
};
/** An online request from a new client, on `date` at `time`, 2 hours long. */
const request = async (first, date, time) => {
  const [c] = await db`insert into clients (business_id, first_name, last_name, phone, email)
    values (${biz}, ${first}, 'Accepttest', ${`+1650558${Math.floor(1000 + Math.random() * 8999)}`}, ${`${first.toLowerCase()}@example.com`}) returning id`;
  const [p] = await db`insert into pets (client_id, name, size_class) values (${c.id}, ${`${first}'s dog`}, 'small') returning id`;
  const [a] = await db`insert into appointments (business_id, client_id, staff_id, start_at, end_at, status, source, address_line, zip)
    values (${biz}, ${c.id}, ${owner}, ${await at(date, time)}, ${await at(date, time)}::timestamptz + interval '2 hours', 'requested', 'online', '1 Test St', '94401') returning id`;
  const [ap] = await db`insert into appointment_pets (appointment_id, pet_id) values (${a.id}, ${p.id}) returning id`;
  await db`insert into appointment_services (appointment_pet_id, service_id, name, price_cents, duration_min)
    values (${ap.id}, ${svc.id}, 'Full Haircut', 12000, 120)`;
  return a.id;
};
const booked = (id) => db`select body from messages where appointment_id = ${id} and template_trigger = 'booked'`;

await cleanup();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', "owner@example.com");
  await page.fill('input[name="password"]', "correct horse battery");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/today/);

  // Saturday 7 AM asked online; the client agreed on the phone to an earlier day at 1:30 PM.
  const asked = await ymdIn(12);
  const moved = await ymdIn(11);
  const id = await request("Rita", asked, "07:00");
  await page.goto(`${BASE}/requests`);
  const card = page.locator("div", { has: page.getByRole("link", { name: "Rita Accepttest" }) }).filter({ has: page.getByRole("link", { name: "Accept", exact: true }) }).last();
  await card.getByRole("link", { name: "Accept", exact: true }).click();
  await page.waitForURL(new RegExp(`/requests/${id}/accept`));
  const review = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  for (const want of ["Rita Accepttest", "Full Haircut", "$120", "1 Test St"]) if (!review.includes(want)) fail(`review screen should show ${want}: ${review.slice(0, 300)}`);
  if ((await page.locator('input[name="date"]').inputValue()) !== asked) fail("the date should start as the asked day");
  if ((await page.locator('input[name="time"]').inputValue()) !== "07:00") fail("the time should start as 07:00");
  if ((await booked(id)).length) fail("nothing should be sent before accepting");
  step("Accept opens the review: client, service, price, address, the asked day at 7:00; nothing sent yet");

  await page.locator('input[name="date"]').fill(moved);
  await page.locator('input[name="time"]').fill("13:30");
  await page.getByRole("button", { name: "Accept", exact: true }).click();
  // A warning (outside hours, overlap, too far) asks once more; accept anyway.
  const anyway = page.getByRole("button", { name: "Accept anyway" });
  await Promise.race([page.waitForURL(/\/requests(\?|$)/), anyway.waitFor().then(() => anyway.click())]);
  await page.waitForURL(/\/requests(\?|$)/);
  const r = await local(id);
  if (r.s !== `${moved} 13:30` || r.e !== "15:30" || r.status !== "unconfirmed") fail(`should be booked ${moved} 13:30–15:30: ${JSON.stringify(r)}`);
  let msgs = [];
  for (let i = 0; i < 20 && !msgs.length; i++) { msgs = await booked(id); if (!msgs.length) await new Promise((res) => setTimeout(res, 300)); }
  if (msgs.length !== 1) fail(`one booked message expected, got ${msgs.length}`);
  if (!/1:30\s?PM/.test(msgs[0].body) || /7:00\s?AM/.test(msgs[0].body)) fail(`the message should carry 1:30 PM only: ${msgs[0].body}`);
  step(`moved to ${moved} 1:30 PM (2 hours kept), one "booked" message with the new time`);

  // Accepting as asked keeps the time.
  const id2 = await request("Sam", await ymdIn(13), "10:00");
  await page.goto(`${BASE}/requests/${id2}/accept`);
  await page.getByRole("button", { name: "Accept", exact: true }).click();
  await Promise.race([page.waitForURL(/\/requests(\?|$)/), anyway.waitFor().then(() => anyway.click())]);
  await page.waitForURL(/\/requests(\?|$)/);
  const r2 = await local(id2);
  if (!r2.s.endsWith("10:00") || r2.status !== "unconfirmed") fail(`should be booked as asked: ${JSON.stringify(r2)}`);
  step("accepting without changes keeps the asked time");

  // The visit page's "Accept request" opens the same review.
  const id3 = await request("Tess", await ymdIn(14), "09:00");
  await page.goto(`${BASE}/appointments/${id3}`);
  await page.getByRole("link", { name: "Accept request" }).first().click();
  await page.waitForURL(new RegExp(`/requests/${id3}/accept`));
  step("the visit page's Accept request opens the review too");

  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("accept-request: all good");
} finally {
  await cleanup();
  await db.end();
  await browser.close();
}
