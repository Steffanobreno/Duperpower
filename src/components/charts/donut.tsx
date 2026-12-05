import type { ReactNode } from "react";
import Link from "@/components/app-link";
import type { Slice } from "@/lib/slices";

/**
 * A ring of colored slices with the total in the middle, and its legend underneath: color, name,
 * value and %. Every slice and every legend row is a link (to the list of what's in it); the
 * picked one stays bright and the rest fade. No slices → a gray ring.
 */
export function Donut({ slices, center, href, active, format, label }: {
  slices: Slice[]; center: ReactNode; href: (key: string) => string; active?: string | null;
  format: (value: number) => string; label: string;
}) {
  const total = slices.reduce((n, s) => n + s.value, 0);
  const r = 80;
  const c = 2 * Math.PI * r;
  const gap = slices.length > 1 ? 2 : 0;
  // Where each slice starts on the ring: the lengths of the slices before it.
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((n, x) => n + (x.value / total) * c, 0));
  const pct = (v: number) => (total ? Math.round((v / total) * 100) : 0);
  return (
    <figure className="space-y-4" aria-label={label}>
      <div className="relative mx-auto size-[220px]">
        <svg viewBox="0 0 220 220" className="size-full -rotate-90" role="group" aria-label={label}>
          <circle cx="110" cy="110" r={r} fill="none" strokeWidth="28" className="stroke-line" />
          {slices.map((s, i) => {
            const len = (s.value / total) * c;
            const dash = `${Math.max(len - gap, 0.5)} ${c}`;
            const offset = -starts[i];
            return (
              <Link key={s.key} href={href(s.key)} scroll={false} aria-label={`${s.label}, ${format(s.value)}, ${pct(s.value)}%`}>
                <circle cx="110" cy="110" r={r} fill="none" strokeWidth="28" stroke={s.color}
                  strokeDasharray={dash} strokeDashoffset={offset}
                  opacity={active && active !== s.key ? 0.35 : 1} className="transition-opacity" />
              </Link>
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">{center}</div>
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {slices.map((s) => (
          <li key={s.key}>
            <Link href={href(s.key)} scroll={false} aria-current={active === s.key ? "true" : undefined}
              className={`flex min-h-11 items-center gap-3 px-4 py-2.5 text-sm ${active === s.key ? "bg-brand-soft" : ""}`}>
              <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className="min-w-0 flex-1 truncate font-semibold">{s.label}</span>
              <span className="tabular-nums">{format(s.value)}</span>
              <span className="w-10 text-right tabular-nums text-muted">{pct(s.value)}%</span>
            </Link>
          </li>
        ))}
      </ul>
    </figure>
  );
}
