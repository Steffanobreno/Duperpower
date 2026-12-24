// Slow outside services don't hold the screens: Google (driving times) and the mail server each take
// 5 s here. Today shows the visits at once and the driving times arrive on their own, on the list and
// on the map; reopened, they're there from the start; with Google down, Today still opens at once.
// A client's booking answers without waiting for the owner's email, which still goes out. The lists on
// the client form are filled in once, not on every visit. Run after slice.mjs, with DATABASE_URL.
// This test IS the slow Google and the slow mail server, so start the app with:
//   GOOGLE_MAPS_SERVER_KEY=fake GOOGLE_MAPS_TEST_URL=http://127.0.0.1:3950
//   SMTP_HOST=127.0.0.1 SMTP_PORT=3951 GMAIL_USER=van@example.com GMAIL_APP_PASSWORD=fake
// Usage: node tests/e2e/slow-services.mjs [baseUrl]
import http from "node:http";
import net from "node:net";
import { chromium, devices } from "playwright";
import { BASE, biz, client, db, fail, la, owner, pet, start, step, visit } from "./_owner.mjs";

const SLOW = 5000;
let googleUp = true;
let asked = 0;
const google = http.createServer((req, res) => {
  let body = "";
  req.on("data", (d) => { body += d; });
  req.on("end", () => setTimeout(() => {
    asked++;
    res.writeHead(googleUp ? 200 : 500, { "Content-Type": "application/json" });
    if (!googleUp) return res.end("{}");
    if (req.url.includes("geocode")) return res.end(JSON.stringify({ results: [{ geometry: { location: { lat: 37.5 + asked / 100, lng: -122.3 } } }] }));
    const legs = JSON.parse(body).intermediates.length + 1;
    res.end(JSON.stringify({ routes: [{ legs: Array.from({ length: legs }, (_, i) => ({ duration: `${(i + 1) * 600}s` })), polyline: { encodedPolyline: "_p~iF~ps|U_ulLnnqC" } }] }));
  }, SLOW));
}).listen(3950, "127.0.0.1");
let mails = 0;
const mail = net.createServer((c) => {
  c.on("error", () => {});
  let data = false;
  setTimeout(() => c.write("220 slow\r\n"), SLOW);
  c.on("data", (chunk) => {
    for (const line of chunk.toString().split("\r\n").filter(Boolean)) {
      if (data) { if (line === ".") { data = false; mails++; c.write("250 ok\r\n"); } continue; }
      if (/^EHLO/i.test(line)) c.write("250-slow\r\n250 AUTH PLAIN LOGIN\r\n");
      else if (/^AUTH/i.test(line)) c.write("235 ok\r\n");
      else if (/^DATA/i.test(line)) { data = true; c.write("354 go\r\n"); }
      else if (/^QUIT/i.test(line)) c.end("221 bye\r\n");
      else c.write("250 ok\r\n");
    }
  });
}).listen(3951, "127.0.0.1");

