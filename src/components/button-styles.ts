// The one place buttons get their look. Button/ButtonLink (ui.tsx) and the booking page's big
// buttons all use these classes: solid navy for the main action, quiet variants for the rest,
// no gradient, no outline. A pressed button gets darker (see globals.css), not see-through.
const base =
  "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed";
export const buttonKinds = {
  primary: "bg-brand text-on-brand hover:bg-brand-strong disabled:bg-brand/40",
  secondary: "bg-surface text-ink border border-line hover:bg-bg disabled:opacity-50",
  ghost: "text-brand hover:bg-brand-soft disabled:opacity-50",
  danger: "bg-surface text-danger border border-danger/30 hover:bg-danger-soft disabled:opacity-50",
};
export type ButtonKind = keyof typeof buttonKinds;
export const buttonClass = (kind: ButtonKind = "primary", className = "") => `${base} ${buttonKinds[kind]} ${className}`;
