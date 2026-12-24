// The suggested tips on a payment start at 18% of the services: 18, 20 and 25, plus a custom amount
// and no tip. The 18% one is charged and saved. Run after slice.mjs, with DATABASE_URL.
// Usage: node tests/e2e/tip-options.mjs [baseUrl] [screenshotDir]
import { BASE, client, db, fail, la, pet, start, step, visit } from "./_owner.mjs";

const SHOTS = process.argv[3];
const who = await client("Tina", "Tips", "+16505550695");
const id = await visit({ clientId: who, date: la(-1), from: "09:00", to: "10:00", status: "in_progress", pets: [await pet(who, "Tipsy")] });
const { browser, page, errors } = await start(390);
try {
  await page.goto(`${BASE}/appointments/${id}`);
  await page.getByRole("button", { name: "Finish order" }).last().click();
  const pay = page.getByRole("region", { name: "Collect payment" });
  await pay.waitFor();
  const options = await pay.getByRole("button", { name: /%\)$/ }).allInnerTexts();
  if (options.join(" | ") !== "$18.00 (18%) | $20.00 (20%) | $25.00 (25%)") fail(`suggested: ${options.join(" | ")}`);
  await pay.getByRole("button", { name: "Custom tip amount" }).waitFor();
  await pay.getByRole("button", { name: "No tip" }).waitFor();
  if (SHOTS) { await pay.evaluate((e) => e.scrollIntoView({ block: "center" })); await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/tips.png` }); }
  step("the suggested tips are 18, 20 and 25%, with a custom amount and no tip below");
  await pay.getByRole("button", { name: "$18.00 (18%)" }).click();
  await page.getByRole("button", { name: "Zelle" }).click();
  await page.getByRole("button", { name: "Charge $118.00" }).click();
  await page.waitForURL(/\/paid/);
  const [p] = await db`select p.amount_cents, p.tip_cents from payments p join invoices i on i.id = p.invoice_id where i.appointment_id = ${id}`;
  if (p.amount_cents !== 10000 || p.tip_cents !== 1800) fail(JSON.stringify(p));
  step("18% on a $100 service charges $118 and saves an $18 tip");
  if (errors.length) fail(errors.join(" | "));
  console.log("All good.");
} finally {
  await browser.close();
  await db.end();
}
