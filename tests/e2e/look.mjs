// Look: no emoji in interface text and no gradient buttons on the main owner and client screens.
// Run after slice.mjs, with DATABASE_URL. At iPhone size: Today, Calendar, Clients, a client, a
// visit (Maria's), Settings, Reports, Pending, the client visit page /a/<token>, the intake page,
// and the client page /book up to the service step.
// On each screen: no pictographic emoji in the visible text (© ® ™ are fine), and no visible
// button or link with a gradient background.
// Usage: node tests/e2e/look.mjs [baseUrl]
import { chromium, devices } from "playwright";
import postgres from "postgres";

const BASE = process.argv[2] ?? "http://localhost:3000";
const db = postgres(process.env.DATABASE_URL);
const step = (msg) => console.log(`✓ ${msg}`);
const fail = (msg) => {
  throw new Error(msg);
};
const [{ id: visit }] = await db`select a.id from appointments a join clients c on c.id = a.client_id
  where c.first_name = 'Maria' order by a.start_at desc limit 1`;
const [{ public_token: token }] = await db`select public_token from appointments where id = ${visit}`;
const [{ slug }] = await db`select booking_slug as slug from businesses where booking_slug is not null order by created_at limit 1`;
await db.end();

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const page = await (await browser.newContext({ ...devices["iPhone 13"] })).newPage();

const problems = [];
const EMOJI = /\p{Extended_Pictographic}/gu;
const check = async (name) => {
  await page.waitForLoadState("networkidle").catch(() => {});
  const { text, gradients } = await page.evaluate(() => {
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const gradients = [...document.querySelectorAll("button, a, [role=button]")]
      .filter((el) => visible(el) && getComputedStyle(el).backgroundImage.includes("gradient"))
      .map((el) => (el.textContent || "").trim().slice(0, 40) || el.className.toString().slice(0, 40));
    return { text: document.body.innerText, gradients };
  });
  const emoji = (text.replace(/[©®™]/g, "").match(EMOJI) ?? []);
  // Collect every problem, so one run lists them all.
  if (emoji.length) problems.push(`${name}: emoji in text: ${[...new Set(emoji)].join(" ")}`);
  if (gradients.length) problems.push(`${name}: gradient buttons: ${gradients.join(" | ")}`);
  if (!emoji.length && !gradients.length) step(`${name}: no emoji, no gradient buttons`);
};
const visit_ = async (path, name) => {
  await page.goto(`${BASE}${path}`);
  await check(name);
};

try {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', "owner@example.com");
  await page.fill('input[name="password"]', "correct horse battery");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/today/);
  await check("Today");
  await visit_("/calendar", "Calendar");
  await visit_("/clients", "Clients");
  await page.locator('a[href^="/clients/"]:not([href$="/new"])').first().click();
  await page.waitForURL(/\/clients\/[0-9a-f-]{36}/);
  await check("A client");
  await visit_(`/appointments/${visit}`, "A visit");
  await visit_("/settings", "Settings");
  await visit_("/reports", "Reports");
  await visit_("/pending", "Pending");

  await visit_(`/a/${token}`, "Client visit page");
  await visit_(`/intake/${slug}`, "Intake page");

  await page.goto(`${BASE}/book`);
  await page.getByLabel("Mobile phone").fill("6505550142");
  await page.getByRole("button", { name: "Next", exact: true }).tap();
  await page.getByRole("button", { name: "Continue", exact: true }).waitFor();
  await check("Booking: details");
  await page.getByRole("button", { name: "Continue", exact: true }).tap();
  await page.getByRole("button", { name: "Continue to service" }).waitFor();
  await check("Booking: pets");
  await page.getByRole("button", { name: "Continue to service" }).tap();
  await page.getByRole("radiogroup", { name: "Category" }).waitFor();
  await check("Booking: service step");
  if (problems.length) fail("\n" + problems.join("\n"));
  console.log("PASS look");
} catch (e) {
  await page.screenshot({ path: "/tmp/look-fail.png" }).catch(() => {});
  console.error("FAIL", e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
