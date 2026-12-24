"use client";
import { hasBuiltInArtwork, initialsOf } from "@/lib/product";
import Link from "@/components/app-link";
import { useT } from "./i18n";
import { msg } from "@/lib/i18n";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

// The ☰ menu: opens from the left with the logo, the owner's name and every section of
// the app. The header's menu button opens it with a window event, so any page header can.

const OPEN = "woofers:open-menu";
export const openMenu = () => window.dispatchEvent(new Event(OPEN));

const ITEMS = [
  { href: "/today", label: msg("Today's route"), icon: "M12 2C8 2 5 5 5 9c0 5 7 13 7 13s7-8 7-13c0-4-3-7-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5Z" },
  { href: "/calendar", label: msg("Appointments"), icon: "M7 2v2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7Zm-2 7h14v10H5V9Z" },
  { href: "/clients", label: msg("Clients & pets"), icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-4 0-8 2-8 5v1h16v-1c0-3-4-5-8-5Z" },
  { href: "/requests", label: msg("Booking requests"), icon: "M12 22a2.5 2.5 0 0 0 2.5-2.5h-5A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.8V3a1.5 1.5 0 0 0-3 0v1.2A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z" },
  { href: "/pending", perm: "payments", label: msg("Pending"), icon: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 5h-2v6l5 3 1-1.7-4-2.3V7Z" },
  { href: "/waitlist", label: msg("Waitlist"), icon: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 5v5.4l3.5 2.1-1 1.7L11 13.5V7h2Z" },
  { href: "/abandoned", perm: "settings", label: msg("Abandoned bookings"), icon: "M7 4h10l1 3H6l1-3Zm-2 5h14l-1.2 10.2A2 2 0 0 1 15.8 21H8.2a2 2 0 0 1-2-1.8L5 9Zm4 3v6h2v-6H9Zm4 0v6h2v-6h-2Z" },
  { href: "/marketing", perm: "marketing", label: msg("Marketing"), icon: "M3 10v4a1 1 0 0 0 1 1h2l5 4V5L6 9H4a1 1 0 0 0-1 1Zm13.5 2A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4ZM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6Z" },
  { href: "/receipts", perm: "payments", label: msg("Receipts"), icon: "M6 2h12v20l-3-2-3 2-3-2-3 2V2Zm3 5v2h6V7H9Zm0 4v2h6v-2H9Z" },
  { href: "/reports", perm: "reports", label: msg("Finance & reports"), icon: "M4 20V10h3v10H4Zm6.5 0V4h3v16h-3ZM17 20v-7h3v7h-3Z" },
  { href: "/expenses", perm: "reports", label: msg("Expenses"), icon: "M4 6h16v12H4V6Zm2 2v8h12V8H6Zm6 1.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5Z" },
  { href: "/settings/messages", perm: "settings", label: msg("Texts and email"), icon: "M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2Z" },
  { href: "/help", label: msg("Help"), icon: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 17h-2v-2h2v2Zm2.1-7.8-.9.9c-.7.7-1.2 1.3-1.2 2.9h-2v-.5c0-1.1.5-2.1 1.2-2.8l1.2-1.3a1.9 1.9 0 0 0 .6-1.4 2 2 0 0 0-4 0H8a4 4 0 1 1 8 0c0 .9-.4 1.7-.9 2.2Z" },
  { href: "/settings", label: msg("Settings"), icon: "M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-1.7-1L15 3h-4l-.4 2.6a7 7 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 1.7 1L11 21h4l.4-2.6a7 7 0 0 0 1.7-1l2.4 1 2-3.4-2.1-1.6ZM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z" },
];

export function SideMenu({ staffName, businessName, requests, pending = 0, role, can, logo, admin = false }: {
  staffName: string; businessName: string; requests: number; pending?: number; role: string; can: Record<string, boolean>; logo: string | null;
  /** The app owner: a link to their own dashboard (/admin). */
  admin?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const { t } = useT();
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN, show);
    return () => window.removeEventListener(OPEN, show);
  }, []);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex animate-fade" onClick={() => setOpen(false)}>
      <nav aria-label={t("Menu")} onClick={(e) => e.stopPropagation()}
        className="flex h-full w-[78%] max-w-xs flex-col overflow-y-auto bg-navy-deep pb-[env(safe-area-inset-bottom)] pt-[max(1.5rem,env(safe-area-inset-top))] text-white shadow-2xl">
        <div className="px-6 pb-6 text-center">
          {logo || hasBuiltInArtwork(businessName) ? (
            // eslint-disable-next-line @next/next/no-img-element -- small logo
            <img src={logo ?? "/logo.png"} alt="" width={400} height={380} className="mx-auto h-24 w-24 rounded-full bg-white object-contain p-3.5" />
          ) : (
            <span aria-hidden className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-white text-3xl font-extrabold text-navy">
              {initialsOf(businessName)}
            </span>
          )}
          <p className="mt-3 font-bold">{staffName} <span className="font-normal text-white/60">({t(ROLE_NAMES[role] ?? role)})</span></p>
          <p className="text-sm text-white/60">{businessName}</p>
        </div>
        <ul className="flex-1 space-y-1 px-3">
          {ITEMS.filter((i) => !("perm" in i) || can[i.perm as string]).map((i) => {
            const active = path === i.href || (i.href !== "/settings" && path.startsWith(i.href + "/"));
            return (
              <li key={i.href}>
                <Link href={i.href} onClick={() => setOpen(false)}
                  className={`flex items-center gap-4 rounded-xl px-3 py-3.5 text-lg font-semibold ${active ? "bg-white/10 text-sky" : "hover:bg-white/5"}`}>
                  <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" fill="currentColor" aria-hidden><path d={i.icon} /></svg>
                  {t(i.label)}
                  {i.href === "/pending" && pending > 0 && (
                    <span className="ml-auto rounded-full bg-danger px-2 py-0.5 text-xs font-bold text-white">{pending}</span>
                  )}
                  {i.href === "/requests" && requests > 0 && (
                    <span className="ml-auto rounded-full bg-sky px-2 py-0.5 text-xs font-bold text-navy">{requests}</span>
                  )}
                </Link>
              </li>
            );
          })}
          {admin && (
            <li>
              <Link href="/admin" onClick={() => setOpen(false)} className="flex items-center gap-4 rounded-xl px-3 py-3.5 text-lg font-semibold text-sky hover:bg-white/5">
                <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" fill="currentColor" aria-hidden><path d="M3 13h8V3H3v10Zm0 8h8v-6H3v6Zm10 0h8V11h-8v10Zm0-18v6h8V3h-8Z" /></svg>
                Painel do app
              </Link>
            </li>
          )}
        </ul>
      </nav>
      <div className="flex-1 bg-black/50" aria-hidden />
    </div>
  );
}

const ROLE_NAMES: Record<string, string> = { owner: msg("Owner"), admin: msg("Admin"), groomer: msg("Groomer") };

/** `floating`: a white square over the map (Today); otherwise white on the navy bar. */
export function MenuButton({ floating = false }: { floating?: boolean }) {
  const { t } = useT();
  return (
    <button type="button" onClick={openMenu} aria-label={t("Open menu")} className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center p-2 ${floating
        ? "rounded-xl bg-surface text-ink shadow-float hover:bg-soft" : "-ml-2 rounded-lg text-white hover:bg-white/10"}`}>
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
        <path d="M4 6h16M4 12h12M4 18h16" />
      </svg>
    </button>
  );
}
