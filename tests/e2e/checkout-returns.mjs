// Where the checkout's side trips end: editing the services from the bill goes back to the bill with
// the new total (from the visit, it still goes back to the visit), and "pay later" ends on Today with
// a confirmation. Run after slice.mjs, with DATABASE_URL.
// Usage: node tests/e2e/checkout-returns.mjs [baseUrl]
import { BASE, client, db, fail, la, pet, start, step, visit } from "./_owner.mjs";

const who = await client("Rosa", "Returns", "+16505550671");
const id = await visit({ clientId: who, date: la(-1), from: "09:00", to: "10:00", status: "in_progress", pets: [await pet(who, "Volta")] });
const { browser, page, errors } = await start(390);
const settle = () => page.waitForTimeout(900); // the app tidies its history after a task
const path = () => new URL(page.url()).pathname;
const setPrice = async (value) => {
  await page.getByLabel(/^Price of/).fill(value);
  await page.getByRole("button", { name: "Save changes" }).click();
};
try {
  await page.goto(`${BASE}/appointments/${id}`);
  await page.getByRole("button", { name: "Finish order" }).last().click();
  await page.waitForURL(/\/checkout/);
  await page.getByRole("link", { name: "Edit services & prices" }).click();
  await page.waitForURL(/\/services/);
  await setPrice("120");
  await page.waitForURL(/\/checkout/, { timeout: 6000 }).catch(() => fail(`saving went to ${path()}`));
  await page.getByText("Balance outstanding").locator("xpath=..").getByText("$120.00").waitFor();
  await page.getByRole("status").getByText("Saved", { exact: true }).waitFor();
  await settle();
  step("editing the services from the bill goes back to the bill, with the new total");

  await page.goBack();
  await settle();
  if (path() !== `/appointments/${id}`) fail(`the phone's Back went to ${path()}`);
  await page.goForward();
  await page.waitForURL(/\/checkout/);
  await page.reload();
  await page.getByRole("banner").getByRole("button", { name: "Back" }).click();
  await settle();
  if (path() !== `/appointments/${id}`) fail(`the ← went to ${path()}`);
  step("Back goes to the visit, not to the editor");

  // Opened straight from a link: ← goes to the bill it belongs to.
  await page.goto(`${BASE}/appointments/${id}/services?from=checkout`);
  await page.getByRole("banner").getByRole("button", { name: "Back" }).click();
  await page.waitForURL(/\/checkout/);
  await page.goto(`${BASE}/appointments/${id}`);
  await page.getByRole("link", { name: "Edit services" }).click();
  await page.waitForURL(/\/services/);
  await setPrice("130");
  await page.waitForURL((u) => u.pathname === `/appointments/${id}`);
  await page.getByRole("link", { name: "Done", exact: true }).waitFor();
  step("from the visit, it still ends on the visit");

  await page.goto(`${BASE}/appointments/${id}/checkout`);
  await page.getByRole("link", { name: "The client will pay later (leave it unpaid)" }).click();
  await page.waitForURL((u) => u.pathname === "/today", { timeout: 6000 }).catch(() => fail(`pay later went to ${path()}`));
  await page.getByRole("status").getByText("Visit left unpaid").waitFor();
  await page.waitForURL((u) => u.pathname === "/today" && !u.search);
  const [r] = await db`select a.status, i.status as bill, i.total_cents from appointments a join invoices i on i.appointment_id = a.id where a.id = ${id}`;
  if (r.status !== "completed" || r.bill !== "open" || r.total_cents !== 13000) fail(JSON.stringify(r));
  step("pay later ends on Today with a confirmation, and the bill stays to collect");
  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("All good.");
} finally {
  await browser.close();
  await db.end();
}
