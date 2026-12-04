// Expenses, end to end. Run after slice.mjs, with DATABASE_URL and CRON_SECRET.
//   1. Add Fuel $45.20 with a photo of the receipt → it's in the month's list, the receipt opens.
//   2. Edit it to $50, then delete it.
//   3. A monthly expense on the 31st (insurance): the daily job adds each month's copy once, on the
//      last day of shorter months, never twice; this month's only once its day has come.
//   4. A file that isn't a photo or PDF, or a PDF over 2.5 MB, is refused and nothing is saved.
//   5. Reports → Expenses & profit: the month's expenses, and profit = collected − expenses.
// This test's rows are removed at the end.
// Usage: node tests/e2e/expenses.mjs [baseUrl]
import { chromium } from "playwright";
import postgres from "postgres";

const BASE = process.argv[2] ?? "http://localhost:3000";
const db = postgres(process.env.DATABASE_URL);
const step = (msg) => console.log(`✓ ${msg}`);
const fail = (msg) => {
  throw new Error(msg);
};
const [{ biz, tz }] = await db`select id as biz, timezone as tz from businesses where booking_slug = 'woofers'`;
const cleanUp = () => db`delete from expenses where business_id = ${biz}`;
await cleanUp();
const [{ today }] = await db`select to_char(now() at time zone ${tz}, 'YYYY-MM-DD') as today`;
const month = today.slice(0, 7);
// A 1×1 PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const settle = async () => {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
};
try {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', "owner@example.com");
  await page.fill('input[name="password"]', "correct horse battery");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/today/);

  // 1. Fuel with a receipt photo.
  await page.goto(`${BASE}/expenses/new`);
  // Typed the Brazilian/European way: the comma is the decimal mark.
  await page.fill('input[name="amount"]', "45,20");
  await page.selectOption('select[name="category"]', "Fuel");
  await page.fill('input[name="payee"]', "Shell");
  await page.locator('input[type="file"]').setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });
  await page.getByText("Receipt attached").waitFor();
  if (!process.env.ANTHROPIC_API_KEY && (await page.getByRole("button", { name: "Read receipt" }).count())) fail("no AI key: Read receipt should not show");
  await page.getByRole("button", { name: "Save expense" }).click();
  await page.waitForURL(new RegExp(`/expenses\\?month=${month}`));
  await page.getByText("Shell").waitFor();
  await page.getByText("$45.20").first().waitFor();
  const [fuel] = await db`select id, amount_cents, category, receipt_type, octet_length(receipt) as size from expenses where business_id = ${biz}`;
  if (fuel.amount_cents !== 4520 || fuel.category !== "Fuel" || !fuel.size) fail(`fuel not saved right: ${JSON.stringify(fuel)}`);
  const receipt = await page.request.get(`${BASE}/expenses/${fuel.id}/receipt`);
  if (receipt.status() !== 200 || !/^image\//.test(receipt.headers()["content-type"])) fail(`the receipt should open: ${receipt.status()} ${receipt.headers()["content-type"]}`);
  step("Fuel $45.20 with a receipt photo: in the month's list, and the receipt opens");

  // 2. Edit, then delete.
  await settle();
  await page.goto(`${BASE}/expenses/${fuel.id}`);
  await page.fill('input[name="amount"]', "50");
  await page.getByRole("button", { name: "Save expense" }).click();
  await page.waitForURL(/\/expenses\?month=/);
  await page.getByText("$50.00").first().waitFor();
  await settle();
  await page.goto(`${BASE}/expenses/${fuel.id}`);
  await page.getByRole("button", { name: "Delete expense" }).click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await page.waitForURL(/\/expenses\?month=/);
  if ((await db`select 1 from expenses where id = ${fuel.id}`).length) fail("the expense should be deleted");
  step("edit to $50, then delete");

  // 3. Monthly on the 31st, from the latest 31-day month before this one.
  const [{ start }] = await db`
    select to_char(m, 'YYYY-MM-DD') as start from generate_series(date_trunc('month', ${today}::date) - interval '1 month',
      date_trunc('month', ${today}::date) - interval '12 months', interval '-1 month') m
    where extract(day from (m + interval '1 month' - interval '1 day')) = 31 limit 1`;
  const first = `${start.slice(0, 7)}-31`;
  await settle();
  await page.goto(`${BASE}/expenses/new`);
  await page.fill('input[name="amount"]', "120");
  await page.selectOption('select[name="category"]', "Insurance");
  await page.fill('input[name="day"]', first);
  await page.check('input[name="repeat_monthly"]');
  await page.getByRole("button", { name: "Save expense" }).click();
  await page.waitForURL(/\/expenses\?month=/);
  for (let i = 0; i < 2; i++) {
    const r = await fetch(`${BASE}/api/cron/messages`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
    if (r.status !== 200) fail(`the daily job → ${r.status}`);
  }
  const copies = await db`select day::text as day from expenses where business_id = ${biz} and category = 'Insurance' order by day`;
  const expected = (await db`
    select to_char(least(m + interval '1 month' - interval '1 day', m + interval '30 days'), 'YYYY-MM-DD') as day
    from generate_series(${first}::date - interval '30 days', date_trunc('month', ${today}::date), interval '1 month') m`)
    .map((r) => r.day).filter((d) => d <= today);
  if (copies.map((c) => c.day).join(",") !== expected.join(",")) fail(`monthly copies ${copies.map((c) => c.day)} ≠ ${expected}`);
  // A month the owner skipped (deleted copy) doesn't come back.
  const [skip] = await db`select id, day::text as day from expenses where business_id = ${biz} and category = 'Insurance' and series_id <> id order by day limit 1`;
  if (skip) {
    await db`delete from expenses where id = ${skip.id}`;
    await fetch(`${BASE}/api/cron/messages`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
    if ((await db`select 1 from expenses where business_id = ${biz} and category = 'Insurance' and day = ${skip.day}`).length) fail(`the deleted copy of ${skip.day} came back`);
  }
  step(`monthly insurance from ${first}: one copy a month (${copies.length}), on the last day of shorter months, none twice; a deleted month stays deleted`);

  // 4. Refused files.
  const before = (await db`select count(*)::int as n from expenses where business_id = ${biz}`)[0].n;
  await settle();
  await page.goto(`${BASE}/expenses/new`);
  await page.fill('input[name="amount"]', "10");
  await page.locator('input[type="file"]').setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await page.getByText("Use a photo (JPEG or PNG) or a PDF.").waitFor();
  await page.locator('input[type="file"]').setInputFiles({ name: "big.pdf", mimeType: "application/pdf", buffer: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(2_700_000)]) });
  await page.getByText("That file is over 2.5 MB.").waitFor();
  if ((await db`select count(*)::int as n from expenses where business_id = ${biz}`)[0].n !== before) fail("nothing should be saved");
  step("a text file and a PDF over 2.5 MB are refused; nothing saved");

  // 5. Reports → Expenses & profit for this month.
  await page.goto(`${BASE}/reports/expenses?period=month`);
  const tile = async (name) => (await page.locator(".card", { has: page.getByText(name, { exact: true }) }).first().innerText()).replace(/\s+/g, " ");
  const num = (s) => Math.round(Number(s.replace(/[^\d.-]/g, "")) * 100);
  const [{ spent }] = await db`select coalesce(sum(amount_cents), 0)::int as spent from expenses where business_id = ${biz} and to_char(day, 'YYYY-MM') = ${month}`;
  const collected = num((await tile("Collected")).replace("Collected", ""));
  const expenses = num((await tile("Expenses")).replace("Expenses", ""));
  const profit = num((await tile("Profit")).replace("Profit", ""));
  if (expenses !== spent) fail(`Expenses should be ${spent}, shows ${expenses}`);
  if (profit !== collected - expenses) fail(`Profit ${profit} ≠ collected ${collected} − expenses ${expenses}`);
  step("Reports → Expenses & profit: the month's expenses, and profit = collected − expenses");

  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("expenses: all good");
} finally {
  await browser.close();
  await cleanUp();
  await db.end();
}
