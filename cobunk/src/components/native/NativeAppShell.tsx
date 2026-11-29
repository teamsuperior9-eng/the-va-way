"use client";

// What the iPhone / Android app adds around the member screens (docs/MEMBER_APP.md). Mounted only
// by the app's own build (mobile/, `npm run build:mobile`); it does nothing on the website.
//
//  - Android back button: back inside the app; on the first screen the app goes to the background.
//  - Splash screen: hidden once the first screen is drawn. Status bar: dark text on CoBunk's paper.
//  - Links that open the app (app.cobunk.com/my/..., /pay/{token}, /sign/{token}, and
//    com.cobunk.member://open from /back-to-app) show that screen in the app.
//  - Notifications: the phone is registered once someone is signed in (native-push.ts).
//  - html[data-native-app] lets native-app.css keep content clear of the notch and home bar.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { cloudEnabled, firebase } from "@/lib/cloud/firebase";
import { inAppPathFor, isNativeApp, nativePlatform } from "@/lib/native-app";
import { registerAppPush } from "@/lib/native-push";
import { nativePlugins } from "@/lib/native-plugins";
import "./native-app.css";

export function NativeAppShell() {
  const router = useRouter();

  useEffect(() => {
    if (!isNativeApp()) return;
    document.documentElement.dataset.nativeApp = nativePlatform();
    const go = (path: string) => router.push(path);
    const undo: (() => void)[] = [];
    let stopped = false;

    void (async () => {
      const plugins = await nativePlugins();
      if (!plugins || stopped) return;
      const { App, SplashScreen, StatusBar, Style, Browser } = plugins;
      const back = await App.addListener("backButton", ({ canGoBack }) => {
        if (canGoBack) window.history.back();
        else void App.minimizeApp();
      });
      const open = await App.addListener("appUrlOpen", ({ url }) => {
        const path = inAppPathFor(url);
        if (!path) return;
        // Back from Stripe: close the browser sheet first.
        if (url.startsWith("com.cobunk.member:")) void Browser.close().catch(() => {});
        if (path !== `${window.location.pathname}${window.location.search}`) go(path);
      });
      undo.push(() => void back.remove(), () => void open.remove());
      // Opened by a link while it wasn't running.
      const launch = await App.getLaunchUrl().catch(() => undefined);
      const first = launch?.url ? inAppPathFor(launch.url) : null;
      if (first) go(first);

      StatusBar.setStyle({ style: Style.Light }).catch(() => {});
      if (nativePlatform() === "android") StatusBar.setBackgroundColor({ color: "#f4f6f3" }).catch(() => {});
      requestAnimationFrame(() => setTimeout(() => SplashScreen.hide().catch(() => {}), 150));
    })();

    // Notifications, once someone is signed in.
    if (cloudEnabled) {
      undo.push(onAuthStateChanged(firebase().auth, (user) => { if (user) void registerAppPush(go); }));
    }
    return () => { stopped = true; undo.forEach((f) => f()); };
  }, [router]);

  return null;
}
