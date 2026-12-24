// The one place buttons get their look. Button/ButtonLink (ui.tsx) and the booking page's big
// buttons all use these classes: solid navy (52px tall) for the main action, white with a thin border
// (44px) for the rest, no gradient. A pressed button gets darker (see globals.css), not see-through.
const base =
  "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 font-semibold transition-colors disabled:cursor-not-allowed";
export const buttonKinds = {
  primary: "min-h-13 bg-brand text-base text-on-brand hover:bg-brand-strong disabled:bg-muted",
  secondary: "min-h-11 bg-surface text-[15px] text-ink border border-control hover:bg-soft disabled:opacity-50",
  ghost: "min-h-11 text-[15px] text-link hover:bg-brand-soft disabled:opacity-50",
  danger: "min-h-11 bg-surface text-[15px] text-danger border border-control hover:bg-danger-soft disabled:opacity-50",
};
export type ButtonKind = keyof typeof buttonKinds;
export const buttonClass = (kind: ButtonKind = "primary", className = "") => `${base} ${buttonKinds[kind]} ${className}`;
