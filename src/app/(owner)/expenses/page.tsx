import { getOwnerI18n } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { requirePermission } from "@/lib/auth";
import { monthExpenses } from "@/lib/data/expenses";
import { money, todayYmd } from "@/lib/format";
import { Empty, Page, PageHeader } from "@/components/ui";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getOwnerI18n();
  return { title: t("Expenses") };
}

const step = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};

/** A month of expenses: the total, the total per category, and each one (📎 when it has the invoice). */
export default async function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  const { t, locale } = await getOwnerI18n();
  const staff = await requirePermission("reports");
  const sp = await searchParams;
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : todayYmd(staff.timezone).slice(0, 7);
  const list = await monthExpenses(staff, month);
  const total = list.reduce((n, e) => n + e.amount_cents, 0);
  const byCat = [...list.reduce((m, e) => m.set(e.category, (m.get(e.category) ?? 0) + e.amount_cents), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]);
  const title = new Date(`${month}-15T12:00:00Z`).toLocaleDateString(locale, { timeZone: "UTC", month: "long", year: "numeric" });
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
  return (
    <>
      <PageHeader title={t("Expenses")} back={`/reports/expenses?from=${month}-01&to=${month}-${new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate()}`}
        action={<Link href="/expenses/new" className="rounded-xl bg-gold px-3 py-2 text-sm font-semibold text-navy">{t("Add")}</Link>} />
      <Page>
        <div className="flex items-center justify-between gap-2">
          <Link href={`/expenses?month=${step(month, -1)}`} aria-label={t("Previous")} className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-line text-lg font-bold">‹</Link>
          <span className="text-center font-bold">{title}</span>
          <Link href={`/expenses?month=${step(month, 1)}`} aria-label={t("Next")} className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-line text-lg font-bold">›</Link>
        </div>
        {list.length === 0 ? (
          <Empty title={t("No expenses this month")}>
            <Link href="/expenses/new" className="font-semibold text-brand">{t("Add expense")}</Link>
          </Empty>
        ) : (
          <>
            <section aria-label={t("Total")} className="rounded-3xl bg-navy p-5 text-white">
              <p className="text-sm font-semibold text-white/70">{t("Total")}</p>
              <p className="text-3xl font-extrabold tabular-nums">{money(total)}</p>
              <ul className="mt-3 space-y-1 text-sm">
                {byCat.map(([c, v]) => (
                  <li key={c} className="flex justify-between gap-2"><span className="text-white/80">{t(c)}</span><span className="tabular-nums">{money(v)}</span></li>
                ))}
              </ul>
            </section>
            <ul className="card divide-y divide-line">
              {list.map((e) => (
                <li key={e.id}>
                  <Link href={`/expenses/${e.id}`} className="flex min-h-11 items-center gap-3 px-4 py-3 hover:bg-soft">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{e.payee || t(e.category)}{e.has_receipt && <span aria-label={t("Receipt attached")}> 📎</span>}</span>
                      <span className="block truncate text-xs text-muted">
                        {[day(e.day), t(e.category), e.series_id ? t("Monthly") : null].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="font-semibold tabular-nums">{money(e.amount_cents)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Page>
    </>
  );
}