const timed = async (run) => { const t = Date.now(); await run(); return Date.now() - t; };
const { browser, page, errors } = await start(390);
page.setDefaultTimeout(20_000);
let phoneBrowser;
try {
  await db`update staff set start_address = '100 Home St, San Mateo, CA', end_address = '100 Home St, San Mateo, CA' where id = ${owner}`;
  const day = async (offset, names) => {
    for (const [i, name] of names.entries()) {
      const c = await client(name, "Slowly", `+1650555${String(700 + offset * 10 + i).padStart(4, "0")}`);
      await visit({ clientId: c, date: la(offset), from: `${9 + i * 3}:00`, to: `${10 + i * 3}:00`, status: "confirmed", pets: [await pet(c, `${name}'s dog`)] });
    }
    return la(offset);
  };
  const [d1, d2, d3] = [await day(20, ["Ana", "Bia"]), await day(21, ["Caio", "Davi"]), await day(22, ["Edu", "Fabi"])];
  const open = (date, view, seen) => timed(async () => {
    await page.goto(`${BASE}/today?date=${date}${view}`, { waitUntil: "commit" });
    await seen.waitFor();
  });

  let ms = await open(d1, "", page.getByRole("link", { name: "Bia Slowly" }));
  if (ms > 2500) fail(`Today took ${ms} ms to show the visits: it waited for Google`);
  if (await page.getByText("10min drive from the start").count()) fail("the driving times came too early to tell");
  await page.getByText("10min drive from the start").waitFor();
  await page.getByText("20min drive", { exact: true }).waitFor();
  await page.getByText("30min drive back to the end of the day").waitFor();
  await page.getByText("Driving", { exact: true }).waitFor();
  step(`Today showed the visits in ${ms} ms with a 5 s Google, and the driving times arrived on their own`);

  ms = await open(d1, "", page.getByText("10min drive from the start"));
  if (ms > 2500) fail(`reopened, the driving times took ${ms} ms`);
  step("reopened, the driving times are there from the start");

  ms = await open(d2, "&view=map", page.getByRole("link", { name: /Davi Slowly/ }));
  if (ms > 2500) fail(`the map took ${ms} ms to show the visits`);
  await page.getByRole("listitem").getByText("10min drive").waitFor();
  await page.locator(".leaflet-marker-icon").nth(1).waitFor();
  await page.locator(".leaflet-overlay-pane path").first().waitFor({ state: "attached" });
  step("the map view: the cards at once, then the pins, the road and the driving times");

  googleUp = false;
  ms = await open(d3, "", page.getByRole("link", { name: "Fabi Slowly" }));
  if (ms > 2500) fail(`with Google down, Today took ${ms} ms`);
  await page.waitForLoadState("load");
  if (await page.getByText(/min drive/).count()) fail("no driving times without Google");
  googleUp = true;
  step("Google down: Today opens at once, without driving times");

  // The client form's lists: read, not written, once they exist.
  await db`create table test_updates (at timestamptz default now())`;
  await db`create function test_count() returns trigger language plpgsql as $$ begin insert into test_updates default values; return null; end $$`;
  await db`create trigger test_count before update on businesses for each statement execute function test_count()`;
  await page.goto(`${BASE}/clients/new`);
  await page.goto(`${BASE}/expenses/new`);
  const [{ n }] = await db`select count(*)::int as n from test_updates`;
  if (n) fail(`opening two forms ran ${n} updates on the business`);
  // A new business still gets its lists on the first visit.
  await db`delete from option_lists where business_id = ${biz}`;
  await db`update businesses set options_seeded = false where id = ${biz}`;
  await page.goto(`${BASE}/expenses/new`);
  await page.getByRole("option", { name: "Fuel" }).waitFor({ state: "attached" }).catch(() => fail("a new business should get the starting lists"));
  const [{ fuel }] = await db`select count(*)::int as fuel from option_lists where business_id = ${biz} and label = 'Fuel'`;
  if (fuel !== 1) fail(`Fuel is on the list ${fuel} times`);
  step("the lists are filled in once, and only read after that");

  // The booking answers before the owner's email is sent.
  await db`update businesses set email = 'owner@example.com' where id = ${biz}`;
  await db`update agreements set active = false where business_id = ${biz}`;
  const gi = await client("Gigi", "Quick", "+19255550191", { address_line: "1 Main St", city: "Palo Alto", state: "CA", zip: "94301" });
  await pet(gi, "Tobi", { size_class: "small" });
  phoneBrowser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium" });
  const p = await (await phoneBrowser.newContext({ ...devices["iPhone 13"] })).newPage();
  p.setDefaultTimeout(20_000);
  const button = (name) => p.getByRole("button", { name, exact: true });
  await p.goto(`${BASE}/book`);
  await p.getByLabel("Mobile phone").fill("9255550191");
  await button("Next").tap();
  await p.getByRole("heading", { name: /Welcome back/ }).waitFor();
  await button("Continue").tap();
  await button("Continue to service").tap();
  await p.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: "Bath", exact: true }).tap();
  await p.getByRole("radiogroup", { name: "Service" }).getByRole("radio").first().tap();
  await button("Continue").tap();
  await p.getByRole("radio", { name: "No", exact: true }).tap();
  await button("Confirm info for Tobi").tap();
  await p.getByRole("group", { name: "Open times" }).locator("button").first().tap();
  await p.getByRole("dialog").getByRole("button", { name: "Continue" }).tap();
  const before = mails;
  ms = await timed(async () => {
    await button("Submit booking request").tap();
    await p.getByText(/Waiting for confirmation|booked/i).first().waitFor();
  });
  if (ms > 3000) fail(`the booking took ${ms} ms: it waited for the owner's email`);
  for (let i = 0; i < 40 && mails === before; i++) await p.waitForTimeout(500);
  if (mails === before) fail("the owner's email never went out");
  step(`the booking answered in ${ms} ms with a 5 s mail server, and the email to the owner still went out`);

  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("All good.");
} finally {
  await browser.close();
  await phoneBrowser?.close();
  google.close();
  google.closeAllConnections();
  mail.close();
  await db.end();
}
process.exit(process.exitCode ?? 0);
