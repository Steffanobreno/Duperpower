import Link from "@/components/app-link";

export type Stack = { label: string; bottom: number; top: number; href?: string; current?: boolean };

/**
 * Rounded bars of two stacked parts (a dark one at the bottom, a light one above it), like a
 * savings app's "growth" chart. The current bar's label is bold; each bar opens its period.
 * Named "label: bottom + top" for screen readers.
 */
export function StackedBars({ items, format, label, names, colors = ["#14a38b", "#9fe3cf"] }: {
  items: Stack[]; format: (n: number) => string; label: string; names: [string, string]; colors?: [string, string];
}) {
  const max = Math.max(1, ...items.map((b) => b.bottom + b.top));
  const h = 150;
  return (
    <figure aria-label={label} className="space-y-2">
      <div className="flex items-end gap-2.5" style={{ height: h }}>
        {items.map((b, i) => {
          const name = `${b.label}: ${names[0]} ${format(b.bottom)}, ${names[1]} ${format(b.top)}`;
          const bar = (
            <span className="flex h-full w-full flex-col justify-end">
              <span className="block rounded-t-md" style={{ height: `${(b.top / max) * 100}%`, background: colors[1] }} />
              <span className={`block ${b.top ? "" : "rounded-t-md"} rounded-b-md`} style={{ height: `${Math.max((b.bottom / max) * 100, b.bottom ? 2 : 0)}%`, background: colors[0] }} />
            </span>
          );
          return b.href
            ? <Link key={i} href={b.href} aria-label={name} title={name} className="flex h-full min-w-0 flex-1">{bar}</Link>
            : <span key={i} role="img" aria-label={name} title={name} className="flex h-full min-w-0 flex-1">{bar}</span>;
        })}
      </div>
      <div aria-hidden className="flex gap-2.5 text-[11px] text-muted">
        {items.map((b, i) => <span key={i} className={`min-w-0 flex-1 truncate text-center ${b.current ? "font-bold text-ink" : ""}`}>{b.label}</span>)}
      </div>
      <figcaption className="flex justify-center gap-4 text-xs text-muted">
        {names.map((n, i) => (
          <span key={n} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm" style={{ background: colors[i] }} />{n}</span>
        ))}
      </figcaption>
    </figure>
  );
}
