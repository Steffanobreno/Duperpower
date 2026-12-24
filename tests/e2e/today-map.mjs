// Today as a map with the visits as cards, end to end. Run after slice.mjs (Maria's visit at
// 10:00), with DATABASE_URL. Books two more visits that day (placed where geocoding would, since the
// test server has no Google key) → the map view, week strip,
// three cards; swiping the cards changes the highlighted pin; Contact shows Call and Text; the
// card's next step moves the visit along; the Stops view still has the list.
// Usage: node tests/e2e/today-map.mjs [baseUrl] [screenshotDir]
import { bookedVisit } from "./_visit.mjs";
import { chromium } from "playwright";
import postgres from "postgres";

const BASE = process.argv[2] ?? "http://localhost:3000";
const SHOTS = process.argv[3];
const db = postgres(process.env.DATABASE_URL);
const [{ date, client }] = await db`
  select to_char(a.start_at at time zone 'America/Los_Angeles', 'YYYY-MM-DD') as date, a.client_id as client
  from appointments a order by a.created_at limit 1`;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
});
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const step = (msg) => console.log(`✓ ${msg}`);
const fail = (msg) => {
  throw new Error(msg);
};

await page.goto(`${BASE}/login`);
await page.fill('input[name="email"]', "owner@example.com");
await page.fill('input[name="password"]', "correct horse battery");
await page.click('button[type="submit"]');
await page.waitForURL(/\/today/);

for (const time of ["13:00", "15:30"]) {
  await page.goto(`${BASE}/appointments/new?client=${client}&date=${date}&time=${time}`);
  const sel = page.locator('select[name^="svc:"]');
  await sel.selectOption(await sel.locator("option", { hasText: "Bath - Medium" }).getAttribute("value"));
  await page.getByLabel(/Send the confirmation/).uncheck();
  await page.getByRole("button", { name: "Book appointment" }).click();
  await bookedVisit(page, BASE);
}

// Without a Google key the test server can't place addresses: give the day's visits the coordinates
// geocoding would (three spots in San Mateo), so the map has pins to highlight.
const spots = [[37.563, -122.322], [37.555, -122.31], [37.548, -122.3]];
const day = await db`select id from appointments where to_char(start_at at time zone 'America/Los_Angeles', 'YYYY-MM-DD') = ${date}
                     and status not in ('cancelled', 'no_show') order by start_at`;
for (const [i, a] of day.entries()) {
  const [lat, lng] = spots[i % spots.length];
  await db`update appointments set lat = ${lat}, lng = ${lng} where id = ${a.id} and lat is null`;
}
await page.goto(`${BASE}/today?date=${date}&view=map`);
await page.getByRole("img", { name: "Map of the day's visits" }).waitFor();
const cards = page.getByRole("list", { name: "Visits" }).getByRole("listitem");
if ((await cards.count()) !== 3) fail(`3 cards expected, got ${await cards.count()}`);
await page.getByRole("link", { name: /visits?$/ }).first().waitFor(); // week strip day with dots
if (SHOTS) await page.screenshot({ path: `${SHOTS}/D01-today-map.png` });
const gap = await page.evaluate(() =>
  document.querySelector('nav[aria-label="Main"]').getBoundingClientRect().top - document.querySelector('[aria-label="Visits"]').getBoundingClientRect().bottom);
if (gap < 0) fail(`the cards are ${-gap}px under the tab bar`);
step("Today opens as a map with the week on top and three visit cards, all above the tab bar");

// Something new above the map (on another day, "Find the best order") must not push the cards
// under the tab bar: the map measures itself again.
await page.evaluate(() => {
  const bump = document.createElement("div");
  bump.id = "bump";
  bump.style.height = "120px";
  document.querySelector('[aria-label="Map of the day\'s visits"]').parentElement.parentElement.before(bump);
});
await page.waitForFunction(() => document.querySelector('nav[aria-label="Main"]').getBoundingClientRect().top
  - document.querySelector('[aria-label="Visits"]').getBoundingClientRect().bottom >= 0, null, { timeout: 5000 })
  .catch(() => fail("after something appears above the map, the cards end up under the tab bar"));
await page.evaluate(() => document.getElementById("bump").remove());
step("when something appears above the map, the cards stay above the tab bar");

// A cancelled visit that day: its "Cancelled or no-show" list sits below the visit cards, never on them.
const [first] = await db`select client_id, staff_id, business_id from appointments where id = ${day[0].id}`;
await db`insert into appointments (business_id, client_id, staff_id, start_at, end_at, status, cancelled_at)
         values (${first.business_id}, ${first.client_id}, ${first.staff_id},
                 (${date}::date + '18:00'::time) at time zone 'America/Los_Angeles',
                 (${date}::date + '19:00'::time) at time zone 'America/Los_Angeles', 'cancelled', now())`;
