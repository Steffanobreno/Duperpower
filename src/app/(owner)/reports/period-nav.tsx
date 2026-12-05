import type { T } from "@/lib/i18n";
import Link from "@/components/app-link";
import { DateField } from "@/components/date-field";
import { Button } from "@/components/ui";
import { PERIODS } from "@/lib/report-period";

const utc = (d: string) => new Date(`${d}T12:00:00Z`);
const fmt = (d: string, o: Intl.DateTimeFormatOptions, locale: string) => utc(d).toLocaleDateString(locale, { timeZone: "UTC", ...o });

/** "Nov 23 – 29, 2026" style, for the period under the chips and on the cards. */
export function rangeLabel(from: string, to: string, locale: string) {
  return from === to ? fmt(from, { weekday: "long", month: "long", day: "numeric", year: "numeric" }, locale)
    : `${fmt(from, { month: "short", day: "numeric" }, locale)} – ${fmt(to, { month: "short", day: "numeric", year: "numeric" }, locale)}`;
}

/** The period chips (scroll sideways), the From/To form and the period in words, for /reports and its pages. */
export function PeriodNav({ base, period, from, to, t, locale }: { base: string; period: string; from: string; to: string; t: T; locale: string }) {
  return (
    <>
      <nav aria-label={t("Period")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {PERIODS.map((p) => (
          <Link key={p.key} href={`${base}?period=${p.key}`} aria-current={period === p.key ? "page" : undefined}
            className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold ${period === p.key ? "border-navy bg-navy text-white" : "border-line bg-surface"}`}>
            {t(p.label)}
          </Link>
        ))}
      </nav>
      <details className="group" open={period === "custom" || undefined}>
        <summary className="cursor-pointer px-1 text-sm text-muted">
          <span className="font-semibold text-ink">{rangeLabel(from, to, locale)}</span> · <span className="text-brand">{t("Pick dates")}</span>
        </summary>
        <form action={base} className="card mt-2 flex flex-wrap items-end gap-2 px-4 py-3">
          <label className="min-w-0 flex-1">
            <span className="text-xs font-semibold text-muted">{t("From")}</span>
            <DateField name="from" defaultValue={from} required />
          </label>
          <label className="min-w-0 flex-1">
            <span className="text-xs font-semibold text-muted">{t("To")}</span>
            <DateField name="to" defaultValue={to} required />
          </label>
          <Button type="submit" kind="secondary">{t("Show")}</Button>
        </form>
      </details>
    </>
  );
}
