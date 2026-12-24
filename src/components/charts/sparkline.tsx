/**
 * A small trend line with a soft area under it (the hero card). It draws nothing
 * when there are fewer than two points.
 */
export function Sparkline({ values, label, className = "", tone = "navy" }: { values: number[]; label: string; className?: string; tone?: "navy" | "brand" }) {
  if (values.length < 2) return null;
  const w = 300;
  const h = 56;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 4 - (v / max) * (h - 12)] as const);
  // A smooth curve: each segment bends through the middle of its neighbors.
  const line = pts.reduce((d, [x, y], i) => {
    if (i === 0) return `M${x},${y}`;
    const [px, py] = pts[i - 1];
    const mx = (px + x) / 2;
    return `${d} C${mx},${py} ${mx},${y} ${x},${y}`;
  }, "");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label} className={`h-14 w-full overflow-visible ${className}`}>
      <path d={`${line} L${w},${h} L0,${h} Z`} className={tone === "brand" ? "fill-brand/15" : "fill-navy/10"} />
      <path d={line} fill="none" strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" className={tone === "brand" ? "stroke-brand" : "stroke-navy"} />
    </svg>
  );
}
