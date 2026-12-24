import { msg, type T } from "@/lib/i18n";
import { Suspense } from "react";
import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { DoneToast, Toast } from "@/components/toast";
import { requireStaff } from "@/lib/auth";
import { sql } from "@/lib/db";
import { closesOnlineBooking, listDay, listDots } from "@/lib/data/appointments";
import { directionsUrl, routeUrl } from "@/lib/directions";
import { addDaysYmd, isYmd, longDayLabel, minutesLabel, money, timeLabel, todayYmd, ymd, zonedToUtc } from "@/lib/format";
import { ButtonLink, Notice, Page, PageHeader, StatusBadge } from "@/components/ui";
import { Chat, ChevronDown, Phone, Pin } from "@/components/icons";
import { StatusButton } from "@/components/status-button";
import { DayMap, RoutePreview, type DayStop } from "@/components/day-map";
import { MenuButton } from "@/components/side-menu";
import { MonthStrip, WeekStrip, monthGridStart, shiftMonth } from "@/components/week-strip";
import { locateStops } from "@/lib/geocode";
import { bestOrder, dayRoute, googleMapsOn } from "@/lib/maps";
import { applyRouteOrderAction } from "./route-actions";
import { GroomerFilter } from "@/components/groomer-filter";
import { listGroomers } from "@/lib/data/staff";
import { alertText, vaccineAlerts } from "@/lib/data/vaccines";
import { closedDays } from "@/lib/data/closed";
import { toggleClockAction } from "../clock-actions";
import { petCodesFor } from "@/lib/data/options";
import { PetCodeChips } from "@/components/chips";
import { AlertBanner } from "@/components/alert-banner";
import { waitlistOpenings } from "@/lib/data/waitlist";
import { fillSummary } from "@/lib/data/fill-gap";
import { todayKpis, type Kpi } from "@/lib/data/kpis";
import { KpiTiles } from "@/components/kpi-tiles";
import { pendingCount } from "@/lib/data/pending";
import { buttonClass } from "@/components/button-styles";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Today") };
}

// The next step on a visit's card, as on the visit page.
const NEXT: Record<string, { to: string; label: string }> = {
  requested: { to: "unconfirmed", label: msg("Accept") },
  unconfirmed: { to: "en_route", label: msg("On my way") },
  confirmed: { to: "en_route", label: msg("On my way") },
  en_route: { to: "in_progress", label: msg("Check in") },
  in_progress: { to: "completed", label: msg("Finish") },
};

// The status on a card's dark header: red until the client confirms (like on the calendar).
const CARD_STATUS: Record<string, { label: string; className: string }> = {
  requested: { label: msg("Requested"), className: "bg-warn text-white" },
  unconfirmed: { label: msg("Unconfirmed"), className: "bg-danger text-white" },
  confirmed: { label: msg("Confirmed"), className: "bg-success text-white" },
  en_route: { label: msg("On the way"), className: "bg-route text-white" },
  in_progress: { label: msg("Checked in"), className: "bg-success text-white" },
  completed: { label: msg("Unpaid"), className: "bg-danger text-white" },
  paid: { label: msg("Paid"), className: "bg-success text-white" },
};

