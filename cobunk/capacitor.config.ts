import type { CapacitorConfig } from "@capacitor/cli";

/**
 * The CoBunk member app: the Members portal (/my) packaged for iPhone and Android with Capacitor,
 * the same way Cycle Leads ships its Cleaner app. See docs/MEMBER_APP.md.
 *
 * The screens are built into the app (`npm run build:mobile` → mobile/out) and talk straight to the
 * same Firebase project as the website (Firestore, Storage and the functions), so rent, repairs,
 * messages and documents are the live ones. Screens load from inside the app (iOS origin
 * capacitor://localhost, Android https://localhost). Native HTTP patching stays off so Firestore's
 * live connections keep using the web view's own networking.
 */
/**
 * Two apps come from this one setup. The member app is the default; the partner app (the partner
 * portal, /partner, for caseworkers and other referral partners) is chosen with COBUNK_APP=partner,
 * which `node scripts/cap.mjs partner ...` sets. It has its own id, name, screens and native projects.
 */
const PARTNER = process.env.COBUNK_APP === "partner";

const config: CapacitorConfig = {
  appId: PARTNER ? "com.cobunk.partner" : "com.cobunk.member",
  appName: PARTNER ? "CoBunk Partners" : "CoBunk",
  webDir: PARTNER ? "mobile/out-partner" : "mobile/out",
  android: {
    path: PARTNER ? "partner-app/android" : "android",
    // Debug builds can be inspected from desktop Chrome (chrome://inspect); release builds can't.
    webContentsDebuggingEnabled: undefined,
  },
  ios: {
    path: PARTNER ? "partner-app/ios" : "ios",
    // The screens handle the notch and home bar themselves (native-app.css).
    contentInset: "never",
  },
  // @capacitor-firebase/messaging with Swift Package Manager: avoids a package identity clash (plugin README).
  experimental: {
    ios: { spm: { packageOptions: { "@capacitor-firebase/messaging": { symlink: true } } } },
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 800,
      // The icon's square: ink for the member app, deep green for the partner app (make-app-icons.mjs).
      backgroundColor: PARTNER ? "#0F6B4F" : "#0B2229",
      showSpinner: false,
    },
    StatusBar: {
      overlaysWebView: false,
      style: "LIGHT",
      backgroundColor: "#f4f6f3",
    },
    Keyboard: {
      resize: "body",
      resizeOnFullScreen: true,
    },
    FirebaseMessaging: {
      presentationOptions: ["badge", "sound", "alert"],
    },
  },
};

export default config;
