// Back after a finished task: the form leaves the history. After each task (new client, edit client,
// edit pet, book a visit, edit services, reschedule, repeat, a settings page, waitlist add) the
// browser back (the phone's gesture) and the header ← land on the screen the task started from,
// never on a form already submitted. Screens that end a task offer "Back to Today".
// Run after slice.mjs (Maria Lopez, Biscuit). Usage: node tests/e2e/back-after-tasks.mjs [baseUrl]
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium-1194/chrome-linux/chrome" });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const step = (msg) => console.log(`✓ ${msg}`);
const fail = (msg) => {
  throw new Error(msg);
};

// Screens that are (part of) a task's form: none may come back after the task is done.
const FORMS = [/\/new$/, /\/edit$/, /\/pets\/[0-9a-f-]+$/, /\/appointments\/[0-9a-f-]+\/(services|repeat)$/, /\/settings\/services\/[0-9a-f-]+$/];
const isForm = (u) => FORMS.some((re) => re.test(u.pathname)) || /[?&](rs|rsm|move|pick)=/.test(u.search);
const here = () => new URL(page.url());
const at = async (want, what) => {
  const ok = (u) => (typeof want === "string" ? u.pathname === want : want.test(u.pathname + u.search));
  await page.waitForURL(ok, { timeout: 8000 }).catch(() => fail(`${what}: expected ${want}, at ${here().pathname}${here().search}`));
  // Let any follow-up history move settle, then check we stayed (and not on a form).
  await page.waitForTimeout(700);
  if (!ok(here())) fail(`${what}: moved on to ${here().pathname}${here().search}`);
  if (isForm(here())) fail(`${what}: landed on a form (${here().pathname}${here().search})`);
};
const back = () => page.getByRole("banner").getByRole("link", { name: "Back", exact: true })
  .or(page.getByRole("banner").getByRole("button", { name: "Back", exact: true })).first().click();

/** On a finished task's screen: the phone's back, Forward again, then the header ←, all to `parent`. */
async function backTwice(what, result, parent) {
  await at(result, `${what}: result`);
  await page.goBack();
  await at(parent, `${what}: phone back`);
  await page.goForward();
  await at(result, `${what}: forward to the result`);
  await back();
  await at(parent, `${what}: header ←`);
}

await page.goto(`${BASE}/login`);
await page.fill('input[name="email"]', "owner@example.com");
await page.fill('input[name="password"]', "correct horse battery");
await page.click('button[type="submit"]');
await page.waitForURL(/\/today/);

// A working day (not Sunday) a few weeks ahead, free of other tests' visits.
const d = new Date();
d.setDate(d.getDate() + 23);
if (d.getDay() === 0) d.setDate(d.getDate() + 1);
const day = d.toISOString().slice(0, 10);

// 1. New client with their pet typed on the same screen → the client; back → the list.
await page.goto(`${BASE}/clients`);
await page.getByRole("link", { name: "New client" }).click();
await page.waitForURL(/\/clients\/new$/);
await page.fill('input[name="first_name"]', "Nina");
await page.fill('input[name="last_name"]', "Back");
await page.fill('input[name="phone"]', "(650) 555-0177");
await page.fill('input[name="pet_name"]', "Pippa");
await page.getByRole("button", { name: "Save client and pet" }).click();
await backTwice("new client", /^\/clients\/[0-9a-f-]+$/, "/clients");
step("new client (with pet) → the client; back and ← go to the list");

// 1b. New client without a pet → "add their pet": ← goes to the saved client, then to the list.
await page.getByRole("link", { name: "New client" }).click();
await page.waitForURL(/\/clients\/new$/);
await page.fill('input[name="first_name"]', "Otto");
await page.fill('input[name="last_name"]', "Back");
await page.fill('input[name="phone"]', "(650) 555-0178");
await page.getByRole("button", { name: /^Save/ }).click();
await page.waitForURL(/\/pets\/new\?first=1/);
const otto = here().pathname.split("/")[2];
await back();
await at(`/clients/${otto}`, "← from the first pet");
await back();
await at("/clients", "← again from the new client");
step("new client → add their pet: ← goes to the client, ← again to the list");

// 2. Edit client → the client; back → the list (not the client twice, not the form).
await page.getByRole("link", { name: /Lopez/ }).first().click();
await page.waitForURL(/\/clients\/[0-9a-f-]+$/);
const maria = here().pathname.split("/")[2];
await page.getByRole("link", { name: /^Edit/ }).first().click();
await page.waitForURL(/\/edit$/);
await page.locator('main form button[type="submit"]').first().click();
await backTwice("edit client", `/clients/${maria}`, "/clients");
step("edit client → the client; back and ← go to the list");

// 3. Edit pet → the client; back → the list.
await page.getByRole("link", { name: /Lopez/ }).first().click();
await at(`/clients/${maria}`, "client again");
await page.getByRole("link", { name: /Biscuit/ }).first().click();
await page.waitForURL(/\/pets\/[0-9a-f-]+$/);
await page.getByRole("button", { name: "Save pet" }).click();
await backTwice("edit pet", `/clients/${maria}`, "/clients");
step("edit pet → the client; back and ← go to the list");

