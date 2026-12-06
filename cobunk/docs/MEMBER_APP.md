# CoBunk member app: iPhone and Android

The Members portal (`/my`) is packaged as a phone app that members download from the App Store and Google Play. It is built
the way Cycle Leads CRM ships its Cleaner app (Capacitor 8). It runs the same member screens as the website, on the same
Firebase project, so rent, repairs, messages and documents are always the live ones.

| | |
|---|---|
| App name | CoBunk |
| Bundle / package id | `com.cobunk.member` |
| Screens for the app | `npm run build:mobile` → `mobile/out/` (the website build is unchanged) |
| Copy into the native projects | `npx cap sync` (or `npm run mobile:sync` = build + sync) |
| Android project | `android/` (Android Studio, or `cd android && gradlew assembleDebug`) |
| iOS project | `ios/App/App.xcodeproj` (Xcode on a Mac only; Swift Package Manager) |
| Icons and splash | `npm run mobile:icons` (drawn from CoBunk's mark, `scripts/make-app-icons.mjs`) |
| Hosted Mac builds | `codemagic.yaml` |
| Firebase apps | member app: not registered yet (needs the owner's OK, see "Before the stores"). Partner app: registered 2026-12-06 |

There is a second app built the same way from the same code: **CoBunk Partners**, the partner portal (`/partner`)
for caseworkers and other referral partners. See section 4.

---

## 1. How Cycle Leads built its Cleaner app (the model)

Cycle Leads CRM is Vite + React, with its own Express server. Its Cleaner portal ships as **Cycle Leads Cleaner**
(`com.cycleleads.cleaner`); the same Android project also builds **Cycle Leads Office** through product flavors.

- **Capacitor 8.5.2** with `@capacitor/android`, `@capacitor/ios`, `app`, `browser`, `keyboard`, `splash-screen`,
  `status-bar`, `geolocation`, `@capacitor-firebase/messaging` 8.5.2, plus background location, Twilio calling and
  Capgo live updates for its own needs.
- **Web build for the app:** `scripts/build-mobile.mjs` runs Vite into `dist-mobile/` with `VITE_API_URL` set to the
  live server and `VITE_NATIVE_APP=1`, minified and split into chunks, website-only files removed. `mobile:sync` =
  build + `cap sync`. The screens are inside the app; only data comes over the network.
- **`capacitor.config.ts`:** `webDir: dist-mobile`, iOS `contentInset: never`, an SPM `symlink` option for Firebase
  Messaging, and settings for the splash screen (800 ms, dark), status bar, keyboard resize and notification
  presentation.
- **App detection:** `src/lib/nativeApp.ts` `isNativeApp()` uses Capacitor's own check, so a website build can never
  think it's the app.
- **Sign-in on the phone:** Firebase Auth started with `initializeAuth(app, { persistence: indexedDBLocalPersistence })`
  inside the app. Email and password only (Google's pop-up can't work in an app). A login of the wrong kind sees
  "This app is for cleaners".
- **Push:** `src/lib/nativePush.ts` asks for permission once the cleaner is in the portal, gets the FCM token and
  POSTs it to `/api/push/app-device`. The server keeps phones in `push_subscriptions` (`kind: 'app'`) and sends with
  `firebase-admin/messaging` next to every text / email notification. Android channels for job offers and messages.
  Tapping opens the `url` in the data. Signing out deletes the token; FCM's "not registered" switches a phone off.
- **Shell (`nativeAppShell.ts`):** Android back button (back, or minimise on the first screen), splash hidden after the
  first paint, status bar colour, and `appUrlOpen` for App Links / Universal Links to `app.cycleleadscrm.com/portal/...`.
- **Camera / photos:** no camera plugin. The portal's normal `<input type="file" accept="image/*" capture>` opens the
  phone's camera or library inside the app (camera, photo and microphone permissions declared in the manifest and
  `Info.plist`).
- **CORS:** `src/lib/nativeAppCors.ts` lets only `capacitor://localhost` (iOS) and `https://localhost` (Android) call
  `/api`, bearer tokens only, never cookies.
- **Android project:** `minSdk 24`, `compile/targetSdk 36`, AGP 8.13, Gradle 8.14.3, `google-services.json` and the
  Google Services plugin; `allowBackup=false`; a white status-bar notification icon; App Links in the manifest
  (`autoVerify`). Release signing from `android/keystore.properties` (never committed); version numbers from Gradle
  properties.
- **iOS project:** `AppDelegate.swift` starts Firebase only when `GoogleService-Info.plist` is bundled and forwards
  APNs registration to Capacitor; `App.entitlements` has `aps-environment` and `applinks:`; permission texts in
  `Info.plist`; `remote-notification` background mode.
- **Test builds:** Android debug APKs go to testers through **Firebase App Distribution**
  (`firebase appdistribution:distribute ... --app <android app id> --testers <email>`). iOS needs a Mac: an unsigned
  iPhone-simulator build runs on **Codemagic** (`codemagic.yaml`, started by hand) or GitHub Actions.

## 2. How CoBunk does the same

CoBunk is Next.js 16 on Firebase Hosting with its web-frameworks support (a server for some pages), so it can't hand
Capacitor a `dist` folder the way Vite does. Three ways were possible:

1. **Load the live site in the app** (`server.url = https://app.cobunk.com`). The least work, but Capacitor's docs
   say it's for live reload, not for store apps. The app would be a blank page without signal or while the site's
   server starts cold, and Apple turns down apps that look like a website in a frame (guideline 4.2).
2. **A static export of the whole site.** Not possible: the team's pages have changing addresses (`/deals/[id]`...)
   and `next.config.ts` sets headers, neither of which a static export allows.
3. **A separate small static build of only the member screens (chosen).** Every member page is a client page that
   talks to Firebase directly (Firestore, Storage and the functions), exactly like Cycle Leads' screens talk to its
   API. So a static copy works fully. The app opens instantly, Firestore's offline cache shows the last data without
   signal, and it's the same setup as the Cleaner app.

### The build (`scripts/build-mobile.mjs`)

- Writes small files into `mobile/app/` (never committed) that point at the real pages in `src/app`:
  - every page and layout under `src/app/(member)` (found automatically, so new member screens come along);
  - the pay and signing link pages, at the fixed addresses `/pay` and `/sign`. The token comes as `?token=`;
    `useLinkToken()` in `src/lib/native-app.ts` reads it, and the website still uses `/pay/{token}`;
  - the app's front door (`src/components/native/AppGate.tsx`) at `/`, `/signin`, `/start`, `/today` and
    `/partner`, so wherever the shared code sends someone, they land on it.
- Runs `next build mobile` with `output: "export"` (`mobile/next.config.ts`) into `mobile/out`, using the live
  project's public settings from `.env.production`. `COBUNK_MOBILE_ENV=.env.local` builds with other settings; never
  ship one of those.
- In the app build only, `@/lib/native-plugins` becomes `native-plugins.app.ts`, which loads the Capacitor plugins.
  The website's `native-plugins.ts` loads nothing, so the website never carries app code.
  Always import it as `@/lib/native-plugins`; a relative import would miss the swap.
- Tailwind is told to look for class names from `cobunk/` (`base` in `mobile/next.config.ts`); without that, the app
  build has no utility styles.
- Capacitor serves the start page (`index.html`) for any address with no file extension. Moving between screens
  inside the app never reloads the page, so this only matters on a reload. Then the front door opens first and
  moves straight on to the `/my`, `/pay` or `/sign` address that was asked for (`AppGate`).

### What the app adds

| | Where |
|---|---|
| App detection, the public address, opening Stripe, link tokens, links that open the app | `src/lib/native-app.ts` (+ tests) |
| Back button, splash, status bar, App / Universal Links, the app's own `com.cobunk.member://` links, push start | `src/components/native/NativeAppShell.tsx` |
| Clear of the notch and home bar | `src/components/native/native-app.css` (`html[data-native-app]` only) |
| Sign-in, create account, reset password, accept the member invite, "This app is for members" | `src/components/native/AppGate.tsx` |
| Push on the phone | `src/lib/native-push.ts`, `functions/src/app-push.ts` (+ tests) |

- **Sign-in kept on the phone:** `src/lib/cloud/firebase.ts` starts Auth with `indexedDBLocalPersistence` inside the
  app (the website keeps Firebase's defaults). Email and password, like the website, without the Google button (its
  pop-up can't run in an app). Invited members create their account with the invited email, confirm it from the email
  link, and tap "Open my member app". Team members and caseworkers see "This app is for members" and a link to CoBunk
  on the web.
- **Notifications:**
  - The app saves its FCM token with the callable function `registerAppDevice`. Phones are kept in
    `appDevices/{sha256}`, which no Firestore rule opens.
  - The server pushes to the member's phones (found through `orgs/{orgId}/residents` by `personId`) when:
    - the house emails them (`sendMail`);
    - an automation sends them something, such as a rent reminder (`deliver` in `automations.ts`);
    - the house answers in the member app's Messages (`memberChatPush`, a new `out` / `app` message on their page).
  - Rent news goes to the Android "Rent" channel and opens Rent; everything else goes to "Messages" and opens Messages.
  - Signing out deletes the token, and a token FCM reports as gone is switched off.
  - Nothing is sent from the emulator.
- **Rent and pay links:** Stripe opens in the phone's secure browser sheet (`openExternal`); the server is given
  `https://app.cobunk.com` as the return address. For rent, Stripe ends on the new page `/back-to-app`, whose button
  (`com.cobunk.member://open?to=/my/rent`) brings the member back. The app closes the sheet, and Rent updates by
  itself. Pay links end on their own page in the sheet, which shows "Paid"; the app's page updates live underneath.
- **Camera for problem photos:** as in Cycle Leads, the repair form's normal photo picker opens the phone's camera or
  photo library. Permissions: Android `CAMERA`; iOS camera and photo library texts in `Info.plist`.
- **Links that open the app:**
  - `https://app.cobunk.com/my/...`, `/pay/{token}` and `/sign/{token}` (Android App Links, iOS Universal Links), once
    the site serves the two `.well-known` files below;
  - `com.cobunk.member://open?to=...` works now.
- **CORS:** CoBunk has no API server of its own. Callable functions accept any origin with the member's Firebase token.
  The one place that needs the app's origins is file downloads from Storage (signed PDFs, documents):
  `storage.cors.json` now lists `capacitor://localhost` and `https://localhost`. It takes effect once applied to the
  bucket (`gcloud storage buckets update gs://<bucket> --cors-file=storage.cors.json`, owner's OK).
- **Brand:** icon and splash from CoBunk's mark (roof and lit windows) on ink `#0B2229`; the status bar is light
  paper `#f4f6f3` with dark text. The Android notification icon is a white silhouette of the mark.

### Build and test

```
npm run mobile:sync                       # member screens + copy into android/ and ios/
cd android && gradlew assembleDebug       # android/app/build/outputs/apk/debug/app-debug.apk
```

- Install the debug APK on an Android phone, or send it to testers through Firebase App Distribution once the Android
  app is registered:
  `npx firebase appdistribution:distribute android/app/build/outputs/apk/debug/app-debug.apk --app <android app id> --testers <email>`.
  Gmail blocks `.apk` attachments.
- Push needs `android/app/google-services.json` and `ios/App/App/GoogleService-Info.plist` from Firebase. Without
  them the app works, but no notifications arrive.
- `ios/App/CapApp-SPM/Package.swift` lists the plugins for Swift Package Manager. `npx cap sync ios` on Windows
  can't write it: the Firebase plugin's `symlink` option needs symlinks, which Windows blocks. The copy in the
  repository was written to match. On the Mac (Codemagic) `cap sync ios` writes it again.
- Once the iOS app is registered in Firebase, put `GoogleService-Info.plist` in `ios/App/App/` and add it to the App
  target in Xcode (Resources), as Cycle Leads did. `AppDelegate.swift` starts Firebase only when the file is in the
  app.
- - **iOS needs a Mac.** Xcode only runs on macOS. Codemagic's `ios-simulator` workflow builds and screenshots the app on
  a hosted Mac with no Apple account. `ios-release` signs it and sends it to TestFlight once the Apple account exists.
- Release numbers: `gradlew bundleRelease -PcbVersionCode=2 -PcbVersionName=1.0.1`. Raise `cbVersionCode` for every
  upload. Codemagic uses its build number.

## 3. Before the stores (owner)

Nothing below has been done. Each item needs your OK or your own account.

### Firebase (CoBunk's project, cobunk-app)
1. Register an **Android app** `com.cobunk.member` and an **iOS app** `com.cobunk.member` in Firebase Console →
   Project settings. Download `google-services.json` → `android/app/` and `GoogleService-Info.plist` →
   `ios/App/App/` (public settings, fine to commit).
2. Deploy the functions: `firebase deploy --only functions` (adds `registerAppDevice`, `removeAppDevice` and
   `memberChatPush`, plus the push in `sendMail` / `autoSend` and the app return for `payRent`). Deploy hosting for the
   new `/back-to-app` page and the pay / sign changes.
3. Apply `storage.cors.json` to the bucket (above).
4. If the web API key is restricted to website addresses in Google Cloud → Credentials, allow the apps too (Android
   package + SHA-1, iOS bundle id), or sign-in from the app fails.

### Both stores
1. **Final icon artwork** if you want something other than the current mark (1024×1024, no transparency for iOS).
   Change `MARK` in `scripts/make-app-icons.mjs` or replace the PNGs, then `npm run mobile:icons`.
2. **Privacy policy** section for the app: sign-in, photos you attach to repairs, notifications, and payments through
   Stripe. Use cobunk.com/privacy.
3. **Store listing:** description, phone screenshots per store, support URL, category (Lifestyle or Productivity),
   age rating questionnaire.
4. **A reviewer login:** a test member with a house, rent and a repair, given to Apple and Google in the review notes.
   The app has no sign-up of its own; members are invited by their house.

### Apple App Store
1. Join the **Apple Developer Program** ($99/year; organization needs a D-U-N-S number) and share the **Team ID**.
2. In App Store Connect create the app for `com.cobunk.member`, and set up signing (Xcode automatic signing, or
   Codemagic's App Store Connect API key integration "CoBunk App Store Connect").
3. Create an **APNs key** (.p8) and upload it in Firebase → Cloud Messaging → Apple app configuration. Without it,
   iPhones get no notifications.
4. **Universal Links:** serve `https://app.cobunk.com/.well-known/apple-app-site-association` listing
   `<TeamID>.com.cobunk.member` for `/my*`, `/pay/*`, `/sign/*` (the app already declares `applinks:app.cobunk.com`).
5. **App Privacy** answers (email, name, photos, payment info handled by Stripe, identifiers for notifications; linked
   to the user; no tracking).
6. Guideline 4.2 (minimum functionality): describe the native parts in the review notes (notifications, camera,
   links that open the app, sign-in kept on the phone).
7. A Mac with Xcode, or Codemagic (`ios-release`), to archive and upload.

### Google Play
1. **Google Play developer account** ($25 once; an organization is best). Personal accounts made after November 2023 must
   run a closed test with 12+ testers for 14 days before going public.
2. **Upload key:** make one and keep it yourself, never in the repository. Put `android/keystore.properties` next to
   it (ignored by git): `storeFile=upload-key.jks`, `storePassword=...`, `keyAlias=upload`, `keyPassword=...`. Or give
   the keystore to Codemagic as `cobunk_upload_key`. Turn on **Play App Signing** when creating the app.
3. **App Links:** serve `https://app.cobunk.com/.well-known/assetlinks.json` with the app-signing key's SHA-256
   (from Play Console), so links open the app without asking.
4. **Data safety** form (same answers as Apple's App Privacy).

## 4. The partner app (CoBunk Partners)

The partner portal (`/partner`) ships as its own app, so caseworkers and other referral partners download something
made for them and members never see partner screens. Same Capacitor setup, same code, same Firebase project.

| | Member app | Partner app |
|---|---|---|
| App name | CoBunk | CoBunk Partners (iPhone may shorten it on the home screen) |
| Bundle / package id, link scheme | `com.cobunk.member` | `com.cobunk.partner` |
| Screens | `npm run build:mobile` → `mobile/out/` | `npm run build:partner` → `mobile/out-partner/` |
| Copy into the native projects | `npm run mobile:sync` | `npm run partner:sync` (or `node scripts/cap.mjs partner sync`) |
| Android / iOS projects | `android/`, `ios/` | `partner-app/android/`, `partner-app/ios/` |
| Icons and splash | `npm run mobile:icons` (mark on ink) | `npm run partner:icons` (mark on deep green) |
| Codemagic workflows | `ios-simulator`, `android-debug`, `android-release`, `ios-release` | the same with `partner-` in front |
| Links that open it | app.cobunk.com `/my`, `/pay/…`, `/sign/…` | app.cobunk.com `/partner…` |

How it works:
- `capacitor.config.ts` reads `COBUNK_APP=partner` (which `scripts/cap.mjs partner …` sets) for the partner app's id,
  name, screens folder, splash colour and native project folders. Plain `npx cap …` is still the member app.
- `scripts/build-mobile.mjs --partner` builds every screen in `src/app/(partner)`, plus `/pay`, `/sign` and the front
  door. It sets `NEXT_PUBLIC_NATIVE_APP_KIND=partner`, which `src/lib/native-app.ts` reads (`NATIVE_APP_KIND`).
- A client's page is `/partner/clients/{id}` on the website and `/partner/client?id=` in the app (one fixed address,
  like `/pay?token=`). The page reads either (`useRouteParam`).
- The front door (`AppGate`) is the same with partner wording: sign in, accept a partner invite, or "This app is for
  referral partners".
- Links inside both apps (`NativeAppShell`): a link to one of the app's own screens opens in the app, even one written
  for a new tab or for the website's address; anything else (the Member Application, house tours, the website) opens
  in the phone's browser sheet over the app.
- Notifications: each phone is saved with which app it is (`appDevices/{id}.app`; older phones count as member app
  phones), so member news only goes to the member app and partner news only to the partner app.
  `partnerChatPush` (on `orgs/{orgId}/partnerPages/{personId}`) sends a notification for a new message from the
  team (opens Messages) and for a new bed alert, if the partner kept "in the app" on for bed alerts (opens Open
  beds). Android channels in the partner app: Messages and Open beds.

Before the stores, the partner app needs the same owner steps as the member app (section 3), once more for
`com.cobunk.partner`:
1. Done 2026-12-06: Android and iOS apps `com.cobunk.partner` are registered in Firebase (cobunk-app), and
   `partner-app/android/app/google-services.json` and `partner-app/ios/App/App/GoogleService-Info.plist` are in
   the repository (public settings). iPhones still need the APNs key uploaded in Firebase (section 3).
2. Done 2026-12-06: `partnerChatPush` is deployed.
3. Its own store listings, screenshots and reviewer login (a test caseworker with a client and an open bed).
4. Its own upload key (`partner-app/android/keystore.properties`, or Codemagic's `cobunk_partner_upload_key`).
5. Links: add `<TeamID>.com.cobunk.partner` for `/partner*` to `apple-app-site-association`, and a second entry for
   `com.cobunk.partner` to `assetlinks.json`.

## 5. Paying rent with the house's own pay link

Members can pay rent from the member app (and the website) with the company's own pay link: Settings › Business setup ›
"Link to pay" (`profile.payLink`). Usually that is a Stripe Payment Link on the company's own Stripe account, where the
member types the amount they owe.
- The team app copies the link into each member's page (`Portal.rentLink`, `src/lib/portal.ts`).
- The Rent card shows **Pay rent** (`RentLinkButton`, `src/components/MemberParts.tsx`) when the house has that link
  and doesn't take rent through CoBunk's own Stripe payments (then the existing Pay button shows instead). It also
  shows when the member has no rent plan in CoBunk yet. Agency-paid members don't see it.
- For a `buy.stripe.com` link, the button adds `prefilled_email` (the member's sign-in email) and
  `client_reference_id` (the member's id in CoBunk) so the payment matches up in Stripe (`src/lib/rent-link.ts`). Other
  links open as they are.
- It opens in a new tab on the website and in the phone's browser sheet in the app. A payment made this way isn't
  recorded in CoBunk by itself: the team records it as today (Stripe shows the member id on each payment).

## Not in this version
- Live updates of the screens without a new store build (Cycle Leads added Capgo later). Today a change to the member
  screens reaches the app with the next store build.
- A native camera screen (the phone's standard picker is used, as in Cycle Leads).
- Pay links and signing links for people without the app keep working on the website as before.
