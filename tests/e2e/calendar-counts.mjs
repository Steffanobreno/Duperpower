// The number under a day is its appointments, the same in Day, Week and Month, and dogs are counted apart.
// Run after slice.mjs, with DATABASE_URL. Usage: node tests/e2e/calendar-counts.mjs [baseUrl]
import { BASE, biz, client, db, fail, la, pet, start, step, visit } from "./_owner.mjs";

// A Wednesday 5 to 6 weeks out: a day of its own.
const base = la(35);
const D = la(35 + ((3 - new Date(`${base}T12:00:00Z`).getUTCDay() + 7) % 7));
const NEXT = new Date(Date.parse(`${D}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const c = await client("Cal", "Counttest", "+16505550602");
const a = await pet(c, "Ada"), b = await pet(c, "Bo"), d = await pet(c, "Cy");
const [{ id: jess }] = await db`insert into staff (business_id, name, role) values (${biz}, 'Count Groomer', 'groomer') returning id`;
await visit({ clientId: c, date: D, from: "00:00", to: "00:30", status: "confirmed", pets: [a, b, d] }); // three pets, right after midnight
await visit({ clientId: c, date: D, from: "10:00", to: "11:00", status: "requested", pets: [a], source: "online" });
await visit({ clientId: c, date: D, from: "12:00", to: "13:00", status: "completed", pets: [a] });
await visit({ clientId: c, date: D, from: "14:00", to: "15:00", status: "declined", pets: [a], source: "online" });
await visit({ clientId: c, date: D, from: "14:00", to: "15:00", status: "cancelled", pets: [a] });
await visit({ clientId: c, date: D, from: "23:30", to: "23:59", status: "confirmed", pets: [b], staff: jess });
await visit({ clientId: c, date: NEXT, from: "00:00", to: "00:30", status: "confirmed", pets: [a] });
// 4 appointments and 6 dogs on D for everyone; 1 and 1 for Jess.

const { browser, page, errors } = await start(390);
const label = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
try {
  for (const [who, q, appts, dogs] of [["everyone", "", "4 appointments", "6 dogs"], ["one groomer", `&groomer=${jess}`, "1 appointment", "1 dog"]]) {
    await page.goto(`${BASE}/calendar?view=day&date=${D}${q}`);
    await page.getByText(`${appts} · ${dogs}`, { exact: false }).waitFor();
    for (const view of ["week", "month"]) {
      await page.goto(`${BASE}/calendar?view=${view}&date=${D}${q}`);
      const day = page.getByRole("link", { name: `${label(D)}: ${appts}`, exact: true });
      await day.waitFor();
      await day.click();
      await page.waitForURL(/view=day/);
      await page.getByText(`${appts} · ${dogs}`, { exact: false }).waitFor();
      if (q && !page.url().includes(jess)) fail(`opening the day from ${view} lost the groomer`);
    }
    step(`${who}: ${appts} in Day, Week and Month, and the day opened says the same`);
  }
  if (errors.length) fail(`page errors: ${errors.join(" | ")}`);
  console.log("All good.");
} finally {
  await browser.close();
  await db.end();
}
