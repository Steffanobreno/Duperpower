"use client";
import Link from "@/components/app-link";
import { useT } from "./i18n";
import { msg } from "@/lib/i18n";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const TABS = [
  { href: "/today", label: msg("Today"), icon: "M12 21s7-7 7-12A7 7 0 0 0 5 9c0 5 7 12 7 12ZM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" },
  { href: "/calendar", label: msg("Calendar"), icon: "M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM4 10h16M8 3v4M16 3v4" },
  { href: "/clients", label: msg("Clients"), icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 20c1-4 4-6 8-6s7 2 8 6" },
  { href: "/reports", label: msg("Reports"), perm: "reports", icon: "M4 4v16h16M8 15l4-5 3 3 5-7" },
  { href: "/settings", label: msg("Settings"), icon: "M4 8h9M19 8h1M4 16h1M11 16h9M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" },
];

export function TabBar({ can }: { can: Record<string, boolean> }) {
  const path = usePathname();
  const { t: tr } = useT();
  // The tabs are fetched ahead (so they open at once), but only a few seconds after a screen
  // opens: the first taps after opening the app don't wait behind those fetches.
  const [ahead, setAhead] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setAhead(true), 4000);
    return () => clearTimeout(t);
  }, []);
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto flex max-w-3xl">
        {TABS.filter((t) => !("perm" in t) || can[t.perm as string]).map((t) => {
          const active = path === t.href || path.startsWith(t.href + "/");
          return (
            <li key={t.href} className="flex-1">
              <Link
                href={t.href}
                prefetch={ahead ? null : false}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-1 pb-2.5 pt-3 text-xs ${active ? "font-bold text-brand" : "font-medium text-muted"}`}
              >
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={active ? 2.3 : 1.8}
                  strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d={t.icon} />
                </svg>
                {tr(t.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
