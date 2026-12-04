import "server-only";
import type { StaffContext } from "../auth";
import { sql } from "../db";
import { addDaysYmd, weekdayOf } from "../format";
import { closedDays } from "./closed";
import { totals } from "./stats";

// The monthly revenue goal, and where the month is heading.

/** The goal for a month (yyyy-mm); a month without its own keeps the latest earlier one. */
export async function goalFor(staff: StaffContext, month: string): Promise<number | null> {
  const [g] = await sql<{ revenue_cents: number }[]>`
    select revenue_cents from business_goals where business_id = ${staff.businessId} and month <= ${month}
    order by month desc limit 1`;
  return g?.revenue_cents ?? null;
}

export async function saveGoal(staff: StaffContext, month: string, cents: number) {
  await sql`insert into business_goals (business_id, month, revenue_cents) values (${staff.businessId}, ${month}, ${cents})
            on conflict (business_id, month) do update set revenue_cents = excluded.revenue_cents`;
}

export const monthEnd = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

/** The days from..to the groomer works: a weekday with working hours, not a closed day. */
export async function workingDays(staff: StaffContext, from: string, to: string): Promise<string[]> {
  if (from > to) return [];
  const [hours, closed] = await Promise.all([
    sql<{ weekday: number }[]>`select distinct weekday from working_hours where staff_id = ${staff.staffId}`,
    closedDays(staff.businessId, from, to),
  ]);
  const open = new Set(hours.map((h) => h.weekday));
  const out: string[] = [];
  for (let d = from; d <= to; d = addDaysYmd(d, 1)) if (open.has(weekdayOf(d)) && !closed.has(d)) out.push(d);
  return out;
}

/**
 * Where this month is heading: collected up to today, plus what's booked for the rest of the
 * month, plus an estimate for the working days still empty (the average collected per working
 * day over the 4 weeks before today).
 */
export async function projection(staff: StaffContext, today: string) {
  const month = today.slice(0, 7);
  const end = monthEnd(month);
  const tomorrow = addDaysYmd(today, 1);
  const [sofar, ahead, pastDays, restDays, booked] = await Promise.all([
    totals(staff, `${month}-01`, today),
    tomorrow <= end ? totals(staff, tomorrow, end) : Promise.resolve(null),
    workingDays(staff, addDaysYmd(today, -28), addDaysYmd(today, -1)),
    workingDays(staff, tomorrow, end),
    sql<{ day: string }[]>`
      select distinct to_char(start_at at time zone ${staff.timezone}, 'YYYY-MM-DD') as day from appointments
      where business_id = ${staff.businessId} and start_at > now() and status in ('requested', 'unconfirmed', 'confirmed')`,
  ]);
  const last4 = pastDays.length ? await totals(staff, addDaysYmd(today, -28), addDaysYmd(today, -1)) : null;
  const perDay = last4 && pastDays.length ? Math.round(last4.collected / pastDays.length) : 0;
  const bookedDays = new Set(booked.map((b) => b.day));
  const emptyDays = restDays.filter((d) => !bookedDays.has(d)).length;
  const bookedAhead = ahead?.expected ?? 0;
  const estimate = perDay * emptyDays;
  return {
    collected: sofar.collected, booked: bookedAhead, estimate,
    total: sofar.collected + bookedAhead + estimate, workingDaysLeft: restDays.length,
  };
}
