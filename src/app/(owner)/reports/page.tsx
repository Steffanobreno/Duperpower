import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { requirePermission } from "@/lib/auth";
import { breakdown, cardNumbers, funnel, periodBars, recentPayments, series, topClients, topZips } from "@/lib/data/stats";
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
import { Donut } from "@/components/charts/donut";
import { StackedBars } from "@/components/charts/stacked-bars";
import { Coins, Receipt, Users, Wallet } from "@/components/icons";
import { PeriodNav } from "./period-nav";
import { setGoalAction } from "./actions";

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
  const [now, before, f, zips, goal, monthOnly, proj, daysLeft, bars, rawMix, recent, svcNow, svcBefore, best, six] = await Promise.all([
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
    series(staff, "month", 6, today),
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
      <Page>
        <PeriodNav base="/reports" period={period} from={from} to={to} t={t} locale={locale} />

        {/* The hero, always dark like a banking app's balance card: what came in, the change in
            money and %, and the evolution line with the best day (or week, or month) marked. */}
        <section data-theme="dark" aria-label={future ? t("Booked") : t("Collected")}
          className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1a2a4a] via-[#121c31] to-[#0b1220] p-5 text-ink shadow-lg">
          <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-gold/20 blur-3xl" />
          <p className="text-sm font-semibold text-muted">{future ? t("Booked") : t("Collected")}</p>
          <p className="mt-0.5 text-[2.7rem] font-extrabold leading-tight tracking-tight tabular-nums">{money(main)}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            {mainBefore > 0 && <DeltaPill now={main} before={mainBefore} label={t("vs the period before")} />}
            {mainBefore > 0 && (
              <span className="text-muted">
                <strong className={main >= mainBefore ? "text-success" : "text-danger"}>{main >= mainBefore ? "+" : "−"}{money(Math.abs(main - mainBefore))}</strong>{" "}
                {t("vs the period before")}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-muted">
            {future ? t("{n} visits booked", { n: now.appts })
              : [now.tips ? t("incl. {amount} tips", { amount: money(now.tips) }) : null, t("expected {amount}", { amount: money(now.expected) })].filter(Boolean).join(" · ")}
          </p>
          {!future && main > 0 && (
            <div className="-mx-1 mt-2">
              <AreaChart points={barItems.filter((_, i) => bars.buckets[i].start <= today)} format={money} short={moneyShort} label={barTitle} />
            </div>
          )}
          <Link href={`/reports/revenue${q}`} className="mt-3 flex min-h-11 items-center justify-center rounded-2xl bg-gold font-bold text-[#132039]">
            {t("Revenue details")} ›
          </Link>
        </section>

        {/* Four numbers with their own color and icon, each with its change. */}
        {!future && (
          <section aria-label={t("Highlights")} className="grid grid-cols-2 gap-3">
            {[
              { label: t("Profit"), value: now.profit, before: before.profit, href: `/reports/expenses${q}`, icon: <Wallet size={20} />, tone: "#14a38b", fmt: money },
              { label: t("Tips"), value: now.tips, before: before.tips, href: `/reports/tips${q}`, icon: <Coins size={20} />, tone: "#e8a317", fmt: money },
              { label: t("Average ticket"), value: now.avgTicket, before: before.avgTicket, href: `/reports/ticket${q}`, icon: <Receipt size={20} />, tone: "#2f7de1", fmt: money },
              { label: t("Clients"), value: now.clients, before: before.clients, href: `/reports/clients${q}`, icon: <Users size={20} />, tone: "#8b5cf6", fmt: (n: number) => String(n) },
            ].map((k) => (
              <Link key={k.label} href={k.href} className="card flex flex-col gap-2 p-3.5">
                <span aria-hidden className="flex size-10 items-center justify-center rounded-2xl" style={{ background: `${k.tone}22`, color: k.tone }}>{k.icon}</span>
                <span className="text-xs font-semibold text-muted">{k.label}</span>
                <span className="text-lg font-extrabold leading-none tabular-nums">{k.fmt(k.value)}</span>
                <span className="text-xs"><Delta now={k.value} before={k.before} /></span>
              </Link>
            ))}
          </section>
        )}

        {/* The last six months, each bar what came in: what was kept at the bottom, expenses on top. */}
        {six.some((m) => m.collected > 0) && (
          <section aria-label={t("Last 6 months")} className="card space-y-3 p-4">
            <div className="flex items-baseline justify-between">
              <h2 className="font-bold">{t("Last 6 months")}</h2>
              <span className="text-xs text-muted">{t("Tap a month to open it")}</span>
            </div>
            <StackedBars format={money} label={t("Last 6 months")} names={[t("Profit"), t("Expenses")]}
              items={six.map((m) => ({
                label: fmtDay(m.start, { month: "short" }),
                bottom: Math.max(m.collected - m.expenses, 0), top: Math.min(m.expenses, m.collected),
                href: `/reports?from=${m.start}&to=${m.end}`, current: m.start.slice(0, 7) === today.slice(0, 7),
              }))} />
          </section>
        )}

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
          <StatCard label={t("Payments")} value={String(now.payments)} href={`/reports/payments${q}`} now={now.payments} before={before.payments}
            sub={future ? t("Nothing collected yet") : undefined} />
          <StatCard label={t("Services")} value={money(now.expected)} href={`/reports/services${q}`} now={now.expected} before={before.expected}
            sub={now.topService ?? undefined} />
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
          <a href={`/reports/export?${rangeQuery}&group=${group}&format=pdf`} target="_blank" rel="noopener" download
            className="flex min-h-11 items-center justify-center rounded-xl bg-brand text-sm font-semibold text-on-brand">{t("Download PDF")}</a>
          <a href={`/reports/export?${rangeQuery}&group=${group}&format=csv`} target="_blank" rel="noopener" download
            className="flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface text-sm font-semibold text-ink">{t("Excel (CSV)")}</a>
        </div>
      </Page>
    </>
  );
}


type MixView = "payment" | "service" | "found";

const initials = (name: string | null) =>
  (name ?? "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** ▲ 23% in a pill, against the period before. */
function DeltaPill({ now, before, label }: { now: number; before: number; label: string }) {
  const pct = Math.round(((now - before) / Math.abs(before)) * 100);
  return (
    <span title={label} aria-label={`${pct > 0 ? "+" : ""}${pct}% ${label}`}
      className={`rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${pct >= 0 ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>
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
