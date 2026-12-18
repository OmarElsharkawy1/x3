# The night's player list Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each tournament gets its own list of the night's players with a public Paid tick, filled before the teams; teams are built only from it, and the Money tab counts its ticks.

**Architecture:** One record per player under the tournament (`tournaments/{tid}/entries/{playerId}`), public to read, written by the tournament's club admins. A shared `NightPlayers` component shows the list on the Teams tab of both tournament pages; the team boxes draw from it (adding to it first when needed). The Money tab and Finances read Paid from the list when a night has one, and from the old money-record ticks otherwise.

**Tech Stack:** React 19 + TypeScript, Firebase JS SDK v11 (Firestore), vitest, `@firebase/rules-unit-testing`, Playwright checks.

**Spec:** `docs/superpowers/specs/2026-12-17-night-players-list-design.md` (approved by Omar 2026-12-17).

## Global Constraints

- Free Spark plan: no Cloud Functions; client writes guarded by `firestore.rules`, every new write path tested in `tests/rules/`.
- Paid is public; no money amount (fee, collected, profit) is shown outside the Money tab and Finances.
- A player is on a night's list at most once (the record id is the player id); a player on a team is on the list.
- Ticking Paid is one write with no read, so it queues offline.
- Confirmations in the page (never `confirm()`), tap targets ≥ 44px, no sideways page scroll at 320px.
- Both formats use the same shared components in `src/components/tournament/`.
- Copy, verbatim from the spec: "Ali Hassan is on A1. Take them off the list and the team?"; "Add to tonight's list"; "+ Add '…' as a new player" (the picker's existing "+ Add “…” as a new player").
- Old typed-name nights keep their money-record ticks and show no list. Reset teams and 8 ↔ 10 never touch the list. Deleting a tournament keeps its entries.

## Rulings (where the spec is silent)

1. **"A night has a list" = it has at least one entry.** With none, the Money tab and Finances use the money record's `paid` (old typed nights, and every night until the carry-over runs). A typed-name night is one whose used seats include a typed name and no players, and that has no entries: it shows no list and its team boxes behave as today.
2. **Adding a player already on the list is a no-op**, not an error: `addEntry` treats "permission denied because it exists" as done (two admins adding the same player at once).
3. **Save teams adds anyone picked who isn't on the list** (unpaid) in the same batch, so a player removed from the list by someone else while the editor was open can't end up on a team but off the list.
4. **The add-to-list box reuses `PlayerPicker`** with a `takenLabel` ("on the list"); a brand-new name is `addPlayer` then `addEntry` (two writes; the entry rule needs the player to exist).
5. **The add box's copy is "Add a player"**; the team boxes' heading for shared-list matches is "Add to tonight's list" (spec), whatever the night's date.
6. **The carry-over writes with Omar's sign-in through the REST API** (rules don't apply to it) and never overwrites an existing entry (`currentDocument.exists=false`).

## Review Focus

1. Two admins add the same player at the same moment: the player is on the list once, Paid unchanged, no error (Task 1 rules test).
2. A player removed from the list while another admin's Edit teams is open: saving puts them back on the list unpaid, never on a team but off the list (Task 3 check).
3. A list record whose player was deleted: the row says "Unknown player" and can be removed (Task 2 check).
4. Adding an existing player and ticking Paid with no connection: both show at once and reach the server later (Task 2 check).
5. A night created before this ships, with players on teams and money ticks, before the carry-over: the Money tab still counts its old ticks (Task 4 check).

---

### Task 1: Entries in the database

**Files:**
- Modify: `src/lib/types.ts`, `src/data/api.ts`, `firestore.rules`, `firestore.indexes.json`
- Test: `tests/rules/firestore.rules.test.ts`

