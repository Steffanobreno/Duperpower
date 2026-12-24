// Booking requests: Waiting and History; a first-time requester only joins Clients when accepted.
// Run after slice.mjs, with DATABASE_URL. Usage: node tests/e2e/requests-history.mjs [baseUrl]
import { BASE, client, db, fail, la, pet, start, step, TZ, visit } from "./_owner.mjs";

const DAY = la(40);
const first = async (name, phone, from, to) => {
  const id = await client(name, "Firsttimer", phone, { source: "online", provisional: true });
  const p = await pet(id, `${name}pet`);
  return { id, visit: await visit({ clientId: id, date: DAY, from, to, status: "requested", pets: [p], source: "online" }) };
};
const yes = await first("Yara", "+16505550611", "09:00", "10:00");
const no = await first("Nils", "+16505550612", "11:00", "12:00");
const back = await client("Rita", "Returning", "+16505550613");
const backPet = await pet(back, "Ritapet");
const kept = await visit({ clientId: back, date: la(41), from: "09:00", to: "10:00", status: "confirmed", pets: [backPet] });
await visit({ clientId: back, date: DAY, from: "13:00", to: "14:00", status: "requested", pets: [backPet], source: "online" });
const snapshot = async () => JSON.stringify(await db`select (select to_jsonb(c) from clients c where id = ${back}) c, (select to_jsonb(p) from pets p where id = ${backPet}) p,
  (select to_jsonb(a) from appointments a where id = ${kept}) a`);
const before = await snapshot();
const status = async (id) => (await db`select status from appointments where id = ${id}`)[0].status;

const { browser, page, errors } = await start(390);
const card = (name) => page.getByRole("listitem").filter({ hasText: name });
try {
  await page.goto(`${BASE}/today`);
  await page.getByRole("link", { name: /Booking requests · 3 waiting/ }).waitFor();
  await page.goto(`${BASE}/clients`);
  await page.getByText("Rita Returning").first().waitFor();
  if (await page.getByText("Firsttimer").count()) fail("someone still waiting for an answer shouldn't be in Clients");
  step("Today counts 3 waiting; the two first-time requesters aren't in Clients yet");

  await page.goto(`${BASE}/requests`);
  await page.getByRole("link", { name: "Waiting (3)" }).waitFor();
  await card("Yara").getByText("First-time requester").waitFor();
  if (await card("Rita").getByText("First-time requester").count()) fail("Rita is a client already");
  // Accept opens the review screen; accepting there returns to Requests.
  await card("Yara").getByRole("link", { name: "Accept", exact: true }).click();
  await page.waitForURL(/\/requests\/[0-9a-f-]+\/accept/);
  await page.getByRole("button", { name: "Accept", exact: true }).click();
  const anyway = page.getByRole("button", { name: "Accept anyway" });
  await Promise.race([page.waitForURL(/\/requests(\?|$)/), anyway.waitFor().then(() => anyway.click())]);
  await page.waitForURL(/\/requests(\?|$)/);
  await page.getByRole("link", { name: "Waiting (2)" }).waitFor();
  await card("Nils").getByRole("button", { name: "Decline" }).click();
  await page.getByRole("link", { name: "Waiting (1)" }).waitFor();
  await card("Rita").getByRole("button", { name: "Decline" }).click();
  await page.getByText("No requests waiting").waitFor();
  step("accepting and declining take each one out of Waiting");

  await page.getByRole("link", { name: "History" }).click();
  await card("Yara").getByText("Accepted").waitFor();
  await card("Nils").getByText("Declined. No appointment was booked.").waitFor();
  const today = new Date().toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric" });
  await card("Nils").getByText(new RegExp(`Decided .*${today}`)).waitFor();
  await page.getByRole("link", { name: "Accepted", exact: true }).click();
  await page.waitForURL(/show=accepted/);
  await page.locator("a[aria-current=true]", { hasText: "Accepted" }).waitFor();
  await card("Yara").waitFor();
  if (await card("Nils").count()) fail("Accepted shouldn't list a declined request");
  if (!(await card("Yara").getByRole("link", { name: /Open appointment/ }).getAttribute("href")).includes(yes.visit)) fail("the accepted request should link to its appointment");
  await page.getByRole("link", { name: "Declined", exact: true }).click();
  await page.locator("a[aria-current=true]", { hasText: "Declined" }).waitFor();
  await card("Nils").waitFor();
  if (await card("Yara").count()) fail("Declined shouldn't list an accepted request");
  await page.goto(`${BASE}/requests?tab=history&q=nilspet`);
  await card("Nils").waitFor();
  if ((await page.getByRole("listitem").filter({ hasText: "Returning" }).count())) fail("the search should narrow the history");
  step("History shows the decision and its date, filters, finds by pet name, and links to the appointment");

  await page.goto(`${BASE}/clients`);
  await page.getByText("Yara Firsttimer").first().waitFor();
  if (await page.getByText("Nils").count()) fail("a declined first-time requester shouldn't be in Clients");
  if ((await db`select 1 from clients where phone = '+16505550611'`).length !== 1) fail("accepting should make one client");
  if ((await snapshot()) !== before) fail("declining a returning client's request changed the client, pet or other visit");
  step("only the accepted one joined Clients; the returning client is untouched");

  // The same answer sent twice (a slow network, a second tab) counts once.
  const again = await first("Dora", "+16505550614", "15:00", "16:00");
  const two = await page.context().newPage();
  // Both tabs on the review screen, both press Accept.
  await Promise.all([page.goto(`${BASE}/requests/${again.visit}/accept`), two.goto(`${BASE}/requests/${again.visit}/accept`)]);
  await Promise.all([page.getByRole("button", { name: "Accept", exact: true }).click(),
    two.getByRole("button", { name: "Accept", exact: true }).click()]);
  await page.waitForTimeout(2500);
  await page.goto(`${BASE}/requests`);
  await page.getByText("No requests waiting").waitFor();
  if ((await status(again.visit)) !== "unconfirmed") fail(`accepted twice: ${await status(again.visit)}`);
  const sent = await db`select channel, count(*)::int as n from messages where appointment_id = ${again.visit} group by 1 having count(*) > 1`.catch(() => []);
  if (sent.length) fail(`the client got the message twice: ${JSON.stringify(sent)}`);
  await two.close();
  step("accepting twice at once accepts once");

  // The owner adds the declined one by hand: the same record, now a client, not an error.
  await page.goto(`${BASE}/clients/new`);
  await page.fill('input[name="first_name"]', "Nils");
  await page.fill('input[name="last_name"]', "Firsttimer");
  await page.fill('input[name="phone"]', "650-555-0612");
  await page.fill('input[name="pet_name"]', "Nilspet");
  await page.locator('form button[type="submit"]').last().click();
  await page.waitForURL(new RegExp(`/clients/${no.id}`));
  if ((await db`select 1 from pets where client_id = ${no.id}`).length !== 1) fail("the pet they already had was doubled");
  await page.goto(`${BASE}/clients`);
  await page.getByText("Nils Firsttimer").first().waitFor();
  step("adding a declined requester by hand uses their record, without a second pet");

  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("All good.");
} finally {
  await browser.close();
  await db.end();
}
