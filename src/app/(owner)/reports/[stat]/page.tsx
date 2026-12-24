import { getOwnerI18n } from "@/lib/i18n/server";
import { msg, type T } from "@/lib/i18n";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import Link from "@/components/app-link";
import { requirePermission, type StaffContext } from "@/lib/auth";
import {
  appointmentStats, breakdown, cardNumbers, funnel, lostClients, series, sliceItems, tipStats, ticketStats, topBreeds, topClients,
  topZips, type View,
} from "@/lib/data/stats";
import { pendingIn } from "@/lib/data/pending";
import { goalFor } from "@/lib/data/goals";
import { monthKpis } from "@/lib/data/kpis";
import { KpiTiles } from "@/components/kpi-tiles";
import { isFuture, reportPeriod } from "@/lib/report-period";
import type { Group } from "@/lib/data/reports";
import { dayLabel, dayRangeUtc, money, todayYmd } from "@/lib/format";
import { Page, PageHeader } from "@/components/ui";
import { Donut } from "@/components/charts/donut";
import { OTHER_KEY } from "@/lib/slices";
import { Bars } from "@/components/charts/bars";
import { PeriodNav } from "../period-nav";
import { ReportDetails } from "../details";

// One page per number on the dashboard, in the same period: a chart, the comparisons and the
// list behind it. Tapping a donut slice (?by=&slice=) lists what's in it.

type Ctx = {
  staff: StaffContext; t: T; locale: string; from: string; to: string; today: string; group: Group;
  rangeQuery: string; base: string; by?: string; slice?: string;
};

const STATS: Record<string, { title: string; render: (c: Ctx) => Promise<ReactNode> }> = {
  revenue: { title: msg("Revenue"), render: revenuePage },
  ticket: { title: msg("Average ticket"), render: ticketPage },
  tips: { title: msg("Tips"), render: tipsPage },
  payments: { title: msg("Payments"), render: paymentsPage },
  services: { title: msg("Services"), render: (c) => donutPage(c, [["service", msg("By service")]]) },
  clients: { title: msg("Clients"), render: clientsPage },
  sources: { title: msg("Where from"), render: sourcesPage },
  regions: { title: msg("Regions"), render: regionsPage },
  dogs: { title: msg("Dogs groomed"), render: dogsPage },
  appointments: { title: msg("Appointments"), render: appointmentsPage },
  expenses: { title: msg("Expenses & profit"), render: expensesPage },
};

export async function generateMetadata({ params }: PageProps<"/reports/[stat]">): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  const s = STATS[(await params).stat];
  return { title: s ? t(s.title) : t("Reports") };
}

export default async function StatPage({ params, searchParams }: PageProps<"/reports/[stat]">) {
  const { stat } = await params;
  const page = STATS[stat];
  if (!page) notFound();
  const { t, locale } = await getOwnerI18n();
  const staff = await requirePermission("reports");
  const sp = await searchParams;
  const today = todayYmd(staff.timezone);
  const { from, to, period, group, rangeQuery } = reportPeriod(sp, today);
  const base = `/reports/${stat}`;
  const ctx: Ctx = {
    staff, t, locale, from, to, today, group, rangeQuery, base,
    by: typeof sp.by === "string" ? sp.by : undefined, slice: typeof sp.slice === "string" ? sp.slice : undefined,
  };
  return (
    <>
      <PageHeader title={t(page.title)} back={`/reports?${rangeQuery}`} />
      <Page>
        <PeriodNav base={base} period={period} from={from} to={to} t={t} locale={locale} />
        {await page.render(ctx)}
      </Page>
    </>
  );
}

// ---------------------------------------------------------------- pieces

/** "1 visit" / "3 visits". */
const visits = (t: T, n: number) => (n === 1 ? t("{n} visit", { n }) : t("{n} visits", { n }));

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2">
      <h2 className="section-label">{title}</h2>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="card px-4 py-6 text-center text-sm text-muted">{children}</p>;

