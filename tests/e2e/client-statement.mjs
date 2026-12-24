// The client report: pick From/To on a client's profile and see how many visits and services
// they had, the services added up (by service and by pet), the tips, what was paid and what's
// still owed; each visit's prices and tip can be corrected right there.
// Run after slice.mjs, with DATABASE_URL set.
// Usage: node tests/e2e/client-statement.mjs [baseUrl]
import { chromium } from "playwright";
import postgres from "postgres";

const BASE = process.argv[2] ?? "http://localhost:3000";
const db = postgres(process.env.DATABASE_URL);
const step = (m) => console.log(`✓ ${m}`);
const fail = (m) => { throw new Error(m); };

const [{ biz, owner, tz }] = await db`select b.id as biz, s.id as owner, b.timezone as tz from businesses b join staff s on s.business_id = b.id
                                      where b.booking_slug = 'woofers' and s.role = 'owner' limit 1`;
const [svc] = await db`select id from services where business_id = ${biz} limit 1`;
const at = (date, time) => db`select (${date}::date + ${time}::time) at time zone ${tz} as t`.then(([r]) => r.t);

const cleanup = async () => {
  const ids = (await db`select id from clients where business_id = ${biz} and last_name = 'Stmttest'`).map((r) => r.id);
  if (!ids.length) return;
  await db`delete from payments where invoice_id in (select id from invoices where client_id = any(${ids}))`;
  await db`delete from invoices where client_id = any(${ids})`;
  await db`delete from messages where client_id = any(${ids})`;
  await db`delete from appointments where client_id = any(${ids})`;
  await db`delete from clients where id = any(${ids})`;
};

await cleanup();
const [c] = await db`insert into clients (business_id, first_name, last_name, phone, email)
  values (${biz}, 'Jo', 'Stmttest', '+16505550199', 'jo.stmt@example.com') returning id`;
const [max] = await db`insert into pets (client_id, name, size_class) values (${c.id}, 'Max', 'small') returning id`;
const [bella] = await db`insert into pets (client_id, name, size_class) values (${c.id}, 'Bella', 'small') returning id`;

