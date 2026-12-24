import Link from "@/components/app-link";

export type Part = { key: string; label: string; value: number; color: string; href?: string; sub?: string };

/**
 * One bar split into colored parts by size, and the parts listed under it with a dot, the name,
 * the share and the amount: "how it's spread". Rows with an href open their page.
 */
export function SplitBar({ parts, format, label }: { parts: Part[]; format: (n: number) => string; label: string }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  const pct = (v: number) => (total ? Math.round((v / total) * 100) : 0);
  return (
    <figure aria-label={label} className="space-y-3">
      <div aria-hidden className="flex h-4 gap-1 overflow-hidden rounded-full">
        {parts.filter((p) => p.value > 0).map((p) => (
          <span key={p.key} className="h-full rounded-[4px] first:rounded-l-full last:rounded-r-full" style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />
        ))}
      </div>
      <ul className="divide-y divide-line">
        {parts.map((p) => {
          const row = (
            <>
              <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{p.label}</span>
                <span className="block text-xs text-muted">{pct(p.value)}%{p.sub ? ` · ${p.sub}` : ""}</span>
              </span>
              <span className="text-sm font-bold tabular-nums">{format(p.value)}</span>
            </>
          );
          return (
            <li key={p.key}>
              {p.href ? <Link href={p.href} className="flex items-center gap-3 py-2.5">{row}</Link> : <div className="flex items-center gap-3 py-2.5">{row}</div>}
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
