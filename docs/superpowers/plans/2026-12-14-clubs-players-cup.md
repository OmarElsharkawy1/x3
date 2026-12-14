# Club switcher, SH-Padel, one player list and the 12-team cup: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One account can be an admin in several clubs, with SH-Padel as a second club without Finances. Every club shares one player list. A 12-team format (4 groups of 3, then quarter-finals, semi-finals and final, first to 6 games) runs on its own screens, built from components it shares with today's tournament page.

**Architecture:**
- **Clubs:** `users/{uid}` gains `clubIds`. Sign-in builds `memberships[]` and the current one from each club's `admins/{uid}`. Finances become a per-club flag that the rules check.
- **Players:** name locks move to a top-level `playerNames/{nameKey}`, and every screen reads the one `players` list.
- **Cup:** a `format: "cup12"` tournament gets its own `src/lib/cup.ts` (schedule, bracket, score rule) and `CupPage`, which reuses components extracted from `TournamentPage` into `src/components/tournament/`.

**Tech Stack:** React 19 + TS, Firebase JS SDK v11 (Firestore), vitest (node), `@firebase/rules-unit-testing`, and Playwright browser checks against the emulators (scratchpad `check/` with `seed.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-14-clubs-shared-players-cup-design.md`

## Global Constraints

- **Cost:** free Spark plan; no Cloud Functions. The rules enforce access, not just the screens.
- **Layout:** tap targets ≥ 44px; no sideways page scroll at 320px; confirmations in the page, never `confirm()`.
- **Offline:** switching clubs and entering scores keep working offline (writes go to the persistent cache and aren't awaited for the UI).
- **No regressions:** existing 8- and 10-team nights look and behave the same. Browser checks t5–t11 still pass.
- **Finances:** only clubs with `finances: true` (SH-Court) have money. The fund id stays `"fund"`.
- **Cup score rule copy:** "One team needs 6 games (6–0 to 6–5)."
- **Format label:** "12 teams · 4 groups of 3".

## Review Focus

1. **Someone removed from one of their clubs signs in.** They land in a remaining club with no error, and the removed club drops off their list. *Task 1 rules test.*
2. **Switching clubs offline.** It works at once and survives a reload. *Task 2 browser check (setOffline).*
3. **Two clubs add the same new name at the same moment.** Exactly one succeeds; the other gets NameTakenError. *Task 4 rules test.*
4. **Quarter-final scores before a group is finished.** The quarter-final's teams stay unknown ("1st Group A") and its score boxes stay closed until that group is done. *Task 6 unit test, Task 9 browser check.*
5. **A 12-team night in SH-Court's Money tab.** It lists all 24 payers in A–D seat order. *Task 6 unit test.*

---

### Task 1: Memberships, invites for people already in a club, and Finances per club

**Files:**
- Create: `src/lib/clubs.ts`, `src/lib/clubs.test.ts`
- Modify: `src/data/api.ts`, `firestore.rules`, `tests/rules/firestore.rules.test.ts`

**Interfaces:**
- Produces (`src/lib/clubs.ts`): `clubIdsOf(u: { clubId?: string; clubIds?: string[] } | undefined): string[]`. It returns `clubIds`, or `[clubId]` when `clubIds` is missing, with duplicates and empties removed and the current `clubId` included.
- Produces (`api.ts`):
  - `Membership` gains `finances: boolean`.
  - `loadMemberships(user: User): Promise<{ current: Membership | null; all: Membership[] }>` replaces `loadMembership`.
  - `switchClub(uid: string, clubId: string): Promise<void>` writes `users/{uid}.clubId`.
- **Sign-in rules:**
  - Keep each listed club whose `admins/{uid}` exists.
  - Accept a pending invite for a club not already kept, in the existing batch, adding `clubIds: arrayUnion(clubId)` and making it current.
  - Rewrite `clubIds` and `clubId` when they differ from the result.
  - **Current club:** the joined club, else the stored `clubId` if kept, else the first kept club.
- **Rules:**
  - `canSeeMoney()` also requires `get(clubs/$(clubId)).data.finances == true`.
  - The `users` rule is unchanged.

- [ ] **Step 1: Unit tests** in `src/lib/clubs.test.ts`:
  - `clubIdsOf({ clubId: "a" })` → `["a"]`
  - `clubIdsOf({ clubId: "a", clubIds: ["b", "a", "b"] })` → `["b", "a"]`
  - `clubIdsOf({ clubIds: ["b"], clubId: "a" })` → `["b", "a"]`
  - `clubIdsOf(undefined)` → `[]`
- [ ] **Step 2: Rules tests.**
  - Change the existing `loadMembership` assertions to `(await api.loadMemberships(user(p))).current`. Expected membership objects gain `finances: false`.
  - The `money` describe's `club()` sets `finances: true` on its club with the rules disabled.
  - New tests:
    - **"an admin of one club accepts an invite to another and keeps both":** `all` has 2 memberships, `current` is the new club, and `users/{uid}.clubIds` has both.
    - **"a club you were removed from drops off your list":** SARA is in two clubs and is removed from one. `loadMemberships` returns only the other club as current, and the stored `clubIds` is cleaned.
    - **"a club listed without an admin record gives nothing":** with rules off, put a club id in EVE's `clubIds`. `all` is empty, and her read of that club's tournaments list fails.
    - **"no money in a club without Finances, owner included":** a club without the flag. OMAR's `saveMoneyNight` and read of `money` both fail.
    - **"switchClub saves the current club":** for the signed-in user.
- [ ] **Step 3: Run.** `npm test` and `npm run test:rules`. Expected: the new tests FAIL (missing functions, or money still allowed).
- [ ] **Step 4: Implement** `clubs.ts`, the `api.ts` changes and the rules change. `createClub` stays unused, with `clubIds`.
- [ ] **Step 5: Run.** Expected: all unit and rules tests pass.
- [ ] **Step 6: Commit** `src/lib/clubs.ts src/lib/clubs.test.ts src/data/api.ts firestore.rules tests/rules/firestore.rules.test.ts`.

### Task 2: Session, club switcher and per-club screens

**Files:**
- Modify: `src/data/hooks.ts`, `src/components/AccountMenu.tsx`, `src/App.tsx`, `src/pages/TournamentPage.tsx`, `src/pages/Home.tsx`, `src/pages/Admins.tsx`, `src/pages/Finances.tsx`, `src/styles.css`
- Browser check: `check/t12.cjs`, plus `seed.mjs` helpers for two clubs

**Interfaces:**
- Consumes Task 1.
- Produces:
  - `Session` = `{ loading; user; membership: Membership | null /* current */; memberships: Membership[]; switchClub(clubId: string): void; error }`. `setMembership` is removed. `switchClub` sets local state at once and calls `api.switchClub` without awaiting.
  - `membershipFor(s: Session, clubId: string | undefined): Membership | null`
  - `useMoneyAccess(m, uid)` returns `false` when `!m.finances`.
- **Screens:**
  - **AccountMenu:** a **Club** section only when `memberships.length >= 2`. One 44px button per club with its role, `aria-pressed` on the current club and a ✓.
  - **TournamentPage:** `isAdmin = Boolean(membershipFor(s, t.clubId))`. Money uses that club's membership.
  - **Home:** the Finances button needs `membership.finances`.
  - **Admins:** the switches need `membership.finances`.

- [ ] **Step 1: Write `t12.cjs`.**
  - **Seed:** club1 "SH-Court" (`finances: true`; Omar owner, Hagar admin) and club2 "SH-Padel" (no finances; Omar owner). Omar's `clubIds` holds both; tournaments in each club; an invite for Hagar to club2.
  - **Switching:**
    - Omar's menu shows Club with both clubs, SH-Court ticked.
    - Switching to SH-Padel changes Home's label and list, the Players heading label and the Admins list.
    - After a reload it's still SH-Padel.
  - **No money in SH-Padel:** no Finances button; a SH-Padel tournament has no Money tab; the Admins page has no switches.
  - **Editing across clubs:** with SH-Court current, a SH-Padel tournament link shows score boxes.
  - **Offline:** switching works with `setOffline(true)` and persists after going back online and reloading.
  - **Invite:** Hagar signs in, has both clubs, and lands on SH-Padel (the one she just joined).
  - **Fit:** 320px, no sideways scroll, menu buttons ≥ 44px, no console errors.
- [ ] **Step 2: Run.** Expected: FAIL at the Club section.
- [ ] **Step 3: Implement** the hooks, the menu section and the per-club checks.
- [ ] **Step 4: Run** t12, then t5–t11 and `npm test`. Expected: all pass.
- [ ] **Step 5: Commit.**

### Task 3: Ship piece 1 and create SH-Padel (live data; needs Omar's OK for each command)

- [ ] **Step 1:** On live `x3padel-app`, set `clubs/{SH-Court}.finances = true`. Do this before the rules deploy, or SH-Court's money would be refused. Verify by reading it back.
- [ ] **Step 2:** `npm run deploy` (rules + hosting). Verify:
  - the release bundle matches the build;
  - a guest is still refused money.
- [ ] **Step 3:** Create SH-Padel by hand:
  - `clubs/{new id}` = `{ name: "SH-Padel", ownerUid: <Omar uid>, createdAt }`, with no `finances`;
  - `clubs/{id}/admins/{Omar uid}` = `{ role: "owner", email, displayName, addedAt }`;
  - Omar's `users` record `clubIds` = [SH-Court, SH-Padel], with `clubId` unchanged.
  - Verify by reading all three back.

### Task 4: One player list

**Files:** Modify `firestore.rules`, `src/data/api.ts`, `src/data/hooks.ts`, `src/lib/types.ts` (comments), `src/pages/Players.tsx`, `src/pages/NewTournament.tsx`, `src/pages/TournamentPage.tsx`, `src/pages/MoneyTab.tsx`, `src/pages/Finances.tsx` and `tests/rules/firestore.rules.test.ts`. Browser check `check/t13.cjs`.

**Interfaces:**
- **Rules:**
  - Top-level `match /playerNames/{nameKey}`:
    - **read:** `signedIn()`
    - **create:** the player after the batch has this `nameKey`, and the writer is an admin of its `clubId` or of its `editedInClub`.
    - **delete:** the player is gone after the batch and the writer is an admin of its `clubId` before; or the player's `nameKey` changed and the writer is an admin of its `editedInClub` or `clubId`.
  - `nameLockedBy(key, playerId)` reads the top-level lock.
  - **`players` update:** allowed if `isAdmin(resource.data.clubId) || isAdmin(request.resource.data.editedInClub)`.
  - **`players` create and delete:** unchanged apart from the lock path.
  - The nested `clubs/{clubId}/playerNames` rule is removed.
- **`api.ts`:**
  - `nameLock(key)` is `doc(db, "playerNames", key)`.
  - `renamePlayer(p: Player, rawName: string, clubId: string)` writes `editedInClub: clubId` with the name.
  - `addPlayer` and `deletePlayer` keep their signatures.
- **`hooks.ts`:** `useAllPlayers(): Player[] | null` (every player, sorted by name) replaces `useClubPlayers`. Every caller switches to it.

- [ ] **Step 1: Rules tests.**
  - Update the existing player tests to the top-level path.
  - New tests:
    - **"a name is unique across clubs":** KARIM's club adds "Omar Elsharkawy" after OMAR's club did; NameTakenError.
    - **"two clubs adding the same name at once: one wins":** `Promise.allSettled` of two `addPlayer`s from different clubs; exactly 1 fulfilled and 1 NameTakenError.
    - **"another club's admin can add and rename, not delete":** KARIM renames OMAR's club's player (succeeds) and deletes it (fails).
- [ ] **Step 2: Run.** `npm run test:rules`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the rules, api and hooks, and switch the callers.
- [ ] **Step 4: Write `t13.cjs`:**
  - A player added in club2 is suggested by club1's picker on New tournament.
  - Adding the same name from club1's Players page says it's already a player.
  - Players page lists players from both clubs.
- [ ] **Step 5: Run** t13, t5–t12, `npm test`, `npm run test:rules`. Expected: all pass.
- [ ] **Step 6: Commit.**

### Task 5: Ship piece 2 with the name migration (live data; needs Omar's OK)

- [ ] **Step 1:** Copy every `clubs/{SH-Court}/playerNames/{key}` to `playerNames/{key}` on live, then verify the counts match.
- [ ] **Step 2:** `npm run deploy`, then verify the release and that a guest can't write a lock.
- [ ] **Step 3:** Delete the old `clubs/{SH-Court}/playerNames/*`, then verify they're gone.

### Task 6: Cup logic

**Files:** Create `src/lib/cup.ts` and `src/lib/cup.test.ts`. Modify `src/lib/types.ts`, `src/lib/money.ts` and `src/lib/money.test.ts`.

**Interfaces:**
- **`types.ts`:**
  - `GroupId = "A" | "B" | "C" | "D"`
  - `TeamsPerGroup = 3 | 4 | 5`
  - `Stage` adds `"quarter"`
  - `Tournament` gains `format?: "cup12"`
- **`cup.ts`:**
  - `CUP_GROUPS: GroupId[] = ["A","B","C","D"]`
  - `CUP_ORDER = [{ pair: [1,2], rest: 3 }, { pair: [1,3], rest: 2 }, { pair: [2,3], rest: 1 }]`
  - `buildCupMatches(): Match[]`, 19 matches:
    - group matches: id `${g}-r${round}-0` with round and slot 0–2 (0-based, like today), court = index of g + 1;
    - `QF1..QF4`: slot 3, courts 1–4, `placeholder`s "1st Group A"/"2nd Group B" and so on per the spec;
    - `SF1`: slot 4, court 2, "Winner QF1"/"Winner QF2";
    - `SF2`: slot 4, court 3, "Winner QF3"/"Winner QF4";
    - `F`: slot 5, court 2, "Winner SF1"/"Winner SF2".
  - `cupBracket(teams, matches): { qf: [string|null, string|null][]; sf1; sf2; final; champion }`. A quarter-final side fills only when `groupDone` for its group.
  - `cupScoreError(a: number | null, b: number | null): string | null`: null when either is null, or one is exactly 6 and the other 0–5; otherwise the Global Constraints copy.
  - `cupEndTime(t)`: 6 slots.
- **`money.ts`:** `payers` orders seats by group index in A–D, then slot.

- [ ] **Step 1: Unit tests:**
  - **Schedule:** 19 matches; group A slots 0–2 on court 1, pairs 1v2, 1v3, 2v3; D on court 4; QF courts 1–4; SF1 court 2 and SF2 court 3; F court 2, slot 5.
  - **Circular tie:** in a group, A1 beats A2 6–2, A2 beats A3 6–4, A3 beats A1 6–5. The order is A1 (+3), A3 (+1), A2 (−4), and A2 is out.
  - **Bracket waits:** `cupBracket` keeps QF1 = [null, null] until groups A and B are done, then gives [A1, B2].
  - **Same group meets only in the final:** QF1 = A1 v B2 and QF3 = B1 v A2, so A's two teams are in different halves.
  - **Score rule:** 6–0, 6–5 and 5–6 are OK; 6–6, 4–3, 7–5 and 6–7 are refused; one side empty is OK.
  - **End time:** 21:00 with 35 minutes gives "12:30 AM".
  - **Payers:** 12 seats with 2 players each give 24 payers in A1, A2, A3, B1 … D3 order.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS, with `tsc -b` clean.
- [ ] **Step 5: Commit.**

### Task 7: Shared tournament components (no behavior change)

**Files:**
- Create in `src/components/tournament/`:
  - `Header.tsx` (Header and DetailsForm)
  - `RoundSection.tsx` (`useCollapsed`, `Slot`)
  - `MatchCard.tsx`
  - `GroupTable.tsx`
  - `TeamSchedule.tsx`
  - `TeamsEditor.tsx`, the Teams tab's admin actions: edit teams, reset, clear scores, delete, plus the 8 ↔ 10 switch only when it's offered.
- Modify: `src/pages/TournamentPage.tsx`, `src/lib/exportImage.ts` (split into shared drawing helpers plus the two-group layout; output unchanged).

**Interfaces:**
- **`MatchCard`** keeps its current props and adds `scoreError?: (a: number | null, b: number | null) => string | null`. When it returns a message, the card shows it and doesn't save the second score.
- **`Header`** takes `subtitle: string` (the format line) and `endTime: string`.
- **`TeamsEditor`:**
  - takes `seats: string[]`, e.g. `["A1",…]`;
  - takes `allowFormatSwitch: boolean`;
  - takes `onReset` and `onClear` from the page.
- **`renderScheduleImage(t, teams, matches, labels)`** dispatches on `t.format`. The cup layout is added in Task 9.

- [ ] **Step 1: Run** t5–t11 before refactoring and record the pass counts (the baseline).
- [ ] **Step 2: Move** the code into the components, with no behavior change.
- [ ] **Step 3: Run** t5–t11, `npm test` and `tsc -b`. Expected: the same pass counts as step 1.
- [ ] **Step 4: Commit.**

### Task 8: Creating, resetting and clearing a cup

**Files:** Modify `src/data/api.ts`, `src/pages/NewTournament.tsx`, `src/components/TeamPlayersFields.tsx` and `tests/rules/firestore.rules.test.ts`.

**Interfaces:**
- `NewTournament.format?: "cup12"`. `createTournament` writes the tournament with `format: "cup12"` and `teamsPerGroup: 3`, then 12 team docs A1–D3 and `buildCupMatches()`.
- `resetTeams` and `clearScores` rebuild with `buildCupMatches()` for a cup. They iterate the cup's 12 seats, or the old 10.
- `setFormat` refuses a cup: it throws.
- **NewTournament:**
  - The format choice is "8 teams", "10 teams" and "12 teams · 4 groups of 3".
  - 12 teams shows 4 groups of 3 seat pickers.
  - Picking 12 teams sets the match length to 35 when the box is still at its default.
- `TeamPlayersFields` takes `seats: string[]`.

- [ ] **Step 1: Rules test** "an admin creates, resets and clears a 12-team cup". The batches succeed, `count(teams) === 12` and `count(matches) === 19`. An outsider's create fails.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run test:rules` and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit.**

### Task 9: The cup screens

**Files:**
- Create: `src/pages/CupPage.tsx`
- Modify:
  - `src/pages/TournamentPage.tsx` (render `CupPage` when `t.format === "cup12"`, sharing its data loading);
  - `src/lib/exportImage.ts` (cup layout);
  - `src/styles.css`.
- Browser check: `check/t14.cjs`.

**Interfaces:**
- **`CupPage({ t, teams, matches, labels, players, isAdmin, canMoney, uid })`**, with tabs Matches, Standings, Teams and Money.
  - **Matches:**
    - 3 group rounds of 4 matches each, with the resting teams listed;
    - then Quarter-finals, Semi-finals and Final sections;
    - all using `RoundSection` and `MatchCard` with `cupScoreError`.
  - **Standings:** 4 `GroupTable`s, with the 3rd row marked "Out", then the bracket.
  - **Teams:** `TeamSchedule` per team, plus `TeamsEditor` with `allowFormatSwitch=false`.
  - **Money:** `MoneyTab` (no change).

- [ ] **Step 1: Write `t14.cjs`.** Seed a cup with 24 players. Checks:
  - **Fit:** at 320px, Matches shows rounds 1–3 with 4 matches each and courts 1–4; no sideways scroll.
  - **Score rule:** 4–3 shows the score-rule message and isn't saved.
  - **Groups:** entering all group scores fills the Standings with "Out" on each 3rd. QF1 shows A1 v B2, and QF3 shows B1 v A2.
  - **Knockouts:** entering QFs fills the SFs; entering the SFs fills the final; entering the final shows the champion.
  - **Teams tab:** each team's 2 group matches plus a resting row.
  - **Schedule image:** gives a PNG at least 1080px wide.
  - **Reset teams:** empties all 12 seats after its in-page confirm.
  - **Money:** in a club without finances there's no Money tab; in a finances club the Money tab lists 24 payers.
  - **No console errors.**
- [ ] **Step 2: Run.** Expected: FAIL (no 12-team option, or the cup page is missing).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** t14 and t5–t13, `npm test`, `npm run test:rules` and `npm run build`. Expected: all pass.
- [ ] **Step 5: Commit.**

### Task 10: Docs and ship piece 3

- [ ] **Step 1: Update docs:**
  - **`CLAUDE.md`:** scope (clubs, switcher, finances flag, one list, cup), file map, data model, rules summary and test counts.
  - **`docs/DATA_MODEL.md`:** `clubIds`, `finances`, top-level `playerNames`, `format`, cup seats and ids.
  - **The phase-2 spec:** one Rankings page for everyone.
  - Commit.
- [ ] **Step 2: Ship.** `npm run deploy` (needs Omar's OK), then verify the release bundle.
