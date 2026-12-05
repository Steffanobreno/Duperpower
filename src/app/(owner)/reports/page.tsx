import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { requirePermission } from "@/lib/auth";
import { cardNumbers, funnel, topZips } from "@/lib/data/stats";
import { goalFor, projection, workingDays, monthEnd } from "@/lib/data/goals";
import { isFuture, previousRange, reportPeriod } from "@/lib/report-period";
import { money, todayYmd } from "@/lib/format";
import { Page, PageHeader } from "@/components/ui";
import { Delta, StatCard } from "@/components/charts/stat-card";
import { PeriodNav } from "./period-nav";
import { setGoalAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Reports") };
}

/**
 * The dashboard: the period, one big card (what came in, the goal, where the month is heading)
 * and a grid of numbers. Each number opens its own page with the charts and the lists, so this
 * screen stays clean.
 */
export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const { t, locale } = await getOwnerI18n();
  const staff = await requirePermission("reports");
  const sp = await searchParams;
  const today = todayYmd(staff.timezone);
  const { from, to, period, group, rangeQuery } = reportPeriod(sp, today);
  const [pFrom, pTo] = previousRange(from, to);
  // The goal ring follows the month the period sits in (only when it sits in one month).
  const month = from.slice(0, 7) === to.slice(0, 7) ? from.slice(0, 7) : null;
  const holdsToday = from <= today && today <= to;
  // When the period is the whole month, its numbers are the month's: no second query.
  const wholeMonth = !!month && from === `${month}-01` && to === monthEnd(month);
  const [now, before, f, zips, goal, monthOnly, proj, daysLeft] = await Promise.all([
    cardNumbers(staff, from, to),
    cardNumbers(staff, pFrom, pTo),
    funnel(staff, from, to),
    topZips(staff, from, to),
    month ? goalFor(staff, month) : Promise.resolve(null),
    month && !wholeMonth ? cardNumbers(staff, `${month}-01`, monthEnd(month)) : Promise.resolve(null),
    month === today.slice(0, 7) ? projection(staff, today) : Promise.resolve(null),
    month === today.slice(0, 7) ? workingDays(staff, today, monthEnd(month)) : Promise.resolve(null),
  ]);
  const monthNow = wholeMonth ? now : monthOnly;
  const q = `?${rangeQuery}`;
  // A period still ahead leads with what's booked, unless money already came in (prepaid visits).
  const future = isFuture(from, today) && now.collected === 0;
  const main = future ? now.expected : now.collected;
  const mainBefore = future ? before.expected : before.collected;
  const pct = goal && monthNow ? Math.min(Math.round((monthNow.collected / goal) * 100), 999) : 0;
  const monthName = month ? new Date(`${month}-15T12:00:00Z`).toLocaleDateString(locale, { timeZone: "UTC", month: "long" }) : "";

  return (
    <>
      <PageHeader title={t("Reports")} action={<Link href="/reports/payroll" className="rounded-xl bg-white/10 px-3 py-2 text-sm font-semibold text-white">{t("Payroll")}</Link>} />
      <Page>
        <PeriodNav base="/reports" period={period} from={from} to={to} t={t} locale={locale} />

        <section aria-label={future ? t("Booked") : t("Collected")} className="space-y-4 rounded-3xl bg-navy p-5 text-white shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white/70">{future ? t("Booked") : t("Collected")}</p>
              <p className="mt-1 text-4xl font-extrabold tracking-tight tabular-nums">{money(main)}</p>
              {mainBefore > 0 && (
                <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-white/70">
                  <Delta now={main} before={mainBefore} light />
                  <span>{t("vs the period before")}</span>
                </p>
              )}
              <p className="mt-2 text-sm text-white/80">
                {future ? t("{n} visits booked", { n: now.appts })
                  : [now.tips ? t("incl. {amount} tips", { amount: money(now.tips) }) : null, t("expected {amount}", { amount: money(now.expected) })].filter(Boolean).join(" · ")}
              </p>
            </div>
            {goal && monthNow ? (
              <Ring pct={pct} label={t("{pct}% of the {month} goal", { pct, month: monthName })} />
            ) : null}
          </div>
          {goal && monthNow ? (
            <p className="text-sm text-white/80">
              {monthNow.collected >= goal
                ? t("{month} goal of {goal} reached", { month: monthName, goal: money(goal) })
                : t("{left} to go for the {month} goal of {goal}", { left: money(goal - monthNow.collected), month: monthName, goal: money(goal) })}
              {daysLeft ? ` · ${t("{n} working days left", { n: daysLeft.length })}` : ""}
            </p>
          ) : null}
          {proj && holdsToday && (
            <p className="rounded-xl bg-white/10 px-3 py-2 text-sm">
              {t("On track to about {amount} this month", { amount: money(proj.total) })}
              <span className="block text-xs text-white/70">
                {t("{collected} in + {booked} booked + {estimate} expected on open days", { collected: money(proj.collected), booked: money(proj.booked), estimate: money(proj.estimate) })}
              </span>
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Link href={`/reports/revenue${q}`} className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-navy">{t("Revenue details")}</Link>
            {month && (
              <details className="w-full sm:w-auto">
                <summary className="inline-flex cursor-pointer rounded-full border border-white/30 px-4 py-2 text-sm font-semibold">
                  {goal ? t("Change goal") : t("Set a goal")}
                </summary>
                <form action={setGoalAction.bind(null, month)} className="mt-2 flex items-end gap-2">
                  <label className="min-w-0 flex-1 text-sm">
                    <span className="text-white/70">{t("Revenue goal for {month}", { month: monthName })}</span>
                    <input name="goal" inputMode="decimal" defaultValue={goal ? String(goal / 100) : ""} placeholder="10000"
                      className="mt-1 block w-full rounded-xl border border-white/30 bg-white/10 px-3 py-2 text-white placeholder:text-white/40" />
                  </label>
                  <button type="submit" className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">{t("Save")}</button>
                </form>
              </details>
            )}
          </div>
        </section>

        <section aria-label={t("Numbers")} className="grid grid-cols-2 gap-3">
          <StatCard label={t("Average ticket")} value={money(now.avgTicket)} href={`/reports/ticket${q}`} now={now.avgTicket} before={before.avgTicket} />
          <StatCard label={t("Tips")} value={money(now.tips)} href={`/reports/tips${q}`} now={now.tips} before={before.tips}
            sub={now.collected ? t("{pct}% of collected", { pct: Math.round((now.tips / now.collected) * 100) }) : undefined} />
          <StatCard label={t("Payments")} value={String(now.payments)} href={`/reports/payments${q}`} now={now.payments} before={before.payments}
            sub={future ? t("Nothing collected yet") : undefined} />
          <StatCard label={t("Services")} value={money(now.expected)} href={`/reports/services${q}`} now={now.expected} before={before.expected}
            sub={now.topService ?? undefined} />
          <StatCard label={t("Clients")} value={String(now.clients)} href={`/reports/clients${q}`} now={now.clients} before={before.clients}
            sub={t("{n} new", { n: now.newClients })} />
          <StatCard label={t("Where from")} value={t("{n} online", { n: f.booked })} href={`/reports/sources${q}`}
            sub={t("{n} page views", { n: f.views })} />
          <StatCard label={t("Regions")} value={zips[0]?.zip ?? "—"} href={`/reports/regions${q}`}
            sub={zips[0] ? zips[0].visits === 1 ? t("{n} visit", { n: 1 }) : t("{n} visits", { n: zips[0].visits }) : t("No visits")} />
          <StatCard label={t("Dogs groomed")} value={String(now.dogs)} href={`/reports/dogs${q}`} now={now.dogs} before={before.dogs} />
          <StatCard label={t("Appointments")} value={String(now.appts)} href={`/reports/appointments${q}`} now={now.appts} before={before.appts}
            sub={t("{pct}% no-show", { pct: now.noShowPct })} />
          <StatCard label={t("Expenses & profit")} value={money(now.expenses)} href={`/reports/expenses${q}`} now={now.expenses} before={before.expenses} invert
            sub={now.expenses ? t("Profit {amount}", { amount: money(now.profit) }) : undefined} />
        </section>

        <div className="grid grid-cols-3 gap-2">
          <Link href="/expenses/new" className="flex min-h-11 items-center justify-center rounded-xl bg-gold px-2 text-center text-sm font-semibold text-navy">{t("Add expense")}</Link>
          <a href={`/reports/export?${rangeQuery}&group=${group}&format=pdf`} download
            className="flex min-h-11 items-center justify-center rounded-xl bg-brand text-sm font-semibold text-on-brand">{t("Download PDF")}</a>
          <a href={`/reports/export?${rangeQuery}&group=${group}&format=csv`} download
            className="flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface text-sm font-semibold text-ink">{t("Excel (CSV)")}</a>
        </div>
      </Page>
    </>
  );
}

/** The goal as a ring: gold fills up to 100%. */
function Ring({ pct, label }: { pct: number; label: string }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <div role="img" aria-label={label} className="relative size-20 shrink-0">
      <svg viewBox="0 0 80 80" className="size-full -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" strokeWidth="8" className="stroke-white/15" />
        <circle cx="40" cy="40" r={r} fill="none" strokeWidth="8" strokeLinecap="round" className="stroke-gold"
          strokeDasharray={`${(Math.min(pct, 100) / 100) * c} ${c}`} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-extrabold tabular-nums">{pct}%</span>
    </div>
  );
}
