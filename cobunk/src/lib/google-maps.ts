"use client";

// Google Maps JavaScript, loaded once per page for every map in the app (Find partners, the ring finder).
// Used when NEXT_PUBLIC_GOOGLE_MAPS_KEY is set and allowed on this web address; each map has its own fallback.

export const MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "";

type MapsWindow = Window & { google?: { maps: { Map?: unknown } }; __cobunkMaps?: Promise<unknown>; __cobunkMapsReady?: () => void };

/** Loads the Maps JavaScript API once per page. Each map types the parts of `google.maps` it uses. */
export function loadMaps<M>(): Promise<M> {
  const w = window as MapsWindow;
  if (w.google?.maps?.Map) return Promise.resolve(w.google.maps as M);
  if (!w.__cobunkMaps) {
    w.__cobunkMaps = new Promise((resolve, reject) => {
      w.__cobunkMapsReady = () => resolve(w.google!.maps);
      const s = document.createElement("script");
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(MAPS_KEY)}&v=weekly&callback=__cobunkMapsReady`;
      s.async = true;
      s.onerror = () => { w.__cobunkMaps = undefined; reject(new Error("Google Maps didn't load.")); };
      document.head.appendChild(s);
    });
  }
  return w.__cobunkMaps as Promise<M>;
}
