# The VA Way

Website and mobile app for The VA Way.

| Folder | What it is | Built with |
| --- | --- | --- |
| `web/` | Website | Next.js, TypeScript, Tailwind CSS |
| `app/` | Mobile app (iOS / Android) | Expo (React Native), Expo Router |

Both connect to the same Firebase project: **`the-va-way`** (Firestore, location `nam5`).

## First-time setup

Each folder needs a `.env.local` with the Firebase settings. Copy `.env.example` and fill in the
values from the Firebase console (Project settings → Your apps).

```powershell
cd web; npm install; npm run dev
```

```powershell
cd app; npm install; npx expo start
```

### Previewing through a tunnel

If you open `web/` or `cobunk/` through a tunnel (any hostname other than localhost), start it with
`NEXT_ALLOWED_DEV_ORIGINS=<that hostname>`; otherwise Next blocks its dev socket and client
components (the hero video, the 3D door) never hydrate. Nothing to set for normal localhost work.

## Firestore

- Shared code: `web/src/lib/firebase.ts` and `app/src/lib/firebase.ts` export `db`.
- Security rules live in `firestore.rules` (everything is locked until you open it up).
- Deploy rules: `firebase deploy --only firestore`
- Console: https://console.firebase.google.com/project/the-va-way/firestore

## Deploy the website

The website (`web/`) is served by Firebase Hosting on the `the-va-way` project at
https://fortwellliving.com (www redirects there; also https://the-va-way.web.app).

```powershell
firebase deploy --only hosting
```

Run it from the repo root. The build reads `web/.env.local`, so the Firebase settings must be there;
leave `NEXT_PUBLIC_CONTACT_FORM_URL` empty unless it points at the live CoBunk form.