function Big({ items }: { items: { label: string; value: string; href?: string; sub?: string }[] }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {items.map((x) => {
        const inner = (
          <>
            <span className="block text-xs font-semibold text-muted">{x.label}</span>
            <span className="mt-1 block text-xl font-extrabold tabular-nums">{x.value}</span>
            {x.sub && <span className="block truncate text-xs text-muted">{x.sub}</span>}
          </>
        );
        return x.href
          ? <Link key={x.label} href={x.href} className="card block px-4 py-3 hover:border-brand">{inner}</Link>
          : <div key={x.label} className="card px-4 py-3">{inner}</div>;
      })}
    </div>
  );
}

function List({ rows }: { rows: { key: string; href?: string; title: string; sub?: string; value: string }[] }) {
  if (!rows.length) return null;
  return (
    <ul className="card divide-y divide-line text-sm">
      {rows.map((r) => {
        const inner = (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{r.title}</span>
              {r.sub && <span className="block truncate text-xs text-muted">{r.sub}</span>}
            </span>
            <span className="font-semibold tabular-nums">{r.value}</span>
          </>
        );
        return (
          <li key={r.key}>
            {r.href ? <Link href={r.href} className="flex min-h-11 items-center gap-3 px-4 py-2.5 hover:bg-soft">{inner}</Link>
              : <div className="flex min-h-11 items-center gap-3 px-4 py-2.5">{inner}</div>}
          </li>
        );
      })}
    </ul>
  );
}

const shortDay = (d: string, locale: string, o: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { timeZone: "UTC", ...o });

/** A donut for each view, with the list of the tapped slice under it. */
async function donutBlock(c: Ctx, view: View, title: string) {
  const { t } = c;
  const slices = (await breakdown(c.staff, c.from, c.to, view)).map((s) => ({ ...s, label: t(s.label) }));
  const active = c.by === view ? c.slice : undefined;
  const isDogs = view === "size";
  const fmt = isDogs ? (n: number) => String(n) : (n: number) => money(n);
  const total = slices.reduce((n, s) => n + s.value, 0);
  const href = (key: string) => key === active ? `${c.base}?${c.rangeQuery}` : `${c.base}?${c.rangeQuery}&by=${view}&slice=${encodeURIComponent(key)}`;
  const unit = (n: number) => view === "payment" ? (n === 1 ? t("{n} payment", { n }) : t("{n} payments", { n }))
    : view === "expenses" ? (n === 1 ? t("{n} expense", { n }) : t("{n} expenses", { n }))
    : view === "size" ? (n === 1 ? t("{n} dog", { n }) : t("{n} dogs", { n })) : visits(t, n);
  const picked = active ? slices.find((s) => s.key === active) : undefined;
  const items = picked
    ? await sliceItems(c.staff, c.from, c.to, view, picked.key, slices.filter((s) => s.key !== OTHER_KEY).map((s) => s.key))
    : [];
  return (
    <Section title={t(title)}>
      {slices.length === 0 ? <Empty>{view === "payment" && isFuture(c.from, c.today) ? t("Nothing collected yet") : t("Nothing in this period.")}</Empty> : (
        <>
          <Donut slices={slices} href={href} active={active} format={fmt} label={t(title)}
            center={<><span className="text-xs font-semibold text-muted">{isDogs ? t("Dogs") : t("Total")}</span>
              <span className="text-2xl font-extrabold tabular-nums">{fmt(total)}</span></>} />
          {picked && (
            <div className="space-y-2" id="slice">
              <h3 className="px-1 font-bold">{picked.label} · {unit(picked.count)} · {fmt(picked.value)}</h3>
              <List rows={items.map((x) => ({
                key: x.id, href: x.href, title: x.title, value: money(x.value),
                sub: [dayLabel(x.when, c.staff.timezone), x.sub].filter(Boolean).join(" · "),
              }))} />
            </div>
          )}
        </>
      )}
    </Section>
  );
}

async function donutPage(c: Ctx, views: [View, string][]) {
  return <>{await Promise.all(views.map(([v, title]) => donutBlock(c, v, title)))}</>;
}

// ---------------------------------------------------------------- pages

