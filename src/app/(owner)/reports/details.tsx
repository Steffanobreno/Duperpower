import type { T } from "@/lib/i18n";
import Link from "@/components/app-link";
import type { StaffContext } from "@/lib/auth";
import { report, type Group } from "@/lib/data/reports";
import { money } from "@/lib/format";
import { methodLabel } from "@/lib/payment-methods";

// The Reports tables from before the dashboard: money, appointments, by day/week/month, payment
// methods, services and top clients. They live under "More details" on the Revenue page.

const utc = (d: string) => new Date(`${d}T12:00:00Z`);
const fmt = (d: string, o: Intl.DateTimeFormatOptions) => utc(d).toLocaleDateString("en-US", { timeZone: "UTC", ...o });
const bucketLabel = (d: string, g: Group, t: T) =>
  g === "day" ? fmt(d, { weekday: "short", month: "short", day: "numeric" })
    : g === "week" ? t("Week of {date}", { date: fmt(d, { month: "short", day: "numeric" }) })
      : fmt(d, { month: "long", year: "numeric" });

export async function ReportDetails({ staff, from, to, group, rangeQuery, base, t }: {
  staff: StaffContext; from: string; to: string; group: Group; rangeQuery: string; base: string; t: T;
}) {
  const r = await report(staff, from, to, group);
  const maxBucket = Math.max(1, ...r.buckets.map((b) => Math.max(b.expected, b.collected)));
  const maxMethod = Math.max(1, ...r.methods.map((m) => m.amount + m.tips));
  return (
    <>
        <section className="space-y-2">
          <h2 className="section-label">{t("Money")}</h2>
          <dl className="card divide-y divide-line">
            <Row label={t("Expected service price")} value={money(r.expected)} hint={t("Services on visits in this period (not cancelled)")} />
            <Row label={t("Collected (without tips)")} value={money(r.collected)} hint={r.paymentsCount === 1 ? t("1 payment for visits in this period") : t("{n} payments for visits in this period", { n: r.paymentsCount })} />
            <Row label={t("Tips")} value={money(r.tips)} />
            <Row label={t("Unpaid")} value={money(r.unpaid)} hint={t("Finished visits not checked out yet")} warn={r.unpaid > 0} />
          </dl>
        </section>

        <section className="space-y-2">
          <h2 className="section-label">{t("Appointments")}</h2>
          <dl className="card divide-y divide-line">
            <Row label={t("Booked")} value={String(r.appts)} />
            <Row label={t("Finished")} value={String(r.finished)} />
            <Row label={t("Cancelled")} value={String(r.cancelled)} />
            <Row label={t("No-show")} value={String(r.no_show)} warn={r.no_show > 0} />
            <Row label={t("New clients")} value={String(r.newClients)} hint={t("Added in the app or online in this period")} />
          </dl>
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="section-label">{t("By {group}", { group: group })}</h2>
            <nav aria-label={t("Group by")} className="flex gap-1 text-sm">
              {(["day", "week", "month"] as const).map((g) => (
                <Link key={g} href={`${base}?${rangeQuery}&group=${g}`} aria-current={g === group ? "true" : undefined}
                  className={`rounded-full px-3 py-1 font-semibold capitalize ${g === group ? "bg-brand-soft text-brand-strong" : "text-muted"}`}>
                  {g}
                </Link>
              ))}
            </nav>
          </div>
          {r.buckets.length === 0 ? (
            <p className="card px-4 py-6 text-center text-sm text-muted">{t("No visits or payments in this period.")}</p>
          ) : (
            // Reachable by keyboard when it scrolls sideways.
            <div className="card overflow-x-auto" tabIndex={0} role="region" aria-label={t("By {group}", { group: group })}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-muted">
                    <th className="px-4 py-2 font-semibold">{group}</th>
                    <th className="px-2 py-2 text-right font-semibold">{t("Visits")}</th>
                    <th className="px-2 py-2 text-right font-semibold">{t("Dogs")}</th>
                    <th className="px-2 py-2 text-right font-semibold">{t("Expected")}</th>
                    <th className="px-4 py-2 text-right font-semibold">{t("Collected")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {r.buckets.map((b) => (
                    <tr key={b.bucket} title={t("{when}: {visits} visits, {dogs} dogs, {expected} expected, {collected} collected", { when: bucketLabel(b.bucket, group, t), visits: b.appts, dogs: b.dogs, expected: money(b.expected), collected: money(b.collected) })}>
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{bucketLabel(b.bucket, group, t)}</div>
                        <div className="mt-1 h-1.5 rounded-full bg-soft" aria-hidden>
                          <div className="h-1.5 rounded-full bg-brand" style={{ width: `${(Math.max(b.expected, b.collected) / maxBucket) * 100}%` }} />
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{b.appts}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{b.dogs}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">{money(b.expected)}</td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{money(b.collected)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line font-bold">
                    <td className="px-4 py-2.5">{t("Total")}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{r.buckets.reduce((s, b) => s + b.appts, 0)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{r.buckets.reduce((s, b) => s + b.dogs, 0)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{money(r.buckets.reduce((s, b) => s + b.expected, 0))}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{money(r.buckets.reduce((s, b) => s + b.collected, 0))}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="section-label">{t("By payment method")}</h2>
          {r.methods.length === 0 ? (
            <p className="card px-4 py-6 text-center text-sm text-muted">{t("No payments in this period.")}</p>
          ) : (
            <ul className="card divide-y divide-line">
              {r.methods.map((m) => (
                <li key={m.method} className="px-4 py-3" title={t("{method}: {amount} + {tips} tips", { method: t(methodLabel(m.method)), amount: money(m.amount), tips: money(m.tips) })}>
                  <div className="flex justify-between text-sm">
                    <span className="font-medium">{t(methodLabel(m.method))}</span>
                    <span className="font-semibold tabular-nums">{money(m.amount + m.tips)}</span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-soft" aria-hidden>
                    <div className="h-2 rounded-full bg-brand" style={{ width: `${((m.amount + m.tips) / maxMethod) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {r.services.length > 0 && (
          <section className="space-y-2">
            <h2 className="section-label">{t("By service")}</h2>
            <ul className="card divide-y divide-line text-sm">
              {r.services.map((s) => (
                <li key={s.name} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <span className="text-muted tabular-nums">×{s.count}</span>
                  <span className="w-20 text-right font-semibold tabular-nums">{money(s.revenue)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {r.topClients.length > 0 && (
          <section className="space-y-2">
            <h2 className="section-label">{t("Top clients by spending")}</h2>
            <ul className="card divide-y divide-line text-sm">
              {r.topClients.map((c) => (
                <li key={c.id}>
                  <Link href={`/clients/${c.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-soft">
                    <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                    <span className="text-muted">{t("{visits} visit", { visits: c.visits })}{c.visits > 1 ? "s" : ""}</span>
                    <span className="w-20 text-right font-semibold tabular-nums">{money(c.spent)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="text-center text-xs text-muted">
          {t("Collected counts payments recorded at checkout, on the day of the visit (even when paid later). Visits imported from the old app have no payments here.")}
        </p>
    </>
  );
}

function Row({ label, value, hint, warn = false }: { label: string; value: string; hint?: string; warn?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      {/* The hint sits inside the term: a <dl> row may only hold <dt> and <dd>. */}
      <dt className="font-medium">
        {label}
        {hint && <span className="block text-xs font-normal text-muted">{hint}</span>}
      </dt>
      <dd className={`font-semibold tabular-nums ${warn ? "text-warn" : ""}`}>{value}</dd>
    </div>
  );
}
