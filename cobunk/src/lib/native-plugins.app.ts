// The member app's build only (mobile/next.config.ts puts this in place of native-plugins.ts):
// the real Capacitor plugins, loaded once.

import type { NativePlugins } from "./native-plugins";

let loaded: Promise<NativePlugins> | null = null;

export function nativePlugins(): Promise<NativePlugins | null> {
  loaded ??= Promise.all([
    import("@capacitor/app"),
    import("@capacitor/browser"),
    import("@capacitor/splash-screen"),
    import("@capacitor/status-bar"),
    import("@capacitor-firebase/messaging"),
  ]).then(([app, browser, splash, bar, messaging]) => ({
    App: app.App,
    Browser: browser.Browser,
    SplashScreen: splash.SplashScreen,
    StatusBar: bar.StatusBar,
    Style: bar.Style,
    FirebaseMessaging: messaging.FirebaseMessaging,
  }));
  return loaded;
}
