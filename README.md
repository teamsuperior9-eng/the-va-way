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

## Firestore

- Shared code: `web/src/lib/firebase.ts` and `app/src/lib/firebase.ts` export `db`.
- Security rules live in `firestore.rules` (everything is locked until you open it up).
- Deploy rules: `firebase deploy --only firestore`
- Console: https://console.firebase.google.com/project/the-va-way/firestore
