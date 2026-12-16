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
4. **Render → Environment**: set `GEMINI_API_KEY`. `FIREBASE_PROJECT_ID` is already set in `render.yaml`. `LEGACY_SERVER_URL` defaults to the AI Studio app, so leave it unset. `OWNER_EMAIL` is no longer used.

## Moving existing users (automatic)

Nobody has to export or import anything. The first time someone signs in to this version:

- **Email/password users** type their usual email and password. The new server checks them against the previous version (the AI Studio app at `LEGACY_SERVER_URL`, by default `https://training-intelligence.ai.studio`). If they match, it creates their Firebase account with the **same password** and copies their workouts, templates, profile and AI chat.
- **Google users** just sign in with Google. Their data is fetched by their verified Google identity.

Safety rules:
- Nothing is deleted or changed on the previous version, and nothing already in the cloud is overwritten. A workout in both places keeps the newer copy.
- Each account is transferred once. It is marked done (with a summary under `legacyServerImport` on the user's Firestore doc) only after the cloud has confirmed every write. If anything fails, it retries at the next sign-in.
- Data is only released with the old password or a verified Google sign-in. Attempts are capped at 10 per 15 minutes.
- Known limit: accounts the old version flagged "needs password migration" accepted *any* password there. That hole exists on the old server today, and those accounts carry it over.

**Keep the old AI Studio app running, and do not redeploy it, until everyone has signed in to the new version once.** Redeploying it starts a fresh container and wipes its data file. Host the new version at a different address (e.g. Render). Once everyone has moved, set `LEGACY_SERVER_URL=""` to switch the bridge off.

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
