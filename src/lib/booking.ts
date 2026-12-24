import "server-only";
import { sql } from "./db";
import { addDaysYmd, dayRangeUtc, dayLabel, timeLabel, todayYmd, weekdayOf, zonedToUtc } from "./format";
import { areaCovers, milesIn, postalPoints } from "./geo/postal";
import { driveMinutesBetween, driveRuleApplies, NEAR_DRIVE_MINUTES, slotWithinDrive, type Stop } from "./geo/drive";
import { postalOk, regionOf, type Region } from "./region";
import { closedDays } from "./data/closed";
import { billingOn } from "./billing";

// Online booking: which times a client may request. Rules, in order:
// 1. the postal code is known (in the US: a real ZIP), within the service radius of the van's start ZIP and, when
//    service areas are set, inside one of them;
// 2. on a day the business is open (not a closed date or holiday) and, when service areas are
//    set, a weekday the client's area is served; inside working hours,
//    with at least `min_notice_hours` notice, on the start-time grid (see below);
// 3. not overlapping another visit: a visit may start the moment the one before ends (no driving time
//    is added; owners asked for it, since a 2-hour gap must fit a 2-hour visit);
// 4. the estimated drive from the stop before and to the stop after (when there is one) is at most
//    `max_drive_minutes` each way (slotWithinDrive); a stop with no ZIP is placed by its coordinates, and
//    a stop that can't be placed (unknown ZIP, or neither ZIP nor coordinates) blocks. Outside the
//    US, a client postal code that can't be placed skips this rule (driveRuleApplies).
// Days when the van is already close by (NEAR_DRIVE_MINUTES) are marked, and on them the times right
// before or after the nearby visit are marked "best", so clients pick what keeps the route short.
// Requests hold their time slot until the owner accepts or declines them.

export type PublicBusiness = {
  id: string;
  name: string;
  phone: string | null;
  timezone: string;
  country: string;
  currency: string;
  size_by: string;
  length_unit: string | null;
  weight_unit: string | null;
  website_url: string | null;
  email: string | null;
  max_drive_minutes: number;
  cancellation_hours: number;
  /** The arrival window around the start time, in minutes. */
  arrival_before_min: number;
  arrival_after_min: number;
  booking_days_ahead: number;
  min_notice_hours: number;
  slot_minutes: number;
  start_zip: string | null;
  service_radius_miles: number;
  online_booking_enabled: boolean;
  /** The groomer the times are for: the chosen one (pickGroomer), else the first one. */
  staff_id: string;
  /** The groomers clients can book online, the owner first. */
  groomers: { id: string; name: string; photo: string | null }[];
};

/**
 * The business a client page is for: by its booking link (/book/<slug>), or, for the plain
 * /book of the first install, the first business.
 */
export async function getPublicBusiness(slug?: string | null) {
  const key = typeof slug === "string" && /^[a-z0-9-]{2,60}$/.test(slug) ? slug : null;
  const [b] = await sql<PublicBusiness[]>`
    select b.id, b.name, b.phone, b.timezone, b.country, b.currency, b.size_by, b.length_unit, b.weight_unit, b.website_url, b.email,
           b.max_drive_minutes, b.cancellation_hours, b.arrival_before_min, b.arrival_after_min, b.booking_days_ahead, b.min_notice_hours, b.slot_minutes,
           b.start_zip, b.service_radius_miles::float8 as service_radius_miles,
           -- A business whose trial ended unpaid (with billing on) has its booking page paused.
           b.online_booking_enabled and (${!billingOn()} or b.plan_status in ('active', 'free', 'past_due')
             or (b.plan_status = 'trial' and coalesce(b.trial_ends_at, now() + interval '1 day') > now())) as online_booking_enabled,
           -- The first groomer who takes online bookings (any active person when nobody does).
           (select s.id from staff s where s.business_id = b.id and s.active
             order by s.online_booking desc, (s.role = 'owner') desc, s.created_at limit 1) as staff_id,
           coalesce((select json_agg(json_build_object('id', s.id, 'name', s.name,
               'photo', (select '/groomer-photo/' || s.id || '?v=' || extract(epoch from p.updated_at)::bigint from staff_photos p where p.staff_id = s.id))
               order by (s.role = 'owner') desc, s.created_at)
             from staff s where s.business_id = b.id and s.active and s.online_booking), '[]'::json) as groomers
    from businesses b where ${key}::text is null or b.booking_slug = ${key}
    order by b.created_at limit 1`;
  return b ?? null;
}

