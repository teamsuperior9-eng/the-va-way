"use client";

// The ring finder's map: Google Maps with each real ZIP drawn as its own outline, colored by the book's class
// (Chapter 2.2): class B, the ring you search, in bold green; A and C muted. A gold pin for downtown and each
// ZIP's number on it. Click a ZIP to tick it; the cards beside the map do the same from the keyboard.
// No Maps key, or Google won't load: `fallback` (the drawn rings) shows instead.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MAPS_KEY, loadMaps } from "@/lib/google-maps";
import type { LatLon, RingZip } from "@/lib/ring-zips";

// Just the parts of the Maps JavaScript API used here.
type LatLng = { lat: number; lng: number };
type GBounds = { extend(p: LatLng): void; isEmpty(): boolean };
type GMap = { fitBounds(b: GBounds, pad?: number): void; data: GData };
type GFeature = { getProperty(k: string): unknown };
type GEvent = { feature: GFeature };
type GData = {
  addGeoJson(g: object): GFeature[];
  remove(f: GFeature): void;
  setStyle(s: (f: GFeature) => object): void;
  addListener(e: string, f: (ev: GEvent) => void): { remove(): void };
};
type GMarker = { setMap(m: GMap | null): void; addListener(e: string, f: () => void): void };
type Maps = {
  Map: new (el: HTMLElement, o: object) => GMap;
  Marker: new (o: object) => GMarker;
  LatLngBounds: new () => GBounds;
  SymbolPath: { CIRCLE: number };
};
type MapsWindow = Window & { gm_authFailure?: () => void };

const COLOR = { A: "#3e5070", B: "#119a6c", C: "#a5774a" } as const;

/** Every [lon, lat] in a GeoJSON geometry, however deep its rings go. */
function eachPoint(coords: unknown, f: (lon: number, lat: number) => void) {
  if (!Array.isArray(coords)) return;
  if (typeof coords[0] === "number" && typeof coords[1] === "number") { f(coords[0], coords[1]); return; }
  for (const c of coords) eachPoint(c, f);
}

