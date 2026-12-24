// The Marketing home: results of the month, ready audiences with live counts (one tap starts a
// campaign for them with a fitting template), the template strip, campaign cards with what each
// one brought in, and the automatic messages.
// Run after slice.mjs, with DATABASE_URL set.
// Usage: node tests/e2e/marketing-home.mjs [baseUrl]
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
  const ids = (await db`select id from clients where business_id = ${biz} and last_name = 'Mktest'`).map((r) => r.id);
  await db`delete from campaigns where business_id = ${biz} and (name like 'MH %' or created_at > now() - interval '10 minutes' and template = 'refer-friend')`;
  if (!ids.length) return;
  await db`delete from appointments where client_id = any(${ids})`;
  await db`delete from clients where id = any(${ids})`;
};
const client = async (first) => (await db`insert into clients (business_id, first_name, last_name, phone, email)
  values (${biz}, ${first}, 'Mktest', ${`+1650559${Math.floor(1000 + Math.random() * 8999)}`}, ${`${first.toLowerCase()}.mk@example.com`}) returning id`)[0].id;
/** A visit `daysAgo` days ago (negative: ahead), $`dollars`. */
const visit = async (clientId, daysAgo, dollars, status = "completed", createdAt = null) => {
  const [p] = await db`insert into pets (client_id, name, size_class) values (${clientId}, 'Dog', 'small') returning id`;
  const [a] = await db`insert into appointments (business_id, client_id, staff_id, start_at, end_at, status, source, created_at)
    values (${biz}, ${clientId}, ${owner}, now() - make_interval(days => ${daysAgo}), now() - make_interval(days => ${daysAgo}) + interval '1 hour', ${status}, 'manual',
            coalesce(${createdAt}::timestamptz, now() - make_interval(days => ${Math.max(daysAgo, 0) + 1}))) returning id`;
  const [ap] = await db`insert into appointment_pets (appointment_id, pet_id) values (${a.id}, ${p.id}) returning id`;
  await db`insert into appointment_services (appointment_pet_id, service_id, name, price_cents, duration_min) values (${ap.id}, ${svc.id}, 'Bath', ${dollars * 100}, 60)`;
};

await cleanup();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const counts = async () => {
  await page.goto(`${BASE}/marketing`);
  const sec = page.locator('section[aria-label="Ready audiences"]');
  await sec.waitFor();
  return sec.locator("li").evaluateAll((lis) => Object.fromEntries(lis.map((li) => [li.dataset.audience, Number(li.dataset.count)])));
};
try {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', "owner@example.com");
  await page.fill('input[name="password"]', "correct horse battery");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/today/);

  const c0 = await counts();
  for (const k of ["lapsed", "due", "new", "loyal", "all"]) if (!(k in c0)) fail(`audience ${k} missing: ${JSON.stringify(c0)}`);
  // One of each: away 90 days, due (last visit 5 weeks ago), never came, 3 visits this year (last one 10 days ago).
  const away = await client("Away");
  await visit(away, 90, 80);
  await visit(await client("Soon"), 35, 80);
  await client("Lead");
  const fan = await client("Fan");
  for (const d of [10, 60, 120]) await visit(fan, d, 70);
  const c1 = await counts();
  const diff = (k) => c1[k] - c0[k];
  if (diff("lapsed") !== 1 || diff("due") !== 1 || diff("new") !== 1 || diff("loyal") !== 1 || diff("all") !== 4) {
    fail(`counts should move by one each (all by 4): ${JSON.stringify(c0)} → ${JSON.stringify(c1)}`);
  }
  step(`ready audiences count right: ${JSON.stringify(c1)}`);

  // A campaign sent 2 days ago to Away, who then booked a $90 visit: the card and the month show it.
  const [camp] = await db`insert into campaigns (business_id, name, template, subject, status, started_at, finished_at)
    values (${biz}, 'MH we miss you', 'we-miss-you', 'We miss you', 'sent', now() - interval '2 days', now() - interval '2 days') returning id`;
  await db`insert into campaign_recipients (campaign_id, client_id, email, status, sent_at) values (${camp.id}, ${away}, 'away.mk@example.com', 'sent', now() - interval '2 days')`;
  await visit(away, -5, 90, "confirmed", new Date());
  await page.goto(`${BASE}/marketing`);
  const card = (await page.locator("li", { hasText: "MH we miss you" }).innerText()).replace(/\s+/g, " ");
  if (!/1 booked/.test(card) || !/\$90/.test(card)) fail(`the campaign card should show 1 booked and $90: ${card}`);
  const results = (await page.locator('section[aria-label="Results"]').innerText()).replace(/\s+/g, " ");
  if (!/\$90/.test(results)) fail(`the month's results should include the $90: ${results}`);
  step("campaign card: 1 booked, $90; the month's results include it");

  // Templates strip and automatic messages.
  if ((await page.locator('section[aria-label="Templates"] li').count()) < 4) fail("the templates strip should show templates");
  const auto = (await page.locator('section[aria-label="Automatic messages"]').innerText()).replace(/\s+/g, " ");
  for (const w of ["Time to rebook", "Didn't finish booking", "Review request"]) if (!auto.includes(w)) fail(`automatic messages should list ${w}: ${auto}`);
  step("templates strip and the 3 automatic messages are on the home");

  // One tap on Loyal starts a referral campaign for clients with 3+ visits a year.
  await page.locator('section[aria-label="Ready audiences"] li[data-audience="loyal"]').getByRole("button").click();
  await page.waitForURL(/\/marketing\/[0-9a-f-]{36}/);
  const [made] = await db`select template, filters from campaigns where id = ${page.url().split("/").pop()}`;
  if (made.template !== "refer-friend" || made.filters.visits12m !== 3) fail(`loyal should start refer-friend with 3+ visits: ${JSON.stringify(made)}`);
  step("tapping Loyal starts a referral email for clients with 3+ visits a year");

  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("marketing-home: all good");
} finally {
  await cleanup();
  await db.end();
  await browser.close();
}