/** The business with the times for the groomer the client chose (ignored when not one of its online groomers). */
export function pickGroomer<T extends PublicBusiness | null>(b: T, groomerId: string | null | undefined): T {
  if (!b || !groomerId) return b;
  return b.groomers.some((g) => g.id === groomerId) ? { ...b, staff_id: groomerId } : b;
}

export async function onlineServices(businessId: string) {
  return sql<{ id: string; name: string; kind: "service" | "addon"; category: string | null; size_class: string | null;
               description: string | null; duration_min: number; price_cents: number; role: string | null }[]>`
    select id, name, kind, category, size_class, description, duration_min, price_cents, role
    from services where business_id = ${businessId} and active and online_bookable
    order by kind, sort_order, name`;
}

export type ServiceArea = { id: string; name: string; color: string; zip_codes: string[]; weekdays: number[] };

/** The business's service areas (Settings → Service areas). None = the radius alone decides. */
export function serviceAreas(businessId: string) {
  return sql<ServiceArea[]>`select id, name, color, zip_codes, weekdays::int[] as weekdays from service_areas
                            where business_id = ${businessId} order by name`;
}

/** Checks the ZIP against the service area. Returns an error message, or null when fine. */
export async function zipProblem(b: PublicBusiness, zip: string) {
  const points = await postalPoints([zip, b.start_zip], b.country);
  // In the US a ZIP must be found; elsewhere a well-formed code is enough when it can't be placed.
  if (!postalOk(zip, b.country) || (b.country === "US" && !points.get(zip.replace(/[\s-]/g, "").toUpperCase()))) {
    if (b.country === "US") return "We couldn't find that ZIP code. Please check it, or text us to book.";
    return "We couldn't find that postal code. Please check it, or text us to book.";
  }
  const miles = b.start_zip ? milesIn(points, b.start_zip, zip) : null;
  const areas = miles != null && miles > b.service_radius_miles ? [] : await serviceAreas(b.id);
  if ((miles != null && miles > b.service_radius_miles) || (areas.length && !areas.some((a) => areaCovers(a.zip_codes, zip)))) {
    return "Sorry, that address is outside our service area. Text us and we'll see what we can do.";
  }
  return null;
}

const ACTIVE = ["requested", "unconfirmed", "confirmed", "en_route", "in_progress", "completed"];

export type DaySlots = {
  date: string;
  label: string;
  near: boolean; // another visit that day is within NEAR_DRIVE_MINUTES
  times: { value: string; label: string; best?: boolean }[];
};

