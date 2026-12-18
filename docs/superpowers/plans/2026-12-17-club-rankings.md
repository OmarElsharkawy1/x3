# Club Rankings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the one overall rating with one rating per club: the replay, the stored records, the rules, the Rankings and history screens, and moving the cup's records to SH-Padel.

**Architecture:** `replay()` keeps its algorithm but keys every player's numbers by club; events gain `clubId`; players keep `ratings.{clubId}` and a total `ratedMatches`. Screens read `useAllPlayers()` (already public) plus a new public `clubNames` collection. Today's records move by a one-off script (exact, because only SH-Padel nights are rated), checked against the new replay.

**Tech Stack:** React 19 + TS, Firebase JS SDK v11, vitest, `@firebase/rules-unit-testing`, Playwright checks against the emulators, vite-node for the one-off check.

**Spec:** `docs/superpowers/specs/2026-12-17-club-rankings-design.md`

## Global Constraints

- Start 1000 at each club; K 48 for a player's first 10 matches **at that club**, then 32; NEW under 5 matches at that club; tiebreak = one extra game; ratings to 0.1.
- Replay order and guarantees unchanged: date, start time, id; slot then court; writes events → players → obsolete → stale marks; a re-run after an interruption finishes the same.
- Copy (exact): picker title "Rankings"; empty "No rated matches at {club} yet. The ranking appears once an organizer finalizes a night."; unknown "This club isn't on the list."; back link "← {club} rankings"; history empty "No rated matches at {club} yet."; Players page "Not rated here yet"; note "Everyone starts at 1000 at each club, and only this club's nights count. Ratings change after an organizer finalizes a night, by each team's share of the games compared with what the ratings expected. NEW means fewer than 5 rated matches here. Tap a name to see their matches."
- Mobile first: tap targets ≥ 44px; no horizontal scroll at 320px. Free Spark plan.

## Review Focus

1. A player rated at both clubs: each club's page and history show only that club's number and matches (t24 seeds one).
2. Undo finalize on a club's night restores that club's numbers and leaves the other club's untouched (rules test "a night moves only its own club's ratings").
3. An app that hasn't updated: its Finalize writes `rating` and is refused as a whole batch, leaving no half-written events; adding a player with `rating: 1000` still works (rules tests).
4. Old shared history links `/rankings/p/:id` land on the right club (unit test for `mainClub`, t24).
5. The history query by club needs its index live before the screen is used (Task 4 waits for READY before publishing the app).

---

### Task 1: Ratings per club in the replay

**Files:** Modify `src/lib/rating.ts`, `src/lib/types.ts` (Player); Test `src/lib/rating.test.ts`

**Interfaces — Produces:**
- `type Standing = { rating: number; ratedMatches: number }`
- `type Ratings = Record<string, Record<string, Standing>>` (playerId → clubId → standing)
- `RatingEvent` gains `clubId: string`; `replay({ from, nights, existing, players: Ratings })` → `{ events: StoredEvent[]; players: Ratings /* only the (player, club) pairs it touched */; obsolete }`
- `clubStanding(p: Pick<Player, "ratings">, clubId: string): Standing | null` (null unless ratedMatches > 0)
- `clubRanking(players: Player[], clubId: string): { p: Player; s: Standing; place: number }[]` (highest first, ties by name, equal ratings share a place)
- `mainClub(p: Pick<Player, "ratings">): string | null` (most matches; a tie goes to the higher rating, then the club id)
- `Player`: `rating` removed; `ratings?: Record<string, Standing>`; `ratedMatches` (total across clubs) stays.

