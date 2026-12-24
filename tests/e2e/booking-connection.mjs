// The signal drops while a client books online: every step says so, keeps what was typed and works
// again on the next tap. When the request arrived and only the answer was lost, sending it again
// says it went through, and there is one booking, not two. Run after slice.mjs, with DATABASE_URL.
// Usage: node tests/e2e/booking-connection.mjs [baseUrl]
import { chromium, devices } from "playwright";
import { BASE, db, fail, step } from "./_owner.mjs";

const PHONE = "+19255550181";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ ...devices["iPhone 13"] });
const page = await ctx.newPage();
page.setDefaultTimeout(12_000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const button = (name) => page.getByRole("button", { name, exact: true });
const dropped = page.getByRole("alert").getByText("The connection dropped. Nothing you typed was lost, so please try again.");
const lost = async (tap, what) => {
  await ctx.setOffline(true);
  await tap();
  await dropped.waitFor().catch(() => fail(`${what}: no message, the page shows: ${errors.at(-1) ?? "nothing"}`));
  await ctx.setOffline(false);
};
const bookings = () => db`select a.id, a.status, a.notes from appointments a join clients c on c.id = a.client_id where c.phone = ${PHONE}`;
try {
  await page.goto(`${BASE}/book`);
  await page.getByLabel("Mobile phone").fill("9255550181");
  await lost(() => button("Next").tap(), "phone");
  if (!(await page.getByLabel("Mobile phone").inputValue())) fail("the phone was lost");
  await button("Next").tap();
  await page.getByLabel("First name").fill("Connie"); await page.getByLabel("Last name").fill("Drop"); await page.getByLabel("Email").fill("c@example.com");
  await button("Continue").tap();
  await page.getByLabel("Street address").fill("1 Main St"); await page.getByLabel("City").fill("Palo Alto"); await page.getByLabel("ZIP code").fill("94301");
  await button("Continue").tap();
  step("no signal on the phone number: a message, the number stays, and the next tap works");

  await page.getByLabel("Breed").fill("malt"); await button("Maltese").tap();
  await page.getByLabel("Pet's name").fill("Reese"); await page.getByRole("radio", { name: /^Small/ }).tap();
  await button("Save Reese").tap(); await button("Continue to service").tap();
  await page.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: "Bath", exact: true }).tap();
  await page.getByRole("radiogroup", { name: "Service" }).getByRole("radio").first().tap();
  await button("Continue").tap();
  await page.getByRole("radio", { name: "No", exact: true }).tap();
  await lost(() => button("Confirm info for Reese").tap(), "times");
  await button("Confirm info for Reese").tap();
  await page.getByRole("heading", { name: "Select a time" }).waitFor();
  step("no signal while looking for times: the same");

  await page.getByRole("group", { name: "Open times" }).locator("button").first().tap();
  await page.getByRole("dialog").getByRole("button", { name: "Continue" }).tap();
  await page.getByLabel("Anything we should know? (optional)").fill("Gate code 1234");
  await button("Submit booking request").tap(); // unsigned: opens the agreement
  await page.getByLabel("I have read and agree to the service agreement.").tap();
  await page.getByLabel("Type your full name to sign").fill("Connie Drop");
  const pad = page.getByLabel("Draw your signature here");
  await pad.evaluate((el) => el.closest(".scroll-mb-40").scrollIntoView({ block: "end" })); // clear of the button bar
  await page.waitForTimeout(400);
  const box = await pad.boundingBox();
  await page.mouse.move(box.x + 30, box.y + 40);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(box.x + 30 + i * 15, box.y + 40 + (i % 2 ? 20 : -20));
  await page.mouse.up();
  await page.waitForTimeout(500);
  await button("Sign agreement").tap();
  await page.getByText("Signed by Connie Drop").waitFor();
  await lost(() => button("Submit booking request").tap(), "submit");
  await page.getByText("Signed by Connie Drop").waitFor();
  if ((await page.getByLabel("Anything we should know? (optional)").inputValue()) !== "Gate code 1234") fail("the note was lost");
  if ((await bookings()).length) fail("nothing should be booked yet");
  step("no signal when sending: the message, with the signature and the note still there");

  // The request gets there, the answer doesn't come back.
  let cut = 0;
  let arrived;
  const answerLost = new Promise((done) => { arrived = done; });
  await page.route("**/*", async (route) => {
    const r = route.request();
    if (r.method() !== "POST" || !(r.postData() ?? "").includes("Gate code 1234") || cut++) return route.continue();
    const res = await route.fetch();
    if (!res.ok()) fail(`the first try was answered ${res.status()}`);
    await route.abort("connectionreset");
    arrived();
  });
  await button("Submit booking request").tap();
  await answerLost; // the last message is still on the screen until then
  await button("Submit booking request").waitFor();
  await dropped.waitFor();
  if ((await bookings()).length !== 1) fail("the first try should have arrived");
  // Something changed since: it isn't taken for the first request, or the change would be lost silently.
  const note = page.getByLabel("Anything we should know? (optional)");
  await note.fill("New gate code 9999");
  await button("Submit booking request").tap();
  await page.getByRole("alert").getByText(/no longer available/).waitFor();
  await note.fill("Gate code 1234");
  await button("Submit booking request").tap();
  await page.getByText(/Waiting for confirmation|booked/i).first().waitFor().catch(async () => fail(`the second try says: ${await page.getByRole("alert").allInnerTexts()}`));
  const all = await bookings();
  if (all.length !== 1) fail(`${all.length} bookings`);
  step("the request arrived but the answer was lost: trying again says it went through, once");
  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("All good.");
} finally {
  await b.close();
  await db.end();
}
