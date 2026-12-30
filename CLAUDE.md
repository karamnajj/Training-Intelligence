# Training Intelligence

AI workout tracker with real users. Reliability comes first: workouts and accounts are never lost. Screens and features stay as the owner built them unless a ticket says otherwise.

Changes to the app go through the agent team: use the `team` skill. Questions and one-line fixes don't need it.

## Things the code won't tell you

- The Firestore database is live and shared by every version of the app. A rules deploy hits real users immediately.
- Email/password users are not email-verified. Rules that require `email_verified` lock them out.
- The old AI Studio app keeps users' data in a file that is erased when that app is redeployed. Some users have not moved over yet.
- `main` also receives commits from Google AI Studio. Fetch and compare before assuming this branch is current.
- History from before 2026-12-20 contains user data. Branch from `origin/*`, and keep older local history off GitHub.

## Only the owner approves

Pushing, merging to `main`, deploying the site, and `npm run deploy:rules`.
