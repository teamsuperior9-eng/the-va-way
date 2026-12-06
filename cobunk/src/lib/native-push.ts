// Notifications on the phone (the iPhone / Android apps only: the member app and the partner app), through Firebase Cloud
// Messaging (@capacitor-firebase/messaging), the same way Cycle Leads' Cleaner app does it.
//
//  - registerAppPush(): asks for permission (the phone's own prompt) once the member is signed in,
//    then saves this phone for them with the registerAppDevice function. A refreshed token is saved again.
//  - The server sends a notification when the house messages the member or sends a rent reminder,
//    or messages a referral partner in the partner app (functions/src/app-push.ts), alongside the
//    email or text they already get. Each phone is saved with which app it is, so the member app
//    only gets member news and the partner app only partner news.
//  - Tapping one opens the screen it is about (its `url`, a member app page only).
//  - Signing out deletes this phone's token, so the next person on a shared phone never gets the
//    previous member's notifications (FCM then reports the old token as gone and the server drops it).

import { httpsCallable } from "firebase/functions";
import { onAuthStateChanged } from "firebase/auth";
import { firebase } from "./cloud/firebase";
import { inAppPathFor, isNativeApp, NATIVE_APP_KIND, nativePlatform, PUBLIC_APP_ORIGIN } from "./native-app";
import { nativePlugins } from "@/lib/native-plugins";

/** Android notification channels. Android fixes a channel's settings once made; members can still change them. */
export const PUSH_CHANNELS = NATIVE_APP_KIND === "partner"
  ? [
    { id: "messages", name: "Messages", description: "Messages from the house team", importance: 4 as const, visibility: 0 as const, vibration: true, lights: true },
    { id: "beds", name: "Open beds", description: "Bed alerts from the houses you refer to", importance: 3 as const, visibility: 1 as const, vibration: true, lights: true },
  ]
  : [
    { id: "messages", name: "Messages", description: "Messages from your house", importance: 4 as const, visibility: 1 as const, vibration: true, lights: true },
    { id: "rent", name: "Rent", description: "Rent reminders and payments", importance: 4 as const, visibility: 0 as const, vibration: true, lights: true },
  ];

/** A notification that arrived while the app was open (Android shows none then): a window event. */
export const APP_NOTIFICATION_EVENT = "cobunk:app-notification";
export type AppNotificationDetail = { title: string; body: string; url: string };

let listening = false;
let registering: Promise<void> | null = null;

async function saveToken(token: string): Promise<void> {
  const { auth, functions } = firebase();
  if (!token || !auth.currentUser) return;
  await httpsCallable(functions, "registerAppDevice")({ token, platform: nativePlatform(), app: NATIVE_APP_KIND }).catch((e: unknown) => {
    console.warn("[app push] could not save this phone:", (e as Error)?.message ?? e);
  });
}

/** The in-app screen for a notification's url (relative, or on the app's address). */
function screenFor(url: unknown): string | null {
  const u = typeof url === "string" ? url : "";
  if (u.startsWith("/") && !u.startsWith("//")) return inAppPathFor(`${PUBLIC_APP_ORIGIN}${u}`);
  return u ? inAppPathFor(u) : null;
}

async function listenOnce(go: (path: string) => void): Promise<void> {
  if (listening) return;
  const plugins = await nativePlugins();
  if (!plugins) return;
  listening = true;
  const { FirebaseMessaging } = plugins;
  FirebaseMessaging.addListener("tokenReceived", ({ token }) => { void saveToken(token); }).catch(() => {});
  FirebaseMessaging.addListener("notificationReceived", ({ notification }) => {
    const data = (notification?.data ?? {}) as Record<string, unknown>;
    window.dispatchEvent(new CustomEvent<AppNotificationDetail>(APP_NOTIFICATION_EVENT, {
      detail: { title: String(notification?.title ?? ""), body: String(notification?.body ?? ""), url: String(data.url ?? "") },
    }));
  }).catch(() => {});
  FirebaseMessaging.addListener("notificationActionPerformed", (event) => {
    const path = screenFor((event?.notification?.data as Record<string, unknown> | undefined)?.url);
    if (path) go(path);
  }).catch(() => {});
  // Signed out: this phone stops getting that person's notifications.
  let wasSignedIn = !!firebase().auth.currentUser;
  onAuthStateChanged(firebase().auth, (user) => {
    if (wasSignedIn && !user) FirebaseMessaging.deleteToken().catch(() => {});
    wasSignedIn = !!user;
  });
}

/** Asks for notification permission and registers this phone for the signed-in member (in the app only). */
export function registerAppPush(go: (path: string) => void): Promise<void> {
  if (!isNativeApp()) return Promise.resolve();
  if (registering) return registering;
  registering = (async () => {
    try {
      await listenOnce(go);
      const plugins = await nativePlugins();
      if (!plugins) return;
      const { FirebaseMessaging } = plugins;
      let perm = await FirebaseMessaging.checkPermissions();
      if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") perm = await FirebaseMessaging.requestPermissions();
      if (perm.receive !== "granted") return;
      if (nativePlatform() === "android") {
        for (const c of PUSH_CHANNELS) await FirebaseMessaging.createChannel(c).catch(() => {});
      }
      const { token } = await FirebaseMessaging.getToken();
      await saveToken(token);
    } catch (e) {
      console.warn("[app push] could not register this phone:", (e as Error)?.message ?? e);
    } finally {
      registering = null;
    }
  })();
  return registering;
}
