# X3 Padel (PWA, v0.1)

A web app for running friendly padel tournaments: 8 or 10 teams in two groups, or a 12-team cup, on 4 courts. Live scores, standings, knockouts, team schedules, player rankings per club, and images to share on WhatsApp.

- **Admins** sign in with Google, fill the night's list (or paste it from WhatsApp), make balanced teams, and log scores.
- **Anyone with a tournament link** (`/t/<id>`) watches scores live, read-only, with no account, and can pick their name to see their own matches.
- **Players** can sign in too: they say who they are once, an organizer approves it, and then they ask to join a night from its link. An organizer confirms everyone.
- **Rankings** (`/rankings`) are public: one per club, updated when an admin finalizes a night. The ⓘ on a club's ranking explains how the ratings are worked out (`/rankings/how`).
- Installable on Android and iPhone (Add to Home Screen). Data lives in Firestore, so it never disappears when a phone clears its storage. Scores entered offline sync when the connection returns.

Stack: React 19 + TypeScript + Vite, Firebase (Auth, Firestore, Hosting), `vite-plugin-pwa`. Runs on Firebase's free Spark plan: no Cloud Functions or Storage.

## 1. Run it locally

```bash
npm install
npm test           # the logic (schedule, standings, ratings, money, …)
npm run test:rules # security rules, against the Firestore emulator (needs Java)
npm run test:e2e   # the app in a phone-sized browser, against the emulators (needs Java, and `npx playwright install chromium` once)
cp .env.example .env.local   # for npm run dev: set VITE_USE_EMULATORS=true, or fill in step 2's values
npm run dev
```

## 2. Create the Firebase project (one time, ~10 minutes)

1. Go to <https://console.firebase.google.com> → **Add project** → name it `x3-padel`. Google Analytics: off is fine.
2. **Build → Authentication → Get started → Sign-in method → Google → Enable**. Pick a support email. Save.
3. **Build → Firestore Database → Create database** → choose a location close to Egypt (e.g. `europe-west1` or `me-central1`) → **Start in production mode**.
4. **Project settings (gear) → General → Your apps → Web (`</>`)** → register app `X3 Padel` (tick **Firebase Hosting** too). Copy the config values into `.env.production`. It's committed, and builds use it ahead of `.env.local`. The values are public by design: they ship inside the app. To run `npm run dev` against the real project, copy them into `.env.local` too.

   ```
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=x3-padel.firebaseapp.com   # switch to x3-padel.web.app after the first deploy (step 3)
   VITE_FIREBASE_PROJECT_ID=x3-padel
   VITE_FIREBASE_APP_ID=...
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_STORAGE_BUCKET=...
   ```

5. Put your project ID in `.firebaserc` (replace `demo-x3-padel`).
6. Log in and deploy the security rules and index:

   ```bash
   npx firebase login
   npx firebase deploy --only firestore
   ```

7. For local testing, **Authentication → Settings → Authorized domains** already includes `localhost`.

## 3. Deploy

```bash
npm run deploy     # builds, then deploys hosting + Firestore rules/indexes
```

Your app is live at `https://<project-id>.web.app`.

**Then make Google sign-in work in the installed iPhone app** (iPhone Safari blocks the cross-site storage sign-in needs when the sign-in helper is on another domain):

1. In `.env.production`, change `VITE_FIREBASE_AUTH_DOMAIN` to `<project-id>.web.app`.
2. Google Cloud console → APIs & Services → Credentials → OAuth 2.0 Client IDs → **Web client (auto created by Google Service)** → Authorized redirect URIs → add `https://<project-id>.web.app/__/auth/handler` → Save.
3. `npm run deploy` again.

## 4. First use

1. The app is invite-only, so clubs can't be created from it. On a brand-new project, sign in once, then make the first club by hand in the Firebase console (**Firestore → Start collection**). Your uid is under **Authentication → Users**.
   - `clubs/<any-id>`: `name` (your club's name), `ownerUid` (your uid)
   - `clubs/<that-id>/admins/<your uid>`: `role` = `owner`, `email`, `displayName`
   - `users/<your uid>`: add `clubId` = `<that-id>`

   Sign in again and you're the owner.
2. **Admins** (top bar) → invite your co-organizers by their Google email. They become admins the first time they sign in.
3. **+ New tournament** → date, start time, 8, 10 or 12 teams.
4. On its **Teams** tab, add the night's players (or **Paste a list** from WhatsApp), then **Make balanced teams** or pick them yourself.
5. **Share link** for players, **Schedule image** to look at, share to WhatsApp or download (once every team has two players), and enter games on each match card. After the final: **Results image**, then **Finalize night** to update the rankings.
6. Now and then, **Admins → Download a backup**: the free plan makes none.

## Project layout

```
src/lib/               the logic, each file with its tests (schedule, standings, cup, rating, money, night, makeTeams, …)
src/data/              api.ts (every Firestore write), hooks.ts (live listeners), backup.ts
src/pages/             one file per screen
src/components/        shared parts; tournament/ is used by both tournament formats
tests/rules/           security rules tests (run the real data/api.ts against the emulator)
tests/e2e/             browser tests
.github/workflows/     runs all of them on every pull request; publishing stays by hand
firestore.rules        who can read/write what
docs/DATA_MODEL.md     the collections, and how they grow into the full SRS model
```

`CLAUDE.md` has the full picture: every feature, the decisions behind it, and the file map.

## Rules in one paragraph

Tournaments, teams and matches are readable by anyone (that's what makes share links work). Only admins of the tournament's club can create or change them. A club's admin list and invites are visible only to its admins. Admins are added through email invites; the invited person accepts by signing in with that email. Anyone else who signs in is a player: that never lets them change a tournament. Organizers see a player's email and whether they're male or female; the public doesn't.

## Not in this version (planned, see the SRS)

Joining as a pair, notifications, online payments, seasons, badges, strikes, notifications. The data model is built so these are added as new collections without migrating anything.
