"use client";

// Find partners' map: a real Google map with a dot per place, colored by kind, your search area as a circle
// and your spot in gold. Tap a dot to jump to its card. Needs NEXT_PUBLIC_GOOGLE_MAPS_KEY (a Maps JavaScript
// API key limited to CoBunk's own web addresses); without one, the page shows its radar instead.

import { useEffect, useRef, useState } from "react";
import type { FinderCenter, FoundPlace } from "@/lib/partner-finder";

export const MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "";

// Just the parts of the Maps JavaScript API used here.
type LatLng = { lat: number; lng: number };
type GBounds = { extend(p: LatLng): void; union(b: GBounds): void };
type GMap = { fitBounds(b: GBounds, pad?: number): void; setCenter(p: LatLng): void; setZoom(z: number): void };
type GMarker = { setMap(m: GMap | null): void; addListener(e: string, f: () => void): void; setIcon(i: object): void; setZIndex(z: number): void };
type GCircle = { setMap(m: GMap | null): void; getBounds(): GBounds | null };
type Maps = {
  Map: new (el: HTMLElement, o: object) => GMap;
  Marker: new (o: object) => GMarker;
  Circle: new (o: object) => GCircle;
  LatLngBounds: new () => GBounds;
  SymbolPath: { CIRCLE: number };
};
type MapsWindow = Window & { google?: { maps: Maps }; __cobunkMaps?: Promise<Maps>; __cobunkMapsReady?: () => void };

/** Loads the Maps JavaScript API once per page. */
function loadMaps(): Promise<Maps> {
  const w = window as MapsWindow;
  if (w.google?.maps?.Map) return Promise.resolve(w.google.maps);
  if (!w.__cobunkMaps) {
    w.__cobunkMaps = new Promise<Maps>((resolve, reject) => {
      w.__cobunkMapsReady = () => resolve(w.google!.maps);
      const s = document.createElement("script");
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(MAPS_KEY)}&v=weekly&callback=__cobunkMapsReady`;
      s.async = true;
      s.onerror = () => { w.__cobunkMaps = undefined; reject(new Error("Google Maps didn't load.")); };
      document.head.appendChild(s);
    });
  }
  return w.__cobunkMaps;
}

const US = { lat: 39.5, lng: -98.35 };
const dot = (maps: Maps, color: string, big: boolean) => ({ path: maps.SymbolPath.CIRCLE, scale: big ? 9 : 6.5, fillColor: color, fillOpacity: 1, strokeColor: "#fff", strokeWeight: big ? 3 : 2 });

export function PartnerMap({ center, radius, places, colors, focus, visit, onPick, caption }: {
  center: FinderCenter | null;
  radius: number;
  places: FoundPlace[];
  colors: Record<string, string>;
  focus: string | null;
  visit: string[];
  onPick: (id: string) => void;
  caption: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [maps, setMaps] = useState<Maps | null>(null);
  const [map, setMap] = useState<GMap | null>(null);
  const [failed, setFailed] = useState(false);
  const markers = useRef<Map<string, { m: GMarker; color: string }>>(new Map());

  useEffect(() => {
    let live = true;
    loadMaps().then((g) => {
      if (!live || !box.current) return;
      setMaps(g);
      setMap(new g.Map(box.current, { center: US, zoom: 4, mapTypeControl: false, streetViewControl: false, fullscreenControl: true, clickableIcons: false, gestureHandling: "cooperative" }));
    }).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, []);

  // Your spot, the search circle and a dot per place, redrawn when the results or the kind shown change.
  useEffect(() => {
    if (!maps || !map) return;
    const drawn: { setMap(m: GMap | null): void }[] = [];
    markers.current = new Map();
    if (!center) { map.setCenter(US); map.setZoom(4); return; }
    const circle = new maps.Circle({ map, center, radius: radius * 1609.34, strokeColor: "#1f8a68", strokeOpacity: 0.7, strokeWeight: 2, fillColor: "#4fd1a1", fillOpacity: 0.08, clickable: false });
    drawn.push(circle);
    const you = new maps.Marker({ map, position: center, title: center.label, zIndex: 1000, icon: { path: maps.SymbolPath.CIRCLE, scale: 10, fillColor: "#ffd45e", fillOpacity: 1, strokeColor: "#0b2229", strokeWeight: 3 } });
    drawn.push(you);
    const bounds = circle.getBounds() ?? new maps.LatLngBounds();
    for (const p of places) {
      if (p.lat == null || p.lng == null) continue;
      const color = colors[p.category] ?? "#33474b";
      const m = new maps.Marker({ map, position: { lat: p.lat, lng: p.lng }, title: `${p.name}${p.miles != null ? ` · ${p.miles} mi` : ""}`, icon: dot(maps, color, false) });
      m.addListener("click", () => onPick(p.id));
      markers.current.set(p.id, { m, color });
      drawn.push(m);
      bounds.extend({ lat: p.lat, lng: p.lng });
    }
    map.fitBounds(bounds, 24);
    return () => drawn.forEach((x) => x.setMap(null));
    // onPick changes every render; the dots only need redrawing when what's on the map changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maps, map, center, radius, places, colors]);

  // The place you picked, and the ones on your visit day, stand out.
  useEffect(() => {
    if (!maps) return;
    markers.current.forEach(({ m, color }, id) => {
      const on = id === focus || visit.includes(id);
      m.setIcon(dot(maps, color, on));
      m.setZIndex(on ? 500 : 1);
    });
  }, [maps, focus, visit, places]);

  return (
    <figure className="pf-map" aria-label={center ? `Map of ${places.length} places around ${center.label}` : "Map of places around you"}>
      <div ref={box} className="pf-map-box">
        {failed ? <p className="pf-map-msg">Google Maps didn&apos;t load. Check your connection and reload the page.</p> : null}
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
