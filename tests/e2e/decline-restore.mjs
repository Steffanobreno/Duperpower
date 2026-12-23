// Declining a booking request asks first, and Restore on a declined one puts it back in Waiting,
// without telling the client, unless its time was taken meanwhile. Run after slice.mjs, with DATABASE_URL.
// Usage: node tests/e2e/decline-restore.mjs [baseUrl]
import { BASE, client, db, fail, la, pet, start, step, visit } from "./_owner.mjs";

const DAY = la(43);
const who = await client("Dina", "Decline", "+16505550631", { source: "online", provisional: true });
const dog = await pet(who, "Dinapet");
const id = await visit({ clientId: who, date: DAY, from: "09:00", to: "10:00", status: "requested", pets: [dog], source: "online" });
const row = async () => (await db`select status, decision, decided_at from appointments where id = ${id}`)[0];
const until = async (status) => {
  for (let i = 0; i < 40; i++) {
    if ((await row()).status === status) return;
    await page.waitForTimeout(150);
  }
  fail(`expected ${status}, got ${(await row()).status}`);
};
const messages = async () => (await db`select count(*)::int as n from messages where appointment_id = ${id}`)[0].n;

const { browser, page, errors } = await start(390);
const card = page.getByRole("listitem").filter({ hasText: "Dina" });
let asked = null;
let answer = false;
page.on("dialog", (d) => { asked = d.message(); return answer ? d.accept() : d.dismiss(); });
const decline = async () => {
  await page.goto(`${BASE}/requests`);
  await card.getByRole("button", { name: "Decline" }).click();
};
try {
  await decline();
  await page.waitForTimeout(1000);
  if (!asked) fail("Decline didn't ask first");
  if ((await row()).status !== "requested") fail("answering no still declined it");
  if (await messages()) fail("answering no still told the client");
  step("Decline asks first, and no keeps the request waiting");

  answer = true;
  await decline();
  await until("declined");
  step("yes declines it");

  const told = await messages();
  await page.goto(`${BASE}/appointments/${id}`);
  await page.getByRole("button", { name: "Restore" }).click();
  await until("requested");
  const back = await row();
  if (back.decided_at || back.decision) fail(`the old answer stayed: ${JSON.stringify(back)}`);
  if ((await messages()) !== told) fail("Restore shouldn't message the client");
  if (!(await db`select provisional from clients where id = ${who}`)[0].provisional) fail("Restore shouldn't make them a client yet");
  await page.getByRole("button", { name: "Restore" }).waitFor({ state: "detached" });
  await page.goto(`${BASE}/requests`);
  await card.getByRole("button", { name: "Accept" }).waitFor();
  step("Restore puts it back in Waiting, with no message to the client");

  await card.getByRole("button", { name: "Accept" }).click();
  await until("unconfirmed");
  if ((await row()).decision !== "accepted") fail(`the decision should be the new one: ${(await row()).decision}`);
  step("a restored request can be accepted, and the history keeps the new answer");

  // Declined, then someone else booked that time online: Restore says so and changes nothing.
  await db`update appointments set status = 'declined' where id = ${id}`;
  const other = await client("Otto", "Other", "+16505550632");
  await visit({ clientId: other, date: DAY, from: "09:00", to: "10:00", status: "confirmed", source: "online" });
  await page.goto(`${BASE}/appointments/${id}`);
  await page.getByRole("button", { name: "Restore" }).click();
  await page.getByText("Another appointment already uses that time.").waitFor();
  if ((await row()).status !== "declined") fail("it should stay declined");
  step("Restore on a time already taken says so and changes nothing");

  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("All good.");
} finally {
  await browser.close();
  await db.end();
}
