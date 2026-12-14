# X3 Padel: project handoff

Context for Claude Code, written from the planning and build conversation with Omar (the owner). Read this first.

## What this is

X3 Padel is a PWA for running **friendly weekly padel tournaments** in Cairo. Omar co-organizes one with friends (around 20 players, 4 courts, one night a week). It started as a single-file HTML scoreboard and was rebuilt as a real app so data lives in a database: the HTML version lost data on iPhones when iOS cleared browser storage.

There is a full SRS for the future product (Flutter + Firebase, player accounts, payments, ratings and more). **v0.1 (this repo) deliberately covers only the scoreboard's features.** Everything else is planned, not built.

## v0.1 scope (built)

- **Admins** sign in with Google. The app is **invite-only** (Omar's decision): only emails invited from the Admins page become admins, on first sign-in with that Google account. Anyone else who signs in sees "You're not an organizer yet" and can do nothing. Clubs aren't created from the app: `firestore.rules` refuse it (`allow create: if false`). Omar's club already exists. To allow another club, change that one rule (the line to use is commented next to it).
- **Anyone with a tournament link** (`/t/:id`) sees it **live and read-only**, with no account.
- **Tournament formats:** 8 teams (2 groups × 4) or 10 teams (2 groups × 5, one team per group rests each round).
  - **Group stage:** 4 courts. Group A plays on courts 1–2 and Group B on courts 3–4. Every pair meets once.
  - **Timing:** 20-minute matches starting at 21:00 by default; start time and match length are editable.
  - **Knockouts:** SF1 (1st A v 2nd B) on **court 2**, SF2 (1st B v 2nd A) on **court 3**, Final on **court 2**. The courts are stored on the tournament as `knockoutCourts`.
- **Scoring:** games per match, entered by admins. Win 3, draw 1. Tie-breaks in order: points, game difference, games won, head-to-head, seat order. A knockout that ends level on games needs a **tiebreak winner** picked.
- **Players:** a club-wide list with unique English names, picked per team with suggestions; Players page for admins.
  - Each team is two players, picked from the list as you type (`PlayerPicker`). A name that isn't on the list can be added on the spot; the database refuses a duplicate.
  - Duplicates are judged by the name key: lower-case, only a–z and 0–9 ("Omar El-Sharkawy" = "omar elsharkawy").
  - Match cards show full names on two lines; everywhere else shows the short form "Omar E. & Mohamed H." (full names where two short forms would clash).
  - Old tournaments with typed team names keep showing them.
  - Ratings, Finalize night and the Rankings page are phase 2 (see `docs/superpowers/specs/2026-12-13-players-and-rankings-design.md`), not built yet.
- **Team management:**
  - Edit teams (change players). Changing players keeps scores.
  - Reset teams clears all players and scores.
  - Switching between 8 and 10 teams rebuilds the schedule and clears scores, after confirming. Going to 8 also takes the players off A5 and B5 (it asks first, even with no scores).
  - Clear all scores.
- **Teams tab:** each team's own schedule (court and opponent per round, or "Resting").
- **Schedule image:** a PNG drawn on a canvas, sent through the phone's share sheet (WhatsApp) or downloaded.
- **PWA:** installable, offline Firestore cache (scores entered offline sync later), and an update prompt.
- **Finances (private, a temporary tool until the Payments feature):** only the owner and the admins the owner switches on (**Can see money** on the Admins page) ever see money. It's meant for Sharkawy (owner), Hagar and Anas. The rules enforce it, not just the screens.
  - **Money tab** on each tournament (4th tab): one fixed fee per player (EGP), a Paid tick per player (typed old teams get two rows), Courts / Snacks / Other expenses, profit (or loss) and where it goes. Ticks use arrayUnion/arrayRemove so two people ticking at once both count.
  - **Where profit goes:** a split of whole percentages adding up to 100, between the money people and the **Tournament fund**. A night takes its weekday's rule (set on the Finances page; today Saturday = Hagar 90%, Omar 10%, every other night = the fund) the first time its money is entered, and keeps it; "Change for this night" overrides one night. Rounding is down to whole pounds, leftover to the first row. A loss is taken by the fund's share; people get 0.
  - **Finances page** (`/finances`, button on Home): totals, fund balance, each person's total, every night (links to its Money tab; a deleted tournament keeps its money and says so), who still owes, and the weekday rules.
- **Account menu:** tapping the avatar opens a dropdown (it never signs out by itself). It shows name, club and role, and email; an **Appearance** choice of System / Light / Dark, saved per device; the version (build time) with **Check for updates** / **Update now**; and **Sign out**. No profile-picture changes: uploads would need Storage, which needs the Blaze plan.

## Stack

React 19 + TypeScript + Vite 6, `vite-plugin-pwa`, Firebase JS SDK v11 (Auth with Google, Firestore with a persistent local cache), Firebase Hosting. Must stay on the **free Spark plan**: no Cloud Functions, no Storage. Omar chose React over Flutter for the PWA because the first load on iPhone is much lighter. Omar is a Flutter developer, and the native store apps later may be Flutter.

## Commands

```bash
npm install
npm test            # vitest: schedule/standings/bracket logic, names, team labels (src/lib/*.test.ts)
npm run test:rules  # firestore.rules against the Firestore emulator (needs Java; offline demo project)
npm run dev         # needs .env.local (see .env.example)
npm run build       # tsc -b && vite build
npm run deploy      # build + firebase deploy (hosting + firestore rules/indexes)
npm run emulators   # auth + firestore emulators (set VITE_USE_EMULATORS=true)
```

## File map

```
src/lib/types.ts         Tournament, Team, Match, StandingRow, Player
src/lib/names.ts         tidyName(), nameKey(), checkName(), shortName(), pickerOptions() (suggestions, did you mean, add)
src/lib/teamPlayers.ts   seat state for the pickers (fromTeams, toPlayerIds, takenBy) and teamLabels() (full/short team names)
src/lib/schedule.ts      ROUNDS (round-robin tables), buildMatches(), slotTime(), endTime(), restingSlot()
src/lib/standings.ts     standings(), groupDone(), koWinner(), bracket()
src/lib/exportImage.ts   renderScheduleImage() canvas PNG + shareOrDownload()
src/lib/theme.ts         System/Light/Dark choice (localStorage x3.theme); index.html's inline script applies it before paint
src/lib/buildInfo.ts     formatBuildTime() for the version line (__BUILD_TIME__ is set by vite.config.ts)
src/lib/money.ts         Finances: weekdayOf, splitFor (weekday rule), splitError, payers, totals, shares (rounding, losses), summarize, defaultFee
src/data/api.ts          ALL Firestore writes (auth, clubs, admins, invites, players, tournaments, teams, matches, money)
src/data/hooks.ts        live listeners: useSession, useTournament, useClubTournaments, useClubAdmins, useClubPlayers, useTeamPlayers, useOnline,
                         money: useMoneyAccess/useCanSeeMoney, useMoneyAccessIds, useMoneyPeople, useMoneyNights, useMoneyRules, useTeamsOnce
src/pages/               Home (sign-in, list), NewTournament, TournamentPage (tabs), MoneyTab, Finances, Players, Admins
src/components/          PlayerPicker (one player box), TeamPlayersFields (two pickers per seat), SplitEditor (profit split), AccountMenu (the avatar), InstallHint
src/devAuth.ts           emulator-only sign-in helper, window.x3DevSignIn(email, name); never loaded in production
firestore.rules          security rules
firestore.indexes.json   tournaments: clubId ASC + date DESC; teams.playerIds array-contains (collection group, for deletePlayer)
docs/DATA_MODEL.md       current schema + how it grows
tests/rules/             rules tests: run the real src/data/api.ts against the emulator as different people
```

## Data model (v0.1)

```
users/{uid}                         self only: displayName, email, photoUrl, clubId
clubs/{clubId}                      name, ownerUid
clubs/{clubId}/admins/{uid}         role owner|admin, email, displayName
clubs/{clubId}/playerNames/{nameKey}   name lock: playerId (one per name key; makes names unique)
clubs/{clubId}/moneyAccess/{uid}    the owner's "Can see money" switch: displayName, email, grantedAt
clubs/{clubId}/money/{tid}          private: tournamentName, date (snapshots), fee, paid[] (playerId or "A1#1"), courts, snacks, other, split[{to,name,pct}]
clubs/{clubId}/moneySettings/rules  private: rules {"0".. "6": split} by weekday (Sunday = 0); no rule = all to the fund
players/{playerId}                  public read; name, nameKey, clubId, rating 1000, ratedMatches 0, uid null, createdBy, createdAt
invites/{emailLowercase}            clubId, role "admin", invitedBy
tournaments/{tid}                   public read; clubId, name, date, startTime, matchMinutes, courts,
                                    teamsPerGroup 4|5, knockoutCourts{sf1,sf2,final}, status
tournaments/{tid}/teams/{A1..A5,B1..B5}     group, slot, playerIds[0..2], name (old typed name; "" on new teams)
                                    (all 10 seats always exist; slot 5 unused in 8-team)
tournaments/{tid}/matches/{id}      id "A-r{round}-{k}" | "SF1" | "SF2" | "F"; stage, group, round, slot, court,
                                    team1, team2, placeholder1/2, score1, score2, tiebreakWinner
```

- **Standings and the bracket are computed on the client**, never stored. Keep it that way in v0.1.
- Knockout `team1` and `team2` are written when an admin saves a knockout score; until then they're derived from the standings.
- **Rules summary:** tournaments, teams and matches are public to read. Writes are allowed only for admins of the tournament's club (checked by whether `clubs/{clubId}/admins/{uid}` exists). Subcollection rules check `get()` OR `getAfter()` on the parent, so batched create and delete both work. Club admins and invites are visible only to that club's admins (anyone may read their *own* admin record, so a removed admin's sign-in doesn't hit a permission error). Only the inviting club can re-send an invite. Nobody can create a club (invite-only). The owner can remove admins; anyone can leave. **Players** are public to read; only the club's admins add, rename or delete them. Adding or renaming must write the `playerNames/{nameKey}` lock in the same batch, and the rules refuse a lock that already exists, so the database itself refuses a duplicate name. The rules also check the name's format and that `nameKey` matches the name. A player with rated matches can't be deleted. **Money** (`money`, `moneySettings`) is read and written only by the owner or an admin with a `moneyAccess` record; only the owner creates that record, and only for an existing admin. Removing an admin deletes it in the same batch, and a leftover record without an admin record gives nothing.

## Status and known gaps

- **Firebase is set up and live:** project `x3padel-app` on the free Spark plan, at https://x3padel-app.web.app. Firestore is the Standard edition `(default)` database in `europe-west1`, with delete protection on. Google is the only sign-in provider. `VITE_FIREBASE_AUTH_DOMAIN` is `x3padel-app.web.app`, and `https://x3padel-app.web.app/__/auth/handler` is registered on the Google OAuth web client. Omar's club is **SH-Court**.
- **The live web config is committed in `.env.production`.** It's public by design. Vite gives it priority over `.env.local` when building, so `npm run deploy` from any machine targets `x3padel-app`. `npm run dev` doesn't read it: use `.env.local` (emulators, or a copy of the values). Regenerate it with `firebase apps:sdkconfig WEB` on `x3padel-app`.
- **Traps hit during setup:** a project created with the CLI has no Authentication until someone clicks **Get started** in the console. Without it, sign-in fails with `auth/configuration-not-found`. The Google OAuth web client only exists after the Google provider is enabled, so add the redirect URI after that.
- **Rules are tested against the emulator** (`npm run test:rules`, 55 tests): every write path in `api.ts`, including the biggest batches (10-team reset, 57 writes), plus outsiders, guests and other clubs being refused. That run found and fixed two bugs: a removed admin couldn't sign in again, and re-sending an invite failed. Add a test here whenever a rule or a write path changes.
- **Verified on real Firebase:** desktop Google sign-in and club creation, and the deployed rules (guests can read tournaments; club data and writes are refused). **Not yet verified:** sign-in from the installed iPhone app (redirect flow).
- **iPhone sign-in:** `signInWithRedirect` is used in standalone PWA mode and popups otherwise. After the first deploy, set `VITE_FIREBASE_AUTH_DOMAIN=<project-id>.web.app` and add `https://<project-id>.web.app/__/auth/handler` to the Google OAuth client's authorized redirect URIs, then redeploy.
- **Placeholder icons:** `public/icons/*` were generated in brand colors and need a real logo later.
- **Google Fonts:** Montserrat and Inter are loaded from Google Fonts with system fallbacks.

## Brand and UI conventions

- **Colors:** navy `#0B1426`, gold `#D4AF5A`, off-white `#F5F5F2`. Group A is blue and Group B is purple. Dark mode follows the system setting unless the admin picks Light or Dark in the account menu. Dark colors are keyed off `:root[data-theme="dark"]`, never the media query.
- **Fonts:** Montserrat for display text, Inter for body text.
- **Mobile first:** tap targets at least 44px, safe-area padding, and no horizontal page scroll (wide tables scroll inside their own box).
- **Copy:** plain and specific, with buttons that say what they do. Confirmations are shown inside the page; never use `confirm()`.
- **Time zone:** Africa/Cairo. Times show as 12-hour ("9:40 PM").

## Future roadmap (from the SRS, NOT in v0.1)

Planned with Omar; the v0.1 schema was designed so these become **new collections or fields with no migration**:

- **Player accounts:** phone OTP (WhatsApp) and profiles. Admins can pre-create players before they register, so the **player ID is separate from the auth uid**: `players/{playerId}` with `uid | null`.
- **One global rating that follows the player** (Omar's decision): Elo for doubles. Team rating is the average of the two players; new players get a higher K. Ratings apply when an admin finalizes the night, and a "recalculate" option replays matches in order. Rating changes are logged per player and match (`players/{id}/ratingEvents/{matchId}`, an idempotent ID). Rating settings are global, not per club.
- **Strikes and suspensions stay within one club** (Omar's decision): `clubs/{cid}/members/{playerId}` holds role, activeStrikes, suspendedUntil and a copy of the rating for club leaderboards, plus a `strikes` subcollection. Three active warnings means a ban; admins can revoke warnings and lift bans.
- **Fixed seasons set by each club** (Omar's decision): `clubs/{cid}/seasons/{sid}` with name, startsAt, endsAt, status and minMatches (default 5). The season ranking is rating gained since `seasonStartRating`. Closing a season snapshots `results/{playerId}` and the champion, then resets everyone's start rating. Global ratings never reset.
- **Applications:**
  - Players apply to a tournament alone or as a pair, with partner invite expiry and a waitlist.
  - Status flow: applied → awaiting_payment → payment_sent → confirmed, or waitlisted / rejected / cancelled.
  - Stored in `tournaments/{tid}/applications`.
- **Payments** (will replace today's Finances tool):
  - The organizer's InstaPay link is shown to players. The player submits the reference number and an admin confirms by hand; InstaPay has no API.
  - Tracks amount due and received, and whether one payment covers a partner.
  - Stored in `tournaments/{tid}/payments`.
- **Auto matchmaking:** pair the strongest player with the weakest to balance teams, deal teams into groups by team rating in a zig-zag order, and avoid repeating recent partners.
- **Badges and feedback:** good spirit, team player, bad attitude, late. Full records are admin-only (giver hidden); counts are public on the player.
- **Inbox, announcements and audit log.**
- **Phone numbers and push tokens** live in `users/{uid}/private/contact`, because Firestore rules are per document, not per field.
- **Cost:** Cloud Functions and Storage need the Blaze plan. Keep v0.1 on Spark.

Omar prefers to be asked before big structural changes. Explain trade-offs briefly, then build.
