import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { requirePermission } from "@/lib/auth";
import { breakdown, cardNumbers, funnel, periodBars, recentPayments, topClients, topZips } from "@/lib/data/stats";
import { methodLabel } from "@/lib/payment-methods";
import { goalFor, projection, workingDays, monthEnd } from "@/lib/data/goals";
import { isFuture, previousRange, reportPeriod } from "@/lib/report-period";
import { money, moneyShort, todayYmd } from "@/lib/format";
import { Page, PageHeader } from "@/components/ui";
import { StatCard } from "@/components/charts/stat-card";
import { AreaChart } from "@/components/charts/area-chart";
import { TickRing } from "@/components/charts/tick-ring";
import { SplitBar } from "@/components/charts/split-bar";
import { Delta } from "@/components/charts/stat-card";
import { CHART_COLORS } from "@/lib/slices";
import { panelTheme } from "@/lib/panel-theme";
import { Donut } from "@/components/charts/donut";
import { Sparkline } from "@/components/charts/sparkline";
import { PeriodNav } from "./period-nav";
import { setGoalAction, setPanelThemeAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Reports") };
}

/**
 * The dashboard, like a finance app: the period; a gold card with what came in, the change and
 * the trend; bars day by day; the money mix as a big donut (payment methods, services, where
 * from); the month's goal; a grid of numbers (each opens its own page); the last payments.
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
  const future0 = isFuture(from, today);
  const mix: MixView = sp.mix === "payment" || sp.mix === "service" || sp.mix === "found" ? sp.mix : future0 ? "service" : "payment";
  const [now, before, f, zips, goal, monthOnly, proj, daysLeft, bars, rawMix, recent, svcNow, svcBefore, best, theme] = await Promise.all([
    cardNumbers(staff, from, to),
    cardNumbers(staff, pFrom, pTo),
    funnel(staff, from, to),
    topZips(staff, from, to),
    month ? goalFor(staff, month) : Promise.resolve(null),
    month && !wholeMonth ? cardNumbers(staff, `${month}-01`, monthEnd(month)) : Promise.resolve(null),
    month === today.slice(0, 7) ? projection(staff, today) : Promise.resolve(null),
    month === today.slice(0, 7) ? workingDays(staff, today, monthEnd(month)) : Promise.resolve(null),
    periodBars(staff, from, to),
    breakdown(staff, from, to, mix),
    recentPayments(staff, from, to, 5),
    breakdown(staff, from, to, "service"),
    breakdown(staff, pFrom, pTo, "service"),
    topClients(staff, from, to),
    panelTheme(),
  ]);
  const mixSlices = rawMix.map((x) => ({ ...x, label: t(x.label) }));
  const monthNow = wholeMonth ? now : monthOnly;
  const q = `?${rangeQuery}`;
  // A period still ahead leads with what's booked, unless money already came in (prepaid visits).
  const future = future0 && now.collected === 0;
  const main = future ? now.expected : now.collected;
  const mainBefore = future ? before.expected : before.collected;
  const pct = goal && monthNow ? Math.min(Math.round((monthNow.collected / goal) * 100), 999) : 0;
  const monthName = month ? new Date(`${month}-15T12:00:00Z`).toLocaleDateString(locale, { timeZone: "UTC", month: "long" }) : "";

  const pages: Record<MixView, string> = { payment: "payments", service: "services", found: "sources" };
  const mixHref = (key: string) => `/reports/${pages[mix]}?${rangeQuery}&by=${mix}&slice=${encodeURIComponent(key)}`;
  const mixTotal = mixSlices.reduce((n, x) => n + x.value, 0);
  const barTitle = bars.unit === "day" ? t("By day") : bars.unit === "week" ? t("By week") : t("By month");
  const fmtDay = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { timeZone: "UTC", ...o });
  const barItems = bars.buckets.map((b) => ({
    label: bars.unit === "month" ? fmtDay(b.start, { month: "short" })
      : bars.unit === "week" ? fmtDay(b.start, { month: "short", day: "numeric" })
      : bars.buckets.length <= 7 ? fmtDay(b.start, { weekday: "short" }) : fmtDay(b.start, { day: "numeric" }),
    value: b.value,
    href: `/reports?from=${b.start}&to=${b.end}`,
  }));
  const goalOn = !!(goal && monthNow);
  // The services that brought the most, with how each moved against the period before.
  const movers = svcNow.filter((x) => x.key !== "other" && x.value > 0).slice(0, 8).map((x) => ({
    ...x, label: t(x.label), before: svcBefore.find((b) => b.key === x.key)?.value ?? 0,
  }));
  const bestFive = best.slice(0, 5);
  // Everyone else: what came in less the five above (the list stops at ten clients).
  const bestRest = Math.max(now.collected - bestFive.reduce((n, c) => n + c.spent, 0), 0);
  const clientParts = [
    ...bestFive.map((c, i) => ({ key: c.id, label: c.name || t("Walk-in"), value: c.spent, color: CHART_COLORS[i % CHART_COLORS.length],
      href: `/clients/${c.id}/report?${rangeQuery}`, sub: c.visits === 1 ? t("{n} visit", { n: 1 }) : t("{n} visits", { n: c.visits }) })),
    ...(bestRest > 0 ? [{ key: "rest", label: t("Other clients"), value: bestRest, color: "#94a3b8" }] : []),
  ];
  const margin = now.collected > 0 ? Math.max(now.profit, 0) / now.collected : 0;

  return (
    <>
      <PageHeader title={t("Reports")} action={<Link href="/reports/payroll" className="rounded-xl bg-white/10 px-3 py-2 text-sm font-semibold text-white">{t("Payroll")}</Link>} />
      <div data-theme={theme === "dark" ? "dark" : undefined} className={theme === "dark" ? "min-h-dvh" : undefined}>
      <Page>
        <PeriodNav base="/reports" period={period} from={from} to={to} t={t} locale={locale} />
        <ThemeSwitch theme={theme} t={t} />

        {/* The hero: what came in, the change, the trend. */}
        <section aria-label={future ? t("Booked") : t("Collected")} className="overflow-hidden rounded-3xl bg-gradient-to-br from-gold-light to-gold p-5 text-navy shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-bold">{future ? t("Booked") : t("Collected")}</p>
            {mainBefore > 0 && <DeltaPill now={main} before={mainBefore} label={t("vs the period before")} />}
          </div>
          <p className="mt-1 text-[2.6rem] font-extrabold leading-tight tracking-tight tabular-nums">{money(main)}</p>
          {/* The running total over the period: it climbs as the money comes in. */}
          {!future && <Sparkline values={running(bars.days.map((d) => d.value))} label={t("Trend")} className="my-2" />}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <p className="min-w-[11rem] flex-1 text-sm text-navy/75">
              {future ? t("{n} visits booked", { n: now.appts })
                : [now.tips ? t("incl. {amount} tips", { amount: money(now.tips) }) : null, t("expected {amount}", { amount: money(now.expected) })].filter(Boolean).join(" · ")}
            </p>
            <Link href={`/reports/revenue${q}`} className="shrink-0 rounded-full bg-navy px-4 py-2 text-sm font-semibold text-white">{t("Revenue details")}</Link>
          </div>
        </section>

        {/* The services that brought the most, side by side, each with its change. */}
        {movers.length > 0 && (
          <div role="region" aria-label={t("Top services")} className="space-y-2">
            <div className="flex items-baseline justify-between">
              <h2 className="section-label">{t("Top services")}</h2>
              <Link href={`/reports/services${q}`} className="text-sm font-semibold text-brand">{t("See all")} ›</Link>
            </div>
            <ul className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1">
              {movers.map((m) => (
                <li key={m.key} className="snap-start">
                  <Link href={`/reports/services?${rangeQuery}&by=service&slice=${encodeURIComponent(m.key)}`}
                    className="card flex w-44 items-center gap-2.5 px-3 py-2.5">
                    <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-white" style={{ background: m.color }}>
                      {m.label.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold">{m.label}</span>
                      <span className="block whitespace-nowrap text-xs font-semibold tabular-nums">{money(m.value)}</span>
                      <Delta now={m.value} before={m.before} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* The evolution: day by day (or week, or month), the best one marked. */}
        {!future && main > 0 && (
          <section aria-label={barTitle} className="card space-y-2 p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="font-bold">{t("Evolution")} · {barTitle}</h2>
              {bars.unit === "day" && <span className="text-xs text-muted">{t("Tap a day to open it")}</span>}
            </div>
            <AreaChart points={barItems.filter((_, i) => bars.buckets[i].start <= today)} format={money} short={moneyShort} label={barTitle} />
          </section>
        )}

        {/* Profit: what's left of what came in after expenses, as a ring of ticks. */}
        {!future && now.collected > 0 && (
          <section aria-label={t("Profit")} className="card space-y-3 p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">{t("Profit")}</h2>
              <Link href={`/reports/expenses${q}`} className="text-sm font-semibold text-brand">{t("See all")} ›</Link>
            </div>
            <TickRing fill={margin} colors={CHART_COLORS} label={t("Profit {amount}", { amount: money(now.profit) })}>
              <span className="max-w-[120px] text-lg font-extrabold leading-tight tabular-nums">{money(now.profit)}</span>
              <Delta now={now.profit} before={before.profit} />
              <span className="mt-0.5 text-xs text-muted">{now.margin != null ? t("{pct}% of collected", { pct: now.margin }) : ""}</span>
            </TickRing>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              {[[t("Collected"), now.collected, CHART_COLORS[0]], [t("Expenses"), now.expenses, CHART_COLORS[3]], [t("Tips"), now.tips, CHART_COLORS[2]]].map(([l, v, c]) => (
                <span key={String(l)} className="rounded-2xl bg-bg px-2 py-2">
                  <span className="flex items-center justify-center gap-1 text-muted"><span aria-hidden className="size-2 rounded-full" style={{ background: String(c) }} />{l}</span>
                  <span className="block font-bold tabular-nums">{money(Number(v))}</span>
                </span>
              ))}
            </div>
          </section>
        )}

        {/* Where the money comes from: the big donut. */}
        <section aria-label={t("Money mix")} className="card space-y-4 p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">{t("Money mix")}</h2>
            <Link href={`/reports/${pages[mix]}${q}`} className="text-sm font-semibold text-brand">{t("See all")} ›</Link>
          </div>
          <nav aria-label={t("Money mix")} className="flex gap-1 rounded-full bg-bg p-1 text-sm font-semibold">
            {(["payment", "service", "found"] as MixView[]).map((v) => (
              <Link key={v} href={`/reports?${rangeQuery}&mix=${v}`} scroll={false} aria-current={mix === v ? "page" : undefined}
                className={`flex min-h-10 flex-1 items-center justify-center rounded-full px-1 text-center text-xs leading-tight ${mix === v ? "bg-navy text-white shadow" : "text-muted"}`}>
                {v === "payment" ? t("Payments") : v === "service" ? t("Services") : t("Where from")}
              </Link>
            ))}
          </nav>
          {mixSlices.length === 0 ? <p className="py-6 text-center text-sm text-muted">{t("Nothing in this period.")}</p> : (
            <Donut slices={mixSlices} href={mixHref} format={money} legend="bars"
              label={mix === "payment" ? t("Payment methods") : mix === "service" ? t("Services") : t("Where from")}
              center={<><span className="text-xs font-semibold text-muted">{t("Total")}</span>
                <span className="text-lg font-extrabold tabular-nums">{money(mixTotal)}</span></>} />
          )}
        </section>

        {/* Who brought the most: one bar split by client, then the list. */}
        {clientParts.length > 0 && (
          <section aria-label={t("Best clients")} className="card space-y-3 p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">{t("Best clients")}</h2>
              <Link href={`/reports/clients${q}`} className="text-sm font-semibold text-brand">{t("See all")} ›</Link>
            </div>
            <SplitBar parts={clientParts} format={money} label={t("Best clients")} />
          </section>
        )}

        {/* The month's goal and where the month is heading. */}
        {month && (
          <section aria-label={t("Goal")} className="card space-y-3 p-4">
            <div className="flex items-center gap-4">
              {goalOn ? <Ring pct={pct} label={t("{pct}% of the {month} goal", { pct, month: monthName })} /> : null}
              <div className="min-w-0 flex-1">
                <h2 className="font-bold">{t("Goal")} · {monthName}</h2>
                {goalOn ? (
                  <p className="text-sm text-muted">
                    {monthNow!.collected >= goal!
                      ? t("{month} goal of {goal} reached", { month: monthName, goal: money(goal!) })
                      : t("{left} to go for the {month} goal of {goal}", { left: money(goal! - monthNow!.collected), month: monthName, goal: money(goal!) })}
                    {daysLeft ? ` · ${t("{n} working days left", { n: daysLeft.length })}` : ""}
                  </p>
                ) : <p className="text-sm text-muted">{t("Set a goal")}</p>}
              </div>
            </div>
            {proj && holdsToday && (
              <p className="rounded-2xl bg-brand-soft px-3 py-2 text-sm">
                <span className="font-semibold">{t("On track to about {amount} this month", { amount: money(proj.total) })}</span>
                <span className="block text-xs text-muted">
                  {t("{collected} in + {booked} booked + {estimate} expected on open days", { collected: money(proj.collected), booked: money(proj.booked), estimate: money(proj.estimate) })}
                </span>
              </p>
            )}
            <details>
              <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line px-4 text-sm font-semibold">
                {goal ? t("Change goal") : t("Set a goal")}
              </summary>
              <form action={setGoalAction.bind(null, month)} className="mt-2 flex items-end gap-2">
                <label className="min-w-0 flex-1 text-sm">
                  <span className="text-muted">{t("Revenue goal for {month}", { month: monthName })}</span>
                  <input name="goal" inputMode="decimal" defaultValue={goal ? String(goal / 100) : ""} placeholder="10000"
                    className="mt-1 block w-full rounded-xl border border-line bg-surface px-3 py-2" />
                </label>
                <button type="submit" className="rounded-xl bg-navy px-4 py-2 font-semibold text-white">{t("Save")}</button>
              </form>
            </details>
          </section>
        )}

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

        {recent.length > 0 && (
          <section aria-label={t("Recent payments")} className="card p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">{t("Recent payments")}</h2>
              <Link href={`/reports/payments${q}`} className="text-sm font-semibold text-brand">{t("See all")} ›</Link>
            </div>
            <ul className="mt-2 divide-y divide-line">
              {recent.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-2.5">
                  <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gold-light text-sm font-bold text-navy">
                    {initials(p.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{p.name ?? t("Walk-in")}</span>
                    <span className="block truncate text-xs text-muted">
                      {p.day.toLocaleDateString(locale, { timeZone: staff.timezone, month: "short", day: "numeric" })} · {t(methodLabel(p.method))}
                    </span>
                  </span>
                  <span className="text-sm font-bold tabular-nums text-success">+{money(p.total)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="grid grid-cols-3 gap-2">
          <Link href="/expenses/new" className="flex min-h-11 items-center justify-center rounded-xl bg-gold px-2 text-center text-sm font-semibold text-navy">{t("Add expense")}</Link>
          <a href={`/reports/export?${rangeQuery}&group=${group}&format=pdf`} download
            className="flex min-h-11 items-center justify-center rounded-xl bg-brand text-sm font-semibold text-on-brand">{t("Download PDF")}</a>
          <a href={`/reports/export?${rangeQuery}&group=${group}&format=csv`} download
            className="flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface text-sm font-semibold text-ink">{t("Excel (CSV)")}</a>
        </div>
      </Page>
      </div>
    </>
  );
}

/** Light or dark, kept on this phone: two buttons, the picked one filled. */
function ThemeSwitch({ theme, t }: { theme: "light" | "dark"; t: (k: string) => string }) {
  return (
    <nav aria-label={t("Look")} className="flex justify-end">
      <div className="flex rounded-full bg-surface p-0.5 text-xs font-semibold shadow-[var(--shadow-card)]">
        {(["light", "dark"] as const).map((v) => (
          <form key={v} action={setPanelThemeAction.bind(null, v)}>
            <button type="submit" aria-pressed={theme === v}
              className={`min-h-9 rounded-full px-3 ${theme === v ? "bg-navy text-white" : "text-muted"}`}>
              {v === "light" ? t("Light") : t("Dark")}
            </button>
          </form>
        ))}
      </div>
    </nav>
  );
}

/** Each day's total plus all the days before it. */
const running = (xs: number[]) => xs.reduce<number[]>((out, x) => [...out, (out.at(-1) ?? 0) + x], []);

type MixView = "payment" | "service" | "found";

const initials = (name: string | null) =>
  (name ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** ▲ 23% in a pill, against the period before. */
function DeltaPill({ now, before, label }: { now: number; before: number; label: string }) {
  const pct = Math.round(((now - before) / Math.abs(before)) * 100);
  return (
    <span title={label} aria-label={`${pct > 0 ? "+" : ""}${pct}% ${label}`}
      className={`rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${pct >= 0 ? "bg-navy text-gold-light" : "bg-white/70 text-red-700"}`}>
      {pct > 0 ? "▲" : pct < 0 ? "▼" : "="} {Math.abs(pct)}%
    </span>
  );
}

/** The goal as a ring: gold fills up to 100%. */
function Ring({ pct, label }: { pct: number; label: string }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <div role="img" aria-label={label} className="relative size-20 shrink-0">
      <svg viewBox="0 0 80 80" className="size-full -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" strokeWidth="8" className="stroke-line" />
        <circle cx="40" cy="40" r={r} fill="none" strokeWidth="8" strokeLinecap="round" className="stroke-gold"
          strokeDasharray={`${(Math.min(pct, 100) / 100) * c} ${c}`} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-extrabold tabular-nums">{pct}%</span>
    </div>
  );
}