// 4. Book from the calendar: free time → New appointment → who → book. Back → the calendar (not the
// "Who is it for?" list, not the booking form).
await page.goto(`${BASE}/calendar?view=day&date=${day}`);
await page.getByRole("button", { name: / · 10:00 AM: book or block/ }).click();
await page.getByRole("link", { name: "New appointment" }).click();
await page.waitForURL(/\/appointments\/new\?/);
await page.getByRole("link", { name: /Maria Lopez/ }).first().click();
await page.waitForURL(/\/appointments\/new\?client=/);
const select = page.locator('select[name^="svc:"]');
await select.selectOption(await select.locator("option", { hasText: "Bath - Medium" }).getAttribute("value"));
await page.getByRole("button", { name: "Book appointment" }).click();
await Promise.race([page.waitForURL(/\?booked=1/), page.getByRole("button", { name: "Book anyway" }).click().catch(() => {})]);
await page.waitForURL(/\?booked=1/);
const visit = here().pathname;
await page.getByRole("link", { name: "Back to Today" }).waitFor();
await backTwice("book a visit", visit, "/calendar");
step("book from the calendar → the visit (with Back to Today); back and ← go to the calendar");

// 5. Edit services → the visit; back → the calendar.
await page.getByRole("link", { name: /Maria/ }).first().click();
await at(visit, "visit from the calendar");
await page.getByRole("link", { name: "Edit services" }).first().click();
await page.waitForURL(/\/services$/);
await page.getByRole("button", { name: /^More time for/ }).first().click();
await page.getByRole("button", { name: "Save changes" }).click();
await backTwice("edit services", visit, "/calendar");
step("edit services → the visit; back and ← go to the calendar");

// 6. Reschedule: the planner (a few screens) → Move → the visit; back → the calendar.
await page.getByRole("link", { name: /Maria/ }).first().click();
await at(visit, "visit again");
await page.getByRole("link", { name: "Reschedule" }).first().click();
await page.waitForURL(/rs=/);
const chosen = page.locator("#reschedule").getByRole("region", { name: "Chosen day" });
await chosen.getByRole("link", { name: /^\d{1,2}:\d{2} [AP]M$/ }).last().click();
await page.waitForURL(/move=1/);
await page.getByRole("button", { name: "Move appointment" }).first().click();
await Promise.race([page.waitForURL((u) => u.pathname === visit && !u.search), page.getByRole("button", { name: "Move it anyway" }).click().catch(() => {})]);
await backTwice("reschedule", visit, "/calendar");
step("reschedule → the visit; back and ← go to the calendar (never the planner)");

// 7. Repeat → the result (with Back to Today); ← → the visit; Done → the visit, back → the calendar.
const calendarAt = here().search;
await page.goto(`${BASE}/calendar${calendarAt}`);
await page.getByRole("link", { name: /Maria/ }).first().click();
await at(visit, "visit for repeat");
await page.getByRole("link", { name: /Repeat this appointment/ }).click();
await page.waitForURL(/\/repeat$/);
await page.getByRole("button", { name: /^Save and book \d+ more/ }).click();
await page.getByRole("link", { name: "Done" }).waitFor();
await page.getByRole("link", { name: "Back to Today" }).waitFor();
await back();
await at(visit, "← from the repeat result");
await back();
await at("/calendar", "← again from the visit");
await page.getByRole("link", { name: /Maria/ }).first().click();
await at(visit, "visit to change the repeat");
await page.getByRole("link", { name: /Repeat appointment/ }).click();
await page.waitForURL(/\/repeat$/);
await page.getByRole("button", { name: /^Save and book \d+ more/ }).click();
await page.getByRole("link", { name: "Done" }).click();
await backTwice("repeat", visit, "/calendar");
step("repeat → result: ← goes to the visit; Done → the visit, back and ← go to the calendar");

// 8. A settings page: save, back → Settings. Services: save one → the list; back → Settings.
await page.goto(`${BASE}/settings`);
await page.getByRole("link", { name: /Working hours/ }).first().click();
await page.waitForURL(/\/settings\/hours$/);
await page.getByRole("button", { name: "Save hours" }).click();
await page.getByText("Working hours saved.").waitFor();
await backTwice("working hours", "/settings/hours", "/settings");
await page.getByRole("link", { name: /Services and prices/ }).first().click();
await page.waitForURL(/\/settings\/services$/);
await page.locator('main a[href^="/settings/services/"]').first().click();
await page.waitForURL(/\/settings\/services\/[0-9a-f-]+$/);
await page.locator('main form button[type="submit"]').first().click();
await at("/settings/services", "service saved");
await page.goBack();
await at("/settings", "phone back from the services list");
await page.goForward();
await at("/settings/services", "forward to the services list");
await back();
await at("/settings", "← from the services list");
step("settings: hours saved, back and ← go to Settings; a service saved → the list, back → Settings");

// 9. Waitlist add → the waitlist; back → the client.
await page.goto(`${BASE}/clients`);
await page.getByRole("link", { name: /Lopez/ }).first().click();
await at(`/clients/${maria}`, "client for the waitlist");
await page.getByRole("link", { name: "+ Waitlist" }).click();
await page.waitForURL(/\/waitlist\/new/);
await page.getByLabel("First day").fill(day);
await page.getByRole("button", { name: "Add to waitlist" }).click();
await backTwice("waitlist add", /^\/waitlist\?added=1$/, `/clients/${maria}`);
step("waitlist add → the waitlist; back and ← go to the client");

if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
await browser.close();
console.log("All good.");
