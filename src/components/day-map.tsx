"use client";
import { useT } from "@/components/i18n";
import Link from "@/components/app-link";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import "leaflet/dist/leaflet.css";
import { useRouter } from "next/navigation";
import { drawDayMap, type MapEngine, type MapStop } from "./map-engines";
import { setStatusAction } from "@/app/(owner)/appointments/actions";

// The groomer's day as a map with the visits as cards along the bottom (MoeGo-style).
// Swiping the cards moves to the next visit and centers its pin; tapping a pin shows its card.
// Google Maps when its browser key is set, else OpenStreetMap (see map-engines.ts).

export type DayStop = {
  id: string;
  n: number;
  lat: number | null;
  lng: number | null;
  time: string; // "8:45 AM – 10:45 AM"
  status: { label: string; className: string };
  /** Finished (its pin is green). */
  done: boolean;
  client: string;
  initials: string;
  isNew: boolean;
  pets: string; // "Buddy · Havanese"
  phone: string;
  address: string | null;
  directions: string | null;
  next: { to: string; label: string } | null;
  drive: string | null; // "12min drive" to this stop
  codes: { label: string; color: string }[]; // the pets' codes (Matted, Biter…)
  alerts: string[]; // "Biscuit: Rabies expired Oct 29"
  /** A longer warning about the visit, shown in full (e.g. no ZIP code). */
  warning?: string | null;
};

// The smallest map: still room for a visit card and the "Route in Google Maps" button.
const MIN_HEIGHT = 300;