export default async function TodayPage({ searchParams }: PageProps<"/today">) {
  const { t, locale } = await getOwnerI18n();
  const staff = await requireStaff();
  const sp = await searchParams;
  const tz = staff.timezone;
  const today = todayYmd(tz);
  const date = isYmd(sp.date) ? sp.date : today;
  // Everything that only needs the date, in one go. Each query is a trip to the database, and
  // through the host's connection pooler each connection takes one query at a time: fewer
  // queries, sooner the day shows.
  const [day, [{ requests, ...start }], groomers, closed, routeEnds, month, openings, pending] = await Promise.all([
    listDay(staff, date),
    // The small things in one trip: booking requests waiting, the time clock, and for a new
    // account, the first steps (until it has a few visits).
    sql<{ requests: number; clock_enabled: boolean; clocked_since: Date | null; fresh: boolean; logo: boolean; visits: number; setup: boolean; prices: boolean; hours: boolean; shared: boolean; clients: boolean }[]>`
      select (select count(*)::int from appointments a
              where a.business_id = b.id and a.status = 'requested' and a.start_at > now()) as requests,
             b.clock_enabled,
             (select e.in_at from clock_entries e where e.staff_id = ${staff.staffId} and e.out_at is null) as clocked_since,
             b.created_at > now() - interval '30 days' as fresh, b.onboarded_at is null as setup,
             exists (select 1 from business_logos l where l.business_id = b.id) as logo,
             -- Done for real: prices or hours saved after signup, a booking from the page, a client added.
             exists (select 1 from services s where s.business_id = b.id and s.updated_at > b.created_at + interval '1 minute') as prices,
             exists (select 1 from working_hours w join staff st on st.id = w.staff_id
                     where st.business_id = b.id and w.created_at > b.created_at + interval '1 minute') as hours,
             exists (select 1 from appointments a where a.business_id = b.id and a.source = 'online') as shared,
             exists (select 1 from clients c where c.business_id = b.id) as clients,
             (select count(*)::int from appointments a where a.business_id = b.id) as visits
      from businesses b where b.id = ${staff.businessId}`,
    listGroomers(staff, { activeOnly: true }),
    closedDays(staff.businessId, date, date),
    // Where each groomer's day starts and ends: Settings → Team → Van and route.
    sql<{ id: string; start_address: string | null; end_address: string | null }[]>`
      select id, start_address, end_address from staff where business_id = ${staff.businessId}`,
    // Dots: visits on each day of the month grid around the date (it contains the date's week).
    listDots(staff, monthGridStart(date), 42),
    // Spots that opened for someone on the waitlist.
    waitlistOpenings(staff),
    staff.can.payments ? pendingCount(staff) : 0,
  ]);
  // A route is one groomer's day: yours unless another one (or all) is picked.
  // Without "see every groomer's visits", only their own route.
  const groomer = !staff.can.all_appointments ? staff.staffId : sp.groomer === "all" ? null
    : groomers.some((g) => g.id === sp.groomer) ? (sp.groomer as string)
      : groomers.length > 1 ? staff.staffId : null;
  const all = groomer ? day.filter((a) => a.staff_id === groomer) : day;
  const stops = all.filter((a) => !["cancelled", "no_show"].includes(a.status));
  const ends = routeEnds.find((e) => e.id === (groomer ?? staff.staffId));
  // Driving minutes from Google (only with its key): from the day's start to stop 1, between
  // stops, and from the last stop to the day's end. The stops are placed on the map first.
  const [vaccines, codes, road] = await Promise.all([
    vaccineAlerts(staff, stops.flatMap((s) => s.pets.map((p) => p.id)), date),
    petCodesFor(stops.flatMap((s) => s.pets.map((p) => p.id))),
    locateStops(stops, staff.region.country).then(() => stops.length === 0 ? null : dayRoute([
      ...(ends?.start_address ? [{ address: ends.start_address }] : []),
      ...stops.map((s) => ({ address: s.address_line, lat: s.lat, lng: s.lng })),
      ...(ends?.end_address ? [{ address: ends.end_address }] : []),
    ])),
  ]);
  const dropped = all.filter((a) => ["cancelled", "no_show"].includes(a.status));
  const route = routeUrl(
    [...stops.map((s) => ({ address: s.address_line, lat: s.lat, lng: s.lng })), ...(ends?.end_address ? [{ address: ends.end_address }] : [])],
    ends?.start_address ? { address: ends.start_address } : null,
  );
  // "Find the best order": only for a day not started yet, from where the day starts
  // (and back to where it ends, or home).
  const canOptimize = googleMapsOn() && stops.length >= 2 && stops.every((s) => ["requested", "unconfirmed", "confirmed"].includes(s.status));
  const optimizing = canOptimize && sp.optimize === "1" && !!ends?.start_address;
  const stopPlace = (s: (typeof stops)[number]) => ({ address: s.address_line, lat: s.lat, lng: s.lng });
  const [best, now] = optimizing ? await Promise.all([
    bestOrder({ address: ends!.start_address }, stops.map(stopPlace), { address: ends!.end_address ?? ends!.start_address }),
    dayRoute([{ address: ends!.start_address }, ...stops.map(stopPlace), { address: ends!.end_address ?? ends!.start_address }]),
  ]) : [null, null];
  const legs = road?.minutes ?? null;
  const driveTo = (i: number) => (legs ? legs[i + (ends?.start_address ? 1 : 0) - 1] ?? null : null);
  const driving = legs?.reduce((a, b) => a + b, 0) ?? null;
  // The stops as a list; the map is its own view.
  const view = sp.view === "map" ? "map" : "list";
  // The dates on top: one week, or the whole month when opened (▾).
  const monthOpen = sp.cal === "1";
  const shown = month
    .filter((a) => (!groomer || a.staff_id === groomer) && !["cancelled", "no_show"].includes(a.status));
  const dotsOn = (d: string) => shown.filter((a) => ymd(a.start_at, tz) === d).length;
  const q = (extra: Record<string, string>) => {
    const params = new URLSearchParams({ date, groomer: groomer ?? "all", ...(view === "map" ? { view } : {}), ...(monthOpen ? { cal: "1" } : {}), ...extra });
    for (const [k, v] of [...params]) if (!v) params.delete(k);
    return `/today?${params}`;
  };
  const calendarDay = `/calendar?view=day&date=${date}${groomer ? `&groomer=${groomer}` : ""}`;
  const noZip = t("No ZIP code: online booking is closed around this visit. Add the ZIP to the client's address.");
  const cards: DayStop[] = stops.map((s, i) => {
    const next = s.paid ? null : NEXT[s.status] ?? null;
    return {
      id: s.id, n: i + 1, lat: s.lat, lng: s.lng,
      time: `${timeLabel(s.start_at, tz)} – ${timeLabel(s.end_at, tz)}`,
      status: ((st) => ({ ...st, label: t(st.label).toLocaleUpperCase(locale) }))(CARD_STATUS[s.paid ? "paid" : s.status] ?? { label: s.status, className: "bg-white/20" }),
      done: s.status === "completed",
      client: s.client_name,
      initials: s.client_name.split(/\s+/).map((w) => w[0] ?? "").slice(0, 2).join("").toUpperCase(),
      isNew: s.client_new,
      pets: s.pets.map((p) => [p.name, p.breed].filter(Boolean).join(" · ")).join(", "),
      phone: s.client_phone,
      address: s.address_line,
      directions: s.address_line || s.lat != null ? directionsUrl({ address: s.address_line, lat: s.lat, lng: s.lng }) : null,
      next: next && { ...next, label: t(next.label) },
      drive: driveTo(i) != null ? `${t("{duration} drive", { duration: t(minutesLabel(driveTo(i)!)) })}` : null,
      codes: s.pets.flatMap((p) => codes.get(p.id) ?? []).map((c) => ({ label: c.label, color: c.color })),
      alerts: s.pets.flatMap((p) => vaccines.filter((v) => v.pet_id === p.id).map((v) => `${p.name}: ${alertText(v)}`)),
      warning: closesOnlineBooking(s) ? noZip : null,
    };
  });
  // The free slots and the numbers take a few more trips to the database: they start once the
  // day's own queries are done (not competing with them for connections) and stream in after.
  const fill = fillSummary(staff, date);
  const kpis = staff.can.reports && date === today ? todayKpis(staff, today) : Promise.resolve(null);
  for (const p of [fill, kpis]) p.catch(() => null); // (a failure shows where they're drawn)
  const tiles = (className?: string) => (
    <Suspense fallback={null}><Tiles kpis={kpis} t={t} today={today} className={className} /></Suspense>
  );
  // Today leads with the visit that's next: the first one not done (a request still waiting for an
  // answer isn't a stop to drive to). The map opens on it too; with every visit done, on the last
  // one. Other days open on their first visit.
  const nextUp = date === today ? stops.findIndex((s) => !["completed", "requested"].includes(s.status)) : -1;
  const allDone = date === today && stops.length > 0 && stops.every((s) => s.status === "completed");
  const startCard = nextUp !== -1 ? nextUp : allDone ? stops.length - 1 : 0;
  const rest = stops.map((s, i) => ({ s, i })).filter(({ i }) => i !== nextUp);
  const groups = date === today
    ? [{ name: t("Stops"), title: t("Later today"), list: rest.filter(({ s }) => s.status !== "completed") }, { name: t("Completed"), title: t("Completed"), list: rest.filter(({ s }) => s.status === "completed") }]
    : [{ name: t("Stops"), title: t("Stops"), list: rest }];
  const stopProps = (s: ListedVisit, i: number): StopProps => ({
    s, n: i + 1, t, tz, drive: driveTo(i), fromStart: i === 0, codes, warning: closesOnlineBooking(s) ? noZip : null,
    alerts: s.pets.flatMap((p) => vaccines.filter((v) => v.pet_id === p.id).map((v) => ({ text: `${p.name}: ${alertText(v)}`, expired: v.expired }))),
  });
  // "Wed, Dec 23"
  const dayName = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const expected = stops.reduce((sum, s) => sum + s.total_cents, 0);
  const done = stops.filter((s) => s.status === "completed").length;

  const spots = new Set(openings.map((o) => o.entry_id)).size;
  // ---- The pieces both views (stops and map) show.
  const clock = start.clock_enabled && date === today && (
    <form action={toggleClockAction} className="flex min-h-14 items-center justify-between gap-3">
      <span className="text-[15px]">{start.clocked_since ? <>{t("Clocked in since")}{" "} <strong>{timeLabel(start.clocked_since, tz)}</strong></> : t("Not clocked in")}</span>
      <button type="submit" className={buttonClass("secondary")}>{start.clocked_since ? t("Clock out") : t("Clock in")}</button>
    </form>
  );
  const requestsText = t("Booking requests · {n} waiting", { n: requests });
  const showPending = pending > 0 && date === today;
  const pendingRow = showPending && (
    <Link href="/pending" className="flex min-h-12 items-center justify-between gap-3 text-[15px] font-semibold text-danger">
      <span>{t("Visits to close or collect · {n}", { n: pending })}</span>
      <span aria-hidden>›</span>
    </Link>
  );
  const notices = (sp.denied || closed.has(date)) && (
    <div className="space-y-2">
      {sp.denied && <Notice kind="warn">{t("Your role can't open that page. Ask the owner if you need it.")}</Notice>}
      {closed.has(date) && <Notice kind="warn">{t("Closed · {name}. Clients can't book online.", { name: closed.get(date) })}</Notice>}
    </div>
  );
  const waitlistRow = openings.length > 0 && (
    <AlertBanner href="/waitlist" count={spots} icon="bell" action={t("See")} compact
      title={t("A spot opened · {n} on the waitlist", { n: spots })} text={t("Text or book them")} />
  );
  const groomerFilter = (
    <GroomerFilter groomers={staff.can.all_appointments ? groomers : []} current={groomer}
      href={(g) => q({ groomer: g ?? "all" })} />
  );
  const arrow = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl text-brand hover:bg-soft";
  const dates = (
    <>
      <div className="flex items-center gap-1">
        <Link href={q({ date: monthOpen ? shiftMonth(date, -1) : addDaysYmd(date, -1) })}
          aria-label={monthOpen ? t("Previous month") : t("Previous day")} className={arrow}>‹</Link>
        <Link href={q({ cal: monthOpen ? "" : "1" })} aria-expanded={monthOpen}
          aria-label={monthOpen ? t("Show one week") : t("Show the whole month")}
          className="flex min-w-0 flex-1 items-center min-h-11 justify-center gap-1.5 font-bold">
          <span className="truncate">{monthOpen
            ? new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })
            : longDayLabel(zonedToUtc(date, "12:00", tz), tz)}</span>
          <span aria-hidden className="text-brand">{monthOpen ? "▴" : "▾"}</span>
        </Link>
        <Link href={q({ date: monthOpen ? shiftMonth(date, 1) : addDaysYmd(date, 1) })}
          aria-label={monthOpen ? t("Next month") : t("Next day")} className={arrow}>›</Link>
        {date !== today && <Link href={q({ date: today })} className="flex min-h-11 shrink-0 items-center px-2 text-sm font-semibold text-link">{t("Today")}</Link>}
      </div>
      {monthOpen ? (
        <MonthStrip date={date} today={today} dots={dotsOn} href={(d) => q({ date: d, ...(view === "list" ? { cal: "" } : {}) })}
          monthHref={(n) => q({ date: shiftMonth(date, n) })} />
      ) : (
        <WeekStrip date={date} today={today} dots={dotsOn} href={(d) => q({ date: d })} />
      )}
    </>
  );
  const getStarted = staff.role === "owner" && start && !(start.logo && start.prices && start.hours && start.shared && start.clients) && (sp.welcome === "1" || start.setup || (start.fresh && start.visits < 3)) && (
    <section aria-label={t("Get started")} className="space-y-3 border-b border-line pb-4">
      <p className="text-[17px] font-bold">{t("Set up your account in a few minutes")}</p>
      {start.setup && <a href="/welcome" className="flex min-h-13 items-center justify-center rounded-xl bg-brand font-semibold text-white">{t("Continue setup")} ›</a>}
      <ol className="text-[15px]">
        {[
          { done: start.logo, href: "/settings/business", label: t("Add your logo, address and phone") },
          { done: start.prices, href: "/settings/services", label: t("Check your services and prices") },
          { done: start.hours, href: "/settings/hours", label: t("Set your working hours") },
          { done: start.shared, href: "/settings/booking", label: t("Share your booking link with clients") },
          { done: start.clients, href: "/settings/import", label: t("Bring your clients from another app") },
        ].map((x) => (
          <li key={x.href}>
            <Link href={x.href} className="flex min-h-11 items-center gap-2 font-semibold text-link">
              <span aria-hidden className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${x.done ? "bg-success text-white" : "border border-line"}`}>{x.done ? "✓" : ""}</span>
              {x.label} ›
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
  const toasts = (
    <>
      <DoneToast kind={typeof sp.done === "string" ? sp.done : undefined} />
      {sp.reordered === "1" && <Toast>{t("The visits are in the new order, with their new times.")}</Toast>}
    </>
  );
  const row = "flex min-h-13 items-center justify-between gap-3 text-[15px] font-semibold text-ink";
  const orderLink = canOptimize && sp.optimize !== "1" && (
    <Link href={q({ optimize: "1" })} className={row}>{t("Find the best order")}<span aria-hidden>›</span></Link>
  );
  const bestRoute = sp.optimize === "1" && canOptimize && (
    <section aria-label={t("Best order")} className="space-y-3 rounded-xl border border-line p-4">
      {!ends?.start_address ? (
        <p className="text-sm">{t("Set where your day starts (Settings → Team → your name → Van and route) to find the best order.")}</p>
      ) : !best || !now ? (
        <p className="text-sm">{t("Google couldn't work out the route right now. Try again in a minute.")}</p>
      ) : (() => {
        const before = now.minutes.reduce((a, b) => a + b, 0);
        const after = best.minutes.reduce((a, b) => a + b, 0);
        const same = best.order.every((v, i) => v === i);
        const ordered = best.order.map((i) => stops[i]);
        if (same || after >= before) return <p className="font-semibold">{t("Your order is already the best one ({minutesLabel} of driving).", { minutesLabel: t(minutesLabel(before)) })}</p>;
        return (
          <>
            <p className="font-bold">{t("This order saves {minutesLabel} of driving", { minutesLabel: t(minutesLabel(before - after)) })}</p>
            <p className="text-sm text-muted">{t("{minutesLabel} now → {minutesLabel2}, from the start of your day and back.", { minutesLabel: t(minutesLabel(before)), minutesLabel2: t(minutesLabel(after)) })}</p>
            <ol className="space-y-1 text-sm">
              {ordered.map((s, i) => (
                <li key={s.id} className="flex gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-navy text-[11px] font-bold text-white">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate"><strong>{s.client_name}</strong>{s.city && <span className="text-muted"> · {s.city}</span>}</span>
                  <span className="shrink-0 text-muted">{t("{i}min", { i: best.minutes[i] })}</span>
                </li>
              ))}
            </ol>
            <a href={routeUrl([...ordered.map(stopPlace), ...(ends.end_address ? [{ address: ends.end_address }] : [])], { address: ends.start_address }) ?? "#"}
              target="_blank" rel="noopener" className={buttonClass("secondary", "w-full")}>
              {t("Open this route in Google Maps ↗")}
            </a>
            <form action={applyRouteOrderAction.bind(null, date)} className="space-y-2">
              <input type="hidden" name="order" value={ordered.map((s) => s.id).join(",")} />
              <input type="hidden" name="drive" value={best.minutes.slice(0, ordered.length).join(",")} />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="notify" defaultChecked className="h-4 w-4" /> {" "}{t("Text the clients their new time")}
              </label>
              <button type="submit" className={buttonClass("primary", "w-full")}>
                {t("Use this order (moves the times)")}
              </button>
            </form>
          </>
        );
      })()}
      {sp.clash === "1" && <Notice kind="error">{t("Another visit is in the way of a new time. Move it first, or open the route in Google Maps only.")}</Notice>}
      <Link href={q({ optimize: "" })} className="flex min-h-11 items-center justify-center text-sm font-semibold text-muted">{t("Close")}</Link>
    </section>
  );
  // Off the route but still here, so a visit never just disappears: tap to see or restore it.
  const offRoute = dropped.length > 0 && (
    <section className="space-y-2">
      <h2 className="text-[17px] font-bold">{t("Cancelled or no-show")}</h2>
      <ul className="divide-y divide-line border-y border-line">
        {dropped.map((s) => (
          <li key={s.id}>
            <Link href={`/appointments/${s.id}`} className="flex items-center gap-3 py-3 text-muted">
              <span className="w-16 shrink-0 text-sm font-semibold">{timeLabel(s.start_at, tz)}</span>
              <span className="min-w-0 flex-1 truncate">{s.client_name}</span>
              <StatusBadge status={s.status} plain />
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">{t("Marked by mistake? Open it and tap Restore.")}</p>
    </section>
  );
  const summary = (
    <p className="text-sm text-muted">
      <strong className="font-semibold text-ink">{stops.length === 1 ? t("1 stop") : t("{n} stops", { n: stops.length })}</strong>
      {" "}{t("· {done}/{n} done", { done, n: stops.length })}
      {driving != null && <> · {t("{duration} drive", { duration: t(minutesLabel(driving)) })}</>}
    </p>
  );

  // ---- The map with the visits as cards, on the whole screen.
  if (view === "map" && stops.length > 0) return (
    <>
      <PageHeader
        title={date === today ? t("Today") : t("Route")}
        action={<ButtonLink href={`/appointments/new?date=${date}`}>{t("Book")}</ButtonLink>}
      />
      <Page>
        {(requests > 0 || showPending || waitlistRow) && (
          <nav aria-label={t("Pending")} className="-my-2 divide-y divide-line">
            {requests > 0 && (
              <Link href="/requests" className={row}><span>{requestsText}</span><span aria-hidden>›</span></Link>
            )}
            {pendingRow}
            {waitlistRow}
          </nav>
        )}
        {clock}
        {notices}
        {groomerFilter}
        {dates}
        <div className="space-y-2">
          {summary}
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <nav aria-label={t("View")} className="flex rounded-xl border border-control p-0.5">
              {(["list", "map"] as const).map((v) => (
                <Link key={v} href={q({ view: v === "map" ? "map" : "" })} aria-current={v === view ? "page" : undefined}
                  className={`flex min-h-11 items-center rounded-[10px] px-4 font-semibold ${v === view ? "bg-brand text-white" : "text-muted"}`}>
                  {v === "map" ? t("Map") : t("Stops")}
                </Link>
              ))}
            </nav>
            <Link href={calendarDay} className="flex min-h-11 items-center font-semibold text-link">{t("Open day in Calendar")}</Link>
          </div>
        </div>
        {getStarted}
        {toasts}
        {orderLink}
        {bestRoute}
        <div className="-mx-4 -mb-24">
          <DayMap stops={cards} path={road?.path} route={route} compact={monthOpen} start={startCard}
            overlay={<Suspense fallback={<span />}><FillLink fill={fill} date={date} t={t} overlay /></Suspense>} />
        </div>
        {/* The map's -mb-24 lets the cards reach down; this keeps whatever comes below it (the tiles,
            "Cancelled or no-show") under the cards, whether or not the tiles show. */}
        <div aria-hidden className="h-24" />
        {tiles("mt-4")}
        {offRoute}
      </Page>
    </>
  );

  // ---- Today: the route on top, and a white panel with the next stop and the rest of the day.
  const float = "flex h-11 items-center justify-center rounded-xl bg-surface font-semibold text-ink shadow-float hover:bg-soft";
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 pb-28 lg:has-[[data-map]]:grid lg:has-[[data-map]]:max-w-none lg:has-[[data-map]]:grid-cols-[minmax(0,1fr)_30rem] lg:has-[[data-map]]:items-start lg:has-[[data-map]]:pb-0">
      <RoutePreview stops={cards} path={road?.path} current={nextUp !== -1 ? stops[nextUp].id : undefined}>
        <header className="flex items-center gap-2 px-4 pt-4">
          <MenuButton floating />
          <div className="flex min-w-0 flex-1 justify-center">
            <div className="flex min-w-0 rounded-xl bg-surface shadow-float">
              <Link href={q({ date: addDaysYmd(date, -1), cal: "" })} aria-label={t("Previous day")} className={`${arrow} max-[374px]:hidden`}>‹</Link>
              {/* The days: the week, and the whole month with ▾. Another day closes it. */}
              <details key={`${date}${monthOpen}`} open={monthOpen}>
                <summary aria-label={`${date === today ? `${t("Today")}, ` : ""}${dayName}. ${t("Change date")}`}
                  className="flex h-11 cursor-pointer list-none items-center gap-1 whitespace-nowrap rounded-xl px-1.5 text-[15px] font-semibold max-[374px]:px-4 [&::-webkit-details-marker]:hidden">
                  <h1>{date === today && <span className="sr-only">{t("Today")}, </span>}{dayName}</h1>
                  <ChevronDown size={16} />
                </summary>
                <div className="absolute inset-x-4 top-[4.25rem] z-30 mx-auto max-w-md rounded-xl border border-line bg-surface p-3 shadow-float">{dates}</div>
              </details>
              <Link href={q({ date: addDaysYmd(date, 1), cal: "" })} aria-label={t("Next day")} className={`${arrow} max-[374px]:hidden`}>›</Link>
            </div>
          </div>
          <span className="header-book shrink-0"><ButtonLink href={`/appointments/new?date=${date}`} className="shadow-float">{t("Book")}</ButtonLink></span>
        </header>
        {(requests > 0 || stops.length > 0) && (
          <div className="flex items-center justify-between gap-2 px-4 pt-2.5 text-sm">
            {requests > 0 ? <Link href="/requests" className={`${float} min-w-0 px-3.5`}><span className="truncate">{requestsText}</span></Link> : <span />}
            {stops.length > 0 && <Link href={q({ view: "map" })} className={`${float} shrink-0 px-3.5`}>{t("Map")}</Link>}
          </div>
        )}
      </RoutePreview>
      <div className="relative z-10 space-y-6 bg-surface px-5 pt-5 [[data-map]+&]:-mt-[18px] [[data-map]+&]:rounded-t-[18px] lg:[[data-map]+&]:mt-0 lg:[[data-map]+&]:min-h-dvh lg:[[data-map]+&]:rounded-none lg:[[data-map]+&]:border-s lg:[[data-map]+&]:border-line lg:[[data-map]+&]:pb-28">
        {notices}
        {(showPending || waitlistRow) && (
          <nav aria-label={t("Pending")} className="-mt-3 mb-4! divide-y divide-line border-b border-line">
            {pendingRow}
            {waitlistRow}
          </nav>
        )}
        {getStarted}
        {toasts}
        {bestRoute}
        {stops.length === 0 && (
          <section className="py-6">
            <h2 className="text-[17px] font-bold">{t("No stops on this date")}</h2>
            <p className="mt-1 flex flex-wrap gap-x-5 text-[15px] font-semibold text-link">
              <Link href={`/appointments/new?date=${date}`} className="flex min-h-11 items-center">{t("Book one")}</Link>
              <Link href={calendarDay} className="flex min-h-11 items-center">{t("Open day in Calendar")}</Link>
            </p>
          </section>
        )}
        {allDone && <p role="status" className="text-[17px] font-bold text-success">{t("All stops complete")}</p>}
        {nextUp !== -1 && (
          <NextStop {...stopProps(stops[nextUp], nextUp)} />
        )}
        {groups.filter((g) => g.list.length > 0).map((g, i) => (
          <section key={g.name} aria-label={g.name}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 pb-2">
              <h2 className="text-[17px] font-bold">{g.title}</h2>
              {i === 0 && summary}
            </div>
            <ol className="divide-y divide-line border-y border-line">
              {g.list.map(({ s, i }) => <li key={s.id}><StopRow {...stopProps(s, i)} price={staff.can.reports ? money(s.total_cents) : null} /></li>)}
            </ol>
          </section>
        ))}
        {ends?.end_address && legs && stops.length > 0 && (
          <p className="text-sm text-muted">{t("{minutesLabel} drive back to the end of the day", { minutesLabel: t(minutesLabel(legs.at(-1)!)) })}</p>
        )}
        <div className="divide-y divide-line border-y border-line empty:hidden">
          {stops.length > 0 && route && (
            <a href={route} target="_blank" rel="noopener" className={row}>{t("Open the whole route in Google Maps")}<span aria-hidden>›</span></a>
          )}
          {orderLink}
          {stops.length > 0 && <Link href={calendarDay} className={row}>{t("Open day in Calendar")}<span aria-hidden>›</span></Link>}
          <Suspense fallback={null}><FillLink fill={fill} date={date} t={t} /></Suspense>
          {clock}
        </div>
        {groomerFilter}
        {/* The day's numbers, after the work. Money only for those who see Reports. */}
        {stops.length > 0 && (staff.can.reports || driving != null) && (
          <dl className="grid grid-cols-2 gap-4">
            {staff.can.reports && <Stat label={t("Expected")} value={money(expected)} />}
            {driving != null && <Stat label={t("Driving")} value={t(minutesLabel(driving))} />}
          </dl>
        )}
        {tiles()}
        {offRoute}
      </div>
    </main>
  );
}

type ListedVisit = Awaited<ReturnType<typeof listDay>>[number];

type StopProps = {
  s: ListedVisit; n: number; t: T; tz: string; drive: number | null; fromStart: boolean;
  codes: Awaited<ReturnType<typeof petCodesFor>>; alerts: { text: string; expired: boolean }[]; warning: string | null;
};

/** Who the visit is for: pets (each opens its care card) with codes and services, the address, and what to watch for. */
function StopDetails({ s, t, codes, alerts, warning, drive }: Pick<StopProps, "s" | "t" | "codes" | "alerts" | "warning"> & { drive?: string | null }) {
  return (
    <>
      {s.pets.map((p) => (
        <Link key={p.id} href={`/clients/${s.client_id}/pets/${p.id}/care`} className="flex min-h-11 min-w-11 items-center text-[15px]">
          <span className="min-w-0">
            <span className="font-semibold text-link">{p.name}</span>{" "}
            <PetCodeChips codes={codes.get(p.id)} />
            {p.services.length > 0 && <span className="text-muted"> · {p.services.join(", ")}</span>}
          </span>
        </Link>
      ))}
      <p className="break-words text-sm text-muted">{s.address_line ?? t("No address")}{drive && <> · {drive}</>}</p>
      {alerts.map((a) => <p key={a.text} className={`text-sm font-semibold ${a.expired ? "text-danger" : "text-warn"}`}>{a.text}</p>)}
      {warning && <p className="text-sm font-semibold text-warn">{warning}</p>}
    </>
  );
}

const driveText = ({ drive, fromStart, t }: Pick<StopProps, "drive" | "fromStart" | "t">) =>
  drive == null ? null : `${t("{minutesLabel} drive", { minutesLabel: t(minutesLabel(drive)) })}${fromStart ? t(" from the start") : ""}`;

/**
 * The stop to go to now: how far it is (or when, with no driving time), who, and one big button with
 * the next step; directions, text and call right under it.
 */
function NextStop(props: StopProps) {
  const { s, n, t, tz, drive } = props;
  const step = s.paid ? null : NEXT[s.status] ?? null;
  // Its time is over and it was never closed: most likely done, so that's offered first-hand.
  const over = ["unconfirmed", "confirmed", "en_route"].includes(s.status) && s.end_at.getTime() < new Date().getTime();
  const quick = buttonClass("secondary", "min-w-0 flex-auto px-2!");
  const big = "text-[28px] font-bold leading-tight tracking-tight";
  const icon = "shrink-0 max-[359px]:hidden";
  return (
    <section aria-label={t("Next stop")}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div>
          {drive != null ? (
            <>
              <p className={big}>{driveText({ ...props, fromStart: false })}</p>
              <p className="text-[15px] text-muted">{timeLabel(s.start_at, tz)} – {timeLabel(s.end_at, tz)}</p>
            </>
          ) : (
            <>
              <p className={big}>{timeLabel(s.start_at, tz)}</p>
              <p className="text-[15px] text-muted">– {timeLabel(s.end_at, tz)}</p>
              <p className="text-sm text-muted">{t("Drive time unavailable")}</p>
            </>
          )}
        </div>
        <div className="min-w-0 sm:text-end">
          <Link href={`/appointments/${s.id}`} className="-mt-1.5 flex min-h-11 items-center gap-2 break-words text-[17px] font-semibold leading-snug underline-offset-2 hover:underline">
            <StopNumber n={n} current />
            <span className="min-w-0">{s.client_name}</span>
          </Link>
          <StatusBadge status={s.paid ? "paid" : s.status} plain />
        </div>
      </div>
      <div className="mt-1 space-y-0.5"><StopDetails {...props} drive={null} /></div>
      {over && <p className="mt-2 text-sm font-semibold text-warn">{t("This time has passed. If it's finished, mark it done.")}</p>}
      <div className="mt-4 space-y-2.5">
        {over && <StatusButton id={s.id} to="completed" label={t("Mark done")} className="min-h-14 w-full text-[17px]!" />}
        {step && <StatusButton id={s.id} to={step.to} label={t(step.label)} kind={over ? "secondary" : "primary"} className={over ? "w-full" : "min-h-14 w-full text-[17px]!"} />}
        <div className="flex gap-2">
          {s.address_line || s.lat != null ? (
            <a href={directionsUrl({ address: s.address_line, lat: s.lat, lng: s.lng })} target="_blank" rel="noreferrer" className={quick}>
              <Pin size={17} className={icon} /> {t("Directions")}
            </a>
          ) : null}
          <a href={`sms:${s.client_phone}`} className={quick}><Chat size={17} className={icon} /> {t("Text")}</a>
          <a href={`tel:${s.client_phone}`} className={quick}><Phone size={17} className={icon} /> {t("Call")}</a>
        </div>
      </div>
    </section>
  );
}

/** Another stop of the day: one row, with the same facts and quick actions as text links. */
function StopRow(props: StopProps & { price: string | null }) {
  const { s, n, t, tz, price } = props;
  const quick = "flex min-h-11 min-w-11 items-center text-link";
  return (
    <div className="flex gap-3 pt-3">
      <StopNumber n={n} done={s.status === "completed"} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-[15px] font-semibold">{timeLabel(s.start_at, tz)} – {timeLabel(s.end_at, tz)}</span>
          <StatusBadge status={s.paid ? "paid" : s.status} plain />
        </div>
        <div className="flex items-center justify-between gap-3 text-base font-semibold">
          <Link href={`/appointments/${s.id}`} className="flex min-h-11 min-w-11 items-center break-words underline-offset-2 hover:underline">{s.client_name}</Link>
          {price && <span className="shrink-0 text-[15px]">{price}</span>}
        </div>
        <StopDetails {...props} drive={driveText(props)} />
        <div className="flex flex-wrap gap-x-6 text-[15px] font-semibold">
          {(s.address_line || s.lat != null) && (
            <a href={directionsUrl({ address: s.address_line, lat: s.lat, lng: s.lng })} target="_blank" rel="noreferrer" className={quick}>{t("Directions")}</a>
          )}
          <a href={`sms:${s.client_phone}`} className={quick}>{t("Text")}</a>
          <a href={`tel:${s.client_phone}`} className={quick}>{t("Call")}</a>
        </div>
      </div>
    </div>
  );
}

/** The stop's number, in the color of its pin on the map. */
function StopNumber({ n, current = false, done = false }: { n: number; current?: boolean; done?: boolean }) {
  return (
    <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white ${
      current ? "bg-brand" : done ? "bg-success" : "bg-muted"}`}>{n}</span>
  );
}

// The month's revenue, the week's occupancy and overdue clients: on today's date, for those who see Reports.
async function Tiles({ kpis, t, today, className }: { kpis: Promise<Kpi[] | null>; t: T; today: string; className?: string }) {
  const list = await kpis;
  if (!list) return null;
  return (
    <section aria-label={t("Your numbers")} className={className}>
      <KpiTiles kpis={list} t={t} today={today} labels={{ occupancy: msg("Occupancy this week") }} />
    </section>
  );
}

// Free time on a day that hasn't passed, and how many clients could fill it: a card, or a pill on the map.
async function FillLink({ fill, date, t, overlay = false }: {
  fill: Promise<{ slots: number; nearby: number } | null>; date: string; t: T; overlay?: boolean;
}) {
  const f = await fill;
  if (!f) return overlay ? <span /> : null;
  const text = t("{n} free slots · {m} clients nearby", { n: f.slots, m: f.nearby });
  return overlay
    ? <Link href={`/fill/${date}`} className="flex min-h-11 min-w-0 items-center rounded-xl bg-surface px-3 text-sm font-semibold text-ink shadow-float"><span className="truncate">{text} ›</span></Link>
    : <Link href={`/fill/${date}`} className="flex min-h-13 items-center justify-between gap-3 text-[15px] font-semibold text-ink">{text}<span aria-hidden>›</span></Link>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-[17px] font-bold">{value}</dd>
    </div>
  );
}
