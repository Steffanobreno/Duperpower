import "server-only";
import type { StaffContext } from "../auth";
import { sql } from "../db";
import { addDaysYmd, dayRangeUtc } from "../format";
import { msg } from "../i18n";
import { methodLabel } from "../payment-methods";
import { OTHER_KEY, toSlices, type Slice } from "../slices";
import { LIVE } from "./reports";

// The numbers behind the Reports dashboard and its pages. Same rules as report():
// - "collected" = payments (amount + tip) of the visits in the period, on the visit's day (a
//   payment with no visit, on the day it came in);
// - "expected" = the services' prices on visits that are on (LIVE);
// so every view's slices add up to the same totals the page has always shown.

export type View = "payment" | "booked" | "found" | "service" | "size" | "region" | "clients" | "expenses";
export const VIEWS: View[] = ["payment", "booked", "found", "service", "size", "region", "clients", "expenses"];
export const isView = (v: unknown): v is View => typeof v === "string" && (VIEWS as string[]).includes(v);

/** A piece of SQL put inside another query. */
type Frag = ReturnType<typeof sql>;

type Range = { biz: string; start: Date; end: Date; from: string; to: string; tz: string };
const range = (staff: StaffContext, from: string, to: string): Range => ({
  biz: staff.businessId, from, to, tz: staff.timezone,
  start: dayRangeUtc(from, staff.timezone).start, end: dayRangeUtc(to, staff.timezone).end,
});

/** The visits that are on in the period, with their expected price and number of dogs. */
const liveVisits = (r: Range) => sql`
  select a.id, a.client_id, a.start_at, a.end_at, a.source, a.status, nullif(trim(a.zip), '') as zip,
         coalesce((select sum(s.price_cents) from appointment_pets ap join appointment_services s on s.appointment_pet_id = ap.id
                   where ap.appointment_id = a.id), 0)::int as price,
         (select count(*) from appointment_pets ap where ap.appointment_id = a.id)::int as dogs
  from appointments a
  where a.business_id = ${r.biz} and a.start_at >= ${r.start} and a.start_at < ${r.end} and a.status = any(${LIVE})`;

/** The payments counted in the period (on their visit's day). */
const periodPayments = (r: Range) => sql`
  select p.id, p.method, p.amount_cents, p.tip_cents, p.received_at, i.client_id, i.appointment_id,
         coalesce(va.start_at, p.received_at) as day
  from payments p join invoices i on i.id = p.invoice_id left join appointments va on va.id = i.appointment_id
  where i.business_id = ${r.biz} and coalesce(va.start_at, p.received_at) >= ${r.start} and coalesce(va.start_at, p.received_at) < ${r.end}`;

/** New / returning / loyal, once per client with a visit in the period (see the spec). */
const clientClass = (r: Range) => sql`
  with v as (${liveVisits(r)}),
  c as (select client_id, min(start_at) as first_at, sum(price)::int as value, count(*)::int as n from v group by client_id)
  select c.client_id, c.value, c.n,
    case
      when not exists (select 1 from appointments o where o.client_id = c.client_id and o.status = any(${LIVE}) and o.start_at < c.first_at) then 'new'
      when (select count(*) from appointments o where o.client_id = c.client_id and o.status = any(${LIVE})
              and o.start_at >= ${r.end}::timestamptz - interval '12 months' and o.start_at < ${r.end}) >= 3 then 'loyal'
      else 'returning'
    end as kind
  from c`;

/** The area a ZIP belongs to: the first one by name, so a ZIP in two areas counts once. */
const areaOf = (biz: string, zip: Frag) => sql`
  (select sa.id::text from service_areas sa where sa.business_id = ${biz} and ${zip} = any(sa.zip_codes) order by sa.name limit 1)`;

const SIZE_LABEL: Record<string, string> = {
  small: msg("Small"), medium: msg("Medium"), large: msg("Large"), xlarge: msg("X-Large"), none: msg("No size"),
};
const CLIENT_LABEL: Record<string, string> = { new: msg("New"), returning: msg("Returning"), loyal: msg("Loyal (3+ a year)") };
const NONE = msg("No information");
const OUTSIDE = msg("Outside your areas");
const OTHER = msg("Other");

type Row = { key: string; label: string; value: number; count: number; color?: string };

