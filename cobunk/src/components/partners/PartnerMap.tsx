"use client";

// Find partners' map: every place as a dot, colored by kind, with your search area as a circle and your
// spot in gold. VA referral desks (Vet Centers, and VA places with a homeless program or social work office)
// get a gold ring. Tap a dot to jump to its card. Google Maps JavaScript is used when NEXT_PUBLIC_GOOGLE_MAPS_KEY
// is set and allowed on this web address; otherwise a keyless OpenStreetMap map draws all the same places.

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
type MapsWindow = Window & { google?: { maps: Maps }; __cobunkMaps?: Promise<Maps>; __cobunkMapsReady?: () => void; gm_authFailure?: () => void };
type Leaflet = typeof import("leaflet");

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
const dot = (maps: Maps, color: string, big: boolean, desk = false) => ({ path: maps.SymbolPath.CIRCLE, scale: big ? 9 : desk ? 7.5 : 6.5, fillColor: color, fillOpacity: 1, strokeColor: desk ? "#ffd45e" : "#fff", strokeWeight: big || desk ? 3 : 2 });

/** The last-resort Google embed: one place when Google's JavaScript API cannot load. */
function embedUrl(center: FinderCenter | null, radius: number, places: FoundPlace[], focus: string | null): string {
  const picked = focus ? places.find((p) => p.id === focus) : undefined;
  const first = picked ?? (center?.label === "Name search" ? places[0] : undefined);
  const centered = !!center && center.label !== "Name search";
  const q = first
    ? [first.name, first.address, first.city, `${first.state} ${first.zip}`.trim()].filter(Boolean).join(", ")
    : centered
      ? center.label
      : "United States";
  const zoom = !first && !centered ? 4 : radius <= 5 ? 13 : radius <= 10 ? 12 : radius <= 25 ? 10 : radius <= 50 ? 9 : 8;
  return `https://www.google.com/maps?q=${encodeURIComponent(q)}&z=${zoom}&output=embed`;
}

