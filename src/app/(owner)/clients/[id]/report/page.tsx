import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { fullName, getClient } from "@/lib/data/clients";
import { clientReport } from "@/lib/data/client-report";
import { dayLabel, isUuid, money, timeLabel, todayYmd } from "@/lib/format";
import { reportPeriod } from "@/lib/report-period";
import { Card, Empty, Page, PageHeader, StatusBadge } from "@/components/ui";
import { PeriodNav } from "../../../reports/period-nav";
import { saveReportVisitAction } from "./actions";
import { VisitEditor } from "./visit-editor";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Client report") };
}

/**
 * One client between two dates: how many visits and services, the services added up (by service
 * and by pet), tips, paid and owed, and each visit with its prices, which can be corrected here.
 */
export default async function ClientReportPage({ params, searchParams }: PageProps<"/clients/[id]/report">) {
  const { t, locale } = await getOwnerI18n();
  const staff = await requireStaff();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const sp = await searchParams;
  const { from, to, period } = reportPeriod(sp, todayYmd(staff.timezone));
  const [client, report] = await Promise.all([getClient(staff, id), clientReport(staff, id, from, to)]);
  if (!client) notFound();
  const { totals, visits, byService, byPet } = report;
  const tz = staff.timezone;
  const plural = (n: number, one: string) => `${t(one, { n })}${n === 1 ? "" : "s"}`;
  const canEdit = staff.can.payments;

  return (
    <>
      <PageHeader title={t("Client report")} back={`/clients/${id}`} />
      <Page>
        <p className="px-1 text-lg font-bold">{fullName(client)}</p>
        <PeriodNav base={`/clients/${id}/report`} period={period} from={from} to={to} t={t} locale={locale} />

        <section aria-label={t("Totals")} className="rounded-3xl bg-gradient-to-br from-gold-light to-gold p-5 text-navy shadow-sm">
          <p className="text-sm font-semibold">{t("Services in the period")}</p>
          <p className="mt-1 text-4xl font-extrabold tabular-nums">{money(totals.servicesTotal)}</p>
          <p className="mt-1 text-sm">
            {plural(totals.visits, "{n} visit")} · {plural(totals.services, "{n} service")}
          </p>
          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              [t("Tips"), money(totals.tips), ""],
              [t("Paid"), money(totals.paid), ""],
              [t("Owed"), money(totals.owed), totals.owed ? "text-danger" : ""],
            ].map(([label, value, cls]) => (
              <div key={label} className="flex flex-col-reverse rounded-2xl bg-white/50 px-2 py-3">
                <dt className="text-xs font-semibold">{label}</dt>
                <dd className={`text-lg font-extrabold tabular-nums ${cls}`}>{value}</dd>
              </div>
            ))}
          </dl>
          {totals.adjustments !== 0 && (
            <p className="mt-3 text-sm">{t("Discounts and charges")}: <strong className="tabular-nums">{money(totals.adjustments)}</strong></p>
          )}
          {totals.upcoming > 0 && <p className="mt-1 text-sm">{t("{n} still to come in this period", { n: totals.upcoming })}</p>}
        </section>

        {visits.length === 0 ? (
          <Empty title={t("No visits in this period")} />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <section aria-label={t("By service")} className="space-y-2">
                <h2 className="section-label">{t("By service")}</h2>
                <Card className="divide-y divide-line p-0">
                  {byService.map((s) => (
                    <div key={s.name} className="flex justify-between gap-3 px-4 py-2.5 text-sm">
                      <span className="min-w-0 truncate">{s.name} <span className="text-muted">×{s.count}</span></span>
                      <span className="font-semibold tabular-nums">{money(s.total)}</span>
                    </div>
                  ))}
                </Card>
              </section>
              <section aria-label={t("By pet")} className="space-y-2">
                <h2 className="section-label">{t("By pet")}</h2>
                <Card className="divide-y divide-line p-0">
                  {byPet.map((p) => (
                    <div key={p.name} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                      <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                      <span className="text-muted">{plural(p.visits, "{n} visit")}</span>
                      <span className="font-semibold tabular-nums">{money(p.total)}</span>
                    </div>
                  ))}
                </Card>
              </section>
            </div>

            <section aria-label={t("Visits")} className="space-y-2">
              <h2 className="section-label">{t("Visits")}</h2>
              <ul className="space-y-3">
                {visits.map((v) => (
                  <li key={v.id} className="rounded-[var(--radius-card)] border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
                    <div className="flex items-start justify-between gap-3">
                      <Link href={`/appointments/${v.id}`} className="font-semibold hover:underline">
                        {dayLabel(v.start_at, tz)} · {timeLabel(v.start_at, tz)}
                      </Link>
                      <StatusBadge status={v.status === "completed" && v.owed === 0 && v.paid + v.tips > 0 ? "paid" : v.status} />
                    </div>
                    <ul className="mt-2 space-y-1 text-sm">
                      {v.lines.map((l) => (
                        <li key={l.id} className="flex justify-between gap-3">
                          <span className="min-w-0 truncate"><span className="text-muted">{l.pet}:</span> {l.name}</span>
                          <span className="tabular-nums">{money(l.price)}</span>
                        </li>
                      ))}
                      {v.adjustments !== 0 && (
                        <li className="flex justify-between gap-3 text-muted">
                          <span>{t("Discounts and charges")}</span><span className="tabular-nums">{money(v.adjustments)}</span>
                        </li>
                      )}
                      {v.tips > 0 && (
                        <li className="flex justify-between gap-3 text-muted">
                          <span>{t("Tip")}</span><span className="tabular-nums">{money(v.tips)}</span>
                        </li>
                      )}
                    </ul>
                    <div className="mt-2 flex items-center justify-between gap-3 border-t border-line pt-2 text-sm">
                      <span className="font-bold tabular-nums">{money(v.services + v.adjustments + v.tips)}</span>
                      {v.owed > 0 ? (
                        <span className="font-semibold text-danger">{t("Owes {amount}", { amount: money(v.owed) })}</span>
                      ) : v.paid + v.tips > 0 ? (
                        <span className="text-success">{t("Paid")}</span>
                      ) : null}
                    </div>
                    {canEdit && (
                      <div className="mt-1">
                        <VisitEditor action={saveReportVisitAction.bind(null, id, v.id)} lines={v.lines} tips={v.tips} canTip={v.payments > 0} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </Page>
    </>
  );
}
