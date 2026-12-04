// A visit's address, end to end. Run after slice.mjs, with DATABASE_URL.
//   · The client moves: editing the profile's address moves their upcoming visits that still go to
//     the old street (also one booked online, written its own way). A visit set somewhere else by
//     hand, and a past visit, keep theirs.
//   · "Change address" on a visit changes only that visit.
// This test's rows are removed at the end.
// Usage: node tests/e2e/visit-address.mjs [baseUrl]
import { chromium } from "playwright";
import postgres from "postgres";

const BASE = process.argv[2] ?? "http://localhost:3000";
const db = postgres(process.env.DATABASE_URL);
const step = (msg) => console.log(`✓ ${msg}`);
const fail = (msg) => {
  throw new Error(msg);
};
const [{ biz, owner }] = await db`select b.id as biz, s.id as owner from businesses b join staff s on s.business_id = b.id
                                  where b.booking_slug = 'woofers' and s.role = 'owner' limit 1`;
const cleanUp = async () => {
  const ids = (await db`select id from clients where business_id = ${biz} and last_name = 'Addresstest'`).map((r) => r.id);
  await db`delete from appointments where client_id = any(${ids})`;
  await db`delete from clients where id = any(${ids})`;
};
await cleanUp();
const [{ id: client }] = await db`insert into clients (business_id, first_name, last_name, phone, address_line, city, state, zip)
  values (${biz}, 'Addie', 'Addresstest', '+16505550611', '100 Old St', 'San Mateo', 'CA', '94401') returning id`;
const visit = async (days, address, status = "confirmed") => {
  const [a] = await db`insert into appointments (business_id, client_id, staff_id, start_at, end_at, status, address_line, zip)
    values (${biz}, ${client}, ${owner}, now() + ${days} * interval '1 day', now() + ${days} * interval '1 day' + interval '1 hour',
            ${status}, ${address}, '94401') returning id`;
  return a.id;
};
const upcoming = await visit(10, "100 Old St, San Mateo, CA");
const online = await visit(11, "100 old st, San Mateo, CA");
const elsewhere = await visit(12, "9 Friend Ave, Foster City, CA");
const past = await visit(-10, "100 Old St, San Mateo, CA", "completed");
const where = async (id) => {
  const [r] = await db`select address_line, zip from appointments where id = ${id}`;
  return `${r.address_line} ${r.zip}`;
};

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

  // The client moves: edit the profile.
  await page.goto(`${BASE}/clients/${client}/edit`);
  await page.fill('input[name="address_line"]', "200 New Ave");
  await page.fill('input[name="zip"]', "94403");
  await page.locator('form button[type="submit"]').last().click();
  await page.waitForURL(new RegExp(`/clients/${client}\\?saved=1`));
  const moved = "200 New Ave, San Mateo, CA 94403";
  if ((await where(upcoming)) !== moved) fail(`the upcoming visit should move: ${await where(upcoming)}`);
  if ((await where(online)) !== moved) fail(`the visit booked online should move: ${await where(online)}`);
  if ((await where(elsewhere)) !== "9 Friend Ave, Foster City, CA 94401") fail(`a visit set elsewhere keeps its address: ${await where(elsewhere)}`);
  if ((await where(past)) !== "100 Old St, San Mateo, CA 94401") fail(`a past visit keeps its address: ${await where(past)}`);
  step("editing the profile's address moves the upcoming visits; one set elsewhere and past ones keep theirs");

  // Change one visit's address by hand.
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
  await page.goto(`${BASE}/appointments/${upcoming}`);
  await page.getByText("200 New Ave, San Mateo, CA 94403").waitFor();
  await page.getByText("Change address").click();
  await page.fill('input[name="address_line"]', "55 Other Rd, Belmont, CA");
  await page.fill('input[name="zip"]', "94002");
  await page.getByRole("button", { name: "Save address" }).click();
  await page.waitForURL(/\?saved=1/);
  await page.getByText("55 Other Rd, Belmont, CA 94002").waitFor();
  if ((await where(upcoming)) !== "55 Other Rd, Belmont, CA 94002") fail(`the visit should have the new address: ${await where(upcoming)}`);
  if ((await where(online)) !== moved) fail("changing one visit's address shouldn't touch the others");
  const [c] = await db`select address_line from clients where id = ${client}`;
  if (c.address_line !== "200 New Ave") fail(`the client's profile keeps its address: ${c.address_line}`);
  step("Change address on a visit changes only that visit");

  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("visit-address: all good");
} finally {
  await browser.close();
  await cleanUp();
  await db.end();
}