**Interfaces:**
- Produces:
  - `interface Entry { id: string /* playerId */; paid: boolean; clubId: string; tid: string; addedBy: string; addedAt?: unknown; updatedBy?: string; updatedAt?: unknown }` (types.ts)
  - `addEntry(t: Pick<Tournament, "id" | "clubId">, playerId: string, uid: string): Promise<void>` — creates `{ paid: false, clubId, tid, addedBy: uid, addedAt }`; no-op if it exists (Ruling 2)
  - `addEntriesTo(batch: WriteBatch, t: Pick<Tournament, "id" | "clubId">, playerIds: string[], uid: string): void` — the same record, into a caller's batch
  - `setEntryPaid(t: Pick<Tournament, "id">, playerId: string, paid: boolean, uid: string): Promise<void>` — `{ paid, updatedBy, updatedAt }`
  - `removeEntry(t: Tournament, playerId: string, teams: Team[]): Promise<void>` — one batch: delete the entry, take the player off any team (scores stay), `markStale` if a team changed on a finalized night
  - `addPlayerToNight(t: Pick<Tournament, "id" | "clubId">, uid: string, name: string): Promise<Player>` — `addPlayer(t.clubId, uid, name)` then `addEntry`
  - `NewTournament.teamPlayers` becomes optional (default `{}`)
  - Rules: `tournaments/{tid}/entries/{playerId}` read: true; create: admin of the tournament's club, `exists(players/{playerId})`, keys only `paid, clubId, tid, addedBy, addedAt`, `paid is bool`, `clubId == tournamentClub(tid)`, `tid == tid`, `addedBy == request.auth.uid`; update: same admins, affected keys only `paid, updatedBy, updatedAt`, `paid is bool`; delete: same admins. All three accept `get()` OR `getAfter()` on the tournament, like teams. Plus `match /{path=**}/entries/{playerId} { allow read: if true; }`.
  - Index: field override `entries.clubId`, ASC at collection-group scope (plus the collection-scope ASC/DESC defaults).

- [ ] **Step 1: Write the failing rules tests** in a new `describe("the night's players")`:
  - "an admin adds players, ticks and unticks Paid, and removes one; anyone reads the list" — `addEntry` ×3, `setEntryPaid(…, true)`, then false, `removeEntry`; a guest's `getDocs(entries)` returns 2 with the expected `paid`.
  - "adding a player already on the list leaves them once with their Paid tick" — add, tick, `addEntry` again resolves; `peek` shows `paid: true`.
  - "guests, outsiders and another club's admin can't add, tick or remove" — `assertFails` on each api call.
  - "the database refuses a list record for a player who doesn't exist, or a tick that changes more than Paid" — raw `setDoc` for `players/nobody`; `updateDoc` touching `clubId`.
  - "removing a player who is on a team takes them off the team and keeps the scores" — seat A1 `[p1, p2]` with a score; `removeEntry(t, "p1", teams)` → A1 `["p2"]`, score kept.
  - "reset teams keeps the list; deleting the tournament keeps it frozen" — after `resetTeams` the entries remain; after `deleteTournament` they remain and `setEntryPaid` fails.
  - "a club's list records are found in one query" — `getDocs(query(collectionGroup(db, "entries"), where("clubId", "==", club)))` returns only that club's.
- [ ] **Step 2: Run** `npm run test:rules` — Expected: the 7 new tests FAIL (`api.addEntry is not a function`), the other 70 pass.
- [ ] **Step 3: Implement** the type, the api functions, the rules and the index above.
- [ ] **Step 4: Run** `npm run test:rules` — Expected: 77 passed. `npx tsc -b` clean.
- [ ] **Step 5: Commit** — "The night's player list in the database".

### Task 2: The list on the Teams tab

**Files:**
- Create: `src/lib/nightPlayers.ts`, `src/lib/nightPlayers.test.ts`, `src/components/tournament/NightPlayers.tsx`
- Modify: `src/data/hooks.ts` (`useTournament` gains `entries`), `src/pages/TournamentPage.tsx`, `src/pages/CupPage.tsx`, `src/components/PlayerPicker.tsx` (`takenLabel?: (where: string) => string`, default ``(s) => `in ${s}` ``), `src/styles.css`
- Test: `check/t20.cjs` (scratchpad checks folder)

**Interfaces:**
- Consumes: Task 1's `Entry`, `addEntry`, `setEntryPaid`, `removeEntry`, `addPlayerToNight`.
- Produces:
  - `TournamentData.entries: Entry[]` (live; part of `loading`)
  - `neededPlayers(t: Pick<Tournament, "teamsPerGroup" | "format">): number` — 16, 20, cup 24
  - `seatOf(teams: Team[], n: TeamsPerGroup, playerId: string): string | null` — only seats in use (slot ≤ n)
  - `isTypedNight(teams: Team[], n: TeamsPerGroup, entries: Entry[]): boolean` (Ruling 1)
  - `nightRows(entries: Entry[], names: Map<string, string>, teams: Team[], n: TeamsPerGroup): { id: string; name: string; paid: boolean; seat: string | null }[]` — sorted by name; a missing player is "Unknown player"
  - `<NightPlayers t teams entries isAdmin uid flash />` (default export)