- [ ] **Step 1: Adapt the existing replay tests and write the new ones.** Fixtures: `night(id, date, start, finalized, clubId = "c")`; players input `{}` for fresh players; outputs read `out.players.p1.c`; stored events carry `clubId: "c"`. New tests:
  - `it("rates each club's nights on that club's numbers only")`: c1 night then c2 night with the same four players (4–2): p1 at c1 `{ rating: 1008, ratedMatches: 1 }`; p1's c2 event `{ before: 1000, nBefore: 0, k: 48, clubId: "c2" }`; `out.players.p1` has keys `["c1", "c2"]`.
  - `it("starts a club from its own stored numbers, and K counts that club's matches")`: players `{ p1: { c2: { rating: 1050, ratedMatches: 12 } } }`, a c1 night: p1's event `{ before: 1000, k: 48 }`; `out.players.p1` has only `c1`.
  - `it("restores from the first stored event at the same club")`: existing p1 events at c2 (before 1100, nBefore 6, a c2 night no longer finalized) and at c1 (before 1010, nBefore 3): replaying the c1 night starts p1 at 1010 / nBefore 3, and `out.players.p1.c2` is `{ rating: 1100, ratedMatches: 6 }` with the c2 event obsolete.
  - `describe("club rankings")`: `clubRanking` orders 1040, 1020, 1020, 990 as places 1, 2, 2, 4, ties by name, skips players with no matches at the club; `clubStanding` null for `ratedMatches: 0`; `mainClub` picks the club with more matches, then higher rating, null with none.
- [ ] **Step 2: Run** `npx vitest run src/lib/rating.test.ts` → Expected: FAIL (types/shape, missing helpers).
- [ ] **Step 3: Implement.** In `replay`, key state by `${clubId}|${pid}`; the first-event map is per (player, club) using `e.clubId`; events written with the night's `t.clubId`; split the state back into `Ratings` for the output.
- [ ] **Step 4: Run** `npx vitest run src/lib/rating.test.ts` → PASS; `npx tsc -b --noEmit` may fail only in files Task 2/3 change (record the list).
- [ ] **Step 5: Commit** "Ratings: one rating per club in the replay".

### Task 2: Records, rules and indexes

**Files:** Modify `src/data/api.ts` (`addPlayer` player object, `planRecalculation`), `src/data/hooks.ts` (`usePlayerEvents(playerId, clubId, pageSize)`, new `useClubNames()`), `firestore.rules`, `firestore.indexes.json`; Test `tests/rules/firestore.rules.test.ts`

**Interfaces:**
- Consumes Task 1's `replay`, `Ratings`, `Standing`.
- Produces: `useClubNames(): { id: string; name: string }[] | null` (sorted by name); `usePlayerEvents(playerId: string, clubId: string, pageSize = 20)`; `planRecalculation` reads `players.ratings` and writes `{ "ratings.<club>": Standing, …, ratedMatches: total }` only when something changed.

- [ ] **Step 1: Update and add rules tests.** `seedPlayers` writes no `rating`; `ratings()` returns `Ratings` from `ratings` maps (dropping zero-match entries); the `fresh()` oracle uses the new replay. Existing assertions move to club numbers (`ratings[c2].rating` not 1000, `ratedMatches` 2 total; undo leaves `ratedMatches` 0 and no club with matches). New tests:
  - `it("a night moves only its own club's ratings")`: 20 players in both clubs; finalize a c1 night and a c2 night; `ratings()` equals the oracle per club; every event's `clubId` is its night's club; undo the c1 night: c2 numbers unchanged, c1 gone.
  - `it("an app that hasn't updated can't write an overall rating, but can still add players")`: as Omar, `updateDoc(players/p1, { rating: 2000 })` fails; a batch of an event set + that update fails and leaves no event; `playerBatch(db, clubId, "alihassan", { rating: 1000 })` succeeds; creating with `ratings: {}` fails.
  - `it("club names: anyone reads; only the owner writes a name")`: guest reads `clubNames/{c1}`; Omar (owner) sets `{ name: "X3" }`; an admin who isn't the owner, Eve and a guest fail; `{ name: "" }` and an extra key fail.
  - guests/outsiders: `updateDoc(players/p1, { ratings: { [c1]: { rating: 2000, ratedMatches: 1 } } })` fails for guest and Eve.
- [ ] **Step 2: Run** `npm run test:rules` → Expected: the new/changed tests FAIL.
- [ ] **Step 3: Implement** the rules (player create: `ratedMatches == 0`, no `ratings`, `rating` absent or 1000; rating update: affected keys only `ratings`/`ratedMatches`, `ratings is map`, `ratedMatches is int` ≥ 0; `clubNames/{clubId}`: read true; create/update only by `clubs/{clubId}.ownerUid`, keys only `name`, non-empty string), `addPlayer` without `rating`, `planRecalculation` per club with the total, the two hooks, and the index `ratingEvents` COLLECTION `clubId` ASC + `key` DESC.
- [ ] **Step 4: Run** `npm run test:rules` and `npm test` → Expected: all pass (78 + 3 rules tests).
- [ ] **Step 5: Commit** "Ratings per club: records, rules, index".

