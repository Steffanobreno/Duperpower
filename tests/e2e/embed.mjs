// The booking page inside the business website (?embed=1), on another address, as in production.
// It tells the website when the form can be used and how tall it is, so the website removes its
// loading picture and is the only thing that scrolls; pop-ups open in the part on screen.
// Needs a production build with the seeded business (npm run db:seed); creates no visits.
// Usage: node tests/e2e/embed.mjs [baseUrl]
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "http://localhost:3000";
const APP = "https://woofersdogspa.netlify.app";
const SITE = "https://woofersdogspa.com";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
});
const step = (msg) => console.log(`✓ ${msg}`);
const check = (ok, msg) => { if (!ok) throw new Error(msg); step(msg); };

/** A stand-in website; `resize` false is a site that ignores the messages (the plain embed code). */
const site = (resize) => `<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0">
<header style="height:120px">Site</header>
<iframe title="Book" src="${APP}/book?embed=1" style="display:block;width:100%;height:600px;border:0"></iframe>
<footer style="height:900px">Footer</footer>
<script>window.got=[];addEventListener("message",e=>{got.push({origin:e.origin,...e.data});
if(${resize}&&e.data?.type==="fino:booking-height")document.querySelector("iframe").style.height=Math.max(600,e.data.height)+"px";
if(${resize}&&e.data?.type==="fino:booking-step"&&document.querySelector("iframe").getBoundingClientRect().top<0)scrollTo(0,120)})</script>`;

async function open({ resize = true, holdScripts = null, viewport = { width: 390, height: 700 } } = {}) {
  const ctx = await browser.newContext({ viewport });
  await ctx.route(`${SITE}/**`, (r) => r.fulfill({ contentType: "text/html", body: site(resize) }));
  await ctx.route(`${APP}/**`, async (r) => {
    const url = r.request().url().replace(APP, BASE);
    if (holdScripts && /\.js(\?|$)/.test(url)) await holdScripts;
    const headers = { ...r.request().headers(), ...(r.request().headers().origin ? { origin: BASE } : {}) };
    await r.fulfill({ response: await r.fetch({ url, headers }) });
  });
  const page = await ctx.newPage();
  await page.goto(`${SITE}/booking`, { waitUntil: "commit" });
  await page.locator("iframe").waitFor();
  const frame = page.frameLocator("iframe");
  const types = () => page.evaluate(() => window.got.map((m) => m.type));
  const ready = () => page.waitForFunction(() => window.got.some((m) => m.type === "fino:booking-ready"), null, { timeout: 8000 });
  return { ctx, page, frame, types, ready };
}

async function toReview({ frame }) {
  const next = (name) => frame.getByRole("button", { name, exact: true }).click();
  await frame.getByLabel("Mobile phone").fill("(650) 555-0177");
  await next("Next");
  await frame.getByLabel("First name").fill("Ana");
  await frame.getByLabel("Last name").fill("Silva");
  await frame.getByLabel("Email").fill("ana@example.com");
  await next("Continue");
  await frame.getByLabel("Street address").fill("1 Main St");
  await frame.getByLabel("City").fill("San Mateo");
  await frame.getByLabel("ZIP code").fill("94401");
  await next("Continue");
  await frame.getByLabel("Breed").fill("malt");
  await next("Maltese");
  await frame.getByLabel("Pet's name").fill("Bidu");
  await frame.getByRole("radio", { name: /^Small/ }).click();
  await next("Save Bidu");
  await next("Continue to service");
  await frame.getByRole("radiogroup", { name: "Category" }).getByRole("radio", { name: "Bath", exact: true }).click();
  await frame.getByRole("radiogroup", { name: "Service" }).getByRole("radio").first().click();
  await next("Continue");
  await frame.getByRole("radio", { name: "No", exact: true }).click();
  await next("Confirm info for Bidu");
  await frame.getByRole("heading", { name: "Select a time" }).waitFor();
}
const onScreen = async (page, loc) => {
  const b = await loc.boundingBox();
  return b && b.y >= 0 && b.y + b.height <= page.viewportSize().height + 1;
};

const failures = [];
const test = async (name, run) => {
  try { await run(); } catch (e) { failures.push(name); console.log(`✗ ${name}: ${e.message.split("\n")[0]}`); }
};

await Promise.all([
  test("ready only once usable", async () => {
    let release;
    const s = await open({ holdScripts: new Promise((r) => { release = r; }) });
    await s.frame.getByLabel("Mobile phone").waitFor();
    await s.frame.getByLabel("Mobile phone").fill("(650) 555-0177");
    check(!(await s.types()).includes("fino:booking-ready"), "painted but not usable yet: no ready message");
    release();
    await s.ready();
    await s.frame.getByRole("button", { name: "Next", exact: true }).click({ timeout: 3000 });
    await s.frame.getByRole("heading", { name: "About you" }).waitFor();
    step("a number typed before the scripts arrived counts, and the first tap on Next works");
    await s.ctx.close();
  }),
  test("height, scroll and pop-ups", async () => {
    const s = await open();
    await s.ready();
    const inner = () => s.page.frames()[1].evaluate(() => document.documentElement.scrollHeight - innerHeight);
    await s.page.waitForFunction(() => window.got.some((m) => m.type === "fino:booking-height"));
    await toReview(s);
    await s.page.waitForTimeout(400);
    check((await inner()) <= 1, "the booking page has no scrollbar of its own");
    check((await s.types()).includes("fino:booking-step"), "each new screen asks the website to show its top");
    const slot = s.frame.getByRole("button", { name: /^\d+:\d\d [AP]M/ }).last();
    await slot.click();
    const dialog = s.frame.getByRole("dialog");
    await dialog.waitFor();
    await s.page.waitForTimeout(400);
    check(await onScreen(s.page, dialog), "the time pop-up opens in the part on screen");
    await dialog.getByRole("button", { name: "Continue", exact: true }).click();
    // The review screen is shorter: a robot's tap can land while the page is still shrinking.
    await s.frame.getByRole("heading", { name: "Agreement" }).waitFor();
    await s.page.waitForTimeout(400);
    await s.frame.getByRole("button", { name: /agreement/i }).first().click();
    await dialog.waitFor();
    await s.page.waitForTimeout(400);
    check(await onScreen(s.page, dialog), "the agreement pop-up fits the part on screen");
    check(await onScreen(s.page, dialog.getByRole("button", { name: "Sign agreement" })), "and its button is in view");
    await s.page.setViewportSize({ width: 600, height: 560 });
    await s.page.evaluate(() => { document.querySelector("iframe").style.height = "2000px"; });
    await s.page.waitForTimeout(400);
    check(await onScreen(s.page, dialog), "it moves back on screen when the frame changes size (phone turned)");
    await s.ctx.close();
  }),
  test("site that ignores the messages", async () => {
    const s = await open({ resize: false });
    await s.ready();
    await toReview(s);
    await s.frame.getByRole("button", { name: /^\d+:\d\d [AP]M/ }).last().click();
    await s.frame.getByRole("dialog").waitFor();
    await s.page.waitForTimeout(400);
    check(await onScreen(s.page, s.frame.getByRole("dialog")), "a site with the plain embed code still works");
    await s.ctx.close();
  }),
]);
await browser.close();
if (failures.length) { console.log(`FAILED: ${failures.join(", ")}`); process.exit(1); }
console.log("embed: all good");