/** One view of the period as donut slices (labels in English; the page translates them). */
export async function breakdown(staff: StaffContext, from: string, to: string, view: View): Promise<Slice[]> {
  const r = range(staff, from, to);
  let rows: Row[] = [];
  if (view === "payment") {
    rows = (await sql<{ method: string; value: number; count: number }[]>`
      select method, sum(amount_cents + tip_cents)::int as value, count(*)::int as count from (${periodPayments(r)}) p group by method`)
      .map((x) => ({ key: x.method, label: methodLabel(x.method), value: x.value, count: x.count }));
  } else if (view === "booked") {
    rows = (await sql<{ source: string; value: number; count: number }[]>`
      select source, sum(price)::int as value, count(*)::int as count from (${liveVisits(r)}) v group by source`)
      .map((x) => ({ key: x.source, label: x.source === "online" ? msg("Booked online") : msg("Booked by you"), value: x.value, count: x.count }));
  } else if (view === "found") {
    rows = (await sql<{ src: string | null; value: number; count: number }[]>`
      select nullif(trim(c.referral_source), '') as src, sum(v.price)::int as value, count(*)::int as count
      from (${liveVisits(r)}) v join clients c on c.id = v.client_id group by 1`)
      .map((x) => ({ key: x.src ?? "none", label: x.src ?? NONE, value: x.value, count: x.count }));
  } else if (view === "service") {
    rows = (await sql<{ name: string; value: number; count: number }[]>`
      select s.name, sum(s.price_cents)::int as value, count(*)::int as count
      from (${liveVisits(r)}) v join appointment_pets ap on ap.appointment_id = v.id
      join appointment_services s on s.appointment_pet_id = ap.id group by s.name`)
      .map((x) => ({ key: x.name, label: x.name, value: x.value, count: x.count }));
  } else if (view === "size") {
    rows = (await sql<{ size: string | null; value: number }[]>`
      select p.size_class as size, count(*)::int as value
      from (${liveVisits(r)}) v join appointment_pets ap on ap.appointment_id = v.id join pets p on p.id = ap.pet_id group by 1`)
      .map((x) => ({ key: x.size ?? "none", label: SIZE_LABEL[x.size ?? "none"], value: x.value, count: x.value }));
  } else if (view === "region") {
    const areas = await sql<{ id: string; name: string; color: string }[]>`
      select id::text, name, color from service_areas where business_id = ${r.biz}`;
    const byArea = await sql<{ key: string; value: number; count: number }[]>`
      select case when v.zip is null then 'none'
                  else coalesce(${areas.length ? areaOf(r.biz, sql`v.zip`) : sql`null`}, ${areas.length ? "outside" : sql`'zip:' || v.zip`}) end as key,
             sum(v.price)::int as value, count(*)::int as count
      from (${liveVisits(r)}) v group by 1`;
    rows = byArea.map((x) => {
      const area = areas.find((a) => a.id === x.key);
      const label = area ? area.name : x.key === "none" ? NONE : x.key === "outside" ? OUTSIDE : x.key.slice(4);
      return { key: x.key, label, value: x.value, count: x.count, color: area?.color };
    });
  } else if (view === "clients") {
    rows = (await sql<{ kind: string; value: number; count: number }[]>`
      select kind, sum(value)::int as value, count(*)::int as count from (${clientClass(r)}) k group by kind`)
      .map((x) => ({ key: x.kind, label: CLIENT_LABEL[x.kind], value: x.value, count: x.count }));
  } else {
    rows = (await sql<{ category: string; value: number; count: number }[]>`
      select category, sum(amount_cents)::int as value, count(*)::int as count from expenses
      where business_id = ${r.biz} and day between ${from} and ${to} group by category`)
      .map((x) => ({ key: x.category, label: x.category, value: x.value, count: x.count }));
  }
  return toSlices(rows, { otherLabel: OTHER });
}

export type Item = { id: string; href: string; when: Date; title: string; sub: string; value: number };

