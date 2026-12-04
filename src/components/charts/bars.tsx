import Link from "@/components/app-link";

export type Bar = { label: string; value: number; href?: string; highlight?: boolean; second?: number };

/**
 * Vertical bars (one per day, week or month), the value over the tallest ones, an optional dashed
 * goal line, and an optional second, lighter bar beside each (last year, expenses). A bar with an
 * href opens that period.
 */
export function Bars({ items, goal, format, label, secondLabel }: {
  items: Bar[]; goal?: number | null; format: (n: number) => string; label: string; secondLabel?: string;
}) {
  const max = Math.max(1, goal ?? 0, ...items.map((b) => Math.max(b.value, b.second ?? 0)));
  const h = 140;
  const y = (v: number) => h - (v / max) * h;
  return (
    <figure aria-label={label} className="space-y-1">
      <div className="relative">
        <div className="flex h-[140px] items-end gap-1">
          {items.map((b) => {
            const bar = (
              <span className="flex h-full w-full items-end justify-center gap-0.5">
                <span className={`w-full max-w-7 rounded-t-md ${b.highlight ? "bg-gold" : "bg-brand"}`}
                  style={{ height: `${Math.max((b.value / max) * 100, b.value ? 2 : 0)}%` }} />
                {b.second !== undefined && (
                  <span className="w-full max-w-7 rounded-t-md bg-sky/50" style={{ height: `${Math.max((b.second / max) * 100, b.second ? 2 : 0)}%` }} />
                )}
              </span>
            );
            const name = `${b.label}: ${format(b.value)}${b.second !== undefined && secondLabel ? `, ${secondLabel} ${format(b.second)}` : ""}`;
            // Narrower than 24px (more than 14 bars on a phone) is too small to tap: those just show.
            return b.href && items.length <= 14 ? (
              <Link key={b.label} href={b.href} aria-label={name} title={name} className="flex h-full min-w-0 flex-1">{bar}</Link>
            ) : (
              <span key={b.label} role="img" aria-label={name} title={name} className="flex h-full min-w-0 flex-1">{bar}</span>
            );
          })}
        </div>
        {goal ? (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-gold-deep" style={{ top: y(goal) }} />
        ) : null}
      </div>
      <div aria-hidden className="flex gap-1 text-[10px] text-muted">
        {items.map((b, i) => (
          <span key={b.label} className="min-w-0 flex-1 truncate text-center">
            {items.length <= 12 || i % Math.ceil(items.length / 8) === 0 ? b.label : ""}
          </span>
        ))}
      </div>
    </figure>
  );
}
