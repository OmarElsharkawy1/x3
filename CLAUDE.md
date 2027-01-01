# X3 Padel: project handoff

Context for Claude Code, written from the planning and build conversation with Omar (the owner). Read this first.

## What this is

X3 Padel is a PWA for running **friendly weekly padel tournaments** in Cairo. Omar co-organizes one with friends (around 20 players, 4 courts, one night a week). It started as a single-file HTML scoreboard and was rebuilt as a real app so data lives in a database: the HTML version lost data on iPhones when iOS cleared browser storage.

There is a full SRS for the future product (Flutter + Firebase, player accounts, payments, ratings and more). **v0.1 (this repo) covers the scoreboard, one shared player list with ratings and rankings, player accounts that ask to join a night, and a private finances tool.** Everything else is planned, not built.

## v0.1 scope (built)

- **Admins** sign in with Google. The app is **invite-only** (Omar's decision): only emails invited from the Admins page become admins, on first sign-in with that Google account. Anyone else who signs in is a **player** (below), which never makes them an organizer. Clubs aren't created from the app: `firestore.rules` refuse it (`allow create: if false`). New clubs are created by hand (SH-Padel was, on 2026-12-14). To allow creating clubs in the app, change that one rule (the line to use is commented next to it).
- **Player accounts and joining a night** (spec `docs/superpowers/specs/2026-12-24-player-accounts-design.md`, plan `docs/superpowers/plans/2026-12-24-player-accounts.md`):
  - **Signing up:** with Google, from a night's link or from the sign-in screen (below). They pick their name from the player list (so their matches and ranking come with them) or say they're new, then male or female, and the side they play: right, left or both sides. A name that has an account can't be picked. Until it's approved they can change it or take it back.
  - **An organizer (any club's) approves each account once** (`AccountRequest`: on the Players page, and in the night they came from): **Approve**, **Change** (it's someone else, or the new name is spelled wrong), **Don't approve**. A new name that's already a player, or close to one, says so. From a night's link there's also **Approve and add to this night**. Organizers can **Disconnect account** later; the player and their ranking stay.
  - **Registration** (`Registration`, top of the Teams tab) is closed until an organizer opens it. It counts as open only while the night isn't past, finalized or being scored (`isOpen`). Players tap **Join** (`JoinCard`, above every tab); **an organizer confirms everyone, every night** (Omar: "Confirm them each night for now"), longest waiting first. Confirmed = on the night's list, not paid. When the list is full the requests are the waiting list, and nobody moves up by themselves.
  - Declined: they can't ask again for that night; the organizer can still confirm them. A player gives up their place themselves until they're on a team or marked paid; organizers see who did, and "is still on A1" if both happened at once.
  - **A side is public; male or female is only for organizers and the player** (its own document, `playerPrivate`). Organizers set both for anyone on the Players page (**Edit details**, with the name and nickname).
  - **Player's page** (`PlayerHome`): Home for anyone signed in who doesn't run a club, and `/me` ("Your player profile" in the account menu) for organizers, who can play too: the nights they can join or are on, their matches, and their side. On an approved player's phone "Your matches" is theirs with nothing to pick.
  - The app can't send notifications: an organizer's **Home** says "2 new accounts to approve" and "3 players asked to join Friday Padel" (`Waiting`).
  - **Ask the database for organizer-only lists only when `session.confirmed`** (the server said so since the app opened): a phone may still remember a club you were removed from, and refused queries restarted quickly crash the Firestore library.
  - Not built, by choice: SMS or WhatsApp codes, joining as a pair, using male/female in the teams.
- **Sign-in screen** (`pages/SignIn.tsx`): Home for anyone signed out, and `/signin?from=/t/abc` from **Sign in** in the top bar of every other screen (and "Organizer? Sign in to edit." under a night). It brings you back to the screen you came from; the address holds that screen because the installed iPhone app leaves for Google and returns as a fresh page. Someone who doesn't run a club goes back to a night, else Home, where the sign-up form is. **Share the app** (`ShareApp`: the app's own address, by the share sheet or copied) is there and in the account menu, right above Sign out.
- **Several clubs per account:** `users/{uid}.clubIds` lists every club you're an admin in, and `clubId` is the current one. The account menu's **Club** section switches club (Home, Players, Admins and Finances follow it). An invite to another club is accepted on next sign-in even if you're already in a club. A tournament link is editable by its club's admins whichever club is current.
- **Anyone with a tournament link** (`/t/:id`) sees it **live and read-only**, with no account.
- **Tournament formats:** 8 teams (2 groups × 4) or 10 teams (2 groups × 5, one team per group rests each round), or the **12-team cup** (below).
  - **Group stage:** 4 courts. Group A plays on courts 1–2 and Group B on courts 3–4. Every pair meets once.
  - **Timing:** 20-minute matches starting at 21:00 by default; start time and match length are editable.
  - **Knockouts:** SF1 (1st A v 2nd B) on **court 2**, SF2 (1st B v 2nd A) on **court 3**, Final on **court 2**. The courts are stored on the tournament as `knockoutCourts`.
