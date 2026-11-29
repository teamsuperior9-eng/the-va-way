// Firebase for CoBunk accounts. Turned on by environment variables (see .env.example):
//   NEXT_PUBLIC_FIREBASE_EMULATOR=1        use the local emulators (npm run emulators)
//   NEXT_PUBLIC_FIREBASE_API_KEY, ...      use a real Firebase project
// With neither, CoBunk runs on the sample company saved in this browser, as before.

import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, indexedDBLocalPersistence, initializeAuth, type Auth } from "firebase/auth";
import { isNativeApp } from "../native-app";
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";
import { connectStorageEmulator, getStorage, type FirebaseStorage } from "firebase/storage";
import { connectFunctionsEmulator, getFunctions, type Functions } from "firebase/functions";

const emulator = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "1";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || (emulator ? "demo-key" : undefined),
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || (emulator ? "demo-cobunk.firebaseapp.com" : undefined),
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || (emulator ? "demo-cobunk" : undefined),
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || (emulator ? "demo-cobunk.appspot.com" : undefined),
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || undefined,
};

/** True when accounts are on (emulator or a real project). */
export const cloudEnabled = emulator || !!(config.apiKey && config.projectId);
export const usingEmulator = emulator;

let cached: { app: FirebaseApp; auth: Auth; db: Firestore; storage: FirebaseStorage; functions: Functions } | null = null;

/** The app's sign-in: kept on the phone (IndexedDB) until the member signs out. */
function nativeAuth(app: FirebaseApp): Auth {
  try {
    return initializeAuth(app, { persistence: indexedDBLocalPersistence });
  } catch {
    return getAuth(app); // already started
  }
}

/** Firebase, started on first use in the browser. */
export function firebase() {
  if (cached) return cached;
  if (!cloudEnabled) throw new Error("Accounts are not turned on in this build.");
  const app = getApps()[0] ?? initializeApp(config);
  // In the iPhone / Android app the sign-in is kept in the app's own storage, and Google's pop-up
  // helpers (which can't run inside an app) are left out. The website keeps Firebase's defaults.
  const auth = isNativeApp() ? nativeAuth(app) : getAuth(app);
  const db = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    // Works offline and across tabs; the emulator starts empty each time, so keep it in memory there.
    localCache: emulator ? memoryLocalCache() : persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  // Files and photos (needs the Blaze plan on a real project).
  const storage = getStorage(app);
  // Server code in functions/ that the app calls (email, texts, Stripe).
  const functions = getFunctions(app);
  if (emulator) {
    connectAuthEmulator(auth, "http://127.0.0.1:9199", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8180);
    connectStorageEmulator(storage, "127.0.0.1", 9299);
    connectFunctionsEmulator(functions, "127.0.0.1", 5101);
  }
  cached = { app, auth, db, storage, functions };
  return cached;
}
