"use client";
import { hasBuiltInArtwork, initialsOf } from "@/lib/product";
import Link from "@/components/app-link";
import { useT } from "./i18n";
import { msg } from "@/lib/i18n";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

// The ☰ menu: opens from the left with the logo, who's signed in, a search box and the app's
// sections in four groups, each with its own colored icon. The search also finds the settings
// people look for most. The header's menu button opens it with a window event.

const OPEN = "woofers:open-menu";
export const openMenu = () => window.dispatchEvent(new Event(OPEN));

const ICONS: Record<string, string> = {
  "/today": "M12 2C8 2 5 5 5 9c0 5 7 13 7 13s7-8 7-13c0-4-3-7-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5Z",
  "/calendar": "M7 2v2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7Zm-2 7h14v10H5V9Z",
  "/clients": "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-4 0-8 2-8 5v1h16v-1c0-3-4-5-8-5Z",
  "/requests": "M12 22a2.5 2.5 0 0 0 2.5-2.5h-5A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.8V3a1.5 1.5 0 0 0-3 0v1.2A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z",
  "/pending": "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 5h-2v6l5 3 1-1.7-4-2.3V7Z",
  "/waitlist": "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 5v5.4l3.5 2.1-1 1.7L11 13.5V7h2Z",
  "/abandoned": "M7 4h10l1 3H6l1-3Zm-2 5h14l-1.2 10.2A2 2 0 0 1 15.8 21H8.2a2 2 0 0 1-2-1.8L5 9Zm4 3v6h2v-6H9Zm4 0v6h2v-6h-2Z",
  "/marketing": "M3 10v4a1 1 0 0 0 1 1h2l5 4V5L6 9H4a1 1 0 0 0-1 1Zm13.5 2A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4ZM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6Z",
  "/receipts": "M6 2h12v20l-3-2-3 2-3-2-3 2V2Zm3 5v2h6V7H9Zm0 4v2h6v-2H9Z",
  "/reports": "M4 20V10h3v10H4Zm6.5 0V4h3v16h-3ZM17 20v-7h3v7h-3Z",
  "/expenses": "M4 6h16v12H4V6Zm2 2v8h12V8H6Zm6 1.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z",
  "/settings/messages": "M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2Z",
  "/help": "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 17h-2v-2h2v2Zm2.1-7.8-.9.9c-.7.7-1.2 1.3-1.2 2.9h-2v-.5c0-1.1.5-2.1 1.2-2.8l1.2-1.3a1.9 1.9 0 0 0 .6-1.4 2 2 0 0 0-4 0H8a4 4 0 1 1 8 0c0 .9-.4 1.7-.9 2.2Z",
  "/settings": "M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-1.7-1L15 3h-4l-.4 2.6a7 7 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 1.7 1L11 21h4l.4-2.6a7 7 0 0 0 1.7-1l2.4 1 2-3.4-2.1-1.6ZM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z",
};

type Item = { href: string; label: string; icon: string; tone: string; perm?: string };
const I = (href: string, label: string, tone: string, perm?: string, icon = href): Item => ({ href, label, icon: ICONS[icon], tone, perm });

const GROUPS: { title: string; items: Item[] }[] = [
  { title: msg("Day to day"), items: [
    I("/today", msg("Today's route"), "#2f7de1"),
    I("/calendar", msg("Appointments"), "#14a38b"),
    I("/clients", msg("Clients & pets"), "#8b5cf6"),
    I("/requests", msg("Booking requests"), "#0ea5c6"),
    I("/pending", msg("Pending"), "#e5604d", "payments"),
    I("/waitlist", msg("Waitlist"), "#e8a317"),
  ] },
  { title: msg("Money"), items: [
    I("/reports", msg("Finance & reports"), "#14a38b", "reports"),
    I("/expenses", msg("Expenses"), "#e5604d", "reports"),
    I("/receipts", msg("Receipts"), "#2f7de1", "payments"),
  ] },
  { title: msg("Bring in clients"), items: [
    I("/marketing", msg("Marketing"), "#e8a317", "marketing"),
    I("/abandoned", msg("Abandoned bookings"), "#8b5cf6", "settings"),
    I("/settings/messages", msg("Texts and email"), "#0ea5c6", "settings"),
  ] },
  { title: msg("Account"), items: [
    I("/settings", msg("Settings"), "#64748b"),
    I("/help", msg("Help"), "#2f7de1"),
  ] },
];

// Found by the search box only, so the menu stays short: the settings people look for most.
const SHORTCUTS: Item[] = [
  I("/settings/services", msg("Services and prices"), "#64748b", "settings", "/settings"),
  I("/settings/hours", msg("Working hours"), "#64748b", "settings", "/settings"),
  I("/settings/closed", msg("Closed dates and holidays"), "#64748b", "settings", "/settings"),
  I("/settings/team", msg("Team"), "#64748b", "settings", "/settings"),
  I("/settings/booking", msg("Online booking"), "#64748b", "settings", "/settings"),
  I("/settings/areas", msg("Service areas"), "#64748b", "settings", "/settings"),
  I("/settings/business", msg("Business"), "#64748b", "settings", "/settings"),
  I("/settings/account", msg("Account"), "#64748b", undefined, "/settings"),
  I("/settings/notifications", msg("Notifications"), "#64748b", undefined, "/settings"),
  I("/settings/look", msg("Look"), "#64748b", undefined, "/settings"),
  I("/reports/payroll", msg("Payroll"), "#14a38b", "reports", "/reports"),
];