- [ ] **Step 1: Write the failing unit tests** (`nightPlayers.test.ts`): `neededPlayers` → 16 / 20 / 24; `seatOf` finds A1, ignores A5 on an 8-team night, null when on no team; `isTypedNight` true for typed seats with no entries, false once one entry exists, false for an empty new night; `nightRows` sorts by name, marks seats, names a missing player "Unknown player".
- [ ] **Step 2: Write the failing browser check** `t20.cjs` (320px): an admin on a new 10-team night sees "No players yet" and "20 needed for 10 teams"; adds two players from the shared list and one new name; ticks one Paid → header "Players · 3 · 1 paid"; offline, adds an existing player and ticks them → both show at once, reach the server after going online; removes a player who's on no team after the in-page confirmation; a record seeded for a deleted player shows "Unknown player" and can be removed; a guest sees "✓ Paid" / "Not paid", each row's team or "No team yet", and no add box, ticks or ✕; a typed-name night shows no list; Paid toggles and ✕ are ≥ 44px; no sideways scroll.
- [ ] **Step 3: Run** `npm test` and `node t20.cjs` — Expected: FAIL (module / list missing).
- [ ] **Step 4: Implement** the helpers, the hook field, `takenLabel`, and `NightPlayers` at the top of both Teams tabs: header "Players · N · M paid" (+ "K needed for X teams" for admins); admin add box (`PlayerPicker` over the whole list, taken = the night's entries with `takenLabel` "on the list", `onAdd` = `addPlayerToNight`); rows with name, Paid (admins: a 44px toggle button with `aria-pressed`; others: "✓ Paid" / "Not paid"), seat or "No team yet", and for admins ✕ with the in-page confirmation (on a team: the spec's line; paid: adds "They've paid."; buttons "Remove" / "Keep"). Hidden on a typed-name night.
- [ ] **Step 5: Run** `npm test`, `node t20.cjs`, `node t17.cjs` — Expected: PASS.
- [ ] **Step 6: Commit** — "The night's player list on the Teams tab".

### Task 3: Team boxes from the list; New tournament without teams

**Files:**
- Modify: `src/lib/names.ts`, `src/lib/names.test.ts`, `src/components/PlayerPicker.tsx`, `src/components/TeamPlayersFields.tsx`, `src/components/tournament/TeamsEditor.tsx`, `src/pages/NewTournament.tsx`, `src/data/api.ts` (`saveTeamPlayers` gains an optional list of ids to add to the list)
- Test: `check/t21.cjs`

**Interfaces:**
- Consumes: Task 1's `addEntry`, `addEntriesTo`, `addPlayerToNight`; Task 2's `TournamentData.entries`, `isTypedNight`.
- Produces:
  - `nightPickerOptions(night: Player[], all: Player[], typed: string): PickerOptions & { others: Player[] }` — `matches` from `night`; `others` = shared-list matches not on the night; `similar` and `add` judged against `all` (no "+ Add" when anyone on the shared list has the name key)
  - `PlayerPicker` optional props: `others?: Player[]`, `onPickOther?: (id: string) => Promise<void>`, `notPaid?: Set<string>`, `takenLabel` (Task 2). With `others`, options come from `nightPickerOptions`; others render under the heading "Add to tonight's list"; picking one awaits `onPickOther` then fills the box; an option or picked box in `notPaid` shows "not paid".
  - `TeamPlayersFields` passes `others`, `onPickOther`, `notPaid` through.
  - `saveTeamPlayers(t, seats, addToList?: { clubId: string; uid: string; ids: string[] })` — the entries in the same batch (Ruling 3)

- [ ] **Step 1: Write the failing unit tests** (`names.test.ts`): `nightPickerOptions` offers only night players in `matches`; a shared-list player not on the night appears in `others`, not `matches`; no `add` when the typed name belongs to a shared-list player; `add` for a brand-new name; `enterPick` on its result never picks from `others`.
- [ ] **Step 2: Write the failing browser check** `t21.cjs`: **Create tournament** has no team boxes and lands on the Teams tab; with 3 players on the list (1 unpaid), Edit teams suggests only them, the unpaid one marked "not paid"; typing a shared-list name shows "Add to tonight's list" and picking it adds them to the list unpaid; a brand-new name is added to both; Save teams; a second admin removes a player from the list while the first's editor holds them, and Save teams puts them back on the list unpaid (Review Focus 2); removing a player who's on A1 shows "… is on A1. Take them off the list and the team?" and keeps A1's scores; a typed-name night's Edit teams still searches the whole list.
- [ ] **Step 3: Run** `npm test` and `node t21.cjs` — Expected: FAIL.
- [ ] **Step 4: Implement** the above. TeamsEditor (not on typed-name nights): `players` = the night's players, `others` = everyone else, `notPaid` = unpaid entries, `onAdd` = `addPlayerToNight`, `onPickOther` = `addEntry`; Save passes the picked ids missing from the list. NewTournament drops the Teams card and navigates to `/t/{id}#teams`.
- [ ] **Step 5: Run** `npm test`, `node t21.cjs`, `node t20.cjs`, `node t7.cjs` (players page and picker), `node t14.cjs` (cup) and `node t15.cjs` (New tournament) — Expected: PASS; where an old check filled teams on the New tournament form, it now fills them through the night's list (the form no longer has team boxes).
- [ ] **Step 6: Commit** — "Teams are built from the night's list; New tournament no longer asks for teams".