/** A visit with `lines` ([pet, name, cents]); `paid` = [amount, tip] closes a bill for it. */
const visit = async (date, status, lines, paid) => {
  const start = await at(date, "09:00");
  const [a] = await db`insert into appointments (business_id, client_id, staff_id, start_at, end_at, status, address_line, zip)
    values (${biz}, ${c.id}, ${owner}, ${start}, ${start}::timestamptz + interval '1 hour', ${status}, '1 Test St', '94401') returning id`;
  const aps = new Map();
  let sum = 0;
  for (const [pet, name, cents] of lines) {
    if (!aps.has(pet.id)) aps.set(pet.id, (await db`insert into appointment_pets (appointment_id, pet_id) values (${a.id}, ${pet.id}) returning id`)[0].id);
    await db`insert into appointment_services (appointment_pet_id, service_id, name, price_cents, duration_min) values (${aps.get(pet.id)}, ${svc.id}, ${name}, ${cents}, 60)`;
    sum += cents;
  }
  if (paid) {
    const [amount, tip] = paid;
    const [i] = await db`insert into invoices (business_id, appointment_id, client_id, status, subtotal_cents, tip_cents, total_cents, paid_cents, closed_at)
      values (${biz}, ${a.id}, ${c.id}, 'closed', ${sum}, ${tip}, ${sum + tip}, ${amount + tip}, now()) returning id`;
    for (const [pet, name, cents] of lines) {
      await db`insert into invoice_items (invoice_id, kind, description, amount_cents) values (${i.id}, 'service', ${pet === max ? `Max: ${name}` : `Bella: ${name}`}, ${cents})`;
    }
    await db`insert into payments (invoice_id, method, amount_cents, tip_cents, received_at) values (${i.id}, 'cash', ${amount}, ${tip}, ${start})`;
  }
  return a.id;
};
const first = await visit("2025-03-05", "completed", [[max, "Full Haircut", 6000]], [6000, 1000]);
await visit("2025-03-08", "completed", [[max, "Full Haircut", 6000], [bella, "Bath", 5000]], [11000, 1500]);
await visit("2025-03-12", "completed", [[max, "Full Haircut", 6000]], null);
await visit("2025-03-15", "cancelled", [[max, "Full Haircut", 6000]], null);
await visit("2025-04-02", "completed", [[max, "Full Haircut", 6000]], null);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const totals = async () => (await page.locator('section[aria-label="Totals"]').innerText()).replace(/\s+/g, " ");
try {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', "owner@example.com");
  await page.fill('input[name="password"]', "correct horse battery");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/today/);

  // From the profile.
  await page.goto(`${BASE}/clients/${c.id}`);
  await page.getByRole("link", { name: "Report by period" }).click();
  await page.waitForURL(new RegExp(`/clients/${c.id}/report`));
  step("profile links to the report");

  // March 2025 only: 3 visits (the cancelled one and April's left out), 4 services.
  await page.goto(`${BASE}/clients/${c.id}/report?from=2025-03-01&to=2025-03-31`);
  let t = await totals();
  for (const want of ["3 visits", "4 services", "$230.00", "$25.00", "$195.00", "$60.00"]) {
    if (!t.includes(want)) fail(`totals missing "${want}": ${t}`);
  }
  step("totals for the period: visits, services, tips, paid, owed");

  const byService = (await page.locator('section[aria-label="By service"]').innerText()).replace(/\s+/g, " ");
  if (!/Full Haircut ×\s?3\s*\$180\.00/.test(byService) || !/Bath ×\s?1\s*\$50\.00/.test(byService)) fail(`by service: ${byService}`);
  const byPet = (await page.locator('section[aria-label="By pet"]').innerText()).replace(/\s+/g, " ");
  if (!/Max\s*3 visits\s*\$180\.00/.test(byPet) || !/Bella\s*1 visit\s*\$50\.00/.test(byPet)) fail(`by pet: ${byPet}`);
  step("added up by service and by pet");

  const visits = page.locator('section[aria-label="Visits"] > ul > li');
  if ((await visits.count()) !== 3) fail(`visits listed: ${await visits.count()}`);
  step("each visit listed");

  // Correct the first visit: Max's haircut was $70 and the tip $12.
  const v = visits.last(); // newest first: March 5 is last
  await v.getByRole("button", { name: "Edit values" }).click();
  await v.getByLabel("Max: Full Haircut").fill("70");
  await v.getByLabel("Tip").fill("12");
  await v.getByRole("button", { name: "Save" }).click();
  await page.waitForFunction(() => document.querySelector('section[aria-label="Totals"]')?.textContent?.includes("$240.00"));
  t = await totals();
  for (const want of ["$240.00", "$27.00", "$70.00"]) if (!t.includes(want)) fail(`after edit, totals missing "${want}": ${t}`);
  const [inv] = await db`select status, total_cents, paid_cents from invoices where appointment_id = ${first}`;
  if (inv.status !== "open" || inv.total_cents !== 8200 || inv.paid_cents !== 7200) fail(`invoice after edit: ${JSON.stringify(inv)}`);
  step("prices and tip edited; the bill now shows $10 still owed");

  // A bad price is refused, nothing changes.
  await v.getByRole("button", { name: "Edit values" }).click();
  await v.getByLabel("Max: Full Haircut").fill("abc");
  await v.getByRole("button", { name: "Save" }).click();
  await v.getByText("Check the prices.").waitFor();
  step("bad price refused");

  if (errors.length) fail(`page errors: ${errors.join("; ")}`);
  console.log("PASS client-statement");
} finally {
  await browser.close();
  await cleanup();
  await db.end();
}
