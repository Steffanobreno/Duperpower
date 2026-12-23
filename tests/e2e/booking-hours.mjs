// The hours change while someone is booking: the time they were shown is refused with a clear
// message, nothing is booked, and visits already on the calendar stay where they are.
// Run after slice.mjs, with DATABASE_URL. Usage: node tests/e2e/booking-hours.mjs [baseUrl]
import { chromium } from "playwright";
import { BASE, client, db, fail, la, owner, pet, step, visit, biz } from "./_owner.mjs";

await db`delete from appointments where staff_id = ${owner} and start_at > now()`;
const c = await client("Hal", "Hourtest", "+16505550621", { address_line: "1 Test St", city: "Redwood City", state: "CA" });
const kept = await visit({ clientId: c, date: la(35), from: "07:00", to: "08:00", status: "confirmed", pets: [await pet(c, "Halpet")] });
const [before] = await db`select start_at, end_at, status from appointments where id = ${kept}`;
await db`update agreements set active = false where business_id = ${biz}`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium" });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
page.setDefaultTimeout(15_000);
const button = (name) => page.getByRole("button", { name, exact: true });
try {
  await page.goto(`${BASE}/book`);
  await page.getByLabel("Mobile phone").fill("6505550622");
  await button("Next").click();
  await page.getByLabel("First name").fill("Hana");
  await page.getByLabel("Last name").fill("Stale");
  await page.getByLabel("Email").fill("hana@example.com");
  await button("Continue").click();
  await page.getByLabel("Street address").fill("1 Oak St");
  await page.getByLabel("City").fill("Redwood City");
  await page.getByLabel("ZIP code").fill("94063");
  await button("Continue").click();
  await page.getByLabel("Breed").fill("malt");
  await button("Maltese").click();
  await page.getByLabel("Pet's name").fill("Dot");
  await page.getByRole("radio", { name: /^Small/ }).click();
  await button("Save Dot").click();
  await button("Continue to service").click();
  await page.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: "Bath", exact: true }).click();
  await page.getByRole("radiogroup", { name: "Service" }).getByRole("radio").first().click();
  await button("Continue").click();
  await page.getByRole("radio", { name: "No", exact: true }).click();
  await button("Confirm info for Dot").click();
  await page.getByRole("heading", { name: "Select a time" }).waitFor();
  await page.getByRole("group", { name: "Open times" }).locator("button").first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Continue" }).click();
  await button("Submit booking request").waitFor();
  // The owner closes every day but keeps one far-off hour.
  await db`update working_hours set start_time = '22:00', end_time = '23:59' where staff_id = ${owner}`;
  await button("Submit booking request").click();
  await page.getByText("Sorry, that time is no longer available. Please pick another one.").first().waitFor();
  const n = (await db`select 1 from appointments a join clients c on c.id = a.client_id where c.last_name = 'Stale'`).length;
  if (n) fail("the old time was booked anyway");
  const [after] = await db`select start_at, end_at, status from appointments where id = ${kept}`;
  if (JSON.stringify(after) !== JSON.stringify(before)) fail("a visit already booked changed with the hours");
  step("a time from the old hours is refused, nothing is booked, and the calendar stays as it was");
  console.log("All good.");
} finally {
  await browser.close();
  await db.end();
}
