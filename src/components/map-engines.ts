"use client";
import type { DayStop } from "./day-map";

// The Today map is drawn by one of two engines, with the same pins, route and highlighting:
// - Google Maps (the Maps JavaScript API), when NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY is set;
// - OpenStreetMap through Leaflet otherwise (free, no key).

export type MapEngine = {
  /** Make this visit's pin stand out (navy, bigger, on top) and center the map on it. */
  focus: (stop: MapStop | undefined) => void;
  destroy: () => void;
};

type Draw = {
  box: HTMLElement; stops: MapStop[]; path?: [number, number][]; onPin: (index: number) => void;
  /** A still picture of the whole route (top of Today): it doesn't move, so a finger on it scrolls the page. */
  still?: boolean;
  /** No map picture could be loaded (no internet, the map's server is down). */
  onFail?: () => void;
};

/** What a map needs to know about a visit. */
export type MapStop = Pick<DayStop, "id" | "n" | "lat" | "lng" | "client" | "done">;

// Same colors as globals.css (Google draws its pins outside the page's styles).
const ROUTE = "#1570b8", NEXT = "#12305a", DONE = "#13703a", LATER = "#55617a";
// Room around the route: the still map has Today's buttons on top and its panel over the bottom edge.
const ROOM = { still: { top: 128, left: 40, right: 40, bottom: 44 }, cards: { top: 40, left: 40, right: 40, bottom: 200 } };

const placedOf = (stops: MapStop[]) => stops.filter((s) => s.lat != null && s.lng != null);

// ---------- Google ----------

const browserKey = () => process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY || null;
const REFUSED = "woofers-google-map-refused";
const refused = () => {
  try {
    return sessionStorage.getItem(REFUSED) === "1";
  } catch {
    return false;
  }
};
export const googleMapOn = () => !!browserKey() && !refused();

type G = typeof google.maps;
let loading: Promise<G> | null = null;