export function SideMenu({ staffName, businessName, requests, pending = 0, role, can, logo, admin = false }: {
  staffName: string; businessName: string; requests: number; pending?: number; role: string; can: Record<string, boolean>; logo: string | null;
  /** The app owner: a link to their own dashboard (/admin). */
  admin?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const path = usePathname();
  const { t } = useT();
  useEffect(() => {
    const show = () => { setQ(""); setOpen(true); };
    window.addEventListener(OPEN, show);
    return () => window.removeEventListener(OPEN, show);
  }, []);
  if (!open) return null;
  const allowed = (i: Item) => !i.perm || can[i.perm];
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length
    ? [...GROUPS.flatMap((g) => g.items), ...SHORTCUTS].filter(allowed).filter((i) => words.every((w) => t(i.label).toLowerCase().includes(w)))
    : [];
  const close = () => setOpen(false);
  const row = (i: Item) => {
    const active = path === i.href || (i.href !== "/settings" && path.startsWith(i.href + "/"));
    const badge = i.href === "/pending" ? pending : i.href === "/requests" ? requests : 0;
    return (
      <li key={i.href}>
        <Link href={i.href} onClick={close} aria-current={active ? "page" : undefined}
          className={`flex min-h-12 items-center gap-3 rounded-2xl px-2.5 py-2 text-[17px] font-semibold leading-tight ${active ? "bg-white/12 text-white" : "text-white/95 hover:bg-white/6"}`}>
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-xl" style={{ background: `${i.tone}33`, color: i.tone }}>
            <svg viewBox="0 0 24 24" className="size-5" fill="currentColor"><path d={i.icon} /></svg>
          </span>
          <span className="min-w-0 flex-1">{t(i.label)}</span>
          {badge > 0 && (
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${i.href === "/pending" ? "bg-danger text-white" : "bg-sky text-navy"}`}>{badge}</span>
          )}
          {active && <span aria-hidden className="h-6 w-1 rounded-full bg-gold" />}
        </Link>
      </li>
    );
  };
  return (
    <div className="fixed inset-0 z-50 flex animate-fade" onClick={close}>
      <nav aria-label={t("Menu")} onClick={(e) => e.stopPropagation()}
        className="flex h-full w-[86%] max-w-sm flex-col bg-navy-deep pb-[env(safe-area-inset-bottom)] pt-[max(1rem,env(safe-area-inset-top))] text-white shadow-2xl">
        <div className="flex items-center gap-3 px-4 pb-3">
          {logo || hasBuiltInArtwork(businessName) ? (
            // eslint-disable-next-line @next/next/no-img-element -- small logo
            <img src={logo ?? "/logo.png"} alt="" width={400} height={380} className="size-14 shrink-0 rounded-full bg-white object-contain p-2" />
          ) : (
            <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-full bg-white text-xl font-extrabold text-navy">
              {initialsOf(businessName)}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-bold">{businessName}</p>
            <p className="truncate text-sm text-white/75">{staffName} · {t(ROLE_NAMES[role] ?? role)}</p>
          </div>
          <button type="button" onClick={close} aria-label={t("Close")} className="flex size-11 shrink-0 items-center justify-center rounded-full text-2xl text-white/80 hover:bg-white/10">×</button>
        </div>
        <div className="px-4 pb-2">
          <label className="flex items-center gap-2 rounded-2xl bg-white/10 px-3">
            <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-white/70" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search the menu")} aria-label={t("Search the menu")}
              className="min-h-11 w-full bg-transparent text-white placeholder:text-white/60 focus:outline-none" />
          </label>
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          {words.length ? (
            found.length ? <ul className="space-y-0.5 pt-1">{found.map(row)}</ul>
              : <p className="px-3 py-6 text-center text-white/75">{t("Nothing found")}</p>
          ) : (
            GROUPS.map((g) => {
              const items = g.items.filter(allowed);
              if (!items.length) return null;
              return (
                <section key={g.title} aria-label={t(g.title)} className="pt-3">
                  <h2 className="px-3 pb-1 text-xs font-bold uppercase tracking-wider text-gold-light/85">{t(g.title)}</h2>
                  <ul className="space-y-0.5">{items.map(row)}</ul>
                </section>
              );
            })
          )}
          {admin && !words.length && (
            <ul className="mt-3 border-t border-white/10 pt-3">
              {row({ href: "/admin", label: "Painel do app", icon: "M3 13h8V3H3v10Zm0 8h8v-6H3v6Zm10 0h8V11h-8v10Zm0-18v6h8V3h-8Z", tone: "#19b2e6" })}
            </ul>
          )}
        </div>
      </nav>
      <div className="flex-1 bg-black/55" aria-hidden />
    </div>
  );
}

const ROLE_NAMES: Record<string, string> = { owner: msg("Owner"), admin: msg("Admin"), groomer: msg("Groomer") };

export function MenuButton() {
  const { t } = useT();
  return (
    <button type="button" onClick={openMenu} aria-label={t("Open menu")} className="-ml-2 flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 text-white hover:bg-white/10">
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
        <path d="M4 6h16M4 12h12M4 18h16" />
      </svg>
    </button>
  );
}
