"use client";

import { useSyncExternalStore } from "react";

// Decides whether a visitor gets the interactive 3D scenes or the lightweight SVG versions.
// 3D only when: motion is welcome, the screen is tablet-sized or larger with a fine pointer,
// Data Saver is off, and the browser can make a WebGL2 context.

const QUERIES = ["(prefers-reduced-motion: reduce)", "(max-width: 767px)", "(pointer: coarse)"];

let webgl: boolean | undefined;
function hasWebGL() {
  if (webgl === undefined) {
    try {
      webgl = !!document.createElement("canvas").getContext("webgl2");
    } catch {
      webgl = false;
    }
  }
  return webgl;
}

function snapshot() {
  const [reduce, narrow, coarse] = QUERIES.map((q) => window.matchMedia(q).matches);
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  return !reduce && !narrow && !coarse && !saveData && hasWebGL();
}

function subscribe(onChange: () => void) {
  const lists = QUERIES.map((q) => window.matchMedia(q));
  lists.forEach((l) => l.addEventListener("change", onChange));
  return () => lists.forEach((l) => l.removeEventListener("change", onChange));
}

/** True when this visitor should get 3D. Always false on the server, so the SVG renders first. */
export function use3D() {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
