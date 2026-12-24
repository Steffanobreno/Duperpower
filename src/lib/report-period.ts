import { msg } from "./i18n";
import { addDaysYmd, isRealYmd, weekdayOf } from "./format";
import type { Group } from "./data/reports";

// The Reports period, from the page's query (?period=… or ?from=…&to=…, and ?group=), shared by the
// page and its PDF/CSV export so both always cover the same days.

export const PERIODS = [
  { key: "today", label: msg("Today") },
  { key: "week", label: msg("This week") },
  { key: "last_week", label: msg("Last week") },
  { key: "week_before", label: msg("Week before") },
  { key: "last15", label: msg("Last 15 days") },
  { key: "next_week", label: msg("Next week") },
  { key: "next15", label: msg("Next 15 days") },
  { key: "month", label: msg("This month") },
  { key: "last_month", label: msg("Last month") },
  { key: "last30", label: msg("Last 30 days") },
  { key: "year", label: msg("This year") },
] as const;

/** First and last day (yyyy-MM-dd) of a preset period around `today`. */
export function presetRange(key: string, today: string): [string, string] {
  const [y, m] = today.split("-").map(Number);
  const lastOfMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const monday = addDaysYmd(today, -((weekdayOf(today) + 6) % 7));
  switch (key) {
    case "week":
      return [monday, addDaysYmd(monday, 6)];
    case "last_week":
      return [addDaysYmd(monday, -7), addDaysYmd(monday, -1)];
    case "week_before":
      return [addDaysYmd(monday, -14), addDaysYmd(monday, -8)];
    case "last15":
      return [addDaysYmd(today, -14), today];
    case "next_week":
      return [addDaysYmd(monday, 7), addDaysYmd(monday, 13)];
    case "next15":
      return [addDaysYmd(today, 1), addDaysYmd(today, 15)];
    case "month":
      return [`${today.slice(0, 7)}-01`, `${today.slice(0, 7)}-${String(lastOfMonth).padStart(2, "0")}`];
    case "last_month": {
      const [ly, lm] = m === 1 ? [y - 1, 12] : [y, m - 1];
      return [ymd(ly, lm, 1), ymd(ly, lm, lastDay(ly, lm))];
    }
    case "last30":
      return [addDaysYmd(today, -29), today];
    case "year":
      return [`${y}-01-01`, `${y}-12-31`];
    default:
      return [today, today];
  }
}

const utc = (d: string) => new Date(`${d}T12:00:00Z`);
export const periodDays = (from: string, to: string) => Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000) + 1;

const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/**
 * The period just before [from, to], for the ▲▼ comparisons: whole calendar months (this month,
 * a quarter, a year) compare with the same number of months before; anything else with the days
 * just before, of the same length.
 */
export function previousRange(from: string, to: string): [string, string] {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  if (fd === 1 && td === lastDay(ty, tm)) {
    const months = (ty - fy) * 12 + (tm - fm) + 1;
    const start = fy * 12 + (fm - 1) - months;
    const end = fy * 12 + (fm - 1) - 1;
    const [sy, sm] = [Math.floor(start / 12), (start % 12) + 1];
    const [ey, em] = [Math.floor(end / 12), (end % 12) + 1];
    return [ymd(sy, sm, 1), ymd(ey, em, lastDay(ey, em))];
  }
  return [addDaysYmd(from, -periodDays(from, to)), addDaysYmd(from, -1)];
}

/** The longest period a typed range can cover (about 5 years), so a page never asks for millions of days. */
export const MAX_DAYS = 1827;

/** A period that starts after today: nothing collected yet, only what's booked. */
export const isFuture = (from: string, today: string) => from > today;

type Query = Record<string, string | string[] | undefined>;

/** The days, the preset (or "custom"), the grouping and the query that names them. */
export function reportPeriod(sp: Query, today: string) {
  const custom = isRealYmd(sp.from) && isRealYmd(sp.to) && (sp.from as string) <= (sp.to as string);
  const period = custom ? "custom" : PERIODS.some((p) => p.key === sp.period) ? String(sp.period) : "month";
  const [start, to] = custom ? [sp.from as string, sp.to as string] : presetRange(period, today);
  const from = periodDays(start, to) > MAX_DAYS ? addDaysYmd(to, -(MAX_DAYS - 1)) : start;
  const length = periodDays(from, to);
  const group: Group = sp.group === "day" || sp.group === "week" || sp.group === "month"
    ? sp.group : length <= 31 ? "day" : length <= 120 ? "week" : "month";
  const rangeQuery = custom ? `from=${from}&to=${to}` : `period=${period}`;
  return { from, to, period, length, group, rangeQuery };
}
