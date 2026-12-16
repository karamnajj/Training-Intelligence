# Reliability upgrade (December 2026)

## What changed

| Before | Now |
|---|---|
| User data in `data/database.json` on the server, wiped on every Render restart or redeploy | All data in **Firestore**, one source of truth, with a full offline copy on each device |
| Three copies (browser storage, server file, Firestore) merged on every load | One copy. Firestore syncs it across devices live |
| Home-made login. Anyone could act as any user by sending their user ID, a made-up `tok_<id>_…` token, or a Google email | **Firebase Authentication** (email/password, Google, anonymous guest). The server checks a signed token on every AI request |
| Old-password "migration" accepted *any* password | Removed |
| No password reset | "Forgot password?" sends a reset email |
| Saves could fail silently (e.g. an `undefined` field) | Saves never block the screen, data is cleaned so Firestore always accepts it, failures show a banner, and finished workouts keep a local backup until the cloud confirms |
| AI calls could hang forever. The first model (`gemini-2.5-flash`) is retired | 25s limit per model, 60s per request, retries, a working model order, and 12/min, 300/day per user (5/min, 40/day for guests) |
| Personal records stored separately and drifting | Calculated from your workouts, so they always match |

The screens and features are the same.

## One-time setup (you need to do these)

1. **Firebase Console → Authentication → Sign-in method**: enable **Email/Password** and **Anonymous** (for guest mode). Google is already on.
2. **Firebase Console → Authentication → Settings → Authorized domains**: make sure your live domain (e.g. `training-intelligence.onrender.com`) is listed, or Google sign-in will fail there.
3. **Publish the updated security rules** (they add the AI-chat history rule):
   ```bash
   npx firebase login
   npm run deploy:rules
   ```
   Or paste `firestore.rules` into Firebase Console → Firestore → Rules.
4. **Render → Environment**: set `GEMINI_API_KEY` (use a freshly generated key). `FIREBASE_PROJECT_ID` is already set in `render.yaml`. `OWNER_EMAIL` is no longer used.

## Existing users

- **Google sign-in users**: nothing changes. Their data was already in Firestore.
- **Email/password users from the old system**: their accounts lived in the server file, which was wiped regularly. They create the account again with the **same email**, and any workouts the old app saved on that device are uploaded automatically (once, never overwriting cloud data). Backups exported from Settings can be restored with "Import".

## Testing

```bash
npm test             # unit tests (personal records, how workouts are prepared for Firestore)
npm run test:rules   # security rules, run in the Firestore emulator (needs Java)
```

To run the whole app against local emulators (no real accounts touched):

```bash
npx firebase emulators:start --only auth,firestore
VITE_USE_FIREBASE_EMULATORS=true FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 npm run dev
```

## Notes for the mobile app later

- Google sign-in uses a pop-up, which doesn't work inside the Capacitor app. The native build will need the `@capacitor-firebase/authentication` plugin for Google sign-in.
- Email/password, guest mode, offline storage and syncing work inside Capacitor as they are.
