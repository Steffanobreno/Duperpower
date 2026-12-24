// Breed suggestions on the owner's pet forms, on an iPhone. Run after slice.mjs (Maria Lopez,
// Biscuit), with DATABASE_URL.
// The same rendered list as online booking (not the browser's datalist, which iOS Safari doesn't
// show) on edit pet, add pet and new client: it matches part of a word ("malt", "doodle"), puts
// the business's own breeds first (its Extra breeds list and the breeds its clients already have),
// has rows big enough for a finger, closes on pick, keeps free text, and a big breed hints the size.
// Usage: DATABASE_URL=... node tests/e2e/breed-field.mjs [baseUrl] [screenshotDir]
import { chromium, devices } from "playwright";
import postgres from "postgres";

const BASE = process.argv[2] ?? "http://localhost:3000";
const SHOTS = process.argv[3];
const db = postgres(process.env.DATABASE_URL);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
});
const page = await (await browser.newContext({ ...devices["iPhone 13"] })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const step = (msg) => console.log(`✓ ${msg}`);
const fail = (msg) => {
  throw new Error(msg);
};
const shot = (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });

// The business's own breeds: one on its Extra breeds list, one a client's pet already has.
const [maria] = await db`select id, business_id from clients where first_name = 'Maria' and last_name = 'Lopez'`;
if (!maria) fail("run after slice.mjs: Maria Lopez is missing");
await db`insert into option_lists (business_id, kind, label, sort_order) values (${maria.business_id}, 'breed', 'Maltichon', 0)
         on conflict do nothing`;
await db`insert into pets (client_id, name, breed) values (${maria.id}, 'Pepper', 'Maltese x Yorkie')`;

await page.goto(`${BASE}/login`);
await page.fill('input[name="email"]', "owner@example.com");
await page.fill('input[name="password"]', "correct horse battery");
await page.click('button[type="submit"]');
await page.waitForURL(/\/today/);
// After a save the app steps the history back to where the task started (a few ms later): let it
// finish before going elsewhere, as a person always does.
const settle = async () => {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
};

const breed = () => page.getByRole("combobox", { name: "Breed" });
const list = () => page.getByRole("listbox");
const suggestions = () => list().getByRole("option").allTextContents();
/** Types into the breed field the way a finger does, and waits for the list. */
const type = async (text) => {
  await breed().tap();
  await breed().fill("");
  await breed().pressSequentially(text, { delay: 20 });
  await list().waitFor();
};
const pick = async (name) => {
  const option = list().getByRole("option", { name, exact: true });
  const box = await option.boundingBox();
  if (!box || box.height < 44) fail(`the "${name}" row should be at least 44px tall for a finger: ${box?.height}`);
  await option.tap();
  await list().waitFor({ state: "detached" });
  if ((await breed().inputValue()) !== name) fail(`picking "${name}" should fill the field: ${await breed().inputValue()}`);
};
const savedBreed = async (petName) => {
  const [p] = await db`select breed from pets where client_id in (select id from clients where business_id = ${maria.business_id}) and name = ${petName}`;
  return p?.breed;
};

// 1. Edit a pet in the client profile.
await page.goto(`${BASE}/clients/${maria.id}`);
await page.getByRole("link", { name: /Biscuit/ }).first().tap();
await page.getByRole("link", { name: "Edit pet", exact: true }).click();
await page.waitForURL(/\/pets\/[0-9a-f-]+$/);
await type("malt");
const malt = await suggestions();
for (const b of ["Maltichon", "Maltese x Yorkie", "Maltese", "Maltipoo"]) if (!malt.includes(b)) fail(`"malt" should suggest ${b}: ${malt}`);
if (malt.indexOf("Maltichon") > malt.indexOf("Maltese") || malt.indexOf("Maltese x Yorkie") > malt.indexOf("Maltese")) {
  fail(`the business's own breeds come first: ${malt}`);
}
await shot("BF01-edit-pet-list");
await pick("Maltese x Yorkie");
await page.getByRole("button", { name: "Save pet" }).tap();
await page.waitForURL(new RegExp(`/clients/${maria.id}(\\?saved=1)?$`));
await settle();
if ((await savedBreed("Biscuit")) !== "Maltese x Yorkie") fail(`Biscuit's breed not saved: ${await savedBreed("Biscuit")}`);
step("edit pet: \"malt\" lists the business's breeds first, picked one is saved");

// Free text still saves (mixes and rare breeds).
await page.getByRole("link", { name: /Biscuit/ }).first().tap();
await page.getByRole("link", { name: "Edit pet", exact: true }).click();
await page.waitForURL(/\/pets\/[0-9a-f-]+$/);
if ((await breed().inputValue()) !== "Maltese x Yorkie") fail("the saved breed should show in the field");
await breed().fill("Shelter mix, part terrier");
await page.getByRole("button", { name: "Save pet" }).tap();
await page.waitForURL(new RegExp(`/clients/${maria.id}(\\?saved=1)?$`));
await settle();
if ((await savedBreed("Biscuit")) !== "Shelter mix, part terrier") fail("free text breed not saved");
step("edit pet: a breed that isn't on the list still saves");

// 2. Add a pet: part of a word, and the big-breed size hint.
await page.goto(`${BASE}/clients/${maria.id}/pets/new`);
await page.getByLabel("Pet name").fill("Teddy");
await type("doodle");
const doodle = await suggestions();
if (!doodle.includes("Goldendoodle") || !doodle.includes("Bernedoodle")) fail(`"doodle" should match inside words: ${doodle}`);
await pick("Goldendoodle");
await page.getByText("Most Goldendoodles are Large or X-Large.").waitFor();
await shot("BF02-add-pet");
await page.getByRole("button", { name: "Save pet" }).tap();
await page.waitForURL(new RegExp(`/clients/${maria.id}(\\?saved=1)?$`));
await settle();
if ((await savedBreed("Teddy")) !== "Goldendoodle") fail(`Teddy's breed not saved: ${await savedBreed("Teddy")}`);
step("add pet: \"doodle\" matches inside words, Goldendoodle hints Large/X-Large and is saved");

// 3. New client with their pet.
await page.goto(`${BASE}/clients/new`);
await page.getByLabel("First name").fill("Bree");
await page.getByLabel("Last name").fill("Field");
await page.getByLabel("Mobile phone").fill("(650) 555-0177");
await page.getByLabel("Pet name").fill("Mochi");
await type("maltich");
if ((await suggestions())[0] !== "Maltichon") fail(`"maltich" should suggest the business's Maltichon: ${await suggestions()}`);
await shot("BF03-new-client");
await pick("Maltichon");
await page.getByRole("button", { name: "Save client and pet" }).tap();
await page.waitForURL(/\/clients\/[0-9a-f-]+(\?saved=1)?$/);
await settle();
await page.getByRole("link", { name: /Mochi/ }).first().waitFor();
if ((await savedBreed("Mochi")) !== "Maltichon") fail(`Mochi's breed not saved: ${await savedBreed("Mochi")}`);
step("new client: the pet's breed picked from the list and saved");

if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
await browser.close();
await db.end();
console.log("breed-field: all good");