async function revenuePage(c: Ctx) {
  const { t, locale } = c;
  const [weeks, months, thisYear, lastYear, goal] = await Promise.all([
    series(c.staff, "week", 8, c.today),
    series(c.staff, "month", 12, c.today),
    series(c.staff, "month", 12, `${c.today.slice(0, 4)}-12-31`),
    series(c.staff, "month", 12, `${Number(c.today.slice(0, 4)) - 1}-12-31`),
    goalFor(c.staff, c.today.slice(0, 7)),
  ]);
  // The month's goal spread over its weeks (days in the month ÷ 7).
  const monthDays = new Date(Date.UTC(Number(c.today.slice(0, 4)), Number(c.today.slice(5, 7)), 0)).getUTCDate();
  const weekly = goal ? Math.round((goal * 7) / monthDays) : null;
  const yearTotal = (s: typeof thisYear) => s.reduce((n, x) => n + x.collected, 0);
  return (
    <>
      <Section title={t("Last 8 weeks")}>
        <div className="card px-4 py-4">
          <Bars label={t("Last 8 weeks")} goal={weekly} format={money}
            items={weeks.map((w) => ({ label: shortDay(w.start, locale), value: w.collected, highlight: w.start <= c.today && c.today <= w.end,
              href: `${c.base}?from=${w.start}&to=${w.end}` }))} />
          {weekly && <p className="mt-2 text-xs text-muted">{t("Dashed line: weekly share of the monthly goal ({amount})", { amount: money(weekly) })}</p>}
        </div>
      </Section>
      <Section title={t("Last 12 months")}>
        <div className="card px-4 py-4">
          <Bars label={t("Last 12 months")} goal={goal} format={money}
            items={months.map((m) => ({ label: shortDay(m.start, locale, { month: "short" }), value: m.collected,
              highlight: m.start.slice(0, 7) === c.today.slice(0, 7), href: `${c.base}?from=${m.start}&to=${m.end}` }))} />
        </div>
      </Section>
      <Section title={t("This year vs last year")}>
        <div className="card space-y-2 px-4 py-4">
          <p className="flex flex-wrap gap-x-4 text-sm">
            <span><span aria-hidden className="mr-1 inline-block size-2.5 rounded-full bg-brand" />{c.today.slice(0, 4)}: <b className="tabular-nums">{money(yearTotal(thisYear))}</b></span>
            <span><span aria-hidden className="mr-1 inline-block size-2.5 rounded-full bg-sky/50" />{Number(c.today.slice(0, 4)) - 1}: <b className="tabular-nums">{money(yearTotal(lastYear))}</b></span>
          </p>
          <Bars label={t("This year vs last year")} format={money} secondLabel={String(Number(c.today.slice(0, 4)) - 1)}
            items={thisYear.map((m, i) => ({ label: shortDay(m.start, locale, { month: "narrow" }), value: m.collected, second: lastYear[i].collected }))} />
        </div>
      </Section>
      <Section title={t("More details")}>
        <ReportDetails staff={c.staff} from={c.from} to={c.to} group={c.group} rangeQuery={c.rangeQuery} base={c.base} t={t} />
      </Section>
    </>
  );
}

async function ticketPage(c: Ctx) {
  const { t } = c;
  const s = await ticketStats(c.staff, c.from, c.to);
  if (!s.count) return <Empty>{t("No paid visits in this period.")}</Empty>;
  const band = (lo: number, hi: number | null) => hi === null ? `${money(lo)}+` : `${money(lo)}–${money(hi)}`;
  return (
    <>
      <Big items={[
        { label: t("Average ticket"), value: money(s.avg), sub: s.count === 1 ? t("{n} paid visit", { n: 1 }) : t("{n} paid visits", { n: s.count }) },
        { label: t("Paid visits"), value: String(s.count) },
        { label: t("Lowest"), value: s.min ? money(s.min.value) : "—", href: s.min?.href, sub: s.min?.title },
        { label: t("Highest"), value: s.max ? money(s.max.value) : "—", href: s.max?.href, sub: s.max?.title },
      ]} />
      <Section title={t("Visits by amount paid")}>
        <div className="card px-4 py-4">
          <Bars label={t("Visits by amount paid")} format={(n) => String(n)} items={s.bands.map((b) => ({ label: band(b.lo, b.hi), value: b.count }))} />
        </div>
      </Section>
    </>
  );
}

