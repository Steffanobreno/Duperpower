import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { clientHistory, fullName, getClient } from "@/lib/data/clients";
import { CLIENT_SHOWS, clientShow, countFor } from "@/lib/client-appointments";
import { dayLabel, isUuid, money, timeLabel } from "@/lib/format";
import { Empty, Page, PageHeader, StatusBadge } from "@/components/ui";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Appointments") };
}

/** All of one client's appointments, filtered like the number tapped on their profile. */
export default async function ClientAppointmentsPage({ params, searchParams }: PageProps<"/clients/[id]/appointments">) {
  const { t } = await getOwnerI18n();
  const staff = await requireStaff();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const show = clientShow((await searchParams).show);
  const [client, history] = await Promise.all([getClient(staff, id), clientHistory(staff, id, 2000)]);
  if (!client) notFound();
  const list = history.filter(show.test);
  // Coming up: the soonest first. Anything else: the most recent first.
  if (show.key === "upcoming") list.reverse();
  const total = list.reduce((s, a) => s + a.total_cents, 0);
  const tz = staff.timezone;

  return (
    <>
      <PageHeader title={t("Appointments")} back={`/clients/${id}`} />
      <Page>
        <p className="px-1 text-lg font-bold">{fullName(client)}</p>
        <nav aria-label={t("Show")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {CLIENT_SHOWS.map((s) => (
            <Link key={s.key} href={`/clients/${id}/appointments?show=${s.key}`} replace aria-current={s.key === show.key ? "page" : undefined}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold ${s.key === show.key ? "border-navy bg-navy text-white" : "border-line bg-surface"}`}>
              {t(s.label)} <span className={s.key === show.key ? "text-white/70" : "text-muted"}>{countFor(history, s.key)}</span>
            </Link>
          ))}
        </nav>

        <section aria-label="Appointments list" className="space-y-2">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="section-label">{t(show.label)} · {list.length}</h2>
            {list.length > 0 && <span className="text-sm font-semibold tabular-nums">{money(total)}</span>}
          </div>
          {list.length === 0 ? (
            <Empty title={t("No appointments yet")} />
          ) : (
            <ul className="card divide-y divide-line overflow-hidden">
              {list.map((a) => (
                <li key={a.id}>
                  <Link href={`/appointments/${a.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-soft">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{dayLabel(a.start_at, tz)} · {timeLabel(a.start_at, tz)}</div>
                      <div className="truncate text-sm text-muted">{a.pets}</div>
                    </div>
                    <div className="text-right text-sm">
                      <div>{money(a.total_cents)}</div>
                      <StatusBadge status={a.paid ? "paid" : a.status} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <Link href={`/clients/${id}/report`} className="block px-1 text-sm font-semibold text-brand">{t("Report by period")} ›</Link>
      </Page>
    </>
  );
}
