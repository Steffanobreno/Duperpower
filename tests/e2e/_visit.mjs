// Booking a visit ends on Today (with a toast), no longer on the visit. This waits for that, then
// opens the visit just booked (the newest one) so a test can carry on from its page. Returns its id.
import postgres from "postgres";

export async function bookedVisit(page, base) {
  await page.waitForURL((u) => u.pathname === "/today" && !u.search, { timeout: 15000 });
  const db = postgres(process.env.DATABASE_URL, { max: 1 });
  try {
    const [{ id }] = await db`select id from appointments order by created_at desc limit 1`;
    await page.goto(`${base}/appointments/${id}`);
    return id;
  } finally {
    await db.end();
  }
}