async function tipsPage(c: Ctx) {
  const { t } = c;
  const s = await tipStats(c.staff, c.from, c.to);
  return (
    <>
      <Big items={[
        { label: t("Tips"), value: money(s.total) },
        { label: t("Share of collected"), value: `${s.pct}%` },
      ]} />
      <Section title={t("Best tippers")}>
        {s.topTippers.length ? (
          <List rows={s.topTippers.map((x) => ({
            key: x.id, href: `/clients/${x.id}`, title: x.name, value: money(x.total),
            sub: t("{n} visits · {amount} per visit", { n: x.visits, amount: money(x.avg) }),
          }))} />
        ) : <Empty>{t("No tips in this period.")}</Empty>}
      </Section>
      {s.byMethod.length > 0 && (
        <Section title={t("Average tip by payment method")}>
          <List rows={s.byMethod.map((x) => ({ key: x.method, title: t(x.method), value: money(x.avg) }))} />
        </Section>
      )}
    </>
  );
}

async function paymentsPage(c: Ctx) {
  const { t } = c;
  const pending = (await pendingIn(c.staff, dayRangeUtc(c.from, c.staff.timezone).start, dayRangeUtc(c.to, c.staff.timezone).end))
    .filter((v) => v.kind === "collect");
  return (
    <>
      {await donutBlock(c, "payment", msg("By payment method"))}
      <Section title={t("Not paid yet")}>
        {pending.length ? (
          <List rows={pending.map((v) => ({
            key: v.id, href: `/appointments/${v.id}/checkout`, title: v.client, value: money(v.price_cents),
            sub: [dayLabel(v.start_at, c.staff.timezone), v.pets].filter(Boolean).join(" · "),
          }))} />
        ) : <Empty>{t("Every finished visit in this period is paid.")}</Empty>}
      </Section>
    </>
  );
}

async function clientsPage(c: Ctx) {
  const { t } = c;
  const [top, lost] = await Promise.all([topClients(c.staff, c.from, c.to), lostClients(c.staff)]);
  return (
    <>
      {await donutBlock(c, "clients", msg("New, returning and loyal"))}
      <Section title={t("Top clients by spending")}>
        {top.length ? <List rows={top.map((x) => ({ key: x.id, href: `/clients/${x.id}`, title: x.name, value: money(x.spent), sub: visits(t, x.visits) }))} />
          : <Empty>{t("No payments in this period.")}</Empty>}
      </Section>
      <Section title={t("Clients who stopped coming")}>
        {lost.length ? <List rows={lost.map((x) => ({ key: x.id, href: `/clients/${x.id}`, title: x.name, value: t("{n} days", { n: x.days }), sub: t("Nothing booked") }))} />
          : <Empty>{t("Every regular client is coming back on time.")}</Empty>}
      </Section>
    </>
  );
}

async function sourcesPage(c: Ctx) {
  const { t } = c;
  const f = await funnel(c.staff, c.from, c.to);
  const step = (a: number, b: number) => (a ? `${Math.round((b / a) * 100)}%` : "—");
  return (
    <>
      <Section title={t("Online booking")}>
        <ol className="card grid grid-cols-3 divide-x divide-line text-center">
          {[[t("Opened the page"), f.views, ""], [t("Started"), f.started, step(f.views, f.started)], [t("Booked"), f.booked, step(f.started, f.booked)]].map(([label, n, pct]) => (
            <li key={String(label)} className="px-2 py-3">
              <span className="block text-2xl font-extrabold tabular-nums">{n}</span>
              <span className="block text-xs font-semibold text-muted">{label}</span>
              {pct && <span className="block text-xs text-success">{pct}</span>}
            </li>
          ))}
        </ol>
        <p className="px-1 text-xs text-muted">{t("Page openings are counted from today on, one number per day, nothing about who.")}</p>
      </Section>
      {await donutBlock(c, "booked", msg("Who booked"))}
      {await donutBlock(c, "found", msg("How they found you"))}
    </>
  );
}

