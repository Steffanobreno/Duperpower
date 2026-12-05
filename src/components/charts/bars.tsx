import Link from "@/components/app-link";

export type Bar = { label: string; value: number; href?: string; highlight?: boolean; second?: number };

/**
 * Vertical rounded bars on light tracks (one per day, week or month). The highlighted bar (the
 * best one, unless the caller picks) is gold with its value in a bubble above it. Optional dashed
 * goal line, and an optional second, lighter bar beside each (last year, expenses). A bar with an
 * href opens that period.
 */
export function Bars({ items, goal, format, label, secondLabel, dark = false }: {
  items: Bar[]; goal?: number | null; format: (n: number) => string; label: string; secondLabel?: string;
  /** On a navy card. */
  dark?: boolean;
}) {
  const max = Math.max(1, goal ?? 0, ...items.map((b) => Math.max(b.value, b.second ?? 0)));
  const h = 150;
  const y = (v: number) => h - (v / max) * h;
  const picked = items.some((b) => b.highlight);
  const best = items.reduce((m, b, i) => (b.value > (items[m]?.value ?? 0) ? i : m), 0);
  const isHigh = (b: Bar, i: number) => (picked ? !!b.highlight : i === best && b.value > 0);
  const thin = items.length > 14;
  const track = dark ? "bg-white/10" : "bg-brand-soft";
  return (
    <figure aria-label={label} className="space-y-1.5">
      <div className="relative pt-7">
        <div className={`flex items-end ${thin ? "gap-0.5" : "gap-1.5"}`} style={{ height: h }}>
          {items.map((b, i) => {
            const high = isHigh(b, i);
            const pct = (v: number) => `${Math.max((v / max) * 100, v ? 3 : 0)}%`;
            const bar = (
              <span className="flex h-full w-full items-end justify-center gap-0.5">
                <span className={`relative flex h-full w-full ${thin ? "" : "max-w-6"} items-end overflow-visible rounded-full ${track}`}>
                  <span className={`relative w-full rounded-full ${high ? "bg-gold" : dark ? "bg-white/70" : "bg-navy"}`} style={{ height: pct(b.value) }}>
                    {high && (
                      <span className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-navy px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white shadow">
                        {format(b.value)}
                      </span>
                    )}
                  </span>
                </span>
                {b.second !== undefined && (
                  <span className={`flex h-full w-full ${thin ? "" : "max-w-6"} items-end rounded-full ${track}`}>
                    <span className="w-full rounded-full bg-sky/60" style={{ height: pct(b.second) }} />
                  </span>
                )}
              </span>
            );
            const name = `${b.label}: ${format(b.value)}${b.second !== undefined && secondLabel ? `, ${secondLabel} ${format(b.second)}` : ""}`;
            // Narrower than 24px (more than 14 bars on a phone) is too small to tap: those just show.
            return b.href && !thin ? (
              <Link key={i} href={b.href} aria-label={name} title={name} className="flex h-full min-w-0 flex-1">{bar}</Link>
            ) : (
              <span key={i} role="img" aria-label={name} title={name} className="flex h-full min-w-0 flex-1">{bar}</span>
            );
          })}
        </div>
        {goal ? (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-gold-deep" style={{ top: 28 + y(goal) }} />
        ) : null}
      </div>
      <div aria-hidden className={`flex ${thin ? "gap-0.5" : "gap-1.5"} text-[10px] ${dark ? "text-white/60" : "text-muted"}`}>
        {items.map((b, i) => (
          <span key={i} className={`min-w-0 flex-1 truncate text-center ${isHigh(b, i) ? "font-bold text-ink" : ""}`}>
            {items.length <= 12 || i % Math.ceil(items.length / 8) === 0 ? b.label : ""}
          </span>
        ))}
      </div>
    </figure>
  );
}
