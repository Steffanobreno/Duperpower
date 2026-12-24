// What a new client learns on the booking page before giving anything away: prices, whether we
// come to their ZIP, what to fix in the phone number, how far along they are, the total, the
// arrival window and the agreement. Needs the seeded business and DATABASE_URL; books nothing.
// Usage: node tests/e2e/booking-start.mjs [baseUrl]
import { chromium } from "playwright";
import postgres from "postgres";

const BASE = process.argv[2] ?? "http://localhost:3000";
const step = (msg) => console.log(`✓ ${msg}`);
const check = (ok, msg) => { if (!ok) throw new Error(msg); step(msg); };
const db = postgres(process.env.DATABASE_URL);
const [old] = await db`select id, arrival_after_min, cancellation_hours from businesses order by created_at limit 1`;
await db`update businesses set arrival_after_min = 45, cancellation_hours = 48 where id = ${old.id}`;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 780 } });
  page.setDefaultTimeout(8000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const see = (text) => page.getByText(text).first().waitFor();
  const phone = page.getByLabel("Mobile phone");
  await page.goto(`${BASE}/book?embed=1`);

  await see("Bath from $99");
  await see("Haircut + Bath from $129");
  await see("No payment to request a visit.");
  await page.getByText("See prices by size").click();
  check(await page.getByRole("row", { name: /X-Large/ }).innerText().then((x) => x.includes("$149") && x.includes("$199")), "prices, from and by size, before any question");
  const examples = async (size) => page.getByRole("row", { name: new RegExp(`^${size}`) }).innerText();
  check((await examples("Small")).includes("Toy Poodle, Chihuahua, Mini Pinscher"), "the price table names the Small example breeds");
  check(/Yorkie, Maltese/.test(await examples("Medium")), "Yorkie and Maltese are Medium examples");
  await page.getByText("See prices by size").click();
  const next = await button("Next").boundingBox();
  check(next.y + next.height <= 780, "Next fits on a phone's first screen");

  const zip = page.getByLabel("ZIP code");
  await zip.fill("90210");
  await button("Check").click();
  await see(/outside our service area/);
  await zip.fill("00000");
  await button("Check").click();
  await see(/couldn't find that ZIP/);
  await zip.fill("94401");
  await button("Check").click();
  await see("Good news: we serve 94401.");
  check(await phone.inputValue() === "", "the ZIP is checked without a phone number");

  await phone.fill("650 555");
  await button("Next").click();
  check(await phone.getAttribute("aria-invalid") === "true" && await phone.evaluate((e) => e === document.activeElement)
    && /10-digit/.test(await page.locator(`#${await phone.getAttribute("aria-describedby")}`).innerText()), "a short number says what to fix and keeps the focus");
  await phone.fill("+1 (650) 555-0188");
  check(await phone.getAttribute("aria-invalid") !== "true", "the message goes away once it is right, +1 included");
  await button("Next").click();

  const title = page.getByRole("heading", { level: 1 });
  await page.getByRole("heading", { name: "About you" }).waitFor();
  await see("Step 2 of 7");
  check(await title.evaluate((e) => e === document.activeElement), "each screen says where they are and starts on its title");
  await page.getByLabel("First name").fill("Ana");
  await page.getByLabel("Last name").fill("Silva");
  await page.getByLabel("Email").fill("ana@example.com");
  await button("Continue").click();
  check(await page.getByLabel("ZIP code").inputValue() === "94401", "the checked ZIP is already in the address");
  await button("Back").click();
  check(await page.getByLabel("First name").inputValue() === "Ana", "Back keeps what was typed");
  await button("Continue").click();
  await page.getByLabel("Street address").fill("1 Main St");
  await page.getByLabel("City").fill("San Mateo");
  await button("Continue").click();
  await page.getByLabel("Breed").fill("malt");
  await button("Maltese").click();
  await page.getByLabel("Pet's name").fill("Bidu");
  await page.getByRole("radio", { name: /^Small/ }).click();
  await button("Save Bidu").click();
  await button("Continue to service").click();
  await page.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: "Bath", exact: true }).click();
  await page.getByRole("radiogroup", { name: "Service" }).getByRole("radio").first().click();
  await button("Continue").click();
  await page.getByRole("radio", { name: "No", exact: true }).click();
  await button("Confirm info for Bidu").click();

  await page.getByRole("heading", { name: "Select a time" }).waitFor();
  await see("Estimated total");
  await see("$99");
  await see("The final price can change for matting or behavior.");
  await see("We'll ask you to sign our service agreement before you submit.");
  await see("Cancel at least 48 hours before your visit at no charge.");
  await button("Service Agreement").or(page.getByRole("button", { name: /service agreement/i })).first().click();
  await page.getByRole("dialog").getByText(/48 hours/).first().waitFor();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  step("the total, what can change it and the agreement come before picking a time");

  const slot = page.getByRole("button", { name: /^\d+:\d\d [AP]M/ }).first();
  const at = (await slot.innerText()).trim();
  await slot.click();
  await page.getByRole("dialog").getByRole("button", { name: "Continue", exact: true }).click();
  await see("Step 7 of 7");
  await see("Expected arrival");
  const window = await page.getByText("Expected arrival").locator("xpath=..").innerText();
  check(window.includes(at.split(/\s/)[0]) && /:45/.test(window), `the arrival window is on the review (${window.split("\n").pop()})`);
  await see("Estimated grooming time");
  check(!/we'll text you/i.test(await page.locator("main").innerText()), "no text is promised to someone who didn't ask for texts");
  console.log("booking-start: all good");
} finally {
  await db`update businesses set arrival_after_min = ${old.arrival_after_min}, cancellation_hours = ${old.cancellation_hours} where id = ${old.id}`;
  await db.end();
  await browser.close();
}
