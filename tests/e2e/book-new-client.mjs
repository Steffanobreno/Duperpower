// Booking for someone new: the day, time and groomer picked on the calendar survive adding the
// client and the pet, with the pet on the same screen or on the next one. Adding a client on its own
// still ends on the client. Run after slice.mjs, with DATABASE_URL.
// Usage: node tests/e2e/book-new-client.mjs [baseUrl]
import { biz, BASE, db, fail, la, owner, start, step, TZ } from "./_owner.mjs";

const DAY = la(45);
const [g] = await db`insert into staff (business_id, name, role) values (${biz}, 'Second Groomer', 'groomer') returning id`;
await db`insert into working_hours (staff_id, weekday, start_time, end_time) select ${g.id}, weekday, start_time, end_time from working_hours where staff_id = ${owner}`;
const { browser, page, errors } = await start(390);
const pick = async () => {
  await page.goto(`${BASE}/calendar?view=day&date=${DAY}`);
  await page.goto(`${BASE}/appointments/new?date=${DAY}&time=14:30&groomer=${g.id}`);
  await page.getByRole("link", { name: "New client" }).click();
  await page.waitForURL(/\/clients\/new/);
};
const fill = async (first, phone) => {
  await page.fill('input[name="first_name"]', first);
  await page.fill('input[name="phone"]', phone);
};
const book = async (first) => {
  await page.waitForURL(/\/appointments\/new\?client=/);
  await page.getByText(`Book ${first}`).first().waitFor();
  const svc = page.locator('select[name^="svc:"]');
  await svc.selectOption(await svc.locator("option:not([disabled])").first().getAttribute("value"));
  await page.getByRole("button", { name: "Book appointment" }).click();
  await page.waitForURL((u) => u.pathname === "/today" && !u.search);
  const [a] = await db`select to_char(a.start_at at time zone ${TZ}, 'YYYY-MM-DD HH24:MI') as at, a.staff_id from appointments a
                       join clients c on c.id = a.client_id where c.first_name = ${first}`;
  if (a.at !== `${DAY} 14:30` || a.staff_id !== g.id) fail(`${first} was booked at ${a.at} with ${a.staff_id === g.id ? "the right" : "another"} groomer`);
};
try {
  await pick();
  await fill("Nadia", "6505550661");
  await page.fill('input[name="pet_name"]', "Nadiapet");
  await page.getByRole("button", { name: "Save client and pet" }).click();
  await book("Nadia");
  step("client and pet on one screen: booked on the day, time and groomer picked");

  await db`delete from appointments where staff_id = ${g.id}`;
  await pick();
  await fill("Noel", "6505550662");
  await page.getByRole("button", { name: "Save and add a pet" }).click();
  await page.waitForURL(/\/pets\/new/);
  await page.fill('input[name="name"]', "Noelpet");
  await page.getByRole("button", { name: "Save and book" }).click();
  await book("Noel");
  await page.goBack();
  await page.waitForTimeout(800);
  if (/\/new/.test(page.url())) fail(`Back opened a form already sent: ${page.url()}`);
  step("pet on the next screen: the same, and Back doesn't reopen the forms");

  await page.goto(`${BASE}/clients/new`);
  await fill("Nora", "6505550663");
  await page.fill('input[name="pet_name"]', "Norapet");
  await page.getByRole("button", { name: "Save client and pet" }).click();
  await page.waitForURL(/\/clients\/[0-9a-f-]{36}/);
  step("a client added outside a booking still ends on the client");
  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("All good.");
} finally {
  await browser.close();
  await db.end();
}
