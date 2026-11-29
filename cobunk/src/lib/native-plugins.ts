// The phone's own features (Capacitor plugins) for the member app. On the website there are none:
// this file loads nothing, so the website never carries any app code.
//
// The app's build (mobile/next.config.ts) swaps this file for native-plugins.app.ts, which loads the
// real plugins. Code that wants one asks nativePlugins() and gets null on the website. Always import it
// as "@/lib/native-plugins" (never a relative path), so the swap applies.

import type { App } from "@capacitor/app";
import type { Browser } from "@capacitor/browser";
import type { SplashScreen } from "@capacitor/splash-screen";
import type { StatusBar, Style } from "@capacitor/status-bar";
import type { FirebaseMessaging } from "@capacitor-firebase/messaging";

export type NativePlugins = {
  App: typeof App;
  Browser: typeof Browser;
  SplashScreen: typeof SplashScreen;
  StatusBar: typeof StatusBar;
  Style: typeof Style;
  FirebaseMessaging: typeof FirebaseMessaging;
};

export async function nativePlugins(): Promise<NativePlugins | null> {
  return null;
}
