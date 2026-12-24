import Link from "@/components/app-link";
import type { StaffContext } from "@/lib/auth";
import { periodBars } from "@/lib/data/stats";
import { monthWindows } from "@/lib/data/kpis";
import { money } from "@/lib/format";
import type { T } from "@/lib/i18n";
import { Delta } from "@/components/charts/stat-card";
import { Sparkline } from "@/components/charts/sparkline";

/**
 * The month on Today, like a finance app's balance card: what came in since the 1st (tips
 * included, as Reports' "Collected"), how it moved against the same days of last month, the
 * climb day by day, and today's share. Tapping it opens Reports for the month so far.
 */
export async function MonthMoney({ staff, today, t }: { staff: StaffContext; today: string; t: T }) {
  const { current, previous } = monthWindows(today);
  const [now, before] = await Promise.all([
    periodBars(staff, current.from, current.to),
    periodBars(staff, previous.from, previous.to),
  ]);
  const sum = (xs: { value: number }[]) => xs.reduce((n, x) => n + x.value, 0);
  const total = sum(now.days);
  const prev = sum(before.days);
  const todayIn = now.days.at(-1)?.value ?? 0;
  const climb = now.days.reduce<number[]>((out, d) => [...out, (out.at(-1) ?? 0) + d.value], []);
  return (
      <Link data-theme="dark" href={`/reports?from=${current.from}&to=${current.to}`} aria-label={`${t("This month")}: ${money(total)}`}
        className="relative block space-y-1 overflow-hidden rounded-3xl bg-gradient-to-br from-[#1a2a4a] via-[#121c31] to-[#0b1220] p-4 text-ink shadow-lg">
        <span aria-hidden className="pointer-events-none absolute -right-12 -top-12 size-36 rounded-full bg-gold/20 blur-3xl" />
        <span className="flex items-center justify-between gap-2 text-sm font-semibold text-muted">
          {t("This month")}
          <span className="flex items-center gap-2"><Delta now={total} before={prev} /><span aria-hidden>›</span></span>
        </span>
        <span className="block text-3xl font-extrabold tracking-tight tabular-nums">{money(total)}</span>
        <Sparkline values={climb} label={t("Trend")} tone="brand" />
        <span className="flex items-center justify-between text-xs text-muted">
          <span>{t("Today")}: <strong className="text-ink tabular-nums">{money(todayIn)}</strong></span>
          <span>{t("vs the same days last month")}</span>
        </span>
      </Link>
  );
}
