import type { ReactNode } from "react";

/**
 * A ring of short ticks, colored around the circle up to `fill` (0..1) and gray after it, with
 * anything in the middle: the profit card. One tick color per slice of `colors`, in order.
 */
export function TickRing({ fill, colors, label, children, ticks = 60 }: {
  fill: number; colors: string[]; label: string; children: ReactNode; ticks?: number;
}) {
  const on = Math.round(Math.min(Math.max(fill, 0), 1) * ticks);
  const size = 200;
  const c = size / 2;
  return (
    <div role="img" aria-label={label} className="relative mx-auto size-[200px]">
      <svg viewBox={`0 0 ${size} ${size}`} className="size-full" aria-hidden>
        {Array.from({ length: ticks }, (_, i) => {
          const a = (i / ticks) * 2 * Math.PI - Math.PI / 2;
          const [r1, r2] = [80, 96];
          const color = i < on ? colors[Math.floor((i / Math.max(on, 1)) * colors.length)] ?? colors[0] : undefined;
          return (
            <line key={i} x1={c + r1 * Math.cos(a)} y1={c + r1 * Math.sin(a)} x2={c + r2 * Math.cos(a)} y2={c + r2 * Math.sin(a)}
              strokeWidth="4.5" strokeLinecap="round" stroke={color} className={color ? undefined : "stroke-line"} />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
