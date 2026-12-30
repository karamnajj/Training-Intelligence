# Reliability upgrade (December 2026)

## What changed

| Before | Now |
|---|---|
| User data in `data/database.json` on the server, wiped on every Render restart or redeploy | All data in **Firestore**, one source of truth, with a full offline copy on each device |
| Three copies (browser storage, server file, Firestore) merged on every load | One copy. Firestore syncs it across devices live |
| Home-made login | **Firebase Authentication** (email/password, Google, anonymous guest). The server checks a signed token on every AI request |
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
   npm run deploy:rules -- --project <project id> --database "(default)"
   ```
   Both names are required, because rules take effect for real users at once. Add `--print` to see the target without publishing. The database id is the `firestoreDatabaseId` of that project's web config.
   Or paste `firestore.rules` into Firebase Console → Firestore → Rules.
4. **Render**: the new version runs as its own service, `training-intelligence-app`, from the `team/release` branch, with automatic deploys off (see `render.yaml`). In its Environment tab set:
   - `GEMINI_API_KEY`
   - `APP_FIREBASE_CONFIG`: the new Firebase project's web config as one line of JSON (see below).
   - `LEGACY_SERVER_URLS`: the old servers to bring people's data from, e.g. `aistudio=https://old-app.example,render=https://old-site.example`. **Unset means off** when the site uses a project other than the one in `firebase-applet-config.json`.
   - `LEGACY_EXCLUDED_HASHES`: sign-in values the transfer leaves out, as SHA-256 hashes separated by commas. The owner has the list. The server refuses to start without it while old servers are set.
   - Then open `/api/health` and check that `firebase.projectId` is the project you expect.

### Which Firebase project the app uses

`APP_FIREBASE_CONFIG` is the only switch. A production server refuses to start without it. For local work, unset means the project in `firebase-applet-config.json`. It must hold every field (`projectId`, `appId`, `apiKey`, `authDomain`, `firestoreDatabaseId`; write the default database as `(default)`). A bad or partial value stops the build and the server instead of guessing. The server writes its choice into the page it serves, so changing the variable and restarting moves both the server and the app. `FIREBASE_PROJECT_ID` and `VITE_FIREBASE_*` no longer choose anything: delete them.

## Moving existing users (automatic)

Nobody has to export or import anything. The first time someone signs in to this version:

- **Email/password users** type their usual email and password. The new server checks them against the previous version (the old servers in `LEGACY_SERVER_URLS`). If they match, it creates their Firebase account with the **same password** and copies their workouts, templates, profile and AI chat.
- **Google users** just sign in with Google. Their data is fetched by their verified Google identity.

Safety rules:
- Nothing is deleted or changed on the previous version, and nothing already in the cloud is overwritten. A workout in both places keeps the newer copy.
- Each old server is transferred once per account and marked done on its own (`legacyServerSources` on the user's Firestore doc), only after the cloud has confirmed every write. If one fails or doesn't answer, the others still arrive and that one is tried again at the next sign-in.
- An old server's data is refused unless its email matches the person signing in.
- Data is only released with the old password or a verified Google sign-in. Attempts are capped at 10 per 15 minutes.

**Keep the old AI Studio app running, and do not redeploy it, until everyone has signed in to the new version once.** Redeploying it starts a fresh container and wipes its data file. Host the new version at a different address (e.g. Render). Once everyone has moved, set `LEGACY_SERVER_URLS=""` to switch the bridge off.

## Testing

```bash
npm test             # unit tests (personal records, how workouts are prepared for Firestore)
npm run test:rules   # security rules and the app's own save, sync and transfer code, run in the Firestore emulator (needs Java)
```

To run the whole app against local emulators (no real accounts touched):

```bash
npx firebase emulators:start --only auth,firestore
VITE_USE_FIREBASE_EMULATORS=true npm run dev
```

## Notes for the mobile app later

- Google sign-in uses a pop-up, which doesn't work inside the Capacitor app. The native build will need the `@capacitor-firebase/authentication` plugin for Google sign-in.
- Email/password, guest mode, offline storage and syncing work inside Capacitor as they are.
