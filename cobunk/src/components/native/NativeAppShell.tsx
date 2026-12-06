"use client";

// What the iPhone / Android apps add around the screens (docs/MEMBER_APP.md): the member app and the
// partner app. Mounted only by the apps' own build (mobile/, `npm run build:mobile`); it does nothing
// on the website.
//
//  - Android back button: back inside the app; on the first screen the app goes to the background.
//  - Splash screen: hidden once the first screen is drawn. Status bar: dark text on CoBunk's paper.
//  - Links that open the app (app.cobunk.com/my/... or /partner/..., /pay/{token}, /sign/{token}, and
//    com.cobunk.member://open from /back-to-app) show that screen in the app.
//  - Links tapped inside the app: one of the app's own screens opens in the app (even one written for a
//    new tab, or for the website's address, such as /pay/{token}); anything else, such as the Member
//    Application or a house tour, opens in the phone's browser sheet over the app.
//  - Notifications: the phone is registered once someone is signed in (native-push.ts).
//  - html[data-native-app] lets native-app.css keep content clear of the notch and home bar.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { cloudEnabled, firebase } from "@/lib/cloud/firebase";
import { APP_IDS, NATIVE_APP_KIND, PUBLIC_APP_ORIGIN, inAppPathFor, isNativeApp, nativePlatform, openExternal } from "@/lib/native-app";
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
        if (url.startsWith(`${APP_IDS[NATIVE_APP_KIND]}:`)) void Browser.close().catch(() => {});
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

    // Taps on links (before Next's own Link handler, which skips a click already handled here).
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.hasAttribute("download")) return;
      let u: URL;
      try {
        u = new URL(a.href, window.location.href);
      } catch {
        return;
      }
      if (u.protocol !== "http:" && u.protocol !== "https:") return; // tel:, mailto:, sms: go to the phone
      const ours = u.origin === window.location.origin || u.origin === PUBLIC_APP_ORIGIN;
      const path = ours ? inAppPathFor(`${PUBLIC_APP_ORIGIN}${u.pathname}${u.search}`) : null;
      if (path) {
        // A Next Link to the same address handles itself; anything else is moved to the app's screen.
        if (path === `${u.pathname}${u.search}` && u.origin === window.location.origin && a.target !== "_blank") return;
        e.preventDefault();
        go(path);
        return;
      }
      if (u.hash && u.origin === window.location.origin && u.pathname === window.location.pathname) return;
      // A page the app doesn't have (the Member Application, the team's app) or another site.
      e.preventDefault();
      void openExternal(u.origin === window.location.origin ? `${PUBLIC_APP_ORIGIN}${u.pathname}${u.search}${u.hash}` : u.href);
    };
    document.addEventListener("click", onClick, true);
    undo.push(() => document.removeEventListener("click", onClick, true));

    // Notifications, once someone is signed in.
    if (cloudEnabled) {
      undo.push(onAuthStateChanged(firebase().auth, (user) => { if (user) void registerAppPush(go); }));
    }
    return () => { stopped = true; undo.forEach((f) => f()); };
  }, [router]);

  return null;
}
