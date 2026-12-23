import { msg, type T } from "@/lib/i18n";
import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { AlertBanner } from "@/components/alert-banner";
import { buttonClass } from "@/components/button-styles";
import { ConfirmButton } from "@/components/confirm-button";
import { requireStaff, type StaffContext } from "@/lib/auth";
import { sql } from "@/lib/db";
import { dayLabel, money, phoneLabel, timeLabel, ymd } from "@/lib/format";
import { driveWarningFor, routeStops } from "@/lib/data/appointments";
import { postalPoints } from "@/lib/geo/postal";
import { Button, Empty, Input, Page, PageHeader, StatusBadge } from "@/components/ui";
import { requestHistory, type RequestOutcome } from "@/lib/data/request-history";
import { setStatusAction } from "../appointments/actions";
import { listDrafts } from "@/lib/data/abandoned";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Requests") };
}

const OUTCOME: Record<RequestOutcome, { label: string; className: string }> = {
  accepted: { label: msg("Accepted"), className: "bg-success-soft text-success" },
  declined: { label: msg("Declined"), className: "bg-danger-soft text-danger" },
  withdrawn: { label: msg("Cancelled by the client"), className: "bg-bg text-muted" },
  expired: { label: msg("Not answered in time"), className: "bg-warn-soft text-warn" },
  closed: { label: msg("Cancelled"), className: "bg-bg text-muted" },
};
const tab = (on: boolean) => `rounded-xl py-2 text-center text-sm font-semibold ${on ? "bg-navy text-white" : "text-muted"}`;