function GoogleMapEmbed({ center, radius, places, focus }: { center: FinderCenter | null; radius: number; places: FoundPlace[]; focus: string | null }) {
  const caption = center
    ? center.label === "Name search"
      ? `Google map of ${places.length} ${places.length === 1 ? "match" : "matches"}.`
      : `Google map around ${center.label}.`
    : "Google map of your search area.";
  return (
    <figure className="pf-map" aria-label={center ? `Google map of ${places.length} places around ${center.label}` : "Google map of places around you"}>
      <div className="pf-map-box">
        <iframe
          title="Google map of partner search results"
          src={embedUrl(center, radius, places, focus)}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          allowFullScreen
        />
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/** A keyless OpenStreetMap map with a dot for every place and the chosen radius drawn around the search. */
function LeafletMap({ center, radius, places, colors, focus, visit, onPick, caption }: {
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
  const map = useRef<import("leaflet").Map | null>(null);
  const [leaflet, setLeaflet] = useState<Leaflet | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    import("leaflet").then((mod) => { if (live) setLeaflet(mod); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);

  // Create the map once, when Leaflet has loaded in the browser.
  useEffect(() => {
    if (!leaflet || !box.current || map.current) return;
    const m = leaflet.map(box.current, { center: [US.lat, US.lng], zoom: 4, scrollWheelZoom: false, zoomControl: true });
    leaflet.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    map.current = m;
    const size = new ResizeObserver(() => m.invalidateSize());
    size.observe(box.current);
    return () => {
      size.disconnect();
      m.remove();
      map.current = null;
    };
  }, [leaflet]);

  // Redraw the radius, your spot and every result whenever the search or the highlighted place changes.
  useEffect(() => {
    if (!leaflet || !map.current) return;
    const m = map.current;
    const layer = leaflet.layerGroup().addTo(m);
    const bounds = leaflet.latLngBounds([]);
    if (center) bounds.extend([center.lat, center.lng]);
    for (const p of places) if (p.lat != null && p.lng != null) bounds.extend([p.lat, p.lng]);

    if (center) {
      const area = leaflet.circle([center.lat, center.lng], {
        radius: radius * 1609.34,
        stroke: true,
        color: "#1f8a68",
        weight: 2,
        opacity: 0.75,
        fillColor: "#4fd1a1",
        fillOpacity: 0.09,
        interactive: false,
      }).addTo(layer);
      const you = leaflet.divIcon({
        className: "pf-pin pf-you-pin",
        html: "<i></i>",
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });
      leaflet.marker([center.lat, center.lng], { icon: you, title: center.label, zIndexOffset: 1000 }).addTo(layer);
      m.fitBounds(area.getBounds(), { padding: [24, 24], maxZoom: 13 });
    }

    for (const p of places) {
      if (p.lat == null || p.lng == null) continue;
      const on = p.id === focus || visit.includes(p.id);
      const icon = leaflet.divIcon({
        className: `pf-pin${on ? " on" : ""}${p.referralDesk ? " desk" : ""}`,
        html: `<i style="background:${colors[p.category] ?? "#33474b"}"></i>`,
        iconSize: on ? [22, 22] : [18, 18],
        iconAnchor: on ? [11, 11] : [9, 9],
      });
      const marker = leaflet.marker([p.lat, p.lng], { icon, title: `${p.name}${p.miles != null ? ` · ${p.miles} mi` : ""}`, riseOnHover: true }).addTo(layer);
      marker.bindTooltip(`${p.name}${p.miles != null ? ` · ${p.miles} mi` : ""}`, { direction: "top", offset: [0, -8] });
      marker.on("click", () => onPick(p.id));
    }
    if (!center && bounds.isValid()) m.fitBounds(bounds, { padding: [24, 24], maxZoom: 13 });
    if (!center && !bounds.isValid()) m.setView([US.lat, US.lng], 4);
    return () => { m.removeLayer(layer); };
    // onPick changes every render; redraw only when what is on the map changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaflet, center, radius, places, colors, focus, visit]);

  if (failed) return <GoogleMapEmbed center={center} radius={radius} places={places} focus={focus} />;

  return (
    <figure className="pf-map" aria-label={center ? `Map of ${places.length} places around ${center.label}` : "Map of places around you"}>
      <div ref={box} className="pf-map-box pf-osm" />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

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
  const markers = useRef<Map<string, { m: GMarker; color: string; desk: boolean }>>(new Map());

  useEffect(() => {
    if (!MAPS_KEY) return;
    let live = true;
    const w = window as MapsWindow;
    const onAuthFailure = () => { if (live) setFailed(true); };
    w.gm_authFailure = onAuthFailure;
    loadMaps().then((g) => {
      if (!live || !box.current) return;
      setMaps(g);
      setMap(new g.Map(box.current, { center: US, zoom: 4, mapTypeControl: false, streetViewControl: false, fullscreenControl: true, clickableIcons: false, gestureHandling: "cooperative" }));
    }).catch(() => live && setFailed(true));
    return () => {
      live = false;
      if (w.gm_authFailure === onAuthFailure) delete w.gm_authFailure;
    };
  }, []);

  // Your spot, the search circle and a dot per place, redrawn when the results or the kind shown change.
  useEffect(() => {
    if (!maps || !map || failed) return;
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
      const desk = !!p.referralDesk;
      const m = new maps.Marker({ map, position: { lat: p.lat, lng: p.lng }, title: `${p.name}${desk ? " · Referral desk" : ""}${p.miles != null ? ` · ${p.miles} mi` : ""}`, icon: dot(maps, color, false, desk), zIndex: desk ? 100 : 1 });
      m.addListener("click", () => onPick(p.id));
      markers.current.set(p.id, { m, color, desk });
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
    markers.current.forEach(({ m, color, desk }, id) => {
      const on = id === focus || visit.includes(id);
      m.setIcon(dot(maps, color, on, desk));
      m.setZIndex(on ? 500 : desk ? 100 : 1);
    });
  }, [maps, focus, visit, places]);

  if (!MAPS_KEY || failed) return <LeafletMap center={center} radius={radius} places={places} colors={colors} focus={focus} visit={visit} onPick={onPick} caption={caption} />;

  return (
    <figure className="pf-map" aria-label={center ? `Map of ${places.length} places around ${center.label}` : "Map of places around you"}>
      <div ref={box} className="pf-map-box" />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
