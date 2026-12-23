// Today opens on the next stop, then the rest of the day in a vertical list; the map is its own view.
// Also: the pet care card opened from a stop, and that opening it writes nothing.
// Run after slice.mjs, with DATABASE_URL. Usage: node tests/e2e/today-stops.mjs [baseUrl]
import { BASE, client, db, fail, la, owner, pet, start, step, TZ, visit } from "./_owner.mjs";

const TODAY = la(0), OTHER = la(21), EMPTY = la(23);
await db`delete from appointments where staff_id = ${owner} and (start_at at time zone ${TZ})::date in (${TODAY}::date, ${OTHER}::date, ${EMPTY}::date)`;
const c = await client("Nora", "Stopstest", "+16505550601");
const long = "Nervous with the dryer. ".repeat(40).trim();
const rex = await pet(c, "Rexstop", { breed: "Beagle", behavior: "Bites when tired", notes: long });
const mia = await pet(c, "Miastop");
await visit({ clientId: c, date: TODAY, from: "00:00", to: "00:05", status: "completed", pets: [rex] });
const late = await visit({ clientId: c, date: TODAY, from: "00:05", to: "00:10", status: "confirmed", pets: [rex] });
await visit({ clientId: c, date: TODAY, from: "23:00", to: "23:30", status: "confirmed", pets: [rex, mia] });
await visit({ clientId: c, date: TODAY, from: "23:30", to: "23:45", status: "requested", pets: [mia], address: null });
await visit({ clientId: c, date: OTHER, from: "09:00", to: "10:00", status: "confirmed", pets: [rex] });

const { browser, page, errors } = await start(390);
const hero = page.getByRole("region", { name: "Next stop" });
const noSideScroll = async (w) => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (over > 0) fail(`at ${w}px the page is ${over}px wider than the screen`);
};
try {
  // 1. A visit whose time has passed and was never closed still leads, and can be marked done.
  await page.goto(`${BASE}/today`);
  await hero.getByText("12:05 AM", { exact: false }).first().waitFor();
  await hero.getByText("This time has passed.", { exact: false }).waitFor();
  await hero.getByRole("button", { name: "Mark done" }).waitFor();
  step("a visit left open past its time is the next stop, with “Mark done”");

  // 2. The next one: everything needed fits on small phones, and the second stop is just below.
  await db`update appointments set status = 'completed' where id = ${late}`;
  for (const w of [320, 390]) {
    await page.setViewportSize({ width: w, height: 844 });
    await page.goto(`${BASE}/today`);
    await hero.getByText("Confirmed").waitFor();
    await hero.getByText(/11:00 PM/).first().waitFor();
    await hero.getByText("Drive time unavailable").waitFor();
    if (await hero.getByText("This time has passed.", { exact: false }).count()) fail("a visit still ahead is not late");
    await noSideScroll(w);
    const nav = await page.locator('nav[aria-label="Main"]').boundingBox();
    const go = await hero.getByRole("button", { name: "On my way" }).boundingBox();
    if (go.x < 0 || go.x + go.width > w || go.y + go.height > nav.y) fail(`at ${w}px “On my way” is off the first screen (${JSON.stringify(go)}, bar at ${nav.y})`);
    const stops = page.getByRole("region", { name: "Stops" });
    await stops.getByRole("listitem").first().scrollIntoViewIfNeeded();
    await stops.getByText(/11:30 PM/).first().waitFor();
    await stops.getByText("No address").first().waitFor();
    if ((await page.getByRole("region", { name: "Completed" }).getByRole("listitem").count()) !== 2) fail("the two finished visits should be under Completed");
  }
  step("at 320 and 390 px the next stop, its time, status and button fit; the other stops follow below");

  // 3. The numbers come after the stops.
  const order = await page.evaluate(() => {
    const y = (el) => el?.getBoundingClientRect().top + scrollY;
    const n = document.querySelector('section[aria-label="Your numbers"]');
    return !n || y(n) > y(document.querySelector('section[aria-label="Stops"]'));
  });
  if (!order) fail("the numbers should be below the stops");
  await page.waitForLoadState("networkidle");
  step("revenue and occupancy sit below the stops");

  // 4. The care card, from the stop: read only.
  const stamp = async () => JSON.stringify(await db`select (select updated_at from pets where id = ${rex}) p, (select updated_at from clients where id = ${c}) c`);
  const before = await stamp();
  await hero.getByRole("link", { name: /Rexstop/ }).click();
  await page.getByRole("heading", { name: "Handling and care" }).waitFor();
  await page.getByText("Bites when tired").waitFor();
  if (await page.locator("main input, main textarea, main select").count()) fail("the care card should have no fields");
  await page.getByRole("heading", { name: "Last completed visit" }).waitFor();
  await page.getByText("$100.00").first().waitFor();
  await noSideScroll(390);
  await page.getByRole("link", { name: "Edit pet" }).waitFor();
  await page.goto(`${BASE}/clients/${c}`);
  await page.getByRole("link", { name: /Miastop/ }).first().click();
  await page.getByText("No grooming notes yet").waitFor();
  if ((await stamp()) !== before) fail("opening the card must not change the pet or the client");
  await page.getByRole("link", { name: "Edit pet" }).click();
  await page.waitForURL(new RegExp(`/pets/${mia}$`));
  await page.locator('input[name="name"]').first().waitFor();
  step("the care card opens from Today and the client, shows handling first, writes nothing; “Edit pet” opens the form");

  // 5. Switching views keeps the day.
  await page.goto(`${BASE}/today?date=${OTHER}&groomer=all`);
  await page.getByRole("link", { name: "Map", exact: true }).click();
  await page.getByRole("img", { name: "Map of the day's visits" }).waitFor();
  if (!page.url().includes(`date=${OTHER}`) || !page.url().includes("groomer=all")) fail(`Map lost the day or the groomer: ${page.url()}`);
  await page.getByRole("link", { name: "Open day in Calendar" }).click();
  await page.waitForURL(new RegExp(`/calendar\\?view=day&date=${OTHER}`));
  await page.getByRole("link", { name: "Map", exact: true }).click();
  await page.waitForURL(/\/today\?/);
  if (!page.url().includes(`date=${OTHER}`) || !page.url().includes("groomer=all")) fail(`coming back lost the day or the groomer: ${page.url()}`);
  await page.getByRole("img", { name: "Map of the day's visits" }).waitFor();
  step("Map and Calendar keep the chosen day and groomer, both ways");

  // 6. Nothing booked, and everything done.
  await page.goto(`${BASE}/today?date=${EMPTY}`);
  await page.getByText("No stops on this date").waitFor();
  await db`update appointments set status = 'completed' where client_id = ${c} and (start_at at time zone ${TZ})::date = ${TODAY}::date`;
  await page.goto(`${BASE}/today`);
  await page.getByText("All stops complete").waitFor();
  if (await hero.count()) fail("no next stop once everything is done");
  step("“No stops on this date” and “All stops complete”");

  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("All good.");
} finally {
  await browser.close();
  await db.end();
}
