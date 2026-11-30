"use client";

// The chime when a new alert comes in, made in the browser (no sound file). On or off per computer,
// in Settings › Alerts. Browsers only play sound after you've clicked or typed on the page once.

import { useEffect, useRef, useState } from "react";
import type { Alert } from "./alerts";

const SOUND_KEY = "cobunk.alertSound";
const HEARD_KEY = (orgId: string) => `cobunk.alertHeard.${orgId}`;
const EVENT = "cobunk-alert-sound";

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

/** Notes in Hz and when each starts, in seconds. */
const CHIME = { normal: [[659.25, 0], [987.77, 0.16]], urgent: [[880, 0], [880, 0.2], [1174.66, 0.4]] } as const;

/** Plays the alert chime: two soft notes, or three stronger ones when it's urgent. */
export function playAlertSound(urgent = false) {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + 0.02;
  const peak = urgent ? 0.32 : 0.2;
  for (const [hz, at] of CHIME[urgent ? "urgent" : "normal"]) {
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.type = "sine";
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, t0 + at);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + (urgent ? 0.35 : 0.6));
    osc.connect(gain).connect(a.destination);
    osc.start(t0 + at);
    osc.stop(t0 + at + 0.7);
  }
}

export const alertSoundOn = () => typeof window !== "undefined" && localStorage.getItem(SOUND_KEY) !== "off";

/** Sound on or off on this computer. */
export function useAlertSoundSetting(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const read = () => setOn(alertSoundOn());
    read();
    window.addEventListener(EVENT, read);
    window.addEventListener("storage", read);
    return () => { window.removeEventListener(EVENT, read); window.removeEventListener("storage", read); };
  }, []);
  return [on, (v) => { localStorage.setItem(SOUND_KEY, v ? "on" : "off"); window.dispatchEvent(new Event(EVENT)); }];
}

/**
 * Chimes once when an alert arrives while the app is open. Alerts already there when the page loads stay
 * silent, and with CoBunk open in two tabs only one of them chimes.
 */
export function useAlertChime(orgId: string, alerts: Alert[]) {
  const since = useRef<string | null>(null);
  // Browsers block sound until the page has been clicked or typed on: wake the audio then.
  useEffect(() => {
    const wake = () => { audio(); };
    window.addEventListener("pointerdown", wake, { once: true });
    window.addEventListener("keydown", wake, { once: true });
    return () => { window.removeEventListener("pointerdown", wake); window.removeEventListener("keydown", wake); };
  }, []);
  useEffect(() => {
    const latest = alerts.reduce((m, a) => (a.at > m ? a.at : m), "");
    if (since.current === null) { since.current = latest || new Date().toISOString(); return; }
    const fresh = alerts.filter((a) => a.at > since.current!);
    if (!fresh.length) return;
    since.current = latest;
    if (!alertSoundOn()) return;
    const newest = fresh.reduce((m, a) => (a.at > m ? a.at : m), "");
    const heard = localStorage.getItem(HEARD_KEY(orgId)) ?? "";
    if (newest <= heard) return; // another tab already chimed
    localStorage.setItem(HEARD_KEY(orgId), newest);
    playAlertSound(fresh.some((a) => a.urgent));
  }, [alerts, orgId]);
}
