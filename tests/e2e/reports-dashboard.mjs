// The Reports dashboard, end to end. Run after slice.mjs, with DATABASE_URL.
// Seeds one quiet week in the past (Mar 1–7, 2021, nothing else there):
//   Ann  — Bath $80, small dog, ZIP inside a test area, paid cash $80
//   Ben  — Full groom $120, large dog, ZIP outside, booked online, paid card $120 + $20 tip
//   Cal  — Full groom $120, dog with no size, no ZIP, paid Zelle $120
//   one Fuel expense of $40.
// Checks: collected $340 and services $320 on the home; every donut's legend adds up to its total;
// tapping Card lists the $140 payment; ticket lowest $80 / highest $140; Ben tops the tippers;
// expenses $40 and profit $300 (page and CSV); next week shows Booked and "Nothing collected yet";
// an empty period opens every page without errors; a $1,000 goal shows the ring; booking page
// views count people, not robots. This test's rows are removed at the end.
// Usage: node tests/e2e/reports-dashboard.mjs [baseUrl]
import { chromium } from "playwright";
import postgres from "postgres";

const BASE = process.argv[2] ?? "http://localhost:3000";
const db = postgres(process.env.DATABASE_URL);
const step = (msg) => console.log(`✓ ${msg}`);
const fail = (msg) => {
  throw new Error(msg);
};
const FROM = "2021-03-01";
const TO = "2021-03-07";
const W = `from=${FROM}&to=${TO}`;
const STATS = ["revenue", "ticket", "tips", "payments", "services", "clients", "sources", "regions", "dogs", "appointments", "expenses"];
const [{ biz, owner, tz }] = await db`select b.id as biz, s.id as owner, b.timezone as tz from businesses b join staff s on s.business_id = b.id
                                      where b.booking_slug = 'woofers' and s.role = 'owner' limit 1`;
const [{ month }] = await db`select to_char(now() at time zone ${tz}, 'YYYY-MM') as month`;
const [oldGoal] = await db`select revenue_cents from business_goals where business_id = ${biz} and month = ${month}`;
const cleanUp = async () => {
  const ids = (await db`select id from clients where business_id = ${biz} and last_name = 'Dashtest'`).map((r) => r.id);
  await db`delete from payments where invoice_id in (select id from invoices where client_id = any(${ids}))`;
  await db`delete from invoices where client_id = any(${ids})`;
  await db`delete from appointments where client_id = any(${ids})`;
  await db`delete from clients where id = any(${ids})`;
  await db`delete from service_areas where business_id = ${biz} and name = 'Dashtest area'`;
  await db`delete from expenses where business_id = ${biz} and payee = 'Dashtest'`;
  await db`delete from business_goals where business_id = ${biz} and month = ${month}`;
  if (oldGoal) await db`insert into business_goals (business_id, month, revenue_cents) values (${biz}, ${month}, ${oldGoal.revenue_cents})`;
};
await cleanUp();