await page.goto(`${BASE}/today?date=${date}&view=map`);
await page.getByRole("img", { name: "Map of the day's visits" }).waitFor();
const dropped = page.getByRole("heading", { name: "Cancelled or no-show" });
await dropped.waitFor();
const under = await page.evaluate(() => {
  const h = [...document.querySelectorAll("h2")].find((x) => x.textContent === "Cancelled or no-show");
  return h.getBoundingClientRect().top - document.querySelector('[aria-label="Visits"]').getBoundingClientRect().bottom;
});
if (under < 0) fail(`"Cancelled or no-show" is ${-under}px over the visit cards`);
step("a cancelled visit's list sits below the visit cards, not over them");

// The free-slots link and "Route in Google Maps" share the top row without covering each other.
const fill = page.locator('a[href^="/fill/"]');
if (await fill.count()) {
  const [a, r] = [await fill.boundingBox(), await page.getByRole("link", { name: /Route in Google Maps/ }).boundingBox()];
  if (a.x + a.width > r.x) fail(`the free-slots link covers "Route in Google Maps" (${a.x + a.width} > ${r.x})`);
  step("the free-slots link and the route button don't overlap");
}

// Swipe to the second card: its pin is highlighted.
const pinOf = (n) => page.locator(".route-pin", { hasText: String(n) });
await page.getByRole("list", { name: "Visits" }).evaluate((el) => el.scrollTo({ left: el.children[1].offsetLeft - 20 }));
await page.waitForFunction(() => document.querySelector('[role="listitem"][aria-current="true"]')?.textContent?.includes("2."));
await pinOf(2).and(page.locator(".route-pin-active")).waitFor();
step("swiping to the second card highlights pin 2");

// Contact, then the next step on the card.
const second = cards.nth(1);
await second.getByRole("button", { name: "Contact" }).click();
await second.getByRole("link", { name: "Call" }).waitFor();
await second.getByRole("link", { name: "Text" }).waitFor();
await second.getByRole("button", { name: "Close" }).click();
await second.getByRole("button", { name: "On my way" }).click();
await second.getByText("ON THE WAY").waitFor();
if (SHOTS) await page.screenshot({ path: `${SHOTS}/D02-today-card.png` });
step("Contact shows Call and Text; “On my way” moves the visit along");

// The dates: one week; ▾ opens the whole month and the map gets smaller; ▴ closes it.
await page.getByRole("link", { name: "Show the whole month" }).click();
await page.waitForURL(/cal=1/);
await page.getByRole("link", { name: "Next month" }).waitFor();
if ((await page.locator("a[aria-current='date']").count()) !== 1) fail("the chosen day should be marked");
const monthCells = await page.locator('a[aria-label*=", "][href*="date="]').count();
if (monthCells < 28) fail(`the whole month should show, got ${monthCells} days`);
const mapHeight = await page.getByRole("img", { name: "Map of the day's visits" }).evaluate((e) => e.parentElement.offsetHeight);
if (mapHeight > 340) fail(`the map should get smaller, is ${mapHeight}px`);
if (SHOTS) await page.screenshot({ path: `${SHOTS}/D03-today-month.png` });
await page.getByRole("link", { name: "Show one week" }).click();
await page.waitForURL((u) => !u.search.includes("cal=1"));
step(`▾ opens the whole month (${monthCells} days) with a smaller map; ▴ goes back to the week`);

// Map ↔ Agenda.
await page.getByRole("link", { name: "Open day in Calendar", exact: true }).click();
await page.waitForURL(/\/calendar\?view=day/);
await page.getByRole("link", { name: "Map", exact: true }).click();
await page.waitForURL(/\/today\?date=/);
await page.getByRole("img", { name: "Map of the day's visits" }).waitFor();
step("“Open day in Calendar” opens the day's schedule; Map comes back");

// The client's receipt page opened from the app has a way back.
const [{ token }] = await db`select public_token as token from invoices where status = 'closed' limit 1`;
await page.goto(`${BASE}/r/${token}`);
await page.getByRole("link", { name: "← Back to the app" }).click();
await page.waitForURL(/\/receipts\//);
step("the client's receipt page has “Back to the app” for the team");

// The stops are one tap away.
await page.goto(`${BASE}/today?date=${date}&view=map`);
await page.getByRole("link", { name: "Stops", exact: true }).click();
await page.waitForURL((u) => !u.search.includes("view=map"));
await page.getByRole("link", { name: /Directions/ }).first().waitFor();
step("the Stops view still shows the day as a list");

await db.end();
await browser.close();
if (errors.length) {
  console.error("Browser errors:\n" + errors.join("\n"));
  process.exit(1);
}
console.log("All good.");