/** Loads the Maps JavaScript API once (tests point it at a fake with NEXT_PUBLIC_GOOGLE_MAPS_SCRIPT_URL). */
function loadGoogle(): Promise<G> {
  loading ??= new Promise<G>((resolve, reject) => {
    const w = window as unknown as Record<string, unknown>;
    // Google calls this when it refuses the key (e.g. the site isn't in its allowed list): use the
    // free map for the rest of this visit instead of Google's grey error box.
    w.gm_authFailure = () => {
      try {
        sessionStorage.setItem(REFUSED, "1");
      } catch {}
      location.reload();
    };
    w.__woofersMapsReady = () => resolve((window as unknown as { google: { maps: G } }).google.maps);
    const s = document.createElement("script");
    const base = process.env.NEXT_PUBLIC_GOOGLE_MAPS_SCRIPT_URL || "https://maps.googleapis.com/maps/api/js";
    s.src = `${base}?key=${encodeURIComponent(browserKey()!)}&v=weekly&callback=__woofersMapsReady`;
    s.async = true;
    s.onerror = () => {
      loading = null;
      reject(new Error("Google Maps did not load"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** The numbered stop as a small SVG circle: gray, green when done, navy and bigger when it's the current one. */
function pinIcon(g: G, n: number, color: string, big: boolean) {
  const d = big ? 42 : 32;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${d}" height="${d}" viewBox="0 0 32 32">
<circle cx="16" cy="16" r="14.5" fill="${color}" stroke="#fff" stroke-width="2"/>
<text x="16" y="20.5" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#fff">${n}</text></svg>`;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new g.Size(d, d),
    anchor: new g.Point(d / 2, d / 2),
  };
}

async function googleEngine({ box, stops, path, onPin, still }: Draw): Promise<MapEngine> {
  const g = await loadGoogle();
  // Google's logo and terms stay above Today's panel.
  if (still) box.style.bottom = "18px";
  const map = new g.Map(box, {
    disableDefaultUI: true,
    zoomControl: false,
    clickableIcons: false,
    gestureHandling: still ? "none" : "greedy",
    center: { lat: 37.56, lng: -122.32 },
    zoom: 10,
  });
  const placed = placedOf(stops);
  const color = (s: MapStop) => (s.done ? DONE : LATER);
  const markers = new Map(placed.map((s) => {
    const m = new g.Marker({ position: { lat: s.lat!, lng: s.lng! }, map, icon: pinIcon(g, s.n, color(s), false), title: `${s.n}. ${s.client}` });
    m.addListener("click", () => onPin(stops.indexOf(s)));
    return [s.id, { m, s }] as const;
  }));
  const line = path && path.length > 1 ? path.map(([lat, lng]) => ({ lat, lng })) : placed.map((s) => ({ lat: s.lat!, lng: s.lng! }));
  if (line.length > 1) {
    new g.Polyline({
      path: line, map, strokeColor: ROUTE, strokeWeight: 5, strokeOpacity: path && path.length > 1 ? 0.85 : 0,
      // Without the road path, dashes between the stops.
      icons: path && path.length > 1 ? [] : [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 0.9, scale: 3 }, offset: "0", repeat: "14px" }],
    });
  }
  const bounds = new g.LatLngBounds();
  for (const p of [...placed.map((s) => ({ lat: s.lat!, lng: s.lng! })), ...line]) bounds.extend(p);
  if (placed.length === 1 && line.length <= 1) {
    map.setCenter({ lat: placed[0].lat!, lng: placed[0].lng! });
    map.setZoom(14);
  } else if (!bounds.isEmpty()) {
    map.fitBounds(bounds, still ? ROOM.still : ROOM.cards);
  }
  return {
    focus(stop) {
      for (const { m, s } of markers.values()) {
        const on = s.id === stop?.id;
        m.setIcon(pinIcon(g, s.n, on ? NEXT : color(s), on));
        m.setZIndex(on ? 1000 : s.n);
      }
      if (!still && stop?.lat != null && stop.lng != null) map.panTo({ lat: stop.lat, lng: stop.lng });
    },
    destroy() {
      for (const { m } of markers.values()) m.setMap(null);
      g.event.clearInstanceListeners(map);
      box.replaceChildren();
    },
  };
}

// ---------- OpenStreetMap (Leaflet) ----------

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function leafletEngine({ box, stops, path, onPin, still, onFail }: Draw): Promise<MapEngine> {
  const L = await import("leaflet");
  const map = L.map(box, still
    ? { zoomSnap: 0.5, zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false }
    : { zoomControl: false });
  let tiles = 0;
  const layer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  });
  // "load" also comes when every picture failed: with none loaded there is no map to show.
  layer.on("tileload", () => tiles++).on("load", () => tiles === 0 && onFail?.()).addTo(map);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  const placed = placedOf(stops);
  const points = placed.map((s) => L.latLng(s.lat!, s.lng!));
  if (path && path.length > 1) L.polyline(path, { color: ROUTE, weight: 5, opacity: 0.9 }).addTo(map);
  else if (points.length > 1) L.polyline(points, { color: ROUTE, weight: 3, dashArray: "8 8", opacity: 0.9 }).addTo(map);
  const markers = new Map<string, import("leaflet").Marker>();
  for (const s of placed) {
    const icon = L.divIcon({
      className: "",
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      html: `<div class="route-pin${s.done ? " route-pin-done" : ""}" data-stop="${esc(s.id)}"><span>${s.n}</span></div>`,
    });
    markers.set(s.id, L.marker([s.lat!, s.lng!], { icon, title: `${s.n}. ${s.client}`, keyboard: false })
      .on("click", () => onPin(stops.indexOf(s)))
      .addTo(map));
  }
  const all = path && path.length > 1 ? [...points, ...path.map(([a, b]) => L.latLng(a, b))] : points;
  if (all.length === 1) map.setView(all[0], 14);
  else if (all.length) {
    const room = still ? ROOM.still : ROOM.cards;
    map.fitBounds(L.latLngBounds(all), { paddingTopLeft: [room.left, room.top], paddingBottomRight: [room.right, room.bottom] });
  }
  else map.setView([37.56, -122.32], 10);
  return {
    focus(stop) {
      for (const [id, m] of markers) {
        m.getElement()?.querySelector(".route-pin")?.classList.toggle("route-pin-active", id === stop?.id);
        m.setZIndexOffset(id === stop?.id ? 1000 : 0);
      }
      if (!still && stop?.lat != null && stop.lng != null) map.panTo([stop.lat, stop.lng], { animate: true });
    },
    destroy() {
      map.remove();
    },
  };
}

/** Draws the day on Google Maps when its browser key is set (falling back to OpenStreetMap if it won't load). */
export async function drawDayMap(d: Draw): Promise<MapEngine> {
  if (googleMapOn()) {
    try {
      return await googleEngine(d);
    } catch {
      // The key is wrong or Google is unreachable: the free map still shows the day.
    }
  }
  return leafletEngine(d);
}