async function regionsPage(c: Ctx) {
  const { t } = c;
  const zips = await topZips(c.staff, c.from, c.to);
  return (
    <>
      {await donutBlock(c, "region", msg("By area"))}
      <Section title={t("Top ZIP codes")}>
        {zips.length ? <List rows={zips.map((z) => ({ key: z.zip, title: z.zip, value: money(z.expected), sub: visits(t, z.visits) }))} />
          : <Empty>{t("No visits with a ZIP code in this period.")}</Empty>}
        <p className="px-1 text-xs text-muted">
          {t("Areas come from Settings → Service areas.")} <Link href="/settings/areas" className="font-semibold text-brand">{t("Edit areas")}</Link>
        </p>
      </Section>
    </>
  );
}

async function dogsPage(c: Ctx) {
  const { t } = c;
  const breeds = await topBreeds(c.staff, c.from, c.to);
  return (
    <>
      {await donutBlock(c, "size", msg("By size"))}
      <Section title={t("Top breeds")}>
        {breeds.length ? <List rows={breeds.map((b) => ({ key: b.breed, title: t(b.breed), value: String(b.dogs) }))} />
          : <Empty>{t("Nothing in this period.")}</Empty>}
      </Section>
    </>
  );
}

async function appointmentsPage(c: Ctx) {
  const { t } = c;
  const [a, n, kpis] = await Promise.all([appointmentStats(c.staff, c.from, c.to), cardNumbers(c.staff, c.from, c.to), monthKpis(c.staff, c.today)]);
  const pct = (x: number, of: number) => (of ? `${Math.round((x / of) * 100)}%` : "—");
  return (
    <>
    <Big items={[
      { label: t("Booked"), value: String(a.booked) },
      { label: t("Finished"), value: String(a.finished) },
      { label: t("Cancelled"), value: String(a.cancelled) },
      { label: t("No-show"), value: String(a.no_show), sub: t("{pct}% of visits", { pct: n.noShowPct }) },
      { label: t("Already booked again"), value: pct(a.rebooked, a.clients), sub: t("{n} of {total} clients", { n: a.rebooked, total: a.clients }) },
      { label: t("Hours groomed"), value: a.hours.toFixed(1), sub: a.hours ? t("{amount} per hour", { amount: money(Math.round(n.collected / a.hours)) }) : undefined },
      { label: t("Dogs groomed"), value: String(n.dogs) },
      { label: t("New clients"), value: String(n.newClients) },
    ]} />
    {/* The month so far against the same days of last month, whatever period is picked above. */}
    <Section title={t("This month so far")}>
      <KpiTiles kpis={kpis} t={t} today={c.today} />
    </Section>
    </>
  );
}

async function expensesPage(c: Ctx) {
  const { t, locale } = c;
  const [n, months] = await Promise.all([cardNumbers(c.staff, c.from, c.to), series(c.staff, "month", 6, c.today)]);
  return (
    <>
      <Big items={[
        { label: t("Collected"), value: money(n.collected) },
        { label: t("Expenses"), value: money(n.expenses), href: `/expenses?month=${c.from.slice(0, 7)}` },
        { label: t("Profit"), value: money(n.profit) },
        { label: t("Margin"), value: n.margin === null ? "—" : `${n.margin}%` },
      ]} />
      {await donutBlock(c, "expenses", msg("Expenses by category"))}
      <Section title={t("Last 6 months")}>
        <div className="card px-4 py-4">
          <p className="mb-2 flex gap-4 text-xs text-muted">
            <span><span aria-hidden className="mr-1 inline-block size-2.5 rounded-full bg-brand" />{t("Collected")}</span>
            <span><span aria-hidden className="mr-1 inline-block size-2.5 rounded-full bg-sky/50" />{t("Expenses")}</span>
          </p>
          <Bars label={t("Last 6 months")} format={money} secondLabel={t("Expenses")}
            items={months.map((m) => ({ label: shortDay(m.start, locale, { month: "short" }), value: m.collected, second: m.expenses,
              href: `${c.base}?from=${m.start}&to=${m.end}` }))} />
        </div>
      </Section>
      <div className="grid grid-cols-2 gap-2">
        <Link href="/expenses/new" className="flex min-h-11 items-center justify-center rounded-xl bg-gold text-sm font-semibold text-navy">{t("Add expense")}</Link>
        <Link href={`/expenses?month=${c.from.slice(0, 7)}`} className="flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface text-sm font-semibold">{t("All expenses")}</Link>
      </div>
    </>
  );
}

