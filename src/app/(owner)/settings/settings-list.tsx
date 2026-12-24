"use client";
import { useT } from "@/components/i18n";
import Link from "@/components/app-link";
import { useState } from "react";

// An icon and a color for each settings page (stroke drawings, 24×24).
const ICON: Record<string, [string, string]> = {
  "/settings/account": ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c0-4 3.6-7 8-7s8 3 8 7", "#2f7de1"],
  "/billing": ["M3 6h18v12H3zM3 10h18M7 15h3", "#14a38b"],
  "/settings/business": ["M4 21V8l8-5 8 5v13M9 21v-6h6v6", "#8b5cf6"],
  "/settings/hours": ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2", "#0ea5c6"],
  "/settings/closed": ["M5 5h14v15H5zM5 9h14M9 3v4M15 3v4M9.5 13.5l5 5M14.5 13.5l-5 5", "#e5604d"],
  "/settings/services": ["M6 3l3 9M18 3l-3 9M9 12a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM15 12a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z", "#e8a317"],
  "/settings/team": ["M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c0-3.3 2.9-6 6.5-6s6.5 2.7 6.5 6M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2.1.8 3.5 2.9 3.5 6", "#2f7de1"],
  "/settings/lists": ["M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01", "#8b5cf6"],
  "/settings/import": ["M12 3v12M7 10l5 5 5-5M4 21h16", "#14a38b"],
  "/settings/agreement": ["M7 3h8l4 4v14H7zM15 3v4h4M10 13h6M10 17h4", "#64748b"],
  "/settings/look": ["M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9Z", "#8b5cf6"],
  "/settings/calendar-view": ["M5 5h14v15H5zM5 9h14M9 3v4M15 3v4M8 13h3M8 16h6", "#0ea5c6"],
  "/settings/calendar": ["M5 5h14v15H5zM5 9h14M9 3v4M15 3v4M10 15l1.5 1.5L15 13", "#14a38b"],
  "/settings/messages": ["M21 12a8.5 8.5 0 0 1-12.4 7.6L3 21l1.4-5.4A8.5 8.5 0 1 1 21 12Z", "#0ea5c6"],
  "/settings/notifications": ["M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2ZM10 20a2 2 0 0 0 4 0", "#e8a317"],
  "/settings/booking": ["M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2", "#2f7de1"],
  "/settings/areas": ["M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12ZM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z", "#e5604d"],
  "/requests": ["M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2ZM10 20a2 2 0 0 0 4 0", "#0ea5c6"],
  "/settings/backups": ["M7 18a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 8.5a4.5 4.5 0 0 1-1 9.5H7ZM12 11v6M9.5 14.5 12 17l2.5-2.5", "#14a38b"],
  "/help": ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01", "#2f7de1"],
};

export type SettingsGroup = { title: string; links: { href: string; title: string; text: string }[] };

/** The settings menu in groups, with a search box that narrows it as you type. */
export function SettingsList({ groups }: { groups: SettingsGroup[] }) {
  const { t } = useT();
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = groups
    .map((g) => ({
      ...g,
      links: g.links.filter((l) => words.every((w) => `${t(g.title)} ${t(l.title)} ${t(l.text)} ${g.title} ${l.title}`.toLowerCase().includes(w))),
    }))
    .filter((g) => g.links.length);
  return (
    <div className="space-y-4">
      <label className="block">
        <span className="sr-only">{t("Search settings")}</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("Search settings")}
          className="block min-h-12 w-full rounded-2xl border border-line bg-surface px-4 py-2.5 text-ink placeholder:text-muted focus:border-brand focus:outline-none"
        />
      </label>
      {shown.map((g) => (
        <section key={g.title} className="space-y-2">
          <h2 className="section-label">{t(g.title)}</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
            {g.links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="flex items-center gap-3 px-4 py-3 hover:bg-bg">
                  {ICON[l.href] && (
                    <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl" style={{ background: `${ICON[l.href][1]}22`, color: ICON[l.href][1] }}>
                      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d={ICON[l.href][0]} /></svg>
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-[17px] font-semibold leading-snug">{t(l.title)}</div>
                    <div className="text-sm text-muted">{t(l.text)}</div>
                  </div>
                  <span aria-hidden className="text-muted">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!shown.length && <p className="py-6 text-center text-sm text-muted">{t("Nothing matches “{q}”.", { q: q })}</p>}
    </div>
  );
}