export default async function RequestsPage({ searchParams }: PageProps<"/requests">) {
  const { t } = await getOwnerI18n();
  const staff = await requireStaff();
  const sp = await searchParams;
  const history = sp.tab === "history";
  const [rows, reschedules, drafts] = await Promise.all([sql<
    { id: string; start_at: Date; end_at: Date; zip: string | null; staff_id: string; client: string; phone: string;
      address_line: string | null; notes: string | null; pets: string | null; total_cents: number; created_at: Date; new_client: boolean }[]
  >`
    select a.id, a.start_at, a.end_at, a.zip, a.staff_id, a.address_line, a.notes, a.created_at, trim(c.first_name || ' ' || c.last_name) as client, c.phone,
      (c.provisional or (c.source = 'online' and c.created_at > a.created_at - interval '1 minute')) as new_client,
      (select string_agg(p.name || ' (' || coalesce((select string_agg(s.name, ', ') from appointment_services s
                                                      where s.appointment_pet_id = ap.id), '') || ')', ' · ')
         from appointment_pets ap join pets p on p.id = ap.pet_id where ap.appointment_id = a.id) as pets,
      coalesce((select sum(s.price_cents) from appointment_pets ap join appointment_services s on s.appointment_pet_id = ap.id
        where ap.appointment_id = a.id), 0)::int as total_cents
    from appointments a join clients c on c.id = a.client_id
    where a.business_id = ${staff.businessId} and a.status = 'requested' and a.start_at > now() -- past ones expired
    order by a.start_at`,
  sql<{ id: string; start_at: Date; client: string; phone: string; reschedule_note: string | null }[]>`
    select a.id, a.start_at, a.reschedule_note, trim(c.first_name || ' ' || c.last_name) as client, c.phone
    from appointments a join clients c on c.id = a.client_id
    where a.business_id = ${staff.businessId} and a.reschedule_requested_at is not null
      and a.status in ('requested', 'unconfirmed', 'confirmed') and a.start_at > now()
    order by a.reschedule_requested_at`,
  listDrafts(staff, null, 14),
  ]);
  // Started booking online and haven't booked yet (whether or not they got the message).
  const waiting = drafts.filter((d) => d.status !== "recovered").length;
  const tz = staff.timezone;
  const shell = (children: React.ReactNode) => (
    <>
      <PageHeader title={t("Booking requests")} back="/today" />
      <Page>
        <nav aria-label={t("View")} className="grid grid-cols-2 gap-1 rounded-2xl bg-surface p-1 shadow-[var(--shadow-card)]">
          <Link href="/requests" aria-current={history ? undefined : "page"} className={tab(!history)}>{t("Waiting")} ({rows.length})</Link>
          <Link href="/requests?tab=history" aria-current={history ? "page" : undefined} className={tab(history)}>{t("History")}</Link>
        </nav>
        {children}
      </Page>
    </>
  );
  if (history) {
    return shell(<History staff={staff} t={t} show={sp.show === "accepted" || sp.show === "declined" ? sp.show : null}
      q={typeof sp.q === "string" ? sp.q.slice(0, 80) : ""} />);
  }
  // Too far from the visit before or after it (or one we can't measure), so the groomer sees it before accepting.
  // Loaded once for all the cards: the limit, the stops of those days, and every postal code.
  const [[biz], stops] = await Promise.all([
    sql<{ max_drive_minutes: number }[]>`select max_drive_minutes from businesses where id = ${staff.businessId}`,
    routeStops(staff, rows.map((r) => ({ staffId: r.staff_id, date: ymd(r.start_at, tz) }))),
  ]);
  const points = await postalPoints([...rows.map((r) => r.zip), ...stops.map((s) => s.zip)], staff.region.country);
  const warnings = new Map(rows.map((r) => [
    r.id,
    driveWarningFor(points, r.zip, staff.region.country,
      // Every other stop that day counts, other pending requests too: accepting both would put them side by side.
      stops.filter((s) => s.id !== r.id && s.staff_id === r.staff_id && ymd(s.start_at, tz) === ymd(r.start_at, tz)),
      { start: r.start_at, end: r.end_at }, biz?.max_drive_minutes ?? 35),
  ] as const));
  return shell(
      <>
        {reschedules.length > 0 && (
          <section className="space-y-2">
            <h2 className="section-label">{t("Asked for a different time")}</h2>
            {reschedules.map((r) => (
              <Link key={r.id} href={`/appointments/${r.id}#reschedule`} className="card block space-y-1 border-warn px-4 py-3">
                <p className="font-semibold">{r.client} · <span className="font-normal">{dayLabel(r.start_at, tz)} {timeLabel(r.start_at, tz)}</span></p>
                {r.reschedule_note && <p className="text-sm">&quot;{r.reschedule_note}&quot;</p>}
                <p className="text-sm text-muted">{t("{phoneLabel} · tap to move it", { phoneLabel: phoneLabel(r.phone) })}</p>
              </Link>
            ))}
          </section>
        )}
        {rows.length > 0 && reschedules.length > 0 && <h2 className="section-label">{t("New booking requests")}</h2>}
        {rows.length === 0 ? (
          <Empty title={t("No requests waiting")}>{t("New requests from your booking page show up here.")}</Empty>
        ) : (
          <ul className="space-y-4">
          {rows.map((r) => (
            <li key={r.id} className="card space-y-2 p-4">
              <div className="flex items-baseline justify-between gap-2">
                <Link href={`/appointments/${r.id}`} className="font-semibold underline-offset-2 hover:underline">
                  {r.client}
                </Link>
                {r.new_client && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-strong">{t("First-time requester")}</span>}
              </div>
              <p className="font-medium">
                {dayLabel(r.start_at, tz)} · {timeLabel(r.start_at, tz)}
              </p>
              <p className="text-sm text-muted">{r.pets}</p>
              <p className="text-sm">{r.address_line}</p>
              <p className="text-sm">
                {phoneLabel(r.phone)} · {money(r.total_cents)}
              </p>
              {r.notes && <p className="whitespace-pre-line rounded-xl bg-bg p-2 text-sm">{r.notes}</p>}
              {(() => {
                const w = warnings.get(r.id);
                if (!w) return null;
                const time = timeLabel(w.at, tz);
                const text = w.kind === "far"
                  ? (w.city
                    ? t("~{minutes} min drive from the {time} visit ({city})", { minutes: w.minutes, time, city: w.city })
                    : t("~{minutes} min drive from the {time} visit", { minutes: w.minutes, time }))
                  : t("Can't estimate the drive from {client}'s visit (no map position for its postal code)", { client: w.client });
                return <p className="rounded-xl bg-danger-soft p-2 text-sm font-semibold text-danger">{text}</p>;
              })()}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <form action={setStatusAction.bind(null, r.id, "declined")}>
                  <ConfirmButton question={t("Decline this request? The client gets a text to pick another time.")} className={buttonClass("danger", "w-full")}>
                    {t("Decline")}
                  </ConfirmButton>
                </form>
                <form action={setStatusAction.bind(null, r.id, "unconfirmed")}>
                  <Button type="submit" className="w-full">{t("Accept")}</Button>
                </form>
              </div>
            </li>
          ))}
          </ul>
        )}

        {waiting > 0 && (
          <AlertBanner href="/abandoned" count={waiting} icon="cart" action={t("See")}
            title={t("Unfinished online forms · {n}", { n: waiting })} text={t("A quick call or text often gets the booking.")} />
        )}
      </>
  );
}

/** What was answered: the decision, its date, and the appointment when there is one. */
async function History({ staff, t, show, q }: { staff: StaffContext; t: T; show: "accepted" | "declined" | null; q: string }) {
  const rows = await requestHistory(staff, show, q);
  const tz = staff.timezone;
  const href = (v: string) => `/requests?${new URLSearchParams({ tab: "history", ...(v && { show: v }), ...(q && { q }) })}`;
  return (
    <>
      <form action="/requests" className="flex gap-2">
        <input type="hidden" name="tab" value="history" />
        {show && <input type="hidden" name="show" value={show} />}
        <Input type="search" name="q" defaultValue={q} aria-label={t("Name, phone or pet")} placeholder={t("Name, phone or pet")} className="min-w-0 flex-1" />
        <Button type="submit" kind="secondary" className="shrink-0">{t("Search")}</Button>
      </form>
      <nav aria-label={t("Decision")} className="flex gap-2">
        {([["", msg("All")], ["accepted", msg("Accepted")], ["declined", msg("Declined")]] as const).map(([v, label]) => (
          <Link key={v} href={href(v)} aria-current={v === (show ?? "") ? "true" : undefined}
            className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${v === (show ?? "") ? "border-navy bg-navy text-white" : "border-line bg-surface"}`}>
            {t(label)}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <Empty title={t("No requests here")}>{t("Requests you accept or decline are kept here.")}</Empty>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => {
            const o = OUTCOME[r.outcome];
            const booked = r.outcome === "accepted";
            return (
              <li key={r.id} className="card space-y-1 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/clients/${r.client_id}`} className="min-w-0 truncate text-base font-semibold underline-offset-2 hover:underline">{r.client}</Link>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${o.className}`}>{t(o.label)}</span>
                </div>
                <p>{[r.pets, t("Asked for {when}", { when: `${dayLabel(r.start_at, tz)} ${timeLabel(r.start_at, tz)}` })].filter(Boolean).join(" · ")}</p>
                {r.outcome !== "expired" && (
                  <p className="text-muted">
                    {r.decided_at ? t("Decided {when}", { when: `${dayLabel(r.decided_at, tz)} ${timeLabel(r.decided_at, tz)}` }) : t("Decision date not recorded")}
                  </p>
                )}
                {r.outcome === "declined" && <p className="text-muted">{t("Declined. No appointment was booked.")}</p>}
                {booked && (
                  <p className="flex flex-wrap items-center gap-2">
                    <Link href={`/appointments/${r.id}`} className="font-semibold text-brand">{t("Open appointment")} ›</Link>
                    <StatusBadge status={r.paid ? "paid" : r.status} />
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
