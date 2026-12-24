// The public new-client form keeps everything typed when something needs fixing, and sends it once
// fixed. Run after slice.mjs, with DATABASE_URL.
// Usage: node tests/e2e/intake-keeps-typing.mjs [baseUrl] [screenshotDir]
import { BASE, db, fail, start, step } from "./_owner.mjs";

const SHOTS = process.argv[3];
const { browser, page, errors } = await start(390);
const value = (name) => page.locator(`[name="${name}"]`).inputValue();
try {
  await page.goto(`${BASE}/intake`);
  await page.fill('[name="first_name"]', "Iris");
  await page.fill('[name="phone"]', "6505550688");
  await page.fill('[name="zip"]', "12");
  await page.fill('[name="pet_name:0"]', "Pipoca");
  await page.selectOption('[name="pet_size:0"]', { index: 1 });
  await page.fill('[name="pet_notes:0"]', "Afraid of the dryer");
  await page.getByRole("button", { name: "Send" }).click();
  await page.getByRole("alert").getByText("Please check the ZIP code.").waitFor();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/intake.png` });
  const kept = [await value("first_name"), await value("phone"), await value("pet_name:0"), await value("pet_notes:0"), (await value("pet_size:0")) !== ""];
  if (kept.join("|") !== "Iris|6505550688|Pipoca|Afraid of the dryer|true") fail(`lost: ${kept.join("|")}`);
  step("a wrong ZIP says so and keeps everything typed");
  await page.fill('[name="zip"]', "94401");
  await page.getByRole("button", { name: "Send" }).click();
  await page.getByRole("link", { name: "Book a visit" }).waitFor();
  const [c] = await db`select p.name, p.size_class from clients c join pets p on p.client_id = c.id where c.phone = '+16505550688'`;
  if (c?.name !== "Pipoca" || !c.size_class) fail(JSON.stringify(c));
  step("fixed, it goes through with the pet and its size");
  if (errors.length) fail(errors.join(" | "));
  console.log("All good.");
} finally {
  await browser.close();
  await db.end();
}