export function DayMap({ stops, path, route, compact = false, overlay, start = 0 }: {
  stops: DayStop[]; path?: [number, number][]; route?: string | null;
  /** The card to open on (Today: the visit that's next, not the day's first). */
  start?: number;
  /** Smaller, when the whole month is open above it. */
  compact?: boolean;
  /** A chip over the map's top-left corner (it takes no room above the map). */
  overlay?: ReactNode;
}) {
  const { t } = useT();
  const outer = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const engine = useRef<MapEngine | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [active, setActive] = useState(() => Math.min(Math.max(start, 0), Math.max(stops.length - 1, 0)));
  const [height, setHeight] = useState<number | null>(null);
  const key = JSON.stringify(stops.map((s) => [s.id, s.lat, s.lng])) + (path?.length ?? 0);

  const show = (i: number, smooth = true) => {
    const card = rail.current?.children[i] as HTMLElement | undefined;
    card?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", inline: "center", block: "nearest" });
  };

  // Fill the screen from the map's top down to the tab bar, so the cards are never under it.
  useEffect(() => {
    if (compact) return;
    const fit = () => {
      const el = outer.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const nav = document.querySelector<HTMLElement>('nav[aria-label="Main"]');
      const navTop = nav && getComputedStyle(nav).position === "fixed" ? nav.getBoundingClientRect().top : window.innerHeight;
      setHeight(Math.max(MIN_HEIGHT, Math.floor(navTop - top)));
    };
    fit();
    // Again whenever anything above moves the map (another day adds "Find the best order", a
    // banner shows up, the fonts load): the page keeps this map when the day changes.
    let frame = 0;
    const soon = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    };
    const sizes = new ResizeObserver(soon);
    sizes.observe(document.body);
    // The page's own content (not the map's tiles and pins): a new button or banner above.
    const page = outer.current?.closest("main") ?? document.body;
    const added = new MutationObserver((changes) => {
      if (changes.some((c) => !box.current?.contains(c.target))) soon();
    });
    added.observe(page, { childList: true, subtree: true });
    window.addEventListener("resize", soon);
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      added.disconnect();
      window.removeEventListener("resize", soon);
    };
  }, [compact]);

  // The map, its pins and the route (Google Maps when its key is set, OpenStreetMap otherwise).
  // One drawing at a time: a redraw waits until the previous map is drawn and removed.
  useEffect(() => {
    let cancelled = false;
    let drawn: MapEngine | undefined;
    const run = queue.current.then(async () => {
      if (cancelled || !box.current) return;
      const d = await drawDayMap({ box: box.current, stops, path, onPin: (i) => show(i) });
      if (cancelled) return d.destroy();
      drawn = engine.current = d;
      d.focus(stops[active]);
    });
    queue.current = run.catch(() => {});
    return () => {
      cancelled = true;
      drawn?.destroy();
      engine.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- redraw only when the stops or the path change
  }, [key]);

  // Open on the starting card (without animation), before the rail's scroll starts tracking it.
  useEffect(() => {
    if (active > 0) show(active, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  // The card in the middle of the rail is the active visit: highlight and center its pin.
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const onScroll = () => {
      const mid = el.scrollLeft + el.clientWidth / 2;
      let best = 0;
      [...el.children].forEach((c, i) => {
        const card = c as HTMLElement;
        if (Math.abs(card.offsetLeft + card.offsetWidth / 2 - mid) < Math.abs((el.children[best] as HTMLElement).offsetLeft + (el.children[best] as HTMLElement).offsetWidth / 2 - mid)) best = i;
      });
      setActive(best);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    engine.current?.focus(stops[active]);
  }, [active, stops]);

  return (
    // Fills the screen between the week and the tab bar.
    <div ref={outer} className="relative isolate z-0 overflow-hidden"
      style={compact ? { height: 330 } : { height: height ?? "calc(100dvh - 18rem - env(safe-area-inset-bottom))", minHeight: MIN_HEIGHT }}>
      <div ref={box} className="absolute inset-0" role="img" aria-label={t("Map of the day's visits")} />
      {/* One row on top: the overlay (free slots) on the left, cut short if needed; the route on the right. */}
      {(overlay || route) && (
        <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex items-start justify-between gap-2 [&>*]:pointer-events-auto">
          {overlay || <span />}
          {route && (
            <a href={route} target="_blank" rel="noopener"
              className="flex min-h-11 shrink-0 items-center rounded-xl bg-surface px-3 text-sm font-semibold text-ink shadow-float">
              {t("Route in Google Maps ↗")}
            </a>
          )}
        </div>
      )}
      {stops.length > 0 && (
        <div ref={rail} role="list" aria-label={t("Visits")}
          className="absolute inset-x-0 bottom-3 z-[500] flex snap-x snap-mandatory gap-3 overflow-x-auto px-[7.5%] pb-1 [scrollbar-width:none]">
          {stops.map((s, i) => <Card key={s.id} s={s} active={i === active} />)}
        </div>
      )}
    </div>
  );
}

/**
 * The top of Today: the whole route with its numbered stops, still (a finger on it scrolls the
 * page), under Today's own buttons (`children`). Tapping a stop opens its visit. With no stop placed
 * on the map, or when the map can't load, only the buttons show and the list below does the job.
 */
export function RoutePreview({ stops, path, current, children }: {
  stops: MapStop[]; path?: [number, number][]; current?: string; children: ReactNode;
}) {
  const { t } = useT();
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const engine = useRef<MapEngine | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [failed, setFailed] = useState(false);
  const on = !failed && stops.some((s) => s.lat != null && s.lng != null);
  const key = JSON.stringify(stops.map((s) => [s.id, s.lat, s.lng, s.done])) + (path?.length ?? 0);
  useEffect(() => {
    if (!on) return;
    let cancelled = false;
    let drawn: MapEngine | undefined;
    const run = queue.current.then(async () => {
      if (cancelled || !box.current) return;
      const d = await drawDayMap({
        box: box.current, stops, path, still: true,
        onPin: (i) => router.push(`/appointments/${stops[i].id}`),
        onFail: () => !cancelled && setFailed(true),
      });
      if (cancelled) return d.destroy();
      drawn = engine.current = d;
      d.focus(stops.find((s) => s.id === current));
    });
    queue.current = run.catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      drawn?.destroy();
      engine.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- redraw only when the stops or the path change
  }, [key, on]);
  useEffect(() => {
    engine.current?.focus(stops.find((s) => s.id === current));
  }, [current, stops]);
  return (
    <div data-map={on || undefined}
      className={on ? "relative h-[clamp(15rem,36dvh,22rem)] lg:sticky lg:top-0 lg:h-[calc(100dvh-4.5rem)]" : "relative"}>
      {on && (
        <div className="route-preview absolute inset-0 isolate z-0 overflow-hidden bg-line">
          <div ref={box} className="absolute inset-0" role="img" aria-label={t("Map of the day's visits")} />
        </div>
      )}
      <div className={on ? "absolute inset-x-0 top-0 z-20" : "relative z-20"}>{children}</div>
    </div>
  );
}

function Card({ s, active }: { s: DayStop; active: boolean }) {
  const { t } = useT();
  const [contact, setContact] = useState(false);
  const [pending, start] = useTransition();
  const button = "flex flex-1 flex-col items-center justify-center gap-1 py-2.5 text-sm font-semibold text-brand disabled:opacity-50";
  return (
    <article role="listitem" aria-current={active || undefined}
      className={`w-[85%] shrink-0 snap-center overflow-hidden rounded-xl bg-surface shadow-float ring-1 ${active ? "ring-brand" : "ring-line"}`}>
      <div className="flex items-center justify-between gap-2 whitespace-nowrap bg-navy px-4 py-2 text-[13px] font-bold text-white">
        <span>{s.n}. {s.time}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs ${s.status.className}`}>{s.status.label}</span>
      </div>
      <Link href={`/appointments/${s.id}`} className="flex items-center gap-3 px-4 py-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">{s.initials}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-lg font-bold">{s.client}</span>
            {s.isNew && <span className="shrink-0 rounded-full bg-brand px-2 py-0.5 text-[11px] font-bold text-white">{t("New")}</span>}
          </span>
          <span className="block truncate text-sm font-semibold text-muted">{s.pets}</span>
          {s.codes.length > 0 && (
            <span className="mt-0.5 flex flex-wrap gap-1">
              {s.codes.map((c) => (
                <span key={c.label} className="rounded-full px-2 py-0.5 text-[11px] font-bold leading-4 text-white" style={{ background: c.color }}>{c.label}</span>
              ))}
            </span>
          )}
          {s.alerts.map((a) => <span key={a} className="block truncate text-xs font-semibold text-danger">{a}</span>)}
          {s.warning && <span className="block text-xs font-semibold text-warn">{s.warning}</span>}
          {s.drive && <span className="block truncate text-xs text-muted">{s.drive}</span>}
        </span>
      </Link>
      {contact ? (
        <div className="flex border-t border-line">
          <a href={`tel:${s.phone}`} className={button}>{t("Call")}</a>
          <a href={`sms:${s.phone}`} className={button}>{t("Text")}</a>
          <button type="button" onClick={() => setContact(false)} className={`${button} text-muted`}>{t("Close")}</button>
        </div>
      ) : (
        <div className="flex border-t border-line">
          <button type="button" onClick={() => setContact(true)} className={button}>{t("Contact")}</button>
          {s.directions ? <a href={s.directions} target="_blank" rel="noopener" className={button}>{t("Directions")}</a>
            : <span className={`${button} text-muted`}>{t("No address")}</span>}
          {s.next?.to === "unconfirmed" ? (
            <Link href={`/requests/${s.id}/accept`} className={button}>{s.next!.label}</Link>
          ) : s.next ? (
            <button type="button" disabled={pending} className={button}
              onClick={() => start(() => setStatusAction(s.id, s.next!.to))}>
              {pending ? t("Saving…") : s.next.label}
            </button>
          ) : (
            <Link href={`/appointments/${s.id}`} className={button}>{t("Open")}</Link>
          )}
        </div>
      )}
    </article>
  );
}
