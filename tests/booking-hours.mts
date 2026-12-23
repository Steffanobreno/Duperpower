// Online times follow Settings → Working hours: from opening, the whole visit done by closing, days
// off and closed dates out, and the same local hours on both sides of a clock change. The arrival
// window is how early or late the van may get there; it doesn't stretch the day.
// Usage, on a throwaway database: DATABASE_URL=... npx tsx --conditions=react-server tests/booking-hours.mts
import assert from "node:assert/strict";
import postgres from "postgres";
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const { findSlots, getPublicBusiness } = await import("../src/lib/booking");
const b0 = (await getPublicBusiness("woofers"))!;
const TZ = b0.timezone;
await sql`update businesses set min_notice_hours = 0, slot_minutes = 60 where id = ${b0.id}`;
await sql`delete from appointments where staff_id = ${b0.staff_id} and start_at > now()`;
await sql`delete from time_off where staff_id = ${b0.staff_id}`;
await sql`delete from working_hours where staff_id = ${b0.staff_id}`;
for (const [d, s, e] of [[1, "07:00", "19:00"], [2, "07:00", "19:00"], [3, "07:00", "19:00"], [4, "07:00", "19:00"], [5, "07:00", "19:00"], [6, "09:00", "17:00"]] as const)
  await sql`insert into working_hours (staff_id, weekday, start_time, end_time) values (${b0.staff_id}, ${d}, ${s}, ${e})`;
const b = { ...b0, min_notice_hours: 0, slot_minutes: 60 };
const hours = async (day: string, min: number) => (await findSlots(b, "94063", min, day)).flatMap((d) => d.times.map((t) =>
  new Date(t.value).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })));
const plus = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// The Friday to Monday around the next two clock changes (they always fall on a Sunday).
const offset = (d: string) => new Date(`${d}T20:00:00Z`).toLocaleString("en-US", { timeZone: TZ, hour: "2-digit", hour12: false });
const changes: string[] = [];
for (let d = plus(new Date().toISOString().slice(0, 10), 7); changes.length < 2; d = plus(d, 1)) if (offset(d) !== offset(plus(d, 1))) changes.push(plus(d, 1));
for (const sunday of changes) {
  const fri = await hours(plus(sunday, -2), 120), sat = await hours(plus(sunday, -1), 120), mon = await hours(plus(sunday, 1), 120);
  assert.deepEqual([fri[0], fri.at(-1)], ["07:00", "17:00"], `Friday before ${sunday}: ${fri}`);
  assert.deepEqual([sat[0], sat.at(-1)], ["09:00", "15:00"], `Saturday before ${sunday}: ${sat}`);
  assert.deepEqual(await hours(sunday, 120), [], `Sunday ${sunday} is a day off`);
  assert.deepEqual(mon, fri, `the Monday after the clock change keeps the same hours: ${mon}`);
}
const friday = plus(changes[0], -2);
assert.deepEqual(await hours(friday, 13 * 60), [], "a visit longer than the day has no time");
await sql`insert into closed_dates (business_id, reason, start_date, end_date) values (${b.id}, 'Test closing', ${friday}, ${friday})`;
assert.deepEqual(await hours(friday, 60), [], "a closed date has no times");
console.log(`online hours: all good (clock changes on ${changes.join(" and ")})`);
await sql.end();
process.exit(0);
