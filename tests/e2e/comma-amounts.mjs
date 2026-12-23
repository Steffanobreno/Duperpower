// Amounts typed with a decimal comma ("12,50") on every screen that takes money for a visit: the
// tip, the amount and the cash of a payment, a tax and a fee on the bill, a service's price, and a
// receipt made by hand. Run after slice.mjs, with DATABASE_URL.
// Usage: node tests/e2e/comma-amounts.mjs [baseUrl]
import { BASE, client, db, fail, la, pet, start, step, visit } from "./_owner.mjs";

const who = await client("Carla", "Comma", "+16505550621");
const dog = await pet(who, "Virgula");
const make = (from, to, status) => visit({ clientId: who, date: la(-1), from, to, status, pets: [dog] });
const [paid, partial, priced] = [await make("09:00", "10:00", "in_progress"), await make("11:00", "12:00", "in_progress"), await make("13:00", "14:00", "confirmed")];

const { browser, page, errors } = await start(390);
const payments = (id) => db`select p.amount_cents, p.tip_cents from payments p join invoices i on i.id = p.invoice_id where i.appointment_id = ${id}`;
const checkout = async (id) => {
  await page.goto(`${BASE}/appointments/${id}`);
  await page.getByRole("button", { name: "Finish order" }).last().click();
  await page.waitForURL(/\/checkout/);
};
try {
  await checkout(paid);
  await page.getByRole("button", { name: "Custom tip amount" }).click();
  await page.getByLabel("Tip amount").fill("12,50");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Check out with Cash" }).click();
  await page.getByLabel("Cash tendered").fill("120,50");
  await page.getByText("$8.00").waitFor(); // the change
  await page.getByRole("button", { name: "Charge $112.50" }).click();
  await page.waitForURL(/\/paid/);
  const [p] = await payments(paid);
  if (p.amount_cents !== 10000 || p.tip_cents !== 1250) fail(`saved ${JSON.stringify(p)}`);
  step("a 12,50 tip charges $12.50, and the change for 120,50 in cash is right");

  await checkout(partial);
  await page.getByRole("button", { name: "No tip" }).click();
  await page.getByRole("button", { name: "Check out with Cash" }).click();
  await page.getByLabel(/^Amount/).first().fill("50,25");
  await page.getByRole("button", { name: "Charge $50.25" }).click();
  await page.getByRole("region", { name: "Collect payment" }).waitFor();
  await page.getByText("$49.75").first().waitFor();
  const [q] = await payments(partial);
  if (q.amount_cents !== 5025) fail(`saved ${JSON.stringify(q)}`);
  step("a 50,25 payment is saved as $50.25");

  const add = async (kind, title, amount, unit) => {
    const form = page.locator("form").filter({ has: page.locator(`input[name="kind"][value="${kind}"]`) });
    await page.getByText("+ Discount, charge or tax").click();
    await page.getByText(title).click();
    await form.locator('input[name="amount"]').fill(amount);
    await form.locator('select[name="unit"]').selectOption(unit);
    await form.getByRole("button", { name: "Add" }).click();
    for (let i = 0; i < 40; i++) {
      const [r] = await db`select i.amount_cents from invoice_items i join invoices v on v.id = i.invoice_id where v.appointment_id = ${partial} and i.kind = ${kind}`;
      if (r) return r.amount_cents;
      await page.waitForTimeout(150);
    }
    return null;
  };
  const fee = await add("fee", "+ Add service charges", "7,50", "dollars");
  if (fee !== 750) fail(`a 7,50 fee was saved as ${fee} cents`);
  await page.goto(`${BASE}/appointments/${partial}/checkout`);
  const tax = await add("tax", "+ Add tax", "8,625", "percent");
  if (tax !== 863) fail(`an 8,625% tax on $100 was saved as ${tax} cents`);
  step("a 7,50 fee is $7.50, and an 8,625% tax on $100 is $8.63");

  await page.goto(`${BASE}/appointments/${priced}/services`);
  await page.getByLabel(/^Price of/).fill("85,50");
  await page.getByText("$85.50").first().waitFor();
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.waitForURL(/saved=1/);
  const [s] = await db`select s.price_cents from appointment_services s join appointment_pets ap on ap.id = s.appointment_pet_id where ap.appointment_id = ${priced}`;
  if (s.price_cents !== 8550) fail(`the price was saved as ${s.price_cents} cents`);
  step("a service priced 85,50 is saved as $85.50");

  await page.goto(`${BASE}/receipts/new?client=${who}`);
  if (await page.getByLabel("Search clients").count()) {
    await page.getByLabel("Search clients").fill("Carla");
    await page.getByRole("button", { name: "Carla Comma" }).click();
  }
  await page.getByLabel("Add a service for Virgula").selectOption({ index: 1 });
  await page.getByLabel(/^Price of/).fill("60,50");
  await page.getByLabel(/^Tip/).fill("5,25");
  await page.getByText("$65.75").waitFor();
  await page.getByRole("button", { name: "Make receipt" }).click();
  let made;
  for (let i = 0; i < 40 && !made; i++) {
    await page.waitForTimeout(150);
    [made] = await db`select p.amount_cents, p.tip_cents from payments p join invoices i on i.id = p.invoice_id
                      where i.client_id = ${who} and i.appointment_id is null`;
  }
  if (made?.amount_cents !== 6050 || made.tip_cents !== 525) fail(`the receipt was saved as ${JSON.stringify(made)}`);
  step("a receipt made by hand with 60,50 and a 5,25 tip is saved as $60.50 and $5.25");

  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("All good.");
} finally {
  await browser.close();
  await db.end();
}
