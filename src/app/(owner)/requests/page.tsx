import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { AlertBanner } from "@/components/alert-banner";
import { requireStaff } from "@/lib/auth";
import { sql } from "@/lib/db";
import { dayLabel, money, phoneLabel, timeLabel, ymd } from "@/lib/format";
import { driveWarningFor, routeStops } from "@/lib/data/appointments";
import { postalPoints } from "@/lib/geo/postal";
import { Button, ButtonLink, Card, Empty, Page, PageHeader } from "@/components/ui";
import { setStatusAction } from "../appointments/actions";
import { listDrafts } from "@/lib/data/abandoned";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Requests") };
}

export default async function RequestsPage() {
  const { t } = await getOwnerI18n();
  const staff = await requireStaff();
  const [rows, reschedules, drafts] = await Promise.all([sql<
    { id: string; start_at: Date; end_at: Date; zip: string | null; staff_id: string; client: string; phone: string;
      address_line: string | null; notes: string | null; pets: string | null; total_cents: number; created_at: Date; new_client: boolean }[]
  >`
    select a.id, a.start_at, a.end_at, a.zip, a.staff_id, a.address_line, a.notes, a.created_at, trim(c.first_name || ' ' || c.last_name) as client, c.phone,
      (c.source = 'online' and c.created_at > a.created_at - interval '1 minute') as new_client,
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
  return (
    <>
      <PageHeader title={t("Booking requests")} back="/today" />
      <Page>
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
          rows.map((r) => (
            <Card key={r.id} className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <Link href={`/appointments/${r.id}`} className="font-semibold underline-offset-2 hover:underline">
                  {r.client}
                </Link>
                {r.new_client && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-strong">{t("New client")}</span>}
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
                  <Button type="submit" kind="danger" className="w-full">{t("Decline")}</Button>
                </form>
                {/* Accepting opens the review: the time can still change before the client is told. */}
                <ButtonLink href={`/requests/${r.id}/accept`} className="w-full">{t("Accept")}</ButtonLink>
              </div>
            </Card>
          ))
        )}

        {waiting > 0 && (
          <AlertBanner href="/abandoned" count={waiting} icon="cart" action={t("See")}
            title={t("{waiting} didn't finish booking online", { waiting })} text={t("A quick call or text often gets the booking.")} />
        )}
      </Page>
    </>
  );
}
