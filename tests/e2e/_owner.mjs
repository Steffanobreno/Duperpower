// Shared by the owner-app tests: sign in, dates in the business's time zone, visits straight in the database.
import { chromium } from "playwright";
import postgres from "postgres";

export const TZ = "America/Los_Angeles";
export const BASE = process.argv[2] ?? "http://localhost:3000";
export const db = postgres(process.env.DATABASE_URL);
export const step = (m) => console.log(`✓ ${m}`);
export const fail = (m) => { throw new Error(m); };
export const la = (k) => new Date(Date.now() + k * 86_400_000).toLocaleDateString("en-CA", { timeZone: TZ });
export const at = (date, time) => db`select (${date}::date + ${time}::time) at time zone ${TZ} as t`.then(([r]) => r.t);
export const [{ biz, owner }] = await db`select b.id as biz, s.id as owner from businesses b join staff s on s.business_id = b.id
                                         where b.booking_slug = 'woofers' and s.role = 'owner' limit 1`;

export async function start(width = 390) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium" });
  const page = await (await browser.newContext({ viewport: { width, height: 844 } })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(15_000);
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', "owner@example.com");
  await page.fill('input[name="password"]', "correct horse battery");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/today/);
  return { browser, page, errors };
}

export async function client(first, last, phone, extra = {}) {
  const [c] = await db`insert into clients ${db({ business_id: biz, first_name: first, last_name: last, phone, zip: "94063", ...extra })} returning id`;
  return c.id;
}
export async function pet(clientId, name, extra = {}) {
  const [p] = await db`insert into pets ${db({ client_id: clientId, name, ...extra })} returning id`;
  return p.id;
}
/** A visit with its pets, each with one $100 service. */
export async function visit({ clientId, date, from, to, status, pets = [], source = "manual", staff = owner, address = "1 Test St, San Mateo, CA" }) {
  const [a] = await db`insert into appointments (business_id, client_id, staff_id, start_at, end_at, status, zip, address_line, source)
    values (${biz}, ${clientId}, ${staff}, ${await at(date, from)}, ${await at(date, to)}, ${status}, '94063', ${address}, ${source}) returning id`;
  const [s] = await db`select id, name from services where business_id = ${biz} and active and kind = 'service' limit 1`;
  for (const p of pets) {
    const [ap] = await db`insert into appointment_pets (appointment_id, pet_id) values (${a.id}, ${p}) returning id`;
    await db`insert into appointment_services (appointment_pet_id, service_id, name, price_cents, duration_min) values (${ap.id}, ${s.id}, ${s.name}, 10000, 60)`;
  }
  return a.id;
}