- **12-team cup** (`format: "cup12"`, `src/lib/cup.ts`, `CupPage`): groups A–D of 3, each on its own court (A on court 1 … D on 4), 3 group rounds of 35-minute matches by default, **first to 6 games** (a score saves only as 6 v 0–5: "One team needs 6 games (6–0 to 6–5)."), no draws. The 3rd of each group goes out. Quarter-finals QF1 A1 v B2 (court 1), QF2 C1 v D2 (2), QF3 B1 v A2 (3), QF4 D1 v C2 (4); semis QF1/QF2 winners on court 2 and QF3/QF4 on court 3; final on court 2. Its size can't be switched. It has its own page built from the shared parts in `src/components/tournament/`, so a fix to the match card, tables or editor applies to both formats.
- **Scoring:** games per match, entered by admins. Win 3, draw 1. Tie-breaks in order: points, game difference, games won, head-to-head, seat order. A knockout that ends level on games needs a **tiebreak winner** picked.
- **Players:** **one list shared by every club** (Omar's decision: one source of truth; each club ranks them on its own nights), with names unique across all clubs, picked per team with suggestions; Players page for admins (**Add player** at the top opens the form). Any club's admins add or rename; only the club that added a player can delete them.
  - Each team is two players, picked as you type (`PlayerPicker`) from the **night's player list** (below); someone on the shared list but not on tonight's list shows under "Add to tonight's list" and goes on it when picked. A name that isn't on the shared list can be added on the spot; the database refuses a duplicate. Old typed-name nights search the whole shared list.
  - Duplicates are judged by the name key: lower-case, only a–z and 0–9 ("Omar El-Sharkawy" = "omar elsharkawy").
  - Match cards show full names on two lines; everywhere else shows the short form "Omar E. & Mohamed H." (full names where two short forms would clash).
  - **Nicknames** (spec `docs/superpowers/specs/2026-12-18-nicknames-design.md`; Omar: "Ahmed Awad / Ahmed Ameer" both read "Ahmed A."): a player can have one optional nickname, shown **instead of** the short form wherever it shows (schedule image, group tables, team schedules, Champions): "Awad & Omar E." (Omar chose the nickname alone over "Ahmed (Awad)"). Match cards, rankings, history and the night's list keep full names. Set on the Players page: the pencil's **Edit details** opens one form, saved in one write; any club's admin can, like a rename; an empty box removes it. English letters and digits, at least one letter, up to 15. The app refuses one that reads as another player's nickname, short form ("Ahmed A.") or name (`checkNickname`, against the shared list; no database lock). The night's clash fallback is keyed on what would show.
  - Old tournaments with typed team names keep showing them.
  - **Search** (`PlayerSearch`, the first thing under the header on the Players page and on a club's ranking): by any part of the name, or the nickname. On the ranking everyone keeps their real place (12th stays 12th), and it says when nobody by that name is ranked there. While searching, the Players page hides the accounts waiting, so the results come first. A name typed in Arabic says names are in English letters.
- **Ratings and rankings** (`src/lib/rating.ts`; spec `docs/superpowers/specs/2026-12-13-players-and-rankings-design.md`, plan `docs/superpowers/plans/2026-12-16-ratings-phase-2.md`; per club: spec `docs/superpowers/specs/2026-12-17-club-rankings-design.md`, plan `docs/superpowers/plans/2026-12-17-club-rankings.md`): **one rating per club** (Omar: "I only want a ranking list for each club"), **score-share Elo** for doubles. There is no overall rating.
  - Each club starts everyone at 1000 and counts only its own nights: a night moves the numbers of its tournament's club, wherever the players were added. Team rating = average of its two players. Expected share `E = 1 / (1 + 10^((R2 − R1) / 400))`; actual share = games won / games played; change = K × (share − expected), rounded to 0.1. K is 48 for a player's first 10 rated matches at that club, then 32. So 6–5 and 6–0 move ratings differently (Omar's decision: the fair margin).
  - A knockout level on games counts its tiebreak as one extra game for the winner. 0–0, no score, or a level knockout with no tiebreak doesn't count. Matches are rated in order (slot, then court); nights in order of date, start time, then id.
  - **Finalize night** (admins, bottom of the Matches tab) rates the night's scored matches. It refuses while a scored match has a team missing a player, and says how many matches have no score. **Undo finalize** takes the night out again.
  - A finalized night is **locked**: no Reset teams, Clear all scores, 8 ↔ 10 or Delete (the rules refuse deleting it). Fixing a score or tiebreak, changing players, the date or the start time still works and marks the night stale: admins see "Scores changed after finalizing." with **Recalculate rankings**.
  - Every change goes through one `recalculate()` (`api.ts`): it replays every finalized night from the earliest changed date, reading from the server, and writes in an order that a re-run after an interruption finishes. It runs in the admin's browser (Spark plan, no Functions), so finalizing needs a connection.
  - **Rankings** (public): `/rankings` picks a club (names from `clubNames`; the sign-in and "not an organizer" screens link here). `/rankings/c/:clubId` is a club's ranking: its name above "Rankings", a chip for each other club, Share link (this club's link); players with a rated match there, highest first, ties by name, equal ratings share a place, NEW under 5 matches there. Home (signed in) opens your current club's; a tournament's "Player rankings" opens its club's. Tapping a player opens their history at that club (`/rankings/c/:clubId/p/:id`): its matches newest first, 20 at a time, with partner, opponents, score ("TB" on a tiebreak) and points. Old links `/rankings/p/:id` open the club where they have the most matches. The **ⓘ** next to Share link opens **How the rankings work** (`/rankings/how`, `HowRankings`, public): the equations, an example, what each score is worth and the rules. Its numbers are worked out by `rating.ts`, so they change with the constants; if a rule itself changes, change its words there too. The Players page shows the current club's numbers, or "Not rated here yet".
  - The cup (SH-Padel's Grand Padel Tournament, 15 Dec) was the only finalized night when ratings went per club, so its numbers became SH-Padel's ranking unchanged (Omar: "Keep the cup as SH-Padel's ranking"); X3's ranking fills once one of its nights is finalized.
  - Any club's admin can finalize a night with another club's players, so a player's club numbers, events and `ratings/state` are writable by any admin.
- **The night's player list** (spec `docs/superpowers/specs/2026-12-17-night-players-list-design.md`, plan `docs/superpowers/plans/2026-12-17-night-players-list.md`): each tournament has its own list of the night's players, filled before the teams (Omar: "We make teams after we know who is confirmed"). It sits at the top of the Teams tab (`NightPlayers`), by name, with each player's team or "No team yet".
  - **Paid is public** (Omar: seeing others' ticks encourages people to pay): everyone with the link sees ✓ Paid / Not paid; any admin of the night's club ticks it (also in SH-Padel). A tick is one write with no read, so it queues offline. No money amount is shown outside the Money tab.
  - Admins add from the shared list or a new name ("Add a player"), and remove with an in-page confirmation ("Ali Hassan is on A1. Take them off the list and the team?"); removing takes them off the team too and keeps the scores. Header: "Players · N · M paid", and for admins "20 needed for 10 teams".
  - A player on a team is on the list: Save teams adds anyone picked who isn't (unpaid), in batches of 8 when there are many (a list record's rule reads its player; a batch may read 20 documents). Team boxes mark unpaid players "not paid".
  - **New tournament** no longer asks for teams: it creates the night and opens its Teams tab.
  - **Before the teams are made** Matches and Standings say "Teams aren't made yet", with how many are on the list and whether you are (`NoTeams`), instead of "Team 1" against "Team 2"; admins still get the score boxes under it.
  - Reset teams and 8 ↔ 10 keep the list; deleting a tournament keeps its list (frozen, for the money records). Typed-name nights have no list; giving one players makes it a list night.
- **Team management:**
  - Edit teams (change players). Changing players keeps scores.
  - **Teams being edited are kept until they're saved** (`teamDraft.ts`: on this phone, for this browser session): another tab, WhatsApp or a reload doesn't lose them. **Save teams** and Cancel stay at the bottom of the screen, the other tabs say "The teams aren't saved yet.", Cancel asks only when something changed, and it warns if another organizer changed the teams meanwhile. With no signal Save doesn't wait: "Saved on this phone. It's sent when you're back online."; if it's refused later the boxes come back.
  - Reset teams clears all players and scores (the night's list and its Paid ticks stay).
  - Switching between 8 and 10 teams rebuilds the schedule and clears scores, after confirming. Going to 8 also takes the players off A5 and B5 (it asks first, even with no scores).
  - Clear all scores.
- **Match night** (`src/lib/night.ts`): the Matches tab marks the round being played **On now** and shows the champions at the top once the final is decided. One score in the wrong round, or a match played early, doesn't move "On now"; a forgotten score doesn't hold it back (`currentSlot`). Finished rounds fold into one row ("4 rounds finished") when the tab opens or the phone comes back after 2 minutes away; after the first touch nothing folds (`Rounds` in `RoundSection.tsx`). A knockout that's level stays open, with "Pick the winner" instead of the ✓, until its tiebreak is picked. Once the final is decided the group rounds fold. Typing in a box that has a score replaces it (`typedScore`: a 5 over a 4 is 5, not 45), and more than 15 games is asked about before it's saved ("34 games? That isn't saved yet." / Keep 34; not in the cup, which has its own rule). A score still waiting on the phone after 3 seconds says **Not sent yet** on its card (`unsent` from `useTournament`), whatever the phone thinks of its signal. **Your matches** (`MyMatches`): a player picks their name once per phone (`x3.me`, for every night) and sees their next match, court and opponent, as **On now** or "Next, after Round 3" (`whenNext`: from the scores, not the clock; the planned time goes once it has passed); their team is marked everywhere, and "You" shows on the ranking. Once the night is finalized the card shows their rating, what the night did to it (`useNightChange`), and opens their page in the ranking. No account. A score the database refuses says so and the old one comes back.
- **The list from WhatsApp:** **Paste a list** on the Teams tab reads a copied message (`readList`) and shows everyone it found before anything is added, each with a tick: people playing start ticked; **reserves, "maybe" and cancelled people (struck through, "out", ❌) don't**. Unclear names are asked about, with a search through everyone; a "+1" asks who it is; lines it didn't read as names, and people named twice, are listed. A new player is only added when chosen, never by itself (a misspelling would put someone on the shared list twice). People on tonight's list who aren't playing in the message are named and come off only when ticked. ✅ can mean paid or just "I'm in", so ticking them as paid is asked. **Share list** sends it back with who has paid.
- **Make balanced teams** (`src/lib/makeTeams.ts`): from the night's list and the club's ratings, strongest with weakest, groups dealt in a zig-zag, partners from the last 3 nights kept apart, and a right with a left (two rights or two lefts cost less than repeating a partner; it names the pairs left; both sides, or no side, goes with anyone); "Make different teams" gives another as close. It says who has no rating at the club yet (they count as 1000). Nothing is saved until **Save teams**. Not offered on typed-name nights, finalized nights, once any score is in, or with too many on the list.
- **Results image** (next to Schedule image, once the final is decided): champions, the knockouts and the group tables. The organizer who types the final's last score gets it right there, under the final (`ChampionsNote`).
- **Ranking extras:** ▲/▼ is what the club's last finalized night did (`useLastNight`: read from the server once per phone and ranking, then remembered, to save reads). A player's page has won/drawn/lost, games won, best partner (2+ matches together) and a rating chart, all from the matches loaded.
- **Home** lists Tonight, Coming up and Past nights. A night leaves Tonight (and a player's Coming up) as soon as it's **finalized**, else 3 hours after its planned end, and by 5 AM at the latest (`isOver`; Omar: a finished night was still highlighted at 3 AM). A row shows its year only when it could be mistaken (`yearToShow`). A new night starts with the last one's size and match length.
- **Backup** (Admins page, the owner only): downloads one JSON file with everything the club has. The free plan makes no backups. Restoring is by hand.
- **Teams tab:** each team's own schedule (court and opponent per round, or "Resting"), the round on now marked. The names scroll with the rest (Omar's choice: don't pin them).
- **Schedule image:** offered only once every team has its two players (`teamsFull`; Omar: "remove the option to generate a schedule until the teams are full"), to organizers and players alike; an old typed name counts as a whole team. A PNG drawn on a canvas. Tapping it (or **Results image**) opens it in the app to look at (`ImageViewer`, a `<dialog>`, so Android's Back closes it; Omar: "view the schedule image without sharing it. And to download it"): a tap zooms in to where you tapped, and **Share** (the phone's share sheet, WhatsApp) and **Download** are under it. On the iPhone's Home Screen app there's no Download, because there it does nothing or leaves you on a page with no way back: it says "To save it to Photos, tap Share, then Save Image." **Share results image** under the final still shares in one tap. SH-Padel's nights carry the SH Courts shield next to the X3 Padel mark; other clubs' don't (`VENUES` in `exportImage.ts`, by club id).
- **PWA:** installable (the tip shows from someone's second visit, never the first), offline Firestore cache (scores entered offline sync later), and an update prompt. Offline, organizers read that their scores are kept and sent; players read that what they see may be out of date.
- **Finances (private, a temporary tool until the Payments feature):** only in clubs with `finances: true` (X3; not SH-Padel), and there only the owner and the admins the owner switches on (**Can see money** on the Admins page) ever see money. It's meant for Sharkawy (owner), Hagar and Anas. The rules enforce it, not just the screens.
  - **Money tab** on each tournament (4th tab): one fixed fee per player (EGP), who paid, Courts / Snacks / Other expenses, profit (or loss) and where it goes. A night with a list counts Paid from the list ("Paid 2 of 3 · Collected 600 · Owed 300", "Not paid yet: …", "Tick who paid on the Teams tab."). A night with no list (older nights, typed teams with two rows each) keeps its own Paid ticks here; they use arrayUnion/arrayRemove so two people ticking at once both count.
  - **Where profit goes:** a split of whole percentages adding up to 100, between the money people and the **Tournament fund**. A night takes its weekday's rule (set on the Finances page; today Saturday = Hagar 90%, Omar 10% **from fees minus courts**, every other night = the fund) the first time its money is entered, and keeps it; "Change for this night" overrides one night. Rounding is down to whole pounds, leftover to the first row. A loss is taken by the fund's share; people get 0.
  - **From fees minus courts** (a tick on a person's row, never the fund; spec `docs/superpowers/specs/2026-12-17-cut-from-fees-design.md`): that row gets its percentage of (fees collected − courts), rounded down and always paid (0 if the fees don't cover the courts), so snacks and other don't shrink it (Omar: "Always get the full 10%"). The unticked rows share what's left of the profit by their percentages, **a minus included**: the Money tab then says "Hagar Mohammed covers 80." At least one row stays unticked. Splits without a tick work as before. The live Saturday rule and the 12 Dec night have Omar's row ticked (Omar asked for 12 Dec too).
  - **Finances page** (`/finances`, button on Home): totals, fund balance, each person's total, every night (links to its Money tab; a deleted tournament keeps its money and says so), who still owes, and the weekday rules. Paid comes from each night's list where it has one (`useClubEntries`, one collection-group query), else from the money record.
- **Account menu:** tapping the avatar opens a dropdown (it never signs out by itself). It shows name, club and role, and email; a **Club** section when you're in two or more clubs; an **Appearance** choice of System / Light / Dark, saved per device; the version (build time) with **Check for updates** / **Update now**; **Share the app**; and **Sign out**. No profile-picture changes: uploads would need Storage, which needs the Blaze plan.
- **Navigation** (spec `docs/superpowers/specs/2026-12-18-back-navigation-design.md`; Omar: users had to press Back too many times to leave the app, and the iPhone app has no Back): Back walks up the path from Home, never through every screen visited; from Home, one Back leaves the app.
  - A **‹ Back** button at the top left on every screen but Home (`BackButton`): the previous screen, or, opened straight from a link, the parent in its place (a player → their club's ranking → the rankings picker → Home; How the rankings work → the picker; anything else → Home). It never leaves the app.
  - **Deeper** adds a screen (opening a tournament, a ranking, a player, a night's Money tab; Players or Admins from another screen: from Players opened inside a tournament, Back returns to it, Omar's choice). **Sideways** swaps it (Players ↔ Admins, club chips, the tournament tabs, creating a tournament replaces the form). **Up** (`UpLink`/`up()`: the logo, "← club rankings", Cancel, Go home, after a delete or a club switch) returns to that screen if it's on the path, else swaps; going Home always empties the path. Being sent Home when signed out or without access (`GoHome`) works the same. A second tap while Back is still moving is ignored, so a double tap can't leave the app.
  - A tournament's tabs: scrolled into one, the next opens at its own start under the tab bar (`go` in `Frame.tsx`); from the top nothing moves.
  - It reads React Router's number on each history entry (`history.state.idx`), so nothing may `replaceState(null, …)`: the tabs keep `history.state`. The path per tab (`x3.trail` in sessionStorage) survives a reload.

## Stack

React 19 + TypeScript + Vite 6, `vite-plugin-pwa`, Firebase JS SDK v11 (Auth with Google, Firestore with a persistent local cache), Firebase Hosting. Must stay on the **free Spark plan**: no Cloud Functions, no Storage. Omar chose React over Flutter for the PWA because the first load on iPhone is much lighter. Omar is a Flutter developer, and the native store apps later may be Flutter.

## Commands

```bash
npm install
npm test            # vitest: all the logic in src/lib (*.test.ts next to each file)
npm run test:rules  # firestore.rules against the Firestore emulator (needs Java; offline demo project)
npm run test:e2e    # the real app in a phone-sized browser against the emulators (Playwright; needs Java)
npm run dev         # needs .env.local (see .env.example)
npm run build       # tsc -b && vite build
npm run deploy      # build + firebase deploy (hosting + firestore rules/indexes)
npm run emulators   # auth + firestore emulators (set VITE_USE_EMULATORS=true)
```

## File map

```
src/lib/types.ts         Tournament, Team, Match, StandingRow, Player
src/lib/clubs.ts         clubIdsOf(user) (the clubs listed on a user record)
src/lib/cup.ts           the 12-team cup: CUP_GROUPS, CUP_SEATS, CUP_QF, buildCupMatches(), cupBracket(), cupScoreError(), cupEndTime()
src/lib/names.ts         tidyName(), nameKey(), checkName(), shortName(), nicknameFormatError(), checkNickname(), displayShort() (nickname or short form), pickerOptions() (suggestions, did you mean, add), searchPlayers() (the search boxes)
src/lib/teamPlayers.ts   seat state for the pickers (fromTeams, toPlayerIds, takenBy) and teamLabels() (full/short team names)
src/lib/nightPlayers.ts  the night's list: neededPlayers(), seatOf(), isTypedNight(), hasTeams(), teamsFull(), nightRows()
src/lib/schedule.ts      ROUNDS (round-robin tables), buildMatches(), slotTime(), endTime(), timeRange(), restingSlot(), yearToShow()
src/lib/standings.ts     standings(), groupDone(), koWinner(), bracket()
src/lib/exportImage.ts   renderScheduleImage(), renderResultsImage() canvas PNGs (8/10-team and cup layouts)
src/lib/imageFile.ts     what happens to a drawn picture: canShareFile(), shareFile(), downloadFile(), shareOrDownload()
src/lib/device.ts        isInstalled() (opened from the Home Screen), isIOS()
src/lib/useSaid.ts       a button that says "Link copied" or "Downloaded" for a moment
src/lib/theme.ts         System/Light/Dark choice (localStorage x3.theme); index.html's inline script applies it before paint
src/lib/buildInfo.ts     formatBuildTime() for the version line (__BUILD_TIME__ is set by vite.config.ts)
src/lib/rating.ts        ratings per club: constants (start 1000, K 48/32, NEW under 5), expected(), ratedGames(), ratingChange(), signed() ("+8.0"), nightKey(), eventId(), finalizeCheck(), replay(),
                         clubStanding(), clubRanking(), mainClub()
src/lib/shareLink.ts     shareLink(), shareText(): the share sheet, or copy
src/lib/night.ts         the night as it's played: isFinished(), currentSlot(), liveSlot(), resolveMatches(), myNight(), whenNext(), isOn() (Home's "On now"), isOver() (behind us: off Tonight)
src/lib/pasteList.ts     parseList() (message → names, who's out or a reserve, skipped lines), matchName(), readList() (both, against the player list), listText() (back again)
src/lib/makeTeams.ts     makeTeams() (balanced teams), pairKey()
src/lib/playerStats.ts   playerStats(), ratingLine(), nightChanges()
src/lib/myClubs.ts       the clubs remembered on this device, so the app opens for an organizer with no signal
src/lib/quickSignInCheck.ts   caps Firebase's sign-in check at 3s while the app opens (it waits 30s on a signal that carries nothing)
src/lib/score.ts         typing scores: typedScore() (a key over an old score replaces it), unlikelyScore()
src/lib/teamDraft.ts     teams being edited and not saved, per tournament: getDraft(), putDraft(), useTeamDraft(), isUnsaved(), seatsKey(), dropFromDraft()
src/lib/me.ts, useNow.ts, useTitle.ts, useJustChanged.ts, staleChunk.ts   who you are on this phone; the clock; the page title; a value that just changed; one reload after a release
src/lib/trail.ts         back navigation decisions: parentOf(), recordTrail(), backPlan(), upPlan(); signInFrom() (where to go after signing in)
src/lib/signup.ts        who sees what when joining: isOpen(), placesLeft(), joinStep(), requests(), sideCounts(), sameSide(), nightToday() (the day changes at 5 AM)
src/lib/newPlayer.ts     the stand-in for a new name in a player box, until an organizer approves them
src/lib/money.ts         Finances: weekdayOf, splitFor (weekday rule), splitError, payers, listPayers/paidKeys (Paid from the list), totals, shares (rounding, losses), summarize, defaultFee
src/data/api.ts          ALL Firestore writes (auth, clubs, admins, invites, players, tournaments, teams, matches, money,
                         the night's list: addEntry, addEntriesTo, setEntryPaid, removeEntry, addPlayerToNight,
                         accounts: askForAccount, withdrawAccount, approveAccount, refuseAccount, disconnectAccount, saveDetails,
                         joining: setRegistration, applyToNight, takeBackApplication, declineApplication, leaveNight,
                         ratings: finalizeNight, undoFinalize, recalculate, markStale)
src/data/hooks.ts        live listeners: useSession (memberships, switchClub), membershipFor, useTournament (with its list: entries), useClubTournaments, useClubAdmins, useAllPlayers, useTeamPlayers, useOnline,
                         accounts: session.account, session.confirmed, useOne (one document), useWaitingAccounts, useGenders, useApplications, useComingNights, useMyNights,
                         ratings: useRatingsState, usePlayerEvents (a player's matches at one club), useClubNames,
                         money: useMoneyAccess/useCanSeeMoney, useMoneyAccessIds, useMoneyPeople, useMoneyNights, useMoneyRules, useTeamsOnce, useClubEntries
src/data/backup.ts       readBackup(): everything the owner may read, as path → document
src/pages/               Home (list), SignIn (SignInScreen, and the /signin route), PlayerHome (a player's Home, and /me), NewTournament, TournamentPage (8/10 teams), CupPage (12 teams), MoneyTab, Finances, Players, Admins,
                         Rankings (/rankings picker, /rankings/c/:clubId), HowRankings (/rankings/how), PlayerHistory (/rankings/c/:clubId/p/:playerId; OldPlayerLink for /rankings/p/:playerId)
src/components/tournament/  shared by both tournament pages: Frame (header, tabs, toast), Header, MatchCard, RoundSection (Rounds: folding, On now),
                         GroupTable, TeamSchedule, TeamsEditor + ClearScores, NightPlayers (the night's list), Registration (organizers), JoinCard (players), RatingsBar (Finalize/Undo, StaleBanner, RecalcBanner),
                         shared (labels, group colors)
                         MyMatches, Champions (+ ChampionsNote), PasteList, Knockouts (the list on the Standings tab), NoTeams,
                         TeamShort (a team's short name, broken only between its players: use it for any short team name), useNightImage, ImageViewer (look at an image, then Share or Download)
src/components/          PageHead (the navy band every screen starts with), Icon, Loading,
                         AccountRequest (approve a player), SignUpForm, Choice (one of a few: SideChoice, GenderChoice), SignInButton, NightRow (a night in a list), Waiting, ShareApp,
                         PlayerSearch (the search box over a list), PlayerPicker (one player box), RatingChart (a player's rating, inline SVG), ErrorBoundary, TeamPlayersFields (two pickers per seat), SplitEditor (profit split), AccountMenu (the avatar), InstallHint
src/nav.tsx              back navigation: useTrail() (mounted in App), useNav() {back, up}, UpLink, SideLink (Players ↔ Admins), SignInLink, GoUp/GoHome, BackButton
src/devAuth.ts           emulator-only sign-in helper, window.x3DevSignIn(email, name); never loaded in production
firestore.rules          security rules
firestore.indexes.json   tournaments: clubId ASC + date DESC; teams.playerIds array-contains (collection group, for deletePlayer);
                         ratingEvents.date (collection group, for recalculate); ratingEvents clubId ASC + key DESC (a player's history at one club);
                         entries.clubId (collection group, for Finances)
docs/DATA_MODEL.md       current schema + how it grows
tests/rules/             rules tests: run the real src/data/api.ts against the emulator as different people
tests/e2e/               browser tests (Playwright). fixtures.ts seeds the emulators; each worker has its own database
.github/workflows/checks.yml   runs every test and the build on pull requests and main. It never deploys
```

## Data model (v0.1)

```
users/{uid}                         self only: displayName, email, photoUrl, clubIds[] (every club you're an admin in), clubId (current)
clubs/{clubId}                      name, ownerUid, finances (true = has Money/Finances)
clubs/{clubId}/admins/{uid}         role owner|admin, email, displayName
playerNames/{nameKey}               name lock: playerId (one per name key across all clubs; makes names unique)
clubs/{clubId}/moneyAccess/{uid}    the owner's "Can see money" switch: displayName, email, grantedAt
clubs/{clubId}/money/{tid}          private: tournamentName, date (snapshots), fee, paid[] (playerId or "A1#1"), courts, snacks, other, split[{to,name,pct,fromFeesMinusCourts?}]
clubs/{clubId}/moneySettings/rules  private: rules {"0".. "6": split} by weekday (Sunday = 0); no rule = all to the fund
players/{playerId}                  public read; name, nameKey, nickname (optional, shown instead of the short form), clubId (home club), ratings {clubId: {rating, ratedMatches}} (a club's numbers; missing = none there),
                                    ratedMatches (the total across clubs, only for the delete guard), uid (their account, or null), side (optional, public), editedInClub, createdBy, createdAt
players/{pid}/ratingEvents/{tid}_{matchId}   public read; one per player per rated match: tid, clubId (the night's club), matchId, date, key (replay order), before, after,
                                    delta, nBefore, gamesFor, gamesAgainst, tiebreak "won"|"lost", share, expected, k, teammateId, opponentIds, playerId
accounts/{uid}                      the person + any club's admins: displayName, email, status waiting|approved|refused, playerId or name (new), gender and side (until approved), tid, askedAt, decidedBy/At
playerPrivate/{playerId}            any club's admins + the linked player: gender "m" | "f"
ratings/state                       public read; stale {tid: "YYYY-MM-DD"}: finalized nights changed since they were rated, and the date to replay from
clubNames/{clubId}                  public read; name: the club's name on its public ranking (clubs/{clubId} is admins only). Only the club's owner writes it;
                                    set by hand when a club is created or renamed (now X3 and SH-Padel)
invites/{emailLowercase}            clubId, role "admin", invitedBy
tournaments/{tid}                   public read; clubId, name, date, startTime, matchMinutes, courts,
                                    teamsPerGroup 4|5 (3 for the cup), format "cup12" | missing, knockoutCourts{sf1,sf2,final}, status, registration "open" | missing,
                                    finalizedAt (set = the night counts for the ratings)
tournaments/{tid}/teams/{A1..A5,B1..B5}     group, slot, playerIds[0..2], name (old typed name; "" on new teams); the cup: A1..D3
                                    (all 10 seats always exist; slot 5 unused in 8-team)
tournaments/{tid}/matches/{id}      id "A-r{round}-{k}" | "SF1" | "SF2" | "F" (cup adds "QF1".."QF4", stage quarter); stage, group, round, slot, court,
                                    team1, team2, placeholder1/2, score1, score2, tiebreakWinner
tournaments/{tid}/entries/{playerId}  public read; the night's list: paid (bool), clubId (the tournament's), tid, addedBy, addedAt, updatedBy, updatedAt
tournaments/{tid}/applications/{playerId}  the club's admins + the linked player: uid, clubId, tid, status applied|declined|left, askedAt; confirming adds the entry and deletes it
```

- **Standings and the bracket are computed on the client**, never stored. Keep it that way in v0.1.
- Knockout `team1` and `team2` are written when an admin saves a knockout score; until then they're derived from the standings.
- **Rules summary:** tournaments, teams and matches are public to read. Writes are allowed only for admins of the tournament's club (checked by whether `clubs/{clubId}/admins/{uid}` exists). Subcollection rules check `get()` OR `getAfter()` on the parent, so batched create and delete both work. Club admins and invites are visible only to that club's admins (anyone may read their *own* admin record, so a removed admin's sign-in doesn't hit a permission error). Only the inviting club can re-send an invite. Nobody can create a club (invite-only). The owner can remove admins; anyone can leave. A tournament is created only as an 8/10-team night (no format, 4 or 5 per group) or a cup (`cup12`, 3 per group), and its format never changes. **Players** are public to read; any club's admins add or rename them (`editedInClub` names the renaming club); only admins of the player's home club delete them. Adding or renaming must write the top-level `playerNames/{nameKey}` lock in the same batch, and the rules refuse a lock that already exists, so the database itself refuses a duplicate name. The rules also check the name's format and that `nameKey` matches the name. A player with rated matches can't be deleted. **Ratings:** events and `ratings/state` are public to read; any club's admin (by their own `users/{uid}.clubId`) may write them and a player's `ratings` (the club numbers) and `ratedMatches` (nothing else). There's no overall `rating` any more, so an app that hasn't updated has its Finalize refused as a whole; adding a player from one still works (a leftover `rating: 1000` is accepted on create). A rename changes only `name`, `nameKey`, `editedInClub` and `nickname` (letters and digits with a letter, up to 15, or removed). **Club names** (`clubNames`) are public; only the club's owner writes one, with only `name`. A finalized tournament can't be deleted. **The night's list** (`entries`) is public to read; the tournament's club admins create a record only for an existing player, with only `paid`, `clubId` (the tournament's), `tid`, `addedBy` (themselves) and `addedAt`; a tick changes only `paid`/`updatedBy`/`updatedAt`; a deleted tournament's list can't be changed. **Accounts:** a person writes only their own, with their own Google email, and only as waiting; any club's admin approves, linking the account and the player in one batch; a player who has an account can't be claimed or deleted. A linked player changes only their own `side` and `playerPrivate`, asks for a place only while the night's `registration` is open, and takes themselves off the list only while unpaid, leaving a "left" note (rules can't look through the teams: "not once you're on a team" is the app's check). **Money** (`money`, `moneySettings`) exists only in clubs with `finances: true`, and is read and written only by the owner or an admin with a `moneyAccess` record; only the owner creates that record, and only for an existing admin. Removing an admin deletes it in the same batch, and a leftover record without an admin record gives nothing.

## Status and known gaps

- **Firebase is set up and live:** project `x3padel-app` on the free Spark plan, at https://x3padel-app.web.app. Firestore is the Standard edition `(default)` database in `europe-west1`, with delete protection on. Google is the only sign-in provider. `VITE_FIREBASE_AUTH_DOMAIN` is `x3padel-app.web.app`, and `https://x3padel-app.web.app/__/auth/handler` is registered on the Google OAuth web client. Omar's clubs: **X3** (`Tb3eugiN0bkmk1zGUw2J`, Finances on; called SH-Court until 17 Dec) and **SH-Padel** (`shkgdbs7k3kKYWL8k2Ak`, no Finances), Omar owner of both.
- **The live web config is committed in `.env.production`.** It's public by design. Vite gives it priority over `.env.local` when building, so `npm run deploy` from any machine targets `x3padel-app`. `npm run dev` doesn't read it: use `.env.local` (emulators, or a copy of the values). Regenerate it with `firebase apps:sdkconfig WEB` on `x3padel-app`.
- **Traps hit during setup:** a project created with the CLI has no Authentication until someone clicks **Get started** in the console. Without it, sign-in fails with `auth/configuration-not-found`. The Google OAuth web client only exists after the Google provider is enabled, so add the redirect URI after that.
- **Rules are tested against the emulator** (`npm run test:rules`, 107 tests): every write path in `api.ts`, including the biggest batches (10-team reset, 57 writes), several clubs, the shared name locks (two clubs adding one name at once), creating, resetting and clearing a cup, and the ratings (a cross-club finalize, a night moving only its own club's numbers, an old app's Finalize refused whole, edits marking nights stale, undo re-rating later nights, an interrupted recalculation finishing exactly, a finalized night refusing delete, club names), the night's list (adding twice, ticks, removing someone on a team, a deleted night frozen, a whole cup of 24 saved at once), player accounts and joining (claiming a taken name, approving someone who isn't who they said, changing someone else's details, asking when it's closed), plus outsiders, guests and other clubs being refused. That run found and fixed two bugs: a removed admin couldn't sign in again, and re-sending an invite failed. Add a test here whenever a rule or a write path changes.
- **Verified on real Firebase:** desktop Google sign-in and club creation, and the deployed rules (guests can read tournaments; club data and writes are refused). **Not yet verified:** sign-in from the installed iPhone app (redirect flow).
- **iPhone sign-in:** `signInWithRedirect` is used in standalone PWA mode and popups otherwise. After the first deploy, set `VITE_FIREBASE_AUTH_DOMAIN=<project-id>.web.app` and add `https://<project-id>.web.app/__/auth/handler` to the Google OAuth client's authorized redirect URIs, then redeploy.
- **Placeholder icons:** `public/icons/*` were generated in brand colors and need a real logo later.
- **Fonts** (Montserrat, Inter) ship with the app in `src/assets/fonts`: no request to Google, and they work offline. Not preloaded on purpose (it slowed the first load).
- **Loading:** Firebase and React are separate files that rarely change, and organizer screens, the Money tab and the image code load when opened. `index.html` draws the top bar before any code runs. Keep new organizer-only code out of the main file.
- **Part of a list isn't the list:** a tournament page fetches only its own players, so the phone's first answer to "all players" can be a part. Lists where that would mislead (all players, a player's matches, Finances' paid list) go through `listenWhole()` in `hooks.ts`: it waits for the server (5 seconds at most), unless the phone has had the whole list before. Use it for any new list like that. A night's own names (`useTeamPlayers`) use it too: they show at once when the phone has every one, else the page waits for the rest instead of saying "Unknown player" (which now means deleted, or no signal), and a team changed while you watch keeps its old names until the new ones are here. Tests for it must wait past the 5 seconds: the list once fell back to the phone's part when that timer ran out (`rankings.spec.ts`, `names.spec.ts`).
- **Offline organizer:** "no signal" and "two bars but nothing gets through" are different: test both (`offline.spec.ts`). Nothing on the way in may wait for a Firestore *write* (with no signal it never finishes). `loadMemberships` writes only when something changed.
- **Link previews:** WhatsApp shows the same card for every page (`public/brand/share.png`, tags in `index.html`); a card per tournament would need a server. Search engines are asked not to list the app (`noindex`), because of players' names.

## Brand and UI conventions

- **Colors:** navy `#0B1426`, gold `#D4AF5A`, off-white `#F5F5F2`. Group A is blue and Group B is purple. Dark mode follows the system setting unless the admin picks Light or Dark in the account menu. Dark colors are keyed off `:root[data-theme="dark"]`, never the media query.
- **Fonts:** Montserrat for display text, Inter for body text.
- **One design system, in `src/styles.css`** (redesigned 23 Dec 2026). Take sizes from its scales, never new ones: spacing 4/8/12/16/24/32, type 12/14/16/18/20/24/30, corners 8/12/16, shadows `--sh1` to `--sh3`. Colours are named by their job; each group and status colour has a soft tint and a readable ink on it (`--ga-soft` with `--ga-ink`).
  - **Every screen starts with `PageHead`:** one navy band with the top bar, in both themes. The padel court (`--court`) is drawn only on the sign-in screen: behind titles and buttons it read as scratches (`court()` in `exportImage.ts` draws it on the shared images). It holds the title, one number or button beside it, and the screen's main actions as tiles (`.acts`). Gold is for the one main action, the round being played, "you", and the champions.
  - **`Icon`** has every icon (add new ones there); an icon-only button needs a label. **`Loading`** is the grey shape of what's coming, shown after a moment. An empty list says what to do next (`.empty`).
  - **Something not saved** (`.savebar`) sits at the bottom of the screen for as long as it's true, with the button for it. Tiles say what they do in full ("Schedule image", not "Schedule").
  - **Questions** (`.confirm`): the question on its own line, then the button that does it (solid when it destroys something), then Cancel or Keep. Long explanations fold into `details.how`.
  - **Motion** is 120–220 ms and only answers something: a score that just came in flashes for everyone watching (`useJustChanged`), the champions get their confetti once, for whoever has the page open when the final is decided. With reduced motion on the phone, nothing moves.
- **Readable colours:** text needs 4.5:1 in both themes. Text on a group or status colour uses `--chip-ink`; gold as text on the page uses `--gold-text`. `tests/e2e/a11y.spec.ts` checks every screen and most panels that open on a tap in both themes at 320px, and that nothing is under 44px: add new ones to it.
- **Mobile first:** tap targets at least 44px, safe-area padding, and no horizontal page scroll (wide tables scroll inside their own box).
- **Copy:** plain and specific, with buttons that say what they do. Confirmations are shown inside the page; never use `confirm()`.
- **Time zone:** Africa/Cairo. Times show as 12-hour ("9:40 PM").

## Future roadmap (from the SRS, NOT in v0.1)

Planned with Omar; the v0.1 schema was designed so these become **new collections or fields with no migration**:

- **Player accounts:** built with Google sign-in (above). Phone OTP (WhatsApp) would need the Blaze plan. The **player ID is separate from the auth uid**: `players/{playerId}` with `uid | null`.
- **Ratings:** built, one per club (see Ratings and rankings above). Seasons below build on a club's numbers.
- **Strikes and suspensions stay within one club** (Omar's decision): `clubs/{cid}/members/{playerId}` holds role, activeStrikes, suspendedUntil (the club's rating already lives on the player, in `ratings.{cid}`), plus a `strikes` subcollection. Three active warnings means a ban; admins can revoke warnings and lift bans.
- **Fixed seasons set by each club** (Omar's decision): `clubs/{cid}/seasons/{sid}` with name, startsAt, endsAt, status and minMatches (default 5). The season ranking is rating gained since `seasonStartRating`. Closing a season snapshots `results/{playerId}` and the champion, then resets everyone's start rating. A club's ratings themselves never reset.
- **Applications:** asking alone, and the waiting list, are built (above). Still planned:
  - Applying as a pair, with partner invite expiry.
  - Status flow: applied → awaiting_payment → payment_sent → confirmed, or waitlisted / rejected / cancelled.
  - Stored in `tournaments/{tid}/applications`.
- **Payments** (will replace today's Finances tool):
  - The organizer's InstaPay link is shown to players. The player submits the reference number and an admin confirms by hand; InstaPay has no API.
  - Tracks amount due and received, and whether one payment covers a partner.
  - Stored in `tournaments/{tid}/payments`.
- **Auto matchmaking:** built (Make balanced teams, above).
- **Badges and feedback:** good spirit, team player, bad attitude, late. Full records are admin-only (giver hidden); counts are public on the player.
- **Inbox, announcements and audit log.**
- **Phone numbers and push tokens** live in `users/{uid}/private/contact`, because Firestore rules are per document, not per field.
- **Cost:** Cloud Functions and Storage need the Blaze plan. Keep v0.1 on Spark.

Omar prefers to be asked before big structural changes. Explain trade-offs briefly, then build.
