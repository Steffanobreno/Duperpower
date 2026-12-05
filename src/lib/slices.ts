// Donut slices for the Reports pages: biggest first, the small ones folded into "Other" when there
// are too many to tell apart, and a color for each.

/** Six colors that stay apart from each other on the light and the dark theme. */
export const CHART_COLORS = ["#2f7de1", "#14a38b", "#e8a317", "#e5604d", "#8b5cf6", "#0ea5c6"];
/** "Other" and "No information" are gray, so they never look like a real group. */
export const MUTED_COLOR = "#94a3b8";

export type Slice = { key: string; label: string; value: number; count: number; color: string };
type Row = { key: string; label: string; value: number; count: number; color?: string };

/** The key of the folded "Other" slice; never a real key (a payment method can be "other"). */
export const OTHER_KEY = "__other";

export function toSlices(rows: Row[], opts: { max?: number; otherBelow?: number; otherLabel: string }): Slice[] {
  const max = opts.max ?? 6;
  const below = opts.otherBelow ?? 0.04;
  const kept = rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  const total = kept.reduce((n, r) => n + r.value, 0);
  if (!total) return [];
  const small = kept.length > max ? kept.filter((r) => r.value / total < below) : [];
  const big = kept.filter((r) => !small.includes(r));
  let i = 0;
  const out: Slice[] = big.map((r) => ({
    ...r,
    color: r.color ?? (r.key === "none" ? MUTED_COLOR : CHART_COLORS[i++ % CHART_COLORS.length]),
  }));
  if (small.length) {
    out.push({
      key: OTHER_KEY, label: opts.otherLabel, color: MUTED_COLOR,
      value: small.reduce((n, r) => n + r.value, 0), count: small.reduce((n, r) => n + r.count, 0),
    });
  }
  return out;
}
