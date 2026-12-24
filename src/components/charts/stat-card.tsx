import Link from "@/components/app-link";

/** ▲ 12% / ▼ 8% against the period before; nothing when there's nothing to compare with. */
export function Delta({ now, before, invert = false, light = false }: { now: number; before: number; invert?: boolean; light?: boolean }) {
  if (!before) return null;
  const pct = Math.round(((now - before) / Math.abs(before)) * 100);
  if (!pct) return <span className={`text-xs font-semibold ${light ? "text-white/70" : "text-muted"}`}>= 0%</span>;
  const good = invert ? pct < 0 : pct > 0;
  const color = light ? (good ? "text-gold-light" : "text-white") : good ? "text-success" : "text-danger";
  return <span className={`whitespace-nowrap text-xs font-bold tabular-nums ${color}`}>{pct > 0 ? "▲" : "▼"} {Math.abs(pct)}%</span>;
}

/** One number on the dashboard: a label, the value, the change, and a tap opens its page. */
export function StatCard({ label, value, sub, href, now, before, invert }: {
  label: string; value: string; sub?: string; href: string; now?: number; before?: number; invert?: boolean;
}) {
  return (
    <Link href={href} className="card flex min-h-24 flex-col justify-between gap-1 px-4 py-3 transition-colors hover:border-brand">
      <span className="flex items-center justify-between gap-2 text-xs font-semibold text-muted">
        {label}
        <span aria-hidden className="text-base leading-none">›</span>
      </span>
      <span className="text-xl font-extrabold tabular-nums">{value}</span>
      <span className="flex min-w-0 items-center gap-2 text-xs text-muted">
        {now !== undefined && before !== undefined && <Delta now={now} before={before} invert={invert} />}
        {sub && <span className="truncate">{sub}</span>}
      </span>
    </Link>
  );
}