### Task 4: Money tab and Finances from the list

**Files:**
- Modify: `src/lib/money.ts`, `src/lib/money.test.ts`, `src/data/hooks.ts` (`useClubEntries`), `src/pages/MoneyTab.tsx`, `src/pages/CupPage.tsx` / `TournamentPage.tsx` (pass `entries`), `src/pages/Finances.tsx`
- Test: `check/t22.cjs`

**Interfaces:**
- Consumes: Task 1's `Entry` and the `entries.clubId` index; Task 2's `TournamentData.entries`.
- Produces:
  - `listPayers(entries: Entry[], names: Map<string, string>): Payer[]` — one per entry, sorted by name, key = player id
  - `paidKeys(night: Pick<MoneyNight, "paid">, entries: Entry[]): string[]` — the paid entries' ids when there are entries, else `night.paid` (Ruling 1)
  - `useClubEntries(clubId: string | undefined): Entry[] | null` — `collectionGroup("entries") where clubId ==`, live
  - `MoneyTab` gains `entries: Entry[]`

- [ ] **Step 1: Write the failing unit tests**: `listPayers` sorted by name with "Unknown player" for a missing name; `paidKeys` uses entries when present (even if the money record has ticks) and the money record's ticks otherwise; `summarize` over nights whose `paid` came from `paidKeys` gives collected = fee × paid entries.
- [ ] **Step 2: Write the failing browser check** `t22.cjs` (money club seed): a night with a list of 3 (2 paid), fee 300 → Money tab "Paid 2 of 3 · Collected 600 · Owed 300", the unpaid name listed, no checkboxes, "Tick who paid on the Teams tab."; a night with players on teams, money ticks and no list still shows its tick boxes and counts them (Review Focus 5); a typed-name night keeps its ticks; Finances totals include both, and "Still owed" lists the list night's unpaid player.
- [ ] **Step 3: Run** `npm test` and `node t22.cjs` — Expected: FAIL.
- [ ] **Step 4: Implement**: Money tab on a night with a list: no ticks; the counts from `paidKeys`/`listPayers`; the unpaid names; the pointer line. Otherwise unchanged. Finances: `useClubEntries`, nights' `paid` replaced by `paidKeys` before `summarize`; "Still owed" from the list's unpaid entries on list nights, today's logic otherwise.
- [ ] **Step 5: Run** `npm test`, `node t22.cjs`, and the existing money checks (`t10` Money tab, `t11` Finances, `t12` club switcher) — Expected: PASS.
- [ ] **Step 6: Commit** — "Money tab and Finances count Paid from the night's list".

### Task 5: Carry-over, docs, full run, release

- [ ] Write the carry-over script (scratchpad, `carry-over-entries.cjs`, Omar's CLI sign-in): for every tournament that isn't a typed-name night, one entry per player on a used seat, `paid` = ticked in the night's money record, or `true` for Grand Padel Tournament (`kfHvMCpVDnPoHfV2CAls`, Omar's decision); `addedBy: "carry-over"`; never overwrite (`currentDocument.exists=false`). `--dry` prints the plan.
- [ ] Update `CLAUDE.md` (scope, file map, data model, rules summary, test counts), `docs/DATA_MODEL.md`, and the spec's status line.
- [ ] Run `npm test`, `npm run test:rules`, `npm run build`, checks t5–t22 — Expected: all pass.
- [ ] Commit, push, deploy rules + indexes + hosting; wait for the `entries.clubId` index; run the carry-over dry, then for real, and read it back (Grand Padel: 24 entries, all paid).
- [ ] Check as a guest on the live project: a night's entries are readable; adding or ticking one is refused.