const at = (date, time) => db`select (${date}::date + ${time}::time) at time zone ${tz} as t`.then(([r]) => r.t);
const [svc] = await db`select id from services where business_id = ${biz} limit 1`;
await db`insert into service_areas (business_id, name, zip_codes) values (${biz}, 'Dashtest area', '{94999}')`;
const visit = async ({ first, date, service, price, size, zip, source, method, tip, status = "completed" }) => {
  const [c] = await db`insert into clients (business_id, first_name, last_name, phone)
    values (${biz}, ${first}, 'Dashtest', ${`+1650556${Math.floor(1000 + Math.random() * 8999)}`}) returning id`;
  const [p] = await db`insert into pets (client_id, name, size_class) values (${c.id}, ${`${first}'s dog`}, ${size}) returning id`;
  const [a] = await db`insert into appointments (business_id, client_id, staff_id, start_at, end_at, status, zip, source)
    values (${biz}, ${c.id}, ${owner}, ${await at(date, "10:00")}, ${await at(date, "11:00")}, ${status}, ${zip}, ${source}) returning id`;
  const [ap] = await db`insert into appointment_pets (appointment_id, pet_id) values (${a.id}, ${p.id}) returning id`;
  await db`insert into appointment_services (appointment_pet_id, service_id, name, price_cents, duration_min)
    values (${ap.id}, ${svc.id}, ${service}, ${price}, 60)`;
  if (!method) return;
  const [i] = await db`insert into invoices (business_id, appointment_id, client_id, status, total_cents, paid_cents, tip_cents, closed_at)
    values (${biz}, ${a.id}, ${c.id}, 'closed', ${price + tip}, ${price + tip}, ${tip}, now()) returning id`;
  await db`insert into payments (invoice_id, method, amount_cents, tip_cents, staff_id, received_at)
    values (${i.id}, ${method}, ${price}, ${tip}, ${owner}, ${await at(date, "12:00")})`;
};
await visit({ first: "Ann", date: "2021-03-02", service: "Bath", price: 8000, size: "small", zip: "94999", source: "manual", method: "cash", tip: 0 });
await visit({ first: "Ben", date: "2021-03-03", service: "Full groom", price: 12000, size: "large", zip: "94998", source: "online", method: "card", tip: 2000 });
await visit({ first: "Cal", date: "2021-03-04", service: "Full groom", price: 12000, size: null, zip: null, source: "manual", method: "zelle", tip: 0 });
await db`insert into expenses (business_id, day, amount_cents, category, payee, created_by) values (${biz}, '2021-03-05', 4000, 'Fuel', 'Dashtest', ${owner})`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const cents = (s) => Math.round(Number(String(s).replace(/[^\d.-]/g, "")) * 100);
const text = async () => (await page.locator("main").innerText()).replace(/\s+/g, " ");
/** The number on the card (dashboard or stat page) whose label is `name`. */
const card = (name) => page.locator(".card").evaluateAll((cs, name) => {
  const c = cs.find((el) => el.firstElementChild?.textContent.replace("›", "").trim() === name);
  return c?.querySelector(".text-xl")?.textContent ?? `(no "${name}" card)`;
}, name);
/** Each donut on the page: its legend values added up, and the total in its middle. */
const donuts = () => page.locator("figure").evaluateAll((figs) => figs.map((f) => {
  const n = (s) => Math.round(Number(s.replace(/[^\d.-]/g, "")) * 100);
  const legend = [...f.querySelectorAll("li a")].map((a) => a.querySelectorAll("span")[2]?.textContent ?? "0");
  const center = [...f.querySelectorAll("span")].find((s) => s.className.includes("text-xl"))?.textContent ?? "0";
  return { label: f.getAttribute("aria-label"), sum: legend.reduce((s, v) => s + n(v), 0), total: n(center) };
}));
const go = async (url) => {
  const r = await page.goto(`${BASE}${url}`);
  if (!r || r.status() !== 200) fail(`${url} → ${r?.status()}`);
  await page.waitForLoadState("networkidle");
};
try {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', "owner@example.com");
  await page.fill('input[name="password"]', "correct horse battery");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/today/);

  // Home.
  await go(`/reports?${W}`);
  const hero = (await page.locator("section").first().innerText()).replace(/\s+/g, " ");
  if (!/Collected \$340\.00/.test(hero)) fail(`hero should show $340 collected: ${hero.slice(0, 160)}`);
  if (cents(await card("Services")) !== 32000) fail(`Services card should be $320: ${await card("Services")}`);
  step("home: collected $340 (with the $20 tip), services $320");
  // The charts on the home: the evolution line in the hero, one point per day that add up to what came in,
  // the money-mix donut whose slices add up too, and the last payments.
  await page.locator('section[aria-label="Collected"] figure[aria-label="By day"]').waitFor();
  const dayBars = await page.locator('figure[aria-label="By day"] [aria-label*=": $"]').evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  if (dayBars.length !== 7) fail(`a week should have 7 day bars: ${dayBars.length}`);
  if (dayBars.reduce((n, l) => n + cents(l.split(": ")[1]), 0) !== 34000) fail(`the day bars should add up to $340: ${dayBars.join(" | ")}`);
  const mix = page.locator('section[aria-label="Money mix"]');
  const mixSlices = await mix.locator("svg a").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  if (!mixSlices.length || mixSlices.reduce((n, l) => n + cents(l.split(", ")[1]), 0) !== 34000) fail(`payment mix should add up to $340: ${mixSlices.join(" | ")}`);
  await mix.getByRole("link", { name: "Services", exact: true }).click();
  await page.waitForURL(/mix=service/);
  const svcSlices = await page.locator('section[aria-label="Money mix"] svg a').evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  if (svcSlices.reduce((n, l) => n + cents(l.split(", ")[1]), 0) !== 32000) fail(`services mix should add up to $320: ${svcSlices.join(" | ")}`);
  const recentPay = await page.locator('section[aria-label="Recent payments"] li').count();
  if (recentPay < 1) fail("recent payments should list the week's payments");
  step(`home charts: trend line, 7 day bars = $340, mix donut = $340 (services $320), ${recentPay} recent payments`);

  // Every donut adds up.
  let checked = 0;
  for (const s of STATS) {
    await go(`/reports/${s}?${W}`);
    for (const d of await donuts()) {
      if (d.sum !== d.total) fail(`${s} → "${d.label}": legend adds to ${d.sum}, total says ${d.total}`);
      checked++;
    }
  }
  if (checked < 6) fail(`expected several donuts, found ${checked}`);
  step(`every donut's legend adds up to its total (${checked} donuts on ${STATS.length} pages)`);

  // Payments: Card holds Ben's $140.
  await go(`/reports/payments?${W}`);
  const payDonut = (await donuts())[0];
  if (payDonut.total !== 34000) fail(`payments total should be $340, is ${payDonut.total}`);
  await page.locator("figure li a", { hasText: "Card" }).click();
  await page.waitForURL(/slice=card/);
  await page.locator("#slice").waitFor();
  const slice = (await page.locator("#slice").innerText()).replace(/\s+/g, " ");
  if (!/\$140\.00/.test(slice) || !/Ben Dashtest/.test(slice) || /Ann Dashtest|Cal Dashtest/.test(slice)) fail(`the Card slice: ${slice}`);
  step("tapping Card lists Ben's $140 payment only");

  // Ticket and tips.
  await go(`/reports/ticket?${W}`);
  if (cents(await card("Lowest")) !== 8000) fail(`lowest: ${await card("Lowest")}`);
  if (!/\$140\.00/.test(await card("Highest"))) fail(`highest: ${await card("Highest")}`);
  step("ticket: lowest $80, highest $140");
  await go(`/reports/tips?${W}`);
  const top = await page.locator('section[aria-label="Best tippers"] li').first().innerText();
  if (!/Ben Dashtest/.test(top) || !/\$20\.00/.test(top)) fail(`Ben ($20) should top the tippers: ${top}`);
  step("Ben tops the best tippers");

  // Expenses and profit, on the page and in the CSV.
  await go(`/reports/expenses?${W}`);
  if (cents(await card("Expenses")) !== 4000) fail(`expenses: ${await card("Expenses")}`);
  if (cents(await card("Profit")) !== 30000) fail(`profit: ${await card("Profit")}`);
  const csv = await page.evaluate(async (u) => (await fetch(u)).text(), `${BASE}/reports/export?${W}&format=csv`);
  if (!/^Expenses,40(\.00)?$/m.test(csv) || !/Profit \(collected with tips - expenses\),300(\.00)?/.test(csv) || !/Fuel,Dashtest/.test(csv)) {
    fail(`CSV should carry expenses $40 and profit $300:\n${csv.split("\n").filter((l) => /Expenses|Profit|Fuel/.test(l)).join("\n")}`);
  }
  const pdf = await page.request.get(`${BASE}/reports/export?${W}&format=pdf`);
  if (pdf.status() !== 200 || !(await pdf.body()).subarray(0, 5).toString().startsWith("%PDF")) fail("the PDF should download");
  step("expenses $40 and profit $300 on the page and in the CSV; the PDF downloads");

  // Next week: Booked, nothing collected.
  // A week far ahead, so no prepaid visit of the test database falls in it.
  const AHEAD = "from=2030-01-07&to=2030-01-13";
  await visit({ first: "Dee", date: "2030-01-08", service: "Bath", price: 8000, size: "small", zip: null, source: "manual", status: "confirmed" });
  await go(`/reports?${AHEAD}`);
  const next = (await page.locator("section").first().innerText()).replace(/\s+/g, " ");
  if (!/^Booked/.test(next)) fail(`next week should lead with Booked: ${next.slice(0, 80)}`);
  await go(`/reports/payments?${AHEAD}`);
  await page.getByText("Nothing collected yet").first().waitFor();
  step("next week: the card shows Booked, payments say nothing collected yet");

  // An empty period: every page opens.
  for (const s of ["", ...STATS.map((x) => `/${x}`)]) await go(`/reports${s}?from=2019-01-01&to=2019-01-01`);
  if (!/No paid visits in this period\./.test(await (go("/reports/ticket?from=2019-01-01&to=2019-01-01").then(text)))) fail("ticket should say there are no paid visits");
  step("an empty day opens the home and all 11 pages with empty states");

  // Goal (start from none, so the ring only shows once the new goal is saved).
  await db`delete from business_goals where business_id = ${biz} and month = ${month}`;
  await go("/reports?period=month");
  await page.locator("summary", { hasText: /Set a goal|Change goal/ }).click();
  await page.fill('input[name="goal"]', "1000");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.locator('[role="img"][aria-label*="goal"]').waitFor();
  const ring = await page.locator('[role="img"][aria-label*="goal"]').getAttribute("aria-label");
  const [{ g }] = await db`select revenue_cents as g from business_goals where business_id = ${biz} and month = ${month}`;
  if (g !== 100000 || !/^\d+% of the .+ goal$/.test(ring)) fail(`goal ${g}, ring "${ring}"`);
  step(`a $1,000 goal for this month shows the ring ("${ring}")`);

  // The projection counts today's unpaid visits as booked.
  const bookedNow = async () => {
    await go("/reports?period=month");
    const line = await page.getByText(/ in \+ .* booked \+ /).first().innerText();
    return cents(line.split("+")[1]);
  };
  const b0 = await bookedNow();
  const [{ todayYmd }] = await db`select to_char(now() at time zone ${tz}, 'YYYY-MM-DD') as "todayYmd"`;
  await visit({ first: "Eve", date: todayYmd, service: "Bath", price: 7700, size: "small", zip: null, source: "manual", status: "confirmed" });
  const b1 = await bookedNow();
  if (b1 - b0 !== 7700) fail(`today's unpaid $77 visit should add $77 to booked: ${b0} → ${b1}`);
  step("the month projection counts today's unpaid visits as booked");

  // Clearing the goal (0) leaves no stray "0" on the card.
  await page.locator("summary", { hasText: /Change goal/ }).click();
  await page.fill('input[name="goal"]', "0");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.locator("summary", { hasText: /Set a goal/ }).waitFor();
  const stray = await page.locator('section[aria-label="Goal"]').evaluate((s) => [...s.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() === "0"));
  if (stray) fail("a cleared goal should leave no stray 0 on the card");
  step("clearing the goal (0) removes the ring and leaves no stray 0");

  // Booking page views: people count, robots don't.
  const views = async () => (await db`select coalesce(sum(views), 0)::int as n from booking_page_views
    where business_id = ${biz} and day = (now() at time zone ${tz})::date`)[0].n;
  const v0 = await views();
  await fetch(`${BASE}/book/woofers`, { headers: { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" } }).then((r) => r.text());
  await fetch(`${BASE}/book/woofers`, { headers: { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" } }).then((r) => r.text());
  await new Promise((r) => setTimeout(r, 800));
  if ((await views()) !== v0 + 1) fail(`views ${v0} → ${await views()} (want +1)`);
  // In-app refreshes (RSC requests) and the owner's own look (signed in) don't count.
  await fetch(`${BASE}/book/woofers`, { headers: { "user-agent": "Mozilla/5.0 (iPhone)", rsc: "1", "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" } }).then((r) => r.text());
  await page.goto(`${BASE}/book/woofers`); await page.waitForLoadState("networkidle");
  await new Promise((r) => setTimeout(r, 800));
  if ((await views()) !== v0 + 1) fail(`refreshes and the owner's own look shouldn't count: ${v0} → ${await views()}`);
  step("booking page views: a phone counts; Googlebot, in-app refreshes and the owner don't");

  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("reports-dashboard: all good");
} finally {
  await browser.close();
  await cleanUp();
  await db.end();
}
