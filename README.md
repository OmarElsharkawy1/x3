# X3 Padel (PWA, v0.1)

A web app for running friendly padel tournaments: 8 or 10 teams in two groups, 4 courts, live scores, standings, semi-finals and final, team schedules, and a shareable schedule image.

- **Admins** sign in with Google, create tournaments, edit teams and log scores.
- **Anyone with a tournament link** (`/t/<id>`) watches scores live, read-only, with no account.
- Installable on Android and iPhone (Add to Home Screen). Data lives in Firestore, so it never disappears when a phone clears its storage. Scores entered offline sync when the connection returns.

Stack: React 19 + TypeScript + Vite, Firebase (Auth, Firestore, Hosting), `vite-plugin-pwa`. Runs on Firebase's free Spark plan: no Cloud Functions or Storage.

## 1. Run it locally

```bash
npm install
npm test           # schedule / standings / bracket logic
npm run test:rules # security rules, against the Firestore emulator (needs Java)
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
3. **+ New tournament** → date, start time, 8 or 10 teams, team names.
4. On the tournament page: **Share link** for players, **Schedule image** for WhatsApp, enter games on each match card.

## Project layout

```
src/
  lib/schedule.ts      round-robin rounds, courts, times, knockout slots
  lib/standings.ts     group tables, tie-breaks, bracket and champion
  lib/exportImage.ts   schedule PNG (canvas) + share/download
  lib/logic.test.ts    unit tests for the above
  data/api.ts          all Firestore writes (clubs, admins, invites, tournaments, scores)
  data/hooks.ts        live listeners (session, tournament, lists)
  pages/               Home (sign-in, club setup, list), NewTournament, TournamentPage, Admins
tests/rules/           security rules tests (run the real data/api.ts against the emulator)
firestore.rules        who can read/write what
docs/DATA_MODEL.md     the collections used now, and how they grow into the full SRS model
```

## Rules in one paragraph

Tournaments, teams and matches are readable by anyone (that's what makes share links work). Only admins of the tournament's club can create or change them. A club's admin list and invites are visible only to its admins. Admins are added through email invites; the invited person accepts by signing in with that email.

## Not in this version (planned, see the SRS)

Player accounts and applications, payments, ratings, badges, strikes, notifications. The data model is built so these are added as new collections without migrating anything.