/** What's inside one slice: the visits (or payments, or expenses), newest first. */
export async function sliceItems(staff: StaffContext, from: string, to: string, view: View, key: string, otherKeys: string[] = []): Promise<Item[]> {
  const r = range(staff, from, to);
  // "Other" holds the slices that were folded in: the keys not shown on their own.
  const inSlice = (expr: Frag) => key === OTHER_KEY ? sql`not (${expr} = any(${otherKeys}))` : sql`${expr} = ${key}`;
  if (view === "payment") {
    const rows = await sql<{ id: string; appointment_id: string | null; day: Date; name: string; method: string; amount: number; tip: number }[]>`
      select p.id, p.appointment_id, p.day, trim(c.first_name || ' ' || c.last_name) as name, p.method,
             p.amount_cents as amount, p.tip_cents as tip
      from (${periodPayments(r)}) p join clients c on c.id = p.client_id
      where ${inSlice(sql`p.method`)} order by p.day desc limit 100`;
    return rows.map((x) => ({
      id: x.id, href: x.appointment_id ? `/appointments/${x.appointment_id}` : `/clients`, when: x.day, title: x.name,
      sub: methodLabel(x.method), value: x.amount + x.tip,
    }));
  }
  if (view === "expenses") {
    const rows = await sql<{ id: string; day: string; category: string; payee: string | null; amount: number }[]>`
      select id, day::text, category, payee, amount_cents as amount from expenses
      where business_id = ${r.biz} and day between ${from} and ${to} and ${inSlice(sql`category`)}
      order by day desc, created_at desc limit 100`;
    return rows.map((x) => ({ id: x.id, href: `/expenses/${x.id}`, when: new Date(`${x.day}T12:00:00Z`), title: x.payee || x.category, sub: x.category, value: x.amount }));
  }
  let match;
  if (view === "booked") match = inSlice(sql`v.source`);
  else if (view === "found") match = inSlice(sql`coalesce(nullif(trim(c.referral_source), ''), 'none')`);
  else if (view === "service") match = sql`exists (select 1 from appointment_pets ap join appointment_services s on s.appointment_pet_id = ap.id
                                                   where ap.appointment_id = v.id and ${inSlice(sql`s.name`)})`;
  else if (view === "size") match = sql`exists (select 1 from appointment_pets ap join pets p on p.id = ap.pet_id
                                                where ap.appointment_id = v.id and ${inSlice(sql`coalesce(p.size_class, 'none')`)})`;
  else if (view === "region") {
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from service_areas where business_id = ${r.biz}`;
    match = inSlice(sql`case when v.zip is null then 'none'
      else coalesce(${n ? areaOf(r.biz, sql`v.zip`) : sql`null`}, ${n ? "outside" : sql`'zip:' || v.zip`}) end`);
  } else match = sql`v.client_id in (select client_id from (${clientClass(r)}) k where ${inSlice(sql`k.kind`)})`;
  const rows = await sql<{ id: string; start_at: Date; name: string; pets: string | null; price: number }[]>`
    select v.id, v.start_at, trim(c.first_name || ' ' || c.last_name) as name,
           (select string_agg(p.name, ', ' order by p.name) from appointment_pets ap join pets p on p.id = ap.pet_id where ap.appointment_id = v.id) as pets,
           v.price
    from (${liveVisits(r)}) v join clients c on c.id = v.client_id
    where ${match} order by v.start_at desc limit 100`;
  return rows.map((x) => ({ id: x.id, href: `/appointments/${x.id}`, when: x.start_at, title: x.name, sub: x.pets ?? "", value: x.price }));
}

/** Money totals for a period: collected (with tips), expected, tips, expenses. */
export async function totals(staff: StaffContext, from: string, to: string) {
  const r = range(staff, from, to);
  const [[pay], [vis], [exp]] = await Promise.all([
    sql<{ collected: number; tips: number; payments: number }[]>`
      select coalesce(sum(amount_cents + tip_cents), 0)::int as collected, coalesce(sum(tip_cents), 0)::int as tips, count(*)::int as payments
      from (${periodPayments(r)}) p`,
    sql<{ expected: number; appts: number; dogs: number; finished: number; clients: number }[]>`
      select coalesce(sum(price), 0)::int as expected, count(*)::int as appts, coalesce(sum(dogs), 0)::int as dogs,
             count(*) filter (where status = 'completed')::int as finished, count(distinct client_id)::int as clients
      from (${liveVisits(r)}) v`,
    sql<{ expenses: number }[]>`
      select coalesce(sum(amount_cents), 0)::int as expenses from expenses where business_id = ${r.biz} and day between ${from} and ${to}`,
  ]);
  return { ...pay, ...vis, ...exp };
}

/** The numbers on the dashboard's cards for one period. */
export async function cardNumbers(staff: StaffContext, from: string, to: string) {
  const r = range(staff, from, to);
  const [t, [extra], [top], newClients] = await Promise.all([
    totals(staff, from, to),
    sql<{ booked: number; no_show: number; ticket_n: number; ticket_sum: number }[]>`
      select count(*) filter (where status <> 'cancelled')::int as booked, count(*) filter (where status = 'no_show')::int as no_show,
             (select count(*) from (${liveVisits(r)}) v where v.status = 'completed' and v.price > 0)::int as ticket_n,
             (select coalesce(sum(p.amount_cents + p.tip_cents), 0) from (${periodPayments(r)}) p
              join appointments a on a.id = p.appointment_id where a.status = 'completed')::int as ticket_sum
      from appointments where business_id = ${r.biz} and start_at >= ${r.start} and start_at < ${r.end}
        and status not in ('declined', 'waitlist')`,
    sql<{ name: string }[]>`
      select s.name from (${liveVisits(r)}) v join appointment_pets ap on ap.appointment_id = v.id
      join appointment_services s on s.appointment_pet_id = ap.id group by s.name order by sum(s.price_cents) desc limit 1`,
    sql<{ n: number }[]>`select count(*)::int as n from clients
      where business_id = ${r.biz} and created_at >= ${r.start} and created_at < ${r.end} and source <> 'import' and not provisional`,
  ]);
  const profit = t.collected - t.expenses;
  return {
    ...t,
    avgTicket: extra.ticket_n ? Math.round(extra.ticket_sum / extra.ticket_n) : 0,
    noShowPct: extra.booked ? Math.round((extra.no_show / extra.booked) * 100) : 0,
    newClients: newClients[0].n,
    topService: top?.name ?? null,
    profit,
    margin: t.collected ? Math.round((profit / t.collected) * 100) : null,
  };
}

/** Lowest, highest and average paid visit, and how many fall in each price band. */
export async function ticketStats(staff: StaffContext, from: string, to: string) {
  const r = range(staff, from, to);
  const rows = await sql<{ id: string; name: string; paid: number }[]>`
    select a.id, trim(c.first_name || ' ' || c.last_name) as name, sum(p.amount_cents + p.tip_cents)::int as paid
    from (${periodPayments(r)}) p join appointments a on a.id = p.appointment_id join clients c on c.id = a.client_id
    where a.status = 'completed' group by a.id, c.first_name, c.last_name having sum(p.amount_cents + p.tip_cents) > 0`;
  const sorted = [...rows].sort((a, b) => a.paid - b.paid);
  const pick = (x?: (typeof rows)[number]) => x ? { value: x.paid, href: `/appointments/${x.id}`, title: x.name } : null;
  // Price bands in cents; the page writes them in the business's currency.
  const BANDS: [number, number][] = [[0, 5000], [5000, 10000], [10000, 15000], [15000, 20000], [20000, Infinity]];
  return {
    avg: rows.length ? Math.round(rows.reduce((n, x) => n + x.paid, 0) / rows.length) : 0,
    count: rows.length,
    min: pick(sorted[0]),
    max: pick(sorted.at(-1)),
    bands: BANDS.map(([lo, hi]) => ({ lo, hi: Number.isFinite(hi) ? hi : null, count: rows.filter((x) => x.paid >= lo && x.paid < hi).length })),
  };
}

/** Tips: the total, the share of what came in, the best tippers and the average tip per payment method. */
export async function tipStats(staff: StaffContext, from: string, to: string) {
  const r = range(staff, from, to);
  const [[sum], top, byMethod] = await Promise.all([
    sql<{ tips: number; all: number }[]>`
      select coalesce(sum(tip_cents), 0)::int as tips, coalesce(sum(amount_cents + tip_cents), 0)::int as all from (${periodPayments(r)}) p`,
    sql<{ id: string; name: string; total: number; visits: number }[]>`
      select c.id, trim(c.first_name || ' ' || c.last_name) as name, sum(p.tip_cents)::int as total,
             count(distinct coalesce(p.appointment_id, p.id))::int as visits
      from (${periodPayments(r)}) p join clients c on c.id = p.client_id
      group by c.id, c.first_name, c.last_name having sum(p.tip_cents) > 0 order by total desc limit 10`,
    sql<{ method: string; avg: number }[]>`
      select method, round(avg(tip_cents))::int as avg from (${periodPayments(r)}) p group by method order by avg desc`,
  ]);
  return {
    total: sum.tips,
    pct: sum.all ? Math.round((sum.tips / sum.all) * 100) : 0,
    topTippers: top.map((x) => ({ ...x, avg: Math.round(x.total / Math.max(x.visits, 1)) })),
    byMethod: byMethod.map((x) => ({ method: methodLabel(x.method), avg: x.avg })),
  };
}

/** Collected and expected for the last n weeks (Monday to Sunday) or months ending with endDay's. */
export async function series(staff: StaffContext, unit: "week" | "month", n: number, endDay: string) {
  const starts: string[] = [];
  if (unit === "week") {
    const wd = new Date(`${endDay}T12:00:00Z`).getUTCDay();
    const monday = addDaysYmd(endDay, -((wd + 6) % 7));
    for (let i = n - 1; i >= 0; i--) starts.push(addDaysYmd(monday, -7 * i));
  } else {
    const [y, m] = endDay.split("-").map(Number);
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(Date.UTC(y, m - 1 - i, 1));
      starts.push(d.toISOString().slice(0, 10));
    }
  }
  const ends = starts.map((s, i) => i + 1 < starts.length ? addDaysYmd(starts[i + 1], -1)
    : unit === "week" ? addDaysYmd(s, 6) : addDaysYmd(new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7), 1)).toISOString().slice(0, 10), -1));
  // One query per measure for the whole span, grouped by week or month (not one per bar).
  const r = range(staff, starts[0], ends.at(-1)!);
  const bucket = (col: Frag) => sql`to_char(date_trunc(${unit}, ${col}), 'YYYY-MM-DD')`;
  const [pay, vis, exp] = await Promise.all([
    sql<{ b: string; v: number }[]>`select ${bucket(sql`p.day at time zone ${r.tz}`)} as b, sum(p.amount_cents + p.tip_cents)::int as v
      from (${periodPayments(r)}) p group by 1`,
    sql<{ b: string; v: number }[]>`select ${bucket(sql`v.start_at at time zone ${r.tz}`)} as b, sum(v.price)::int as v
      from (${liveVisits(r)}) v group by 1`,
    sql<{ b: string; v: number }[]>`select ${bucket(sql`day::timestamp`)} as b, sum(amount_cents)::int as v
      from expenses where business_id = ${r.biz} and day between ${r.from} and ${r.to} group by 1`,
  ]);
  const at = (rows: { b: string; v: number }[], s: string) => rows.find((x) => x.b === s)?.v ?? 0;
  return starts.map((s, i) => ({ start: s, end: ends[i], collected: at(pay, s), expected: at(vis, s), expenses: at(exp, s) }));
}

/** The online booking funnel: page opened → started filling it in → booked. */
export async function funnel(staff: StaffContext, from: string, to: string) {
  const r = range(staff, from, to);
  const [[v], [s], [b]] = await Promise.all([
    sql<{ n: number }[]>`select coalesce(sum(views), 0)::int as n from booking_page_views where business_id = ${r.biz} and day between ${from} and ${to}`,
    sql<{ n: number }[]>`select count(*)::int as n from booking_drafts where business_id = ${r.biz} and created_at >= ${r.start} and created_at < ${r.end}`,
    sql<{ n: number }[]>`select count(*)::int as n from appointments where business_id = ${r.biz} and source = 'online'
                          and created_at >= ${r.start} and created_at < ${r.end}`,
  ]);
  return { views: v.n, started: s.n, booked: b.n };
}

/** Where the money comes from: the 10 ZIP codes with the most expected. */
export async function topZips(staff: StaffContext, from: string, to: string) {
  const r = range(staff, from, to);
  return sql<{ zip: string; visits: number; expected: number }[]>`
    select zip, count(*)::int as visits, sum(price)::int as expected from (${liveVisits(r)}) v
    where zip is not null group by zip order by expected desc, visits desc limit 10`;
}

/** Dogs by breed, the 10 most groomed. */
export async function topBreeds(staff: StaffContext, from: string, to: string) {
  const r = range(staff, from, to);
  return sql<{ breed: string; dogs: number }[]>`
    select coalesce(nullif(trim(p.breed), ''), ${NONE}) as breed, count(*)::int as dogs
    from (${liveVisits(r)}) v join appointment_pets ap on ap.appointment_id = v.id join pets p on p.id = ap.pet_id
    group by 1 order by dogs desc limit 10`;
}

/** Best clients by what they paid in the period. */
export async function topClients(staff: StaffContext, from: string, to: string) {
  const r = range(staff, from, to);
  return sql<{ id: string; name: string; visits: number; spent: number }[]>`
    select c.id, trim(c.first_name || ' ' || c.last_name) as name, count(distinct coalesce(p.appointment_id, p.id))::int as visits,
           sum(p.amount_cents + p.tip_cents)::int as spent
    from (${periodPayments(r)}) p join clients c on c.id = p.client_id
    group by c.id, c.first_name, c.last_name order by spent desc limit 10`;
}

/**
 * Clients who stopped coming: their last visit is older than twice their usual gap between
 * visits (6 weeks when they've had only one), and nothing is booked.
 */
export async function lostClients(staff: StaffContext) {
  return sql<{ id: string; name: string; last: Date; days: number }[]>`
    with v as (
      select client_id, start_at, lag(start_at) over (partition by client_id order by start_at) as prev
      from appointments where business_id = ${staff.businessId} and status = 'completed'),
    c as (
      select client_id, max(start_at) as last,
             coalesce(percentile_cont(0.5) within group (order by extract(epoch from start_at - prev) / 86400), 42) as gap
      from v group by client_id)
    select cl.id, trim(cl.first_name || ' ' || cl.last_name) as name, c.last,
           (extract(epoch from now() - c.last) / 86400)::int as days
    from c join clients cl on cl.id = c.client_id
    where now() - c.last > make_interval(days => (2 * greatest(c.gap, 14))::int)
      and not exists (select 1 from appointments a where a.client_id = c.client_id and a.start_at > now() and a.status = any(${LIVE}))
    order by c.last desc limit 20`;
}

/** Appointments: how many were booked, finished, cancelled, no-show; and how many clients already have their next one. */
export async function appointmentStats(staff: StaffContext, from: string, to: string) {
  const r = range(staff, from, to);
  const [row] = await sql<{ booked: number; finished: number; cancelled: number; no_show: number; clients: number; rebooked: number; hours: number }[]>`
    with a as (select * from appointments where business_id = ${r.biz} and start_at >= ${r.start} and start_at < ${r.end}
               and status not in ('declined', 'waitlist'))
    select count(*) filter (where status = any(${LIVE}))::int as booked,
           count(*) filter (where status = 'completed')::int as finished,
           count(*) filter (where status = 'cancelled')::int as cancelled,
           count(*) filter (where status = 'no_show')::int as no_show,
           count(distinct client_id) filter (where status = 'completed')::int as clients,
           count(distinct client_id) filter (where status = 'completed' and exists (
             select 1 from appointments n where n.client_id = a.client_id and n.start_at > a.start_at and n.status = any(${LIVE})))::int as rebooked,
           coalesce(sum(extract(epoch from end_at - start_at) / 3600) filter (where status = 'completed'), 0)::float as hours
    from a`;
  return row;
}

/**
 * What came in over the period, one bar per day (up to 14 days), week (up to 120) or month,
 * plus the day-by-day values for the trend line. Weeks start on Monday, cut to the period.
 */
export async function periodBars(staff: StaffContext, from: string, to: string) {
  const r = range(staff, from, to);
  const rows = await sql<{ d: string; v: number }[]>`
    select to_char(p.day at time zone ${r.tz}, 'YYYY-MM-DD') as d, sum(p.amount_cents + p.tip_cents)::int as v
    from (${periodPayments(r)}) p group by 1`;
  const byDay = new Map(rows.map((x) => [x.d, x.v]));
  const days: { day: string; value: number }[] = [];
  for (let d = from; d <= to; d = addDaysYmd(d, 1)) days.push({ day: d, value: byDay.get(d) ?? 0 });
  const unit: "day" | "week" | "month" = days.length <= 14 ? "day" : days.length <= 120 ? "week" : "month";
  const keyOf = (d: string) => {
    if (unit === "day") return d;
    if (unit === "month") return `${d.slice(0, 7)}-01`;
    const wd = new Date(`${d}T12:00:00Z`).getUTCDay();
    const monday = addDaysYmd(d, -((wd + 6) % 7));
    return monday < from ? from : monday;
  };
  const buckets: { start: string; end: string; value: number }[] = [];
  for (const x of days) {
    const k = keyOf(x.day);
    const last = buckets.at(-1);
    if (last && last.start === (k < from ? from : k)) { last.value += x.value; last.end = x.day; }
    else buckets.push({ start: k < from ? from : k, end: x.day, value: x.value });
  }
  return { unit, days, buckets };
}

/** The last payments of the period, newest first, with who paid. */
export async function recentPayments(staff: StaffContext, from: string, to: string, n = 5) {
  const r = range(staff, from, to);
  return sql<{ id: string; total: number; tip: number; method: string; day: Date; received_at: Date; name: string | null }[]>`
    select p.id, (p.amount_cents + p.tip_cents)::int as total, p.tip_cents::int as tip, p.method, p.day, p.received_at,
           nullif(trim(concat_ws(' ', c.first_name, c.last_name)), '') as name
    from (${periodPayments(r)}) p left join clients c on c.id = p.client_id
    order by p.day desc, p.received_at desc limit ${n}`;
}