### Task 3: The screens

**Files:** Modify `src/pages/Rankings.tsx` (picker + club page), `src/pages/PlayerHistory.tsx` (per club + old-link redirect), `src/App.tsx` (routes), `src/pages/Home.tsx`, `src/components/tournament/Frame.tsx`, `src/pages/Players.tsx`, `src/styles.css`; Test `/tmp/claude-0/s/215553188631/scratchpad/check/t24.cjs` (new), seed helper `player()` without `rating`, re-run t6, t7, t17, t18, t19 (update their rating expectations).

**Interfaces:** Consumes `clubRanking`, `clubStanding`, `mainClub`, `useClubNames`, `usePlayerEvents(pid, clubId)`.

- Routes: `/rankings` → `RankingsPicker`; `/rankings/c/:clubId` → `ClubRankings`; `/rankings/c/:clubId/p/:playerId` → `PlayerHistory`; `/rankings/p/:playerId` → `OldPlayerLink` (`<Navigate replace>` to `mainClub`'s history, or `/rankings`).
- Links: Home signed in → `/rankings/c/${membership.clubId}`; NoClub and sign-in screen → `/rankings`; Frame → `/rankings/c/${t.clubId}`.
- Club page chips: a `nav` of links to the other clubs' pages (`aria-label="Other clubs"`), ≥ 44px tall; Share link shares `/rankings/c/{id}` titled "{club} rankings".

- [ ] **Step 1: Write t24** (emulators + vite; `seedTwoClubs()` with club1 named "X3", `clubNames` for both; players with `ratings` maps and events with `clubId`; one player at both clubs). Checks: picker lists "SH-Padel" and "X3" as buttons/links; X3 page lists only X3's players with X3 numbers, places 1, 2, 2, 4, NEW, "N matches"; SH-Padel chip switches; the two-club player shows different numbers on each page; history at X3 shows only X3 matches, header number and "← X3 rankings"; `/rankings/p/{two-club player}` lands on the club with more matches; unknown club copy; empty club copy; Home's Rankings goes to the current club; a tournament's "Player rankings" goes to its club; Players page shows the current club's numbers and "Not rated here yet"; 320px no horizontal scroll; chips ≥ 44px; no console errors.
- [ ] **Step 2: Run** `node t24.cjs` → Expected: FAIL.
- [ ] **Step 3: Implement** the screens.
- [ ] **Step 4: Run** t24 and t6, t7, t17, t18, t19; `npm test`; `npm run build` → Expected: all PASS.
- [ ] **Step 5: Commit** "Rankings: one list per club".

### Task 4: Docs, release and moving today's records

**Files:** `CLAUDE.md`, `docs/DATA_MODEL.md`; scripts in the scratchpad: `club-names.cjs`, `move-ratings.cjs`, `verify-ratings.ts`.

- [ ] **Step 1: Docs** — CLAUDE.md (Ratings and rankings bullets, data model lines for players/events/clubNames, rules summary, file map, rules test count; SH-Court → X3 in current-state text) and DATA_MODEL.
- [ ] **Step 2: Publish rules and indexes** (`firebase deploy --only firestore`), wait until the `ratingEvents` clubId+key index is READY.
- [ ] **Step 3: Create `clubNames`** for `Tb3eugiN0bkmk1zGUw2J` "X3" and `shkgdbs7k3kKYWL8k2Ak` "SH-Padel".
- [ ] **Step 4: Publish hosting** (the spec's order: rules, index and app before the records move), confirm the live bundle.
- [ ] **Step 5: Move the records** (`move-ratings.cjs`): abort unless every finalized tournament is SH-Padel's and every event's `tid` is one of them; then add `clubId` to each event, set `ratings.<SH-Padel>` = `{ rating, ratedMatches }` on rated players, delete `rating` from every player (each write with an update-time precondition). Expected: counts printed (events, rated players, players cleaned). If the precondition fails: mark the earliest finalized night stale instead and have the new Recalculate replay everything.
- [ ] **Step 6: Verify** (`npx vite-node verify-ratings.ts`, read-only): the new `replay` from the first finalized night over the live data reproduces every stored event's numbers and every player's `ratings`. Expected: "0 differences". Then commit and push.
