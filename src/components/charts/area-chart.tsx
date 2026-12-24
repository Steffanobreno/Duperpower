import Link from "@/components/app-link";

export type Point = { label: string; value: number; href?: string };

/**
 * The evolution line: a smooth line over a soft gradient, light grid lines with their amounts on
 * the left, the months or days underneath, and the best point marked with a band and its value in
 * a bubble. Every point is a tap target (when it has an href) named "label: value".
 */
export function AreaChart({ points, format, label, short }: {
  points: Point[]; format: (n: number) => string; label: string;
  /** Amounts on the grid, short ("$1.2k"). */
  short: (n: number) => string;
}) {
  const w = 320;
  const h = 150;
  const n = points.length;
  const max = niceMax(Math.max(1, ...points.map((p) => p.value)));
  const x = (i: number) => (n === 1 ? w / 2 : (i / (n - 1)) * w);
  const y = (v: number) => h - (v / max) * h;
  const pts = points.map((p, i) => [x(i), y(p.value)] as const);
  const line = pts.reduce((d, [px, py], i) => {
    if (i === 0) return `M${px},${py}`;
    const [qx, qy] = pts[i - 1];
    const mx = (qx + px) / 2;
    return `${d} C${mx},${qy} ${mx},${py} ${px},${py}`;
  }, "");
  const best = points.reduce((m, p, i) => (p.value > (points[m]?.value ?? 0) ? i : m), 0);
  const hasBest = (points[best]?.value ?? 0) > 0;
  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => max * f);
  const every = Math.max(1, Math.ceil(n / 7));
  const bestLeft = n === 1 ? 50 : (best / (n - 1)) * 100;
  const gid = `area-${label.replace(/\W+/g, "")}`;
  return (
    <figure aria-label={label} className="space-y-1">
      <div className="flex gap-2 pt-11">
        <div aria-hidden className="flex w-16 shrink-0 flex-col-reverse whitespace-nowrap justify-between pb-0.5 text-right text-[10px] tabular-nums text-muted" style={{ height: h }}>
          {grid.map((g) => <span key={g} className="leading-none">{short(g)}</span>)}
        </div>
        <div className="relative min-w-0 flex-1" style={{ height: h }}>
          {hasBest && (
            <div aria-hidden className="absolute inset-y-0 w-7 -translate-x-1/2 rounded-md bg-gold/20" style={{ left: `${bestLeft}%` }} />
          )}
          <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full overflow-visible">
            <defs>
              <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-brand)" stopOpacity="0.28" />
                <stop offset="100%" stopColor="var(--color-brand)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {grid.map((g) => (
              <line key={g} x1="0" x2={w} y1={y(g)} y2={y(g)} strokeDasharray="3 4" vectorEffect="non-scaling-stroke" className="stroke-line" />
            ))}
            {n > 1 && <path d={`${line} L${w},${h} L0,${h} Z`} fill={`url(#${gid})`} />}
            {n > 1 && <path d={line} fill="none" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" className="stroke-brand" />}
          </svg>
          {hasBest && (
            <>
              <span aria-hidden className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-gold shadow"
                style={{ left: `${bestLeft}%`, top: `${(y(points[best].value) / h) * 100}%` }} />
              <span aria-hidden className="absolute -translate-x-1/2 whitespace-nowrap rounded-lg bg-navy px-2 py-1 text-center text-[11px] font-bold leading-tight text-white shadow"
                style={{ left: `${Math.min(Math.max(bestLeft, 14), 86)}%`, top: `calc(${(y(points[best].value) / h) * 100}% - 2.6rem)` }}>
                {format(points[best].value)}
                <span className="block text-[10px] font-medium text-white/75">{points[best].label}</span>
              </span>
            </>
          )}
          {/* The tap targets: one column per point. */}
          <div className="absolute inset-0 flex">
            {points.map((p, i) => {
              const name = `${p.label}: ${format(p.value)}`;
              const cls = "h-full min-w-0 flex-1";
              return p.href && n <= 14
                ? <Link key={i} href={p.href} aria-label={name} title={name} className={cls} />
                : <span key={i} role="img" aria-label={name} title={name} className={cls} />;
            })}
          </div>
        </div>
      </div>
      <div aria-hidden className="ml-[4.5rem] flex text-[10px] text-muted">
        {points.map((p, i) => (
          <span key={i} className={`min-w-0 flex-1 truncate text-center ${i === best && hasBest ? "font-bold text-ink" : ""}`}>
            {i % every === 0 ? p.label : ""}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** A round top for the grid: 1, 2 or 5 times a power of ten, at or above the highest value. */
function niceMax(v: number) {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