/** Open start times for a visit of `durationMin` minutes at `zip`, for the coming days. */
export async function findSlots(b: PublicBusiness, zip: string, durationMin: number, onlyDate?: string, rg: Region = regionOf(b.country, b.currency)): Promise<DaySlots[]> {
  const tz = b.timezone;
  const today = todayYmd(tz);
  const firstDay = onlyDate ?? today;
  const days = onlyDate ? 1 : b.booking_days_ahead;
  const rangeStart = dayRangeUtc(firstDay, tz).start;
  const rangeEnd = dayRangeUtc(addDaysYmd(firstDay, days - 1), tz).end;

  const [hours, busy, timeOff, closed, areas] = await Promise.all([
    sql<{ weekday: number; start: string; end: string }[]>`
      select weekday, to_char(start_time, 'HH24:MI') as start, to_char(end_time, 'HH24:MI') as end
      from working_hours where staff_id = ${b.staff_id}`,
    sql<Stop[]>`
      select start_at, end_at, zip, lat, lng from appointments
      where business_id = ${b.id} and staff_id = ${b.staff_id} and status = any(${ACTIVE})
        and start_at < ${rangeEnd} and end_at > ${rangeStart}`,
    sql<{ start_at: Date; end_at: Date }[]>`
      select start_at, end_at from time_off where staff_id = ${b.staff_id} and start_at < ${rangeEnd} and end_at > ${rangeStart}`,
    closedDays(b.id, firstDay, addDaysYmd(firstDay, days - 1)),
    serviceAreas(b.id),
  ]);
  // With service areas, only the weekdays the client's area is served.
  const areaDays = areas.length ? new Set(areas.filter((a) => areaCovers(a.zip_codes, zip)).flatMap((a) => a.weekdays)) : null;
  const points = await postalPoints([zip, ...busy.map((a) => a.zip)], b.country);

  const earliest = Date.now() + b.min_notice_hours * 3600_000;
  const length = Math.max(durationMin, 15) * 60_000;
  const withinDrive = driveRuleApplies(points, zip, b.country)
    ? (stops: Stop[], t: number) => slotWithinDrive(points, zip, stops, t, t + length, b.max_drive_minutes)
    : () => true;
  const step = b.slot_minutes * 60_000;
  const result: DaySlots[] = [];

  for (let i = 0; i < days; i++) {
    const date = addDaysYmd(firstDay, i);
    if (date < today || closed.has(date) || (areaDays && !areaDays.has(weekdayOf(date)))) continue;
    const h = hours.find((x) => x.weekday === weekdayOf(date));
    if (!h) continue;
    const { start: dayStart, end: dayEnd } = dayRangeUtc(date, tz);
    const sameDay = busy.filter((a) => a.start_at < dayEnd && a.end_at > dayStart);

    const open = zonedToUtc(date, h.start, tz).getTime();
    const close = zonedToUtc(date, h.end, tz).getTime();
    // Start times are the opening time and the end of every visit already booked, then
    // every `slot_minutes` (2 hours: 7, 9, 11…; after a 3-hour dog from 7, it's 10, 12, 14…),
    // as long as the whole visit fits before the next booking and closing time. Long visits
    // use the same grid: 6 hours can start at 7, 9, 11 or 1 when the day closes at 7.
    const clashes = (t: number) =>
      sameDay.some((a) => t < a.end_at.getTime() && t + length > a.start_at.getTime()) ||
      timeOff.some((o) => t < o.end_at.getTime() && t + length > o.start_at.getTime());
    const anchors = [open, ...sameDay.map((a) => a.end_at.getTime()), ...timeOff.map((o) => o.end_at.getTime())]
      .filter((t) => t >= open && t < close);
    const starts = new Set<number>();
    for (const anchor of anchors) {
      for (let t = anchor; t + length <= close && !clashes(t); t += step) {
        if (t >= earliest && withinDrive(sameDay, t)) starts.add(t);
      }
    }
    const sorted = [...starts].sort((x, y) => x - y);
    // The closest visit that day; the first start after it and the last one that ends before it.
    const closest = sameDay
      .map((a) => ({ a, m: driveMinutesBetween(points, zip, a.zip) }))
      .filter((x): x is { a: (typeof sameDay)[number]; m: number } => x.m != null && x.m <= NEAR_DRIVE_MINUTES)
      .sort((x, y) => x.m - y.m)[0]?.a;
    const best = new Set<number>();
    if (closest) {
      const after = sorted.find((t) => t >= closest.end_at.getTime());
      const before = sorted.filter((t) => t + length <= closest.start_at.getTime()).at(-1);
      if (after != null) best.add(after);
      if (before != null) best.add(before);
    }
    const times: DaySlots["times"] = sorted.map((t) => {
      const d = new Date(t);
      return { value: d.toISOString(), label: timeLabel(d, tz, rg), ...(best.has(t) ? { best: true } : {}) };
    });
    if (times.length) result.push({ date, label: dayLabel(zonedToUtc(date, "12:00", tz), tz, rg), near: !!closest, times });
  }
  return result;
}
