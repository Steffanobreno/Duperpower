// Today's top: the still route map with its numbered stops, the days menu, and the big button.
// The map shows when its pictures load, and goes away (leaving the list) when none does; tapping a
// stop opens its visit; the date opens the week; while a step is being saved the button says
// "Saving…" and can't be tapped again, and the next step shows only after the server answers.
// Run after slice.mjs, with DATABASE_URL. Map pictures are faked: no internet needed.
// Usage: node tests/e2e/today-panel.mjs [baseUrl]
import { BASE, client, db, fail, la, owner, pet, start, step, TZ, visit } from "./_owner.mjs";

const TODAY = la(0);
await db`delete from appointments where staff_id = ${owner} and (start_at at time zone ${TZ})::date = ${TODAY}::date`;
const c = await client("Paula", "Paneltest", "+16505550701");
const p = await pet(c, "Panelpup");
const first = await visit({ clientId: c, date: TODAY, from: "23:00", to: "23:20", status: "confirmed", pets: [p] });
const second = await visit({ clientId: c, date: TODAY, from: "23:20", to: "23:50", status: "confirmed", pets: [p] });
await db`update appointments set lat = 37.563, lng = -122.322 where id = ${first}`;
await db`update appointments set lat = 37.548, lng = -122.3 where id = ${second}`;

const { browser, page, errors } = await start(390);
const map = page.getByRole("img", { name: "Map of the day's visits" });
const hero = page.getByRole("region", { name: "Next stop" });
const TILES = /tile\.openstreetmap\.org/;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
try {
  await page.route(TILES, (r) => r.fulfill({ contentType: "image/png", body: PNG }));
  await page.goto(`${BASE}/today`);
  await page.locator(".route-pin-active", { hasText: "1" }).waitFor();
  if ((await page.locator(".route-pin").count()) !== 2) fail("the map should show the two stops");
  const [m, h] = [await map.boundingBox(), await hero.boundingBox()];
  if (!m || h.y < m.y + m.height - 20) fail("the next stop should be right below the map");
  step("the map shows the numbered stops, the next one marked, with the next stop below it");

  await page.locator(".route-pin", { hasText: "2" }).click();
  await page.waitForURL(new RegExp(`/appointments/${second}`));
  step("tapping a stop on the map opens its visit");

  await page.goto(`${BASE}/today`);
  await page.getByRole("heading", { level: 1 }).click();
  await page.getByRole("link", { name: "Show the whole month" }).waitFor();
  await page.locator("header").locator('a[href*="date="][aria-label*=", "]').first().click();
  await page.waitForURL(/date=/);
  if (await page.getByRole("link", { name: "Show the whole month" }).isVisible()) fail("choosing a day should close the days menu");
  step("the date opens the week; choosing a day goes there and closes it");

  await page.goto(`${BASE}/today`);
  await page.route("**/today", async (r) => {
    if (r.request().method() === "POST") await new Promise((ok) => setTimeout(ok, 1000));
    await r.continue();
  });
  await hero.getByRole("button", { name: "On my way" }).click();
  if (!(await hero.getByRole("button", { name: "Saving…" }).isDisabled())) fail("the button should be off while saving");
  if (await hero.getByText("On the way").count()) fail("the new status should wait for the server");
  await hero.getByRole("button", { name: "Check in" }).waitFor();
  const [{ status }] = await db`select status from appointments where id = ${first}`;
  if (status !== "en_route") fail(`the visit should be on the way, is ${status}`);
  step("“Saving…” while the server saves, then the next step");

  await page.unroute(TILES);
  await page.route(TILES, (r) => r.abort());
  await page.goto(`${BASE}/today`);
  await map.waitFor({ state: "detached" });
  await hero.getByRole("button", { name: "Check in" }).waitFor();
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Menu" }).waitFor();
  step("with no map pictures the map goes away; the stops, the menu and the buttons still work");

  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("All good.");
} finally {
  await browser.close();
  await db`delete from appointments where client_id = ${c}`;
  await db`delete from clients where id = ${c}`;
  await db.end();
}
