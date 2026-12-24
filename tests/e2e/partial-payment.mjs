// After a partial payment the form starts again: the amount is what's still due and the tip isn't
// charged twice. The amount also follows a change to the bill. Run after slice.mjs, with DATABASE_URL.
// Usage: node tests/e2e/partial-payment.mjs [baseUrl]
import { BASE, client, db, fail, la, pet, start, step, visit } from "./_owner.mjs";

const who = await client("Petra", "Partial", "+16505550651");
const id = await visit({ clientId: who, date: la(-1), from: "09:00", to: "10:00", status: "in_progress", pets: [await pet(who, "Parcela")] });
const { browser, page, errors } = await start(390);
const amount = () => page.getByLabel(/^Amount/).first();
const payments = () => db`select p.amount_cents, p.tip_cents from payments p join invoices i on i.id = p.invoice_id where i.appointment_id = ${id} order by p.received_at`;
try {
  await page.goto(`${BASE}/appointments/${id}`);
  await page.getByRole("button", { name: "Finish order" }).last().click();
  await page.waitForURL(/\/checkout/);
  await page.getByRole("button", { name: "$20.00 (20%)" }).click();
  await page.getByRole("button", { name: "Check out with Cash" }).click();
  await amount().fill("40");
  await page.getByLabel("Cash tendered").fill("100");
  await page.getByRole("button", { name: "Charge $60.00" }).click();
  await page.getByText("Balance outstanding", { exact: true }).locator("xpath=..").getByText("$60.00").waitFor();
  await page.getByRole("heading", { name: "Add a tip" }).waitFor({ timeout: 5000 }).catch(() => fail("the form kept the payment just made"));
  step("after a partial payment the form starts again");

  // A 10% tax on the services ($10) while the form is open on the amount.
  await page.getByRole("button", { name: "No tip" }).click();
  await page.getByRole("button", { name: "Check out with Cash" }).click();
  if ((await amount().inputValue()) !== "60.00") fail(`the amount should be what's due: ${await amount().inputValue()}`);
  if (await page.getByLabel("Cash tendered").inputValue()) fail("the cash of the first payment stayed");
  await page.getByRole("button", { name: "Charge $60.00" }).waitFor();
  step("the next one is for the $60.00 still due, without the first tip or cash");

  await page.getByText("+ Discount, charge or tax").click();
  await page.getByText("+ Add tax").click();
  await page.getByLabel("+ Add tax amount").fill("10");
  await page.locator("details[open] details[open]").getByRole("button", { name: "Add" }).click();
  await page.getByText("Balance outstanding", { exact: true }).locator("xpath=..").getByText("$70.00").waitFor();
  await page.getByRole("button", { name: "No tip" }).click();
  await page.getByRole("button", { name: "Check out with Cash" }).click();
  await page.getByRole("button", { name: "Charge $70.00" }).click();
  await page.waitForURL(/\/paid/);
  const got = JSON.stringify((await payments()).map((p) => [p.amount_cents, p.tip_cents]));
  if (got !== "[[4000,2000],[7000,0]]") fail(`payments saved: ${got}`);
  step("a tax added meanwhile is in the amount; the bill closes with the right two payments");
  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("All good.");
} finally {
  await browser.close();
  await db.end();
}
