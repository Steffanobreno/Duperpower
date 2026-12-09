// Every number on the client profile opens what it counts: Upcoming, Finished, Cancelled, No-show,
// Unpaid and Total appts open the client's appointments filtered that way; Total paid opens the
// client report; the History card opens the past visits.
// Run after slice.mjs, with DATABASE_URL set.
// Usage: node tests/e2e/client-profile-links.mjs [baseUrl]
import { chromium } from "playwright";
import postgres from "postgres";

const BASE = process.argv[2] ?? "http://localhost:3000";
const db = postgres(process.env.DATABASE_URL);
const step = (m) => console.log(`✓ ${m}`);
const fail = (m) => { throw new Error(m); };

const [{ biz, owner }] = await db`select b.id as biz, s.id as owner from businesses b join staff s on s.business_id = b.id
                                  where b.booking_slug = 'woofers' and s.role = 'owner' limit 1`;
const [svc] = await db`select id from services where business_id = ${biz} limit 1`;
const cleanup = async () => {
  const ids = (await db`select id from clients where business_id = ${biz} and last_name = 'Linktest'`).map((r) => r.id);
  if (!ids.length) return;
  await db`delete from payments where invoice_id in (select id from invoices where client_id = any(${ids}))`;
  await db`delete from invoices where client_id = any(${ids})`;
  await db`delete from messages where client_id = any(${ids})`;
  await db`delete from appointments where client_id = any(${ids})`;
  await db`delete from clients where id = any(${ids})`;
};
await cleanup();
const [c] = await db`insert into clients (business_id, first_name, last_name, phone) values (${biz}, 'Lia', 'Linktest', '+16505550133') returning id`;
const [pet] = await db`insert into pets (client_id, name, size_class) values (${c.id}, 'Rex', 'small') returning id`;
const visit = async (days, status, paid) => {
  const [a] = await db`insert into appointments (business_id, client_id, staff_id, start_at, end_at, status, address_line, zip)
    values (${biz}, ${c.id}, ${owner}, now() + ${days} * interval '1 day', now() + ${days} * interval '1 day' + interval '1 hour', ${status}, '1 Test St', '94401') returning id`;
  const [ap] = await db`insert into appointment_pets (appointment_id, pet_id) values (${a.id}, ${pet.id}) returning id`;
  await db`insert into appointment_services (appointment_pet_id, service_id, name, price_cents, duration_min) values (${ap.id}, ${svc.id}, 'Bath', 5000, 60)`;
  if (paid) {
    const [i] = await db`insert into invoices (business_id, appointment_id, client_id, status, subtotal_cents, total_cents, paid_cents, closed_at)
      values (${biz}, ${a.id}, ${c.id}, 'closed', 5000, 5000, 5000, now()) returning id`;
    await db`insert into payments (invoice_id, method, amount_cents, tip_cents) values (${i.id}, 'cash', 5000, 0)`;
  }
};
await visit(-40, "completed", true);
await visit(-30, "completed", true);
await visit(-20, "completed", false); // unpaid
await visit(-15, "cancelled", false);
await visit(-10, "no_show", false);
await visit(20, "confirmed", false);
await visit(-370, "completed", true); // over a year ago: still in "Total paid"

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

  const rows = () => page.locator('section[aria-label="Appointments list"] li').count();
  for (const [tile, show, n] of [["Upcoming", "upcoming", 1], ["Finished", "completed", 4], ["Cancelled", "cancelled", 1],
    ["No-show", "no_show", 1], ["Unpaid", "unpaid", 1], ["Total appts", "all", 6]]) {
    await page.goto(`${BASE}/clients/${c.id}`);
    await page.getByRole("link", { name: new RegExp(`^\\S+ ${tile}$`) }).click();
    await page.waitForURL(new RegExp(`/clients/${c.id}/appointments\\?show=${show}`));
    await page.locator('section[aria-label="Appointments list"]').waitFor();
    if ((await rows()) !== n) fail(`${tile}: ${await rows()} rows, wanted ${n}`);
    step(`${tile} opens ${n} appointment(s)`);
  }

  // The filter chips switch the list in place.
  await page.getByRole("link", { name: /^Cancelled/ }).click();
  await page.waitForURL(/show=cancelled/);
  await page.getByRole("heading", { name: /^Cancelled · 1$/ }).waitFor();
  if ((await rows()) !== 1) fail("chip Cancelled");
  step("filter chips work");

  await page.goto(`${BASE}/clients/${c.id}`);
  await page.getByRole("link", { name: /^\$150\.00 Total paid$/ }).click();
  await page.waitForURL(new RegExp(`/clients/${c.id}/report\\?from=`));
  const totals = (await page.locator('section[aria-label="Totals"]').innerText()).replace(/\s+/g, " ");
  if (!totals.includes("$150.00")) fail(`report from Total paid: ${totals}`);
  step("Total paid opens the report for all their visits");

  await page.goto(`${BASE}/clients/${c.id}`);
  await page.getByRole("link", { name: /HISTORY \(\d+\)/ }).click();
  await page.waitForURL(/show=past/);
  await page.locator('section[aria-label="Appointments list"]').waitFor();
  if ((await rows()) !== 6) fail(`history rows: ${await rows()}`);
  step("History opens the past visits");

  if (errors.length) fail(`page errors: ${errors.join("; ")}`);
  console.log("PASS client-profile-links");
} finally {
  await browser.close();
  await cleanup();
  await db.end();
}
