# Ratings and rankings (phase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins finalize a finished night and every player's rating updates (score-share Elo); anyone with the link sees one global ranking and each player's match-by-match history.

**Architecture:** All rating math is one pure module (`src/lib/rating.ts`): `replay()` turns "finalized nights from date D, the events already stored from D, and the players' current ratings" into the events and ratings to write. Every write path (finalize, undo, recalculate after an edit) goes through one idempotent `recalculate()` in `src/data/api.ts` that reads that input from the server, runs `replay()` and commits in ordered batches. A public `ratings/state` document remembers which finalized nights changed (`stale`), so an interrupted run or a later edit is finished by **Recalculate rankings**.

**Tech Stack:** React 19 + TypeScript, Firebase JS SDK v11 (Firestore), vitest, `@firebase/rules-unit-testing`, Playwright checks.

**Spec:** `docs/superpowers/specs/2026-12-13-players-and-rankings-design.md` (approved; Omar's 2026-12-14 update: one global list and ranking). The 12-team cup (`2026-12-14-clubs-shared-players-cup-design.md`) is rated by the same rules.

## Global Constraints

- Free Spark plan: no Cloud Functions; ratings are computed in an admin's browser.
- Rating: start 1000; team rating = average of its two players; `E1 = 1 / (1 + 10^((R2 − R1) / 400))`; `S1 = g1 / (g1 + g2)`; `delta = K × (S − E)` rounded to 0.1; ratings stored to 0.1, shown rounded.
- K = 48 for a player's first 10 rated matches, then 32.
- A knockout level on games counts its tiebreak as one extra game for the winner; level with no tiebreak, 0–0, or a missing score doesn't count.
- Ratings update after every match, in order (slot, then court) within a night.
- "NEW" on the Rankings page when `ratedMatches` < 5. Rankings sorted by rating, ties by name.
- A finalized night is locked: Reset teams, Clear all scores, 8 ↔ 10 and Delete are hidden; the rules refuse deleting it. Fixing a score or tiebreak, changing players and changing the date stay allowed and mark it stale.
- Confirmations in the page (never `confirm()`), tap targets ≥ 44px, no sideways page scroll at 320px, times Africa/Cairo.
- History note, verbatim: "Points depend on your share of the games compared with what the ratings expected, so a narrow win over a weaker team can lose points."
- Stale banner, verbatim: "Scores changed after finalizing." with the button **Recalculate rankings**.

## Rulings (where the spec is silent or this plan deviates)

1. **Staleness lives in one public doc, `ratings/state` = `{ stale: { [tid]: "YYYY-MM-DD" } }`,** not in `tournaments.ratingsStale`. Recalculate replays every club's nights, and the person running it may not be an admin of the other clubs, so it can't clear a flag on their tournaments. Each entry is the date the replay must start from (for a date change: the earlier of old and new). Banner: on a tournament when `stale[t.id]` exists; on Rankings when any entry exists (admins only).
2. **Finalize and Undo are one batch plus `recalculate()`.** Finalize writes `finalizedAt` and `stale[tid] = date`; Undo deletes `finalizedAt` and writes `stale[tid] = date`. If the follow-up recalculation is interrupted, the banner stays and **Recalculate rankings** finishes it.
3. **Replay order across nights: date, start time, tournament id** (`nightKey`), not `finalizedAt`, so it never depends on when someone tapped Finalize.
4. **Each event stores `nBefore`** (the player's `ratedMatches` before it) and **`key`** (a sortable string). Restoring a player before date D = the `before`/`nBefore` of their smallest-`key` event on or after D; a player with no such event keeps their stored values. No older history is read.
5. **Any club's admin may write rating fields, events and `ratings/state`** (rules: `isAnyAdmin()` = admin of the club on their own `users/{uid}.clubId`). Needed because one night can include players from other clubs and a replay crosses clubs. Admins are invited and trusted (same reasoning as the accepted phase-1 ruling).
6. **The Rankings page loads the whole player list** and sorts it in the browser (a few dozen players; no composite index).
7. **Write order in `recalculate()`:** event sets, then player updates, then obsolete-event deletes, then the `stale` keys it read. With deterministic event IDs this makes a re-run after an interruption reach the same result.

## Review Focus

1. A recalculation interrupted part-way and run again must give exactly the clean result (tested in Task 2).
2. Undo finalize on a night followed by later finalized nights must re-rate the later nights (tested in Task 1 via `replay`, Task 2 via the emulator).
3. An admin of only SH-Padel finalizing a night that includes an SH-Court player must pass the rules (Task 2).
4. Editing a score offline on a finalized night must still save, with the stale mark (batched write, no read; Task 3 check).
5. A tournament page for a guest must show no Finalize, Undo or Recalculate controls (Task 3 check).

---

### Task 1: Rating math and replay (`src/lib/rating.ts`)

**Files:**
- Create: `src/lib/rating.ts`, `src/lib/rating.test.ts`
- Modify: `src/lib/types.ts` (`Tournament.finalizedAt?: unknown`)

**Interfaces:**
- Produces:
  - constants `START_RATING = 1000`, `K_NEW = 48`, `K_SETTLED = 32`, `NEW_MATCHES = 10`, `NEW_BADGE_UNDER = 5`
  - `kFor(ratedMatches: number): number`, `expected(r1: number, r2: number): number`, `round1(x: number): number`
  - `ratedGames(m: Match): { g1: number; g2: number; tiebreak: 1 | 2 | null } | null`
  - `nightKey(t: Pick<Tournament, "id" | "date" | "startTime">): string` = `` `${date}T${startTime}~${id}` ``
  - `eventId(tid: string, matchId: string): string` = `` `${tid}_${matchId}` ``
  - `interface RatingEvent { tid; matchId; date; key; before; after; delta; nBefore; gamesFor; gamesAgainst; tiebreak?: "won" | "lost"; share; expected; k; teammateId; opponentIds: [string, string] }` and `interface StoredEvent extends RatingEvent { playerId: string }`
  - `interface Night { t: Tournament; teams: Team[]; matches: Match[] }`
  - `type Ratings = Record<string, { rating: number; ratedMatches: number }>`
  - `replay(input: { from: string; nights: Night[]; existing: StoredEvent[]; players: Ratings }): { events: StoredEvent[]; players: Ratings; obsolete: { playerId: string; id: string }[] }`
  - `finalizeCheck(teams: Team[], matches: Match[]): { counted: Match[]; unscored: Match[]; incomplete: Match[] }`

- [ ] **Step 1: Write the failing tests** in `src/lib/rating.test.ts`:
  - `expected(1000, 1000)` is 0.5; `expected(1100, 1000)` ≈ 0.6401 (4 dp).
  - `kFor(0) = 48`, `kFor(9) = 48`, `kFor(10) = 32`.
  - `ratedGames`: group 4–3 → `{g1:4,g2:3,tiebreak:null}`; group 3–3 → counts (`3,3`); knockout 3–3 with `tiebreakWinner: 2` → `{g1:3,g2:4,tiebreak:2}`; knockout 3–3 without → `null`; 0–0 → `null`; `score2: null` → `null`.
  - `finalizeCheck`: a scored match whose team has 1 player is `incomplete`; a level knockout without a tiebreak and an unscored match are `unscored`; the rest `counted`.
  - **Hand example** (`replay`, from "2026-12-10", one finalized night, all players 1000 / 0 matches): A1 (p1,p2) v A2 (p3,p4) 4–2 at slot 0 court 1, then A1 v A3 (p5,p6) 3–3 at slot 1 court 1. Expect p1 after match 1 = 1008.0 (delta +8.0, S 0.6667, E 0.5, k 48), p3 = 992.0; after match 2 p1 = 1007.4 (delta −0.6), p5 = 1000.6; p1 `ratedMatches` 2, `nBefore` of p1's second event = 1; event ids `t1_A-r0-0` and `t1_A-r1-0`.
  - Order: two nights on the same date sort by start time, then id; a night without `finalizedAt` and a night before `from` produce no events.
  - Restore: an existing event for p1 at key ≥ from with `before: 1010, nBefore: 3` makes p1 start the replay at 1010 / 3; p7 with no events keeps their `players` value.
  - Obsolete: an existing event whose `(playerId, id)` the replay doesn't produce is listed in `obsolete`, and that player's output rating is the restored one.
  - A scored match with an incomplete team is skipped by `replay`.

- [ ] **Step 2: Run** `npx vitest run src/lib/rating.test.ts` — Expected: FAIL (module missing).

- [ ] **Step 3: Implement `src/lib/rating.ts`.** `replay`: keep nights with `finalizedAt` and `date >= from`, sorted by `nightKey`; restore each player from their smallest-`key` existing event (`key >= from`), else from `players`; within a night play `finalizeCheck(...).counted` sorted by `slot`, then `court`; event `key` = `` `${nightKey(t)}~${String(m.slot).padStart(2,"0")}~${m.court}` ``; each player's `k` uses their own `ratedMatches` before the match; output `players` holds every player with an existing or new event.

- [ ] **Step 4: Run** `npx vitest run src/lib/rating.test.ts` — Expected: PASS; then `npm test` — Expected: all pass.

- [ ] **Step 5: Commit** `src/lib/rating.ts src/lib/rating.test.ts src/lib/types.ts` — "Ratings: score-share Elo and the replay of finalized nights".

### Task 2: Finalize, undo, recalculate, stale marks, rules, indexes

**Files:**
- Modify: `src/data/api.ts`, `firestore.rules`, `firestore.indexes.json`, `tests/rules/firestore.rules.test.ts`, `src/components/tournament/MatchCard.tsx`, `src/components/tournament/TeamsEditor.tsx`, `src/components/tournament/Header.tsx`, `src/pages/CupPage.tsx`, `src/pages/TournamentPage.tsx` (the new signatures only)

**Interfaces:**
- Consumes: Task 1's `replay`, `finalizeCheck`, `eventId`, `StoredEvent`, `Night`.
- Produces (api.ts):
  - `type NightRef = Pick<Tournament, "id" | "date" | "finalizedAt">`
  - `saveScore(t: NightRef, m, side, value, uid, teams?)`, `saveTiebreak(t: NightRef, m, winner, uid)`, `saveTeamPlayers(t: NightRef, seats)`, `updateTournament(t: NightRef, patch)`: on a finalized night each adds `ratings/state` `stale.{t.id}` (for a date change: the earlier date) in the same batch, set with merge.
  - `finalizeNight(t: Tournament): Promise<void>`, `undoFinalize(t: Tournament): Promise<void>`
  - `type Op = { kind: "set" | "update" | "delete"; path: string[]; data?: Record<string, unknown> }`
  - `planRecalculation(): Promise<Op[]>` (reads from the server), `commitOps(ops: Op[], chunk = 450): Promise<void>`, `recalculate(chunk = 450): Promise<number>` (number of events written; 0 when nothing is stale)
- Rules: `isAnyAdmin()`; players: rating-only update (`affectedKeys().hasOnly(["rating","ratedMatches"])`) by `isAnyAdmin()`; `players/{id}/ratingEvents/{e}` public read, write `isAnyAdmin()`; `{path=**}/ratingEvents` public read; `ratings/state` public read, write `isAnyAdmin()`; tournament delete refused when `finalizedAt` is set.
- Index: `fieldOverrides` for `ratingEvents.date`: ASC and DESC collection, ASC collection group.

- [ ] **Step 1: Write the failing rules tests** (new `describe("ratings")`), each running the real api.ts:
  - An admin of only the second club finalizes a cup night whose teams include a player from the first club: succeeds; that player's rating changes; `players/{id}/ratingEvents` has one event per counted match; `finalizedAt` is set; `ratings/state.stale` is empty.
  - Guests and an outsider can't write an event, a rating or `ratings/state`; a guest can read the state and query `collectionGroup("ratingEvents")` by `date`.
  - A finalized tournament can't be deleted; after `undoFinalize` its events are gone, ratings are back to 1000 / 0, and delete succeeds.
  - An admin edits a score on a finalized night: `stale[tid]` is set; `recalculate()` clears it and gives the same ratings as finalizing that edited night from scratch in a fresh club.
  - Undo on the earlier of two finalized nights re-rates the later one (its players' ratings equal finalizing only the later night).
  - Interrupted run: `planRecalculation()`, `commitOps(ops.slice(0, 10), 5)`, then `recalculate(5)`: ratings and events equal a clean run.

- [ ] **Step 2: Run** `npm run test:rules` — Expected: the new tests FAIL (functions missing / rules refuse).

- [ ] **Step 3: Implement** api.ts functions (server reads via `getDocFromServer`/`getDocsFromServer` wrapped in the existing `fromServer` timeout), the call-site signature changes, the rules and the index override.

- [ ] **Step 4: Run** `npm run test:rules` and `npm test` — Expected: all pass (64 existing + new).

- [ ] **Step 5: Commit** — "Ratings: finalize, undo and recalculate, with rules and tests".

### Task 3: Tournament page: Finalize, lock, stale banner

**Files:**
- Create: `src/components/tournament/RatingsBar.tsx`
- Modify: `src/components/tournament/Frame.tsx`, `TeamsEditor.tsx`, `Header.tsx`, `src/data/hooks.ts` (`useRatingsState(): Record<string, string> | null`, a live listener on `ratings/state`), `src/styles.css`

**Interfaces:**
- Consumes: `finalizeCheck`, `finalizeNight`, `undoFinalize`, `recalculate`, `useOnline`.
- Produces: `<RatingsBar t teams matches isAdmin flash />` (rendered by Frame under the Matches tab) and `<StaleBanner t isAdmin flash />` (rendered by Frame above the tabs).

- [ ] **Step 1: Write the browser check** `check/t17.cjs` (emulator, 10-team night with 20 seeded players and every group score): Finalize appears for the admin only; the confirmation names unscored matches ("3 matches have no score and won't count"); with a 1-player team it refuses and names the match; after confirming, "Finalized · ratings updated" shows and Players shows changed ratings; Reset teams, Clear all scores, 8/10 switch and Delete are gone; a score edit shows "Scores changed after finalizing." and **Recalculate rankings** clears it; **Undo finalize** brings ratings back to 1000 and Delete back; offline, Finalize is disabled with "Needs a connection"; a guest sees none of these controls; no sideways scroll at 320px.
- [ ] **Step 2: Run it** — Expected: FAIL (no Finalize button).
- [ ] **Step 3: Implement** the components and the lock.
- [ ] **Step 4: Run** t17 and the existing checks t5–t16 — Expected: PASS.
- [ ] **Step 5: Commit** — "Tournament page: Finalize night, Undo, the lock and Recalculate".

### Task 4: Rankings and rating history pages

**Files:**
- Create: `src/pages/Rankings.tsx`, `src/pages/PlayerHistory.tsx`
- Modify: `src/App.tsx` (routes `/rankings`, `/rankings/p/:playerId`), `src/pages/Home.tsx` (Rankings button), `src/components/tournament/Frame.tsx` (Rankings link), `src/data/hooks.ts` (`usePlayerEvents(playerId: string, pageSize = 20): { events: StoredEvent[] | null; more: (() => void) | null }`), `src/styles.css`

- [ ] **Step 1: Write the browser check** `check/t18.cjs` (guest, after a finalized night): `/rankings` lists only players with rated matches, highest first, "NEW" under 5 matches, a **Share link** button; tapping a player opens their history newest first with date, partner, opponents, score ("TB" on a tiebreak) and a green/red change, the verbatim note, **Show more** after 20; admins with a stale night see the banner on Rankings; 320px has no sideways scroll.
- [ ] **Step 2: Run it** — Expected: FAIL (route missing).
- [ ] **Step 3: Implement** the pages, routes and links.
- [ ] **Step 4: Run** t18 and t17 — Expected: PASS.
- [ ] **Step 5: Commit** — "Rankings page and each player's rating history".

### Task 5: Docs, full run, release

- [ ] Update `CLAUDE.md` (scope, file map, data model, rules summary, test counts), `docs/DATA_MODEL.md`, and the spec's status line.
- [ ] Run `npm test`, `npm run test:rules`, `npm run build`, checks t5–t18 — Expected: all pass.
- [ ] Commit, push, deploy rules + indexes + hosting; check as a guest on the live project that `ratings/state` and a `ratingEvents` collection-group query are readable and an event write is refused.