export function RingMap({ zips, shapes, downtown, ticked, pinned, hot, sel, onToggle, onHot, fallback, label }: {
  zips: RingZip[];
  shapes?: string;
  downtown: LatLon;
  ticked: Set<string>;
  pinned: Set<string>;
  hot: string | null;
  sel: "A" | "B" | "C";
  onToggle: (zip: string) => void;
  onHot: (zip: string | null) => void;
  fallback: ReactNode;
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [maps, setMaps] = useState<Maps | null>(null);
  const [map, setMap] = useState<GMap | null>(null);
  const [failed, setFailed] = useState(false);
  // The latest callbacks, so the map's listeners never need re-adding.
  const cb = useRef({ onToggle, onHot });
  useEffect(() => { cb.current = { onToggle, onHot }; });

  useEffect(() => {
    if (!MAPS_KEY) return;
    let live = true;
    const w = window as MapsWindow;
    const onAuthFailure = () => { if (live) setFailed(true); };
    w.gm_authFailure = onAuthFailure;
    loadMaps<Maps>().then((g) => {
      if (!live || !box.current) return;
      setMaps(g);
      setMap(new g.Map(box.current, { center: { lat: downtown.lat, lng: downtown.lon }, zoom: 11, mapTypeControl: false, streetViewControl: false, fullscreenControl: true, clickableIcons: false, gestureHandling: "cooperative" }));
    }).catch(() => live && setFailed(true));
    return () => {
      live = false;
      if (w.gm_authFailure === onAuthFailure) delete w.gm_authFailure;
    };
    // The map is made once; the outlines and pins below follow the results.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The outlines (or, without them, a dot per ZIP), fitted to the map. Redrawn for a new city.
  const geo = useMemo(() => {
    try { return shapes ? (JSON.parse(shapes) as { features?: { properties?: { ZCTA5?: string }; geometry?: { coordinates?: unknown } }[] }) : null; } catch { return null; }
  }, [shapes]);
  const zipKey = zips.map((z) => z.zip).join(",");
  useEffect(() => {
    if (!maps || !map) return;
    const bounds = new maps.LatLngBounds();
    const drawn: GMarker[] = [];
    let features: GFeature[] = [];
    if (geo?.features?.length) {
      features = map.data.addGeoJson(geo);
      geo.features.forEach((f) => eachPoint(f.geometry?.coordinates, (lng, lat) => bounds.extend({ lat, lng })));
    } else {
      // No outlines: a dot per ZIP.
      for (const z of zips) {
        const m = new maps.Marker({ map, position: { lat: z.lat, lng: z.lon }, title: z.zip, icon: { path: maps.SymbolPath.CIRCLE, scale: 7, fillColor: COLOR[z.cls], fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 } });
        m.addListener("click", () => cb.current.onToggle(z.zip));
        drawn.push(m);
      }
    }
    zips.forEach((z) => bounds.extend({ lat: z.lat, lng: z.lon }));
    if (!bounds.isEmpty()) map.fitBounds(bounds, 12);
    const ls = [
      map.data.addListener("click", (e) => { const z = e.feature.getProperty("ZCTA5"); if (typeof z === "string") cb.current.onToggle(z); }),
      map.data.addListener("mouseover", (e) => { const z = e.feature.getProperty("ZCTA5"); if (typeof z === "string") cb.current.onHot(z); }),
      map.data.addListener("mouseout", () => cb.current.onHot(null)),
    ];
    return () => {
      features.forEach((f) => map.data.remove(f));
      drawn.forEach((m) => m.setMap(null));
      ls.forEach((l) => l.remove());
    };
    // zipKey stands for zips: redraw for a new set of ZIPs, not for every re-score.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maps, map, geo, zipKey]);

  // Each outline's look: its class, ticked, pinned, under the pointer, or dimmed when another class is picked.
  const byZip = useMemo(() => new Map(zips.map((z) => [z.zip, z])), [zips]);
  useEffect(() => {
    if (!map) return;
    map.data.setStyle((f) => {
      const zip = String(f.getProperty("ZCTA5") ?? "");
      const z = byZip.get(zip);
      if (!z) return { visible: false };
      const on = ticked.has(zip), pin = pinned.has(zip), isHot = hot === zip, b = z.cls === "B";
      const picked = z.cls === sel;
      return {
        fillColor: COLOR[z.cls],
        fillOpacity: on || pin ? 0.5 : b ? 0.26 : picked ? 0.2 : 0.08,
        strokeColor: isHot ? "#0b2229" : on ? "#ffd45e" : pin ? "#0b2229" : COLOR[z.cls],
        strokeWeight: isHot ? 3.5 : on || pin ? 3 : b ? 2 : 1,
        strokeOpacity: b || on || pin || isHot ? 1 : 0.5,
        zIndex: isHot ? 4 : on || pin ? 3 : b ? 2 : 1,
        cursor: "pointer",
      };
    });
  }, [map, byZip, ticked, pinned, hot, sel]);

  // The ZIP numbers (class B, ticked, pinned, or under the pointer) and the downtown pin.
  useEffect(() => {
    if (!maps || !map) return;
    const drawn: GMarker[] = [];
    for (const z of zips) {
      const shown = z.cls === "B" || ticked.has(z.zip) || pinned.has(z.zip) || hot === z.zip;
      if (!shown) continue;
      const m = new maps.Marker({
        map, position: { lat: z.lat, lng: z.lon }, clickable: false, zIndex: 10,
        icon: { path: maps.SymbolPath.CIRCLE, scale: 0 },
        label: { text: z.zip, color: ticked.has(z.zip) || pinned.has(z.zip) ? "#0b2229" : "#0b5c42", fontSize: "11px", fontWeight: "800" },
      });
      drawn.push(m);
    }
    drawn.push(new maps.Marker({ map, position: { lat: downtown.lat, lng: downtown.lon }, title: "Downtown", zIndex: 1000, icon: { path: maps.SymbolPath.CIRCLE, scale: 9, fillColor: "#ffd45e", fillOpacity: 1, strokeColor: "#0b2229", strokeWeight: 3 } }));
    return () => drawn.forEach((m) => m.setMap(null));
  }, [maps, map, zips, ticked, pinned, hot, downtown.lat, downtown.lon]);

  if (!MAPS_KEY || failed) return <>{fallback}</>;
  return (
    <figure className="lk-gmap" aria-label={label}>
      <div ref={box} className="lk-gmap-box" />
    </figure>
  );
}
