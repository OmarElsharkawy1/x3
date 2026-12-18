# Players (phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Teams are made of real players from a club-wide list with unique English names, picked with suggestions as you type, so phase 2 can rate each player.

**Architecture:**
- **Pure logic** lives in two small modules, both unit-tested:
  - `src/lib/names.ts`: name rules and picker matching.
  - `src/lib/teamPlayers.ts`: seat state and team labels.
- **Firestore writes** stay in `src/data/api.ts`. Name uniqueness is a lock document per club and name key, which the rules enforce. **Live reads** stay in `src/data/hooks.ts`.
- **UI:** a new `PlayerPicker` replaces the typed team box on New tournament and Teams → Edit teams. A new admin Players page lists, adds, renames and deletes players.

**Tech Stack:** React 19 + TypeScript, Vite 6, Firebase JS SDK v11 (Firestore), vitest, `@firebase/rules-unit-testing` against the Firestore emulator, Playwright (pre-installed) for browser checks.

**Spec:** `docs/superpowers/specs/2026-12-13-players-and-rankings-design.md`. This plan covers **phase 1 (Players)** only: data, rules and tests, the picker, the Players page, and team display.

## Global Constraints

- **Free plan:** stay on Spark. No Cloud Functions, no Storage; everything runs in the browser.
- **Duplicates:** the database itself must refuse a duplicate name, not just the screen.
- **Old tournaments:** those with typed team names keep showing them, with no data migration. A team with neither players nor a typed name keeps today's fallback, "Group A · Team 1".
- **Scoring:** entering a score stays one tap per side, exactly as today.
- **Names:** English letters, spaces, hyphens, apostrophes and dots; 2 to 40 characters; at least two words.
  - **Tidying:** trim, collapse repeated spaces, and capitalize the first letter of each word, leaving the rest as typed.
  - **Name key:** lower-case, then remove everything that isn't a–z or 0–9.
- **Team display:**
  - **Match cards:** full names on two lines.
  - **Everywhere else** (standings, team schedule table, tiebreak buttons, resting line, schedule image): short form, the first word plus the initial of the last word ("Omar E. & Mohamed H.").
  - **Collisions:** if two players in the same tournament would get the same short form, those two show their full names instead.
- **Picker:**
  - Suggestions match anywhere in the name key. Names whose words start with the typed text come first. At most 6 suggestions.
  - "Did you mean" shows at most 3 names.
  - Players already on another team are greyed with "in B3" and can't be picked.
  - A seat may be saved with 0, 1 or 2 players.
- **Confirmations** are shown in the page. Never use `confirm()`.
- **Layout:** tap targets at least 44px, no horizontal page scroll, and wide tables scroll inside their own box.
- **Copy** is plain and specific, and buttons say what they do. Brand colors and fonts as in `CLAUDE.md`.
- **Rules tests:** every rule or write-path change gets a test in `tests/rules/firestore.rules.test.ts`.
- **Commits** are made by path (`git commit -- <paths>`), end with the session's attribution trailers, and never name a model.
- **Out of scope for phase 1:** rating math, Finalize night, Recalculate, the Rankings page, the rating history, the finalized-night lock, and making club documents public.

## Review Focus

1. **Typing on an iPhone.** Expected: auto-capitalize and autocorrect don't rewrite a name, and tapping a suggestion or Add works the first time, even as the keyboard closes. Pinned in Task 5, Step 6.
2. **Adding a player with no connection.** A batched write never resolves offline. Expected: Add is disabled with "Adding a player needs a connection.", while picking existing players still works. Pinned in Task 5, Step 6.
3. **The same person picked twice**, in both boxes of one seat or in two seats. Expected: the second box shows them greyed "in A1" and refuses the pick. Pinned in Task 2 (`takenBy` test).
4. **A 40-character name on a 320px-wide phone.** Expected: it wraps inside the match card, and the page never scrolls sideways. Pinned in Task 6, Step 5.
5. **A rename or delete while a tournament page is open.** Expected: the new name appears without a reload, and a deleted player's ID shows "Unknown player" instead of breaking the page. Pinned in Task 2 (unknown ID test) and Task 6, Step 5.

---

### Task 1: Name rules and picker matching

**Files:**
- Modify: `src/lib/types.ts` (add `Player`)
- Create: `src/lib/names.ts`
- Test: `src/lib/names.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // types.ts
  export interface Player {
    id: string; name: string; nameKey: string; clubId: string;
    rating: number; ratedMatches: number; uid: string | null;
    createdBy: string; createdAt?: unknown;
  }
  // names.ts
  export function tidyName(raw: string): string
  export function nameKey(name: string): string
  export function checkName(raw: string): string | null      // error message, or null when valid
  export function shortName(name: string): string
  export interface PickerOptions {
    matches: Player[];                                      // ranked, at most 6
    similar: Player[];                                      // "Did you mean", at most 3, never repeats a match
    add: { name: string; error: string | null } | null;    // null when typed is blank or its key is taken
  }
  export function pickerOptions(players: Player[], typed: string): PickerOptions
  ```

- [ ] **Step 1: Write the failing tests** in `src/lib/names.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { checkName, nameKey, pickerOptions, shortName, tidyName } from "./names";
import type { Player } from "./types";

const P = (name: string, id = nameKey(name)): Player =>
  ({ id, name, nameKey: nameKey(name), clubId: "c", rating: 1000, ratedMatches: 0, uid: null, createdBy: "u" });
const club = ["Omar Elsharkawy", "Omar Elsayed", "Ali Hassan", "Mohamed Ahmed Hassan", "Karim Omar"].map((n) => P(n));
const names = (ps: Player[]) => ps.map((p) => p.name);

describe("names", () => {
  it("tidies spacing and capitalizes each word, keeping the rest as typed", () => {
    expect(tidyName("  omar   elsharkawy ")).toBe("Omar Elsharkawy");
    expect(tidyName("ronald mcDonald")).toBe("Ronald McDonald");
  });
  it("keys ignore case, spaces and punctuation", () => {
    expect(nameKey("Omar El-Sharkawy")).toBe("omarelsharkawy");
    expect(nameKey("omar  elsharkawy")).toBe("omarelsharkawy");
    expect(nameKey("O'Brien Jr.")).toBe("obrienjr");
  });
  it("accepts English first and family names only", () => {
    expect(checkName("Omar Elsharkawy")).toBeNull();
    expect(checkName("mary-jane o'brien")).toBeNull();
    expect(checkName("   ")).toBe("Type a name.");
    expect(checkName("Omar")).toBe("Add a family name, like Omar Elsharkawy.");
    expect(checkName("عمر الشرقاوي")).toBe("Use English letters only.");
    expect(checkName("Omar 2")).toBe("Use English letters only.");
    expect(checkName("A".repeat(20) + " " + "B".repeat(20))).toBe("Keep it to 40 characters.");
  });
  it("short form is the first name plus the last name's initial", () => {
    expect(shortName("Omar Elsharkawy")).toBe("Omar E.");
    expect(shortName("Mohamed Ahmed Hassan")).toBe("Mohamed H.");
  });
});

describe("picker options", () => {
  it("matches anywhere; names starting with it first, then other words, then mid-word", () => {
    expect(names(pickerOptions(club, "omar").matches)).toEqual(["Omar Elsayed", "Omar Elsharkawy", "Karim Omar"]);
    expect(names(pickerOptions(club, "has").matches)).toEqual(["Ali Hassan", "Mohamed Ahmed Hassan"]);
    expect(names(pickerOptions(club, "shark").matches)).toEqual(["Omar Elsharkawy"]);
    expect(names(pickerOptions(club, "omar els").matches)).toEqual(["Omar Elsayed", "Omar Elsharkawy"]);
  });
  it("shows at most 6 matches", () => {
    const many = Array.from({ length: 8 }, (_, i) => P(`Ahmed ${"Abcdefgh"[i]}ly`));
    expect(pickerOptions(many, "ahmed").matches).toHaveLength(6);
  });
  it("offers Add with the tidied name, unless the name already exists", () => {
    expect(pickerOptions(club, "omar el-sharkawy").add).toBeNull();
    expect(names(pickerOptions(club, "omar el-sharkawy").matches)).toEqual(["Omar Elsharkawy"]);
    expect(pickerOptions(club, "tarek  fahmy").add).toEqual({ name: "Tarek Fahmy", error: null });
    expect(pickerOptions(club, "tarek").add).toEqual({ name: "Tarek", error: "Add a family name, like Omar Elsharkawy." });
    expect(pickerOptions(club, "  ")).toEqual({ matches: [], similar: [], add: null });
  });
  it("did you mean: a close spelling, or the same first and last name", () => {
    expect(names(pickerOptions(club, "Omar Elsharkawi").similar)).toEqual(["Omar Elsharkawy"]);
    expect(names(pickerOptions(club, "Mohamed Hassan").similar)).toEqual(["Mohamed Ahmed Hassan"]);
    expect(pickerOptions(club, "Omar Els").similar).toEqual([]); // both Omars are already matches
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/lib/names.test.ts`
Expected: FAIL, because `./names` can't be resolved.

- [ ] **Step 3: Add `Player` to `src/lib/types.ts` and implement `src/lib/names.ts`**
  - **`checkName`:** tidy first, then check in this order: blank, letters (`/^[A-Za-z .'-]+$/`), length over 40, then at least two words containing a letter. Use the messages exactly as in the test.
  - **Match rank:** 0 if the player's key starts with the typed key; 1 if the key of the player's words from word *i* onward (for some *i* > 0) starts with it; 2 if the typed key appears elsewhere in the key. Ties are sorted by name.
  - **`similar`:** keys within an edit distance of 2 of the typed key (a small Levenshtein helper in the same file), or the same first word and the same last word, compared by key. Leave out exact key matches and anything already in `matches`.

- [ ] **Step 4: Run them to verify they pass**

Run: `npx vitest run src/lib/names.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git commit -m "Add player name rules and picker matching" -- src/lib/types.ts src/lib/names.ts src/lib/names.test.ts
```

(First `git add` the new files. Every commit in this plan follows the same pattern.)

---

### Task 2: Seat state and team labels

**Files:**
- Create: `src/lib/teamPlayers.ts`
- Test: `src/lib/teamPlayers.test.ts`

**Interfaces:**
- Consumes: `Player`, `shortName` (Task 1); `Team`, `TeamsPerGroup` (`types.ts`).
- Produces:
  ```ts
  export type SeatPlayers = Record<string, [string | null, string | null]>;   // "A1" → two boxes
  export function fromTeams(teams: Team[]): SeatPlayers
  export function toPlayerIds(values: SeatPlayers, n: TeamsPerGroup): Record<string, string[]>  // seats with slot ≤ n only, empty boxes dropped
  export function takenBy(values: SeatPlayers, n: TeamsPerGroup, seat: string, box: 0 | 1): Map<string, string> // playerId → seat
  export interface TeamLabel { lines: string[]; short: string }
  export function teamLabels(teams: Team[], players: Map<string, Player>): Record<string, TeamLabel>
  export function labelFor(labels: Record<string, TeamLabel>, id: string | null): TeamLabel | null
  ```

- [ ] **Step 1: Write the failing tests** in `src/lib/teamPlayers.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { fromTeams, labelFor, takenBy, teamLabels, toPlayerIds } from "./teamPlayers";
import { nameKey } from "./names";
import type { Player, Team } from "./types";

// Same helper as in names.test.ts (don't import a test file: its tests would run twice).
const P = (name: string, id = nameKey(name)): Player =>
  ({ id, name, nameKey: nameKey(name), clubId: "c", rating: 1000, ratedMatches: 0, uid: null, createdBy: "u" });

const players = new Map(
  [P("Omar Elsharkawy", "p1"), P("Ali Hassan", "p2"), P("Omar Elsayed", "p3"), P("Mohamed Ahmed Hassan", "p4")].map((p) => [p.id, p]),
);
const team = (id: string, extra: Partial<Team> = {}): Team => ({ id, group: id[0] as "A" | "B", slot: +id.slice(1), name: "", ...extra });

describe("seats", () => {
  it("round-trips teams, dropping empty boxes and seats beyond the format", () => {
    expect(fromTeams([team("A1", { playerIds: ["p1", "p2"] }), team("A2", { playerIds: ["p3"] }), team("A3")]))
      .toEqual({ A1: ["p1", "p2"], A2: ["p3", null], A3: [null, null] });
    expect(toPlayerIds({ A1: [null, "p2"], A2: [null, null], A5: ["p1", null] }, 4)).toEqual({ A1: ["p2"], A2: [] });
  });
  it("lists every other box's player with its seat, so nobody is picked twice", () => {
    const v = { A1: ["p1", "p2"], B3: ["p3", null], A5: ["p4", null] } as const;
    expect(takenBy(v as any, 4, "A1", 0)).toEqual(new Map([["p2", "A1"], ["p3", "B3"]]));
  });
});

describe("team labels", () => {
  it("full names on lines, short forms joined with &", () => {
    expect(teamLabels([team("A1", { playerIds: ["p2", "p4"] })], players).A1)
      .toEqual({ lines: ["Ali Hassan", "Mohamed Ahmed Hassan"], short: "Ali H. & Mohamed H." });
  });
  it("players whose short forms collide in the tournament show full names", () => {
    const L = teamLabels([team("A1", { playerIds: ["p1", "p2"] }), team("B1", { playerIds: ["p3"] })], players);
    expect(L.A1.short).toBe("Omar Elsharkawy & Ali H.");
    expect(L.B1).toEqual({ lines: ["Omar Elsayed"], short: "Omar Elsayed" });
  });
  it("players win over an old typed name; old names and empty seats look as today", () => {
    const L = teamLabels([team("A1", { name: "Omar & Ali", playerIds: ["p2"] }), team("A2", { name: "Omar & Ali" }), team("A3")], players);
    expect(L.A1.short).toBe("Ali H.");
    expect(L.A2).toEqual({ lines: ["Omar & Ali"], short: "Omar & Ali" });
    expect(L.A3).toEqual({ lines: ["Group A · Team 3"], short: "Group A · Team 3" });
    expect(labelFor(L, "B4")).toEqual({ lines: ["Group B · Team 4"], short: "Group B · Team 4" });
    expect(labelFor(L, null)).toBeNull();
  });
  it("a deleted or not-yet-loaded player shows as Unknown player", () => {
    expect(teamLabels([team("A1", { playerIds: ["gone", "p2"] })], players).A1)
      .toEqual({ lines: ["Unknown player", "Ali Hassan"], short: "Unknown player & Ali H." });
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/lib/teamPlayers.test.ts`
Expected: FAIL, because `./teamPlayers` can't be resolved.

- [ ] **Step 3: Implement `src/lib/teamPlayers.ts`**
  - **Collisions:** work out each player's `shortName` across all distinct player IDs on all teams. Any short form held by two or more different players uses the full name.
  - **`takenBy`:** only counts seats with slot ≤ `n`.

- [ ] **Step 4: Run them to verify they pass**

Run: `npx vitest run src/lib/teamPlayers.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit** `src/lib/teamPlayers.ts` and `src/lib/teamPlayers.test.ts` with the message "Add seat state and team labels for players".

---

### Task 3: Players in the database (rules, writes, tests)

**Files:**
- Modify: `firestore.rules`, `firestore.indexes.json`, `src/data/api.ts`, `docs/DATA_MODEL.md`
- Test: `tests/rules/firestore.rules.test.ts`

**Interfaces:**
- Consumes: `Player`, `tidyName`, `nameKey`, `checkName` (Task 1).
- Produces (in `api.ts`):
  ```ts
  export class NameTakenError extends Error { constructor(public playerId: string) }
  export class PlayerOnTeamError extends Error { constructor(public tournamentName: string, public date: string) }
  export async function addPlayer(clubId: string, uid: string, rawName: string): Promise<Player>
  export async function renamePlayer(p: Player, rawName: string): Promise<Player>
  export async function deletePlayer(p: Player): Promise<void>
  ```
  - All three throw `Error(checkName(raw))` for an invalid name.
  - `addPlayer` and `renamePlayer` throw `NameTakenError` when the key is taken.
  - `deletePlayer` throws `PlayerOnTeamError` when the player is on any team.

- [ ] **Step 1: Write the failing tests.** Add a `describe("players", …)` block to `tests/rules/firestore.rules.test.ts`, using the existing `startClub`, `addAdmin`, `as`, `asGuest`, `peek` and `count` helpers. Import `writeBatch` from `firebase/firestore` and `assertFails` as today. Each line below is one `it`, with its assertions.
  - **"an admin adds a player: the player and the name lock are saved"**
    - `addPlayer(clubId, OMAR.uid, "  omar   elsharkawy ")` resolves to an object matching `{ name: "Omar Elsharkawy", nameKey: "omarelsharkawy", clubId, rating: 1000, ratedMatches: 0, uid: null }`.
    - `peek("clubs/<clubId>/playerNames/omarelsharkawy")` equals `{ playerId: p.id }`.
  - **"the same name can't be added twice, even written differently"**
    - Omar adds "Omar Elsharkawy".
    - Sara, an invited admin, adding `"omar el-sharkawy"` rejects with `{ playerId: <Omar's player id> }` (a `NameTakenError`).
    - `count("players") === 1`.
  - **"the database itself refuses a second player with a taken name"**
    - After `addPlayer(…, "Ali Hassan")`, a hand-made `writeBatch` sets the lock `alihassan` → a new ID, and that player `{ name: "Ali Hassan", nameKey: "alihassan", clubId, rating: 1000, ratedMatches: 0, uid: null, createdBy: "omar" }`.
    - `assertFails(batch.commit())`.
  - **"a new player's key must match its name, start at 1000, and hold its lock"**
    - Three hand-made batches each fail with `assertFails`:
      - nameKey `"someoneelse"` with a matching lock;
      - `rating: 1500`;
      - the player set without the lock.
  - **"an admin renames a player; the old name is freed and the new one locked"**
    - Add "Omar Elsharkawi", then `renamePlayer(p, "Omar Elsharkawy")` returns the same `id`.
    - The old lock is `undefined`, and the new lock is `{ playerId: p.id }`.
    - `addPlayer(…, "Omar Elsharkawi")` now succeeds.
  - **"renaming to a taken name fails and changes nothing"**
    - Rejects with `{ playerId: <other id> }`.
    - `peek` of the player still shows the old name.
  - **"changing only capitals keeps the lock"**
    - `renamePlayer(p, "ronald mcDonald")` after adding "Ronald Mcdonald": the name becomes `"Ronald McDonald"`.
    - The lock `ronaldmcdonald` still points to `p.id`.
  - **"a name lock can't be removed while its player still holds it":** `assertFails(deleteDoc(lockRef))`.
  - **"an admin deletes a player who never played and isn't on a team":** afterwards both the player and the lock are `undefined`, and the name can be added again.
  - **"a player on a team can't be deleted"**
    - `createTournament(…, { ...newTournament(4), teamPlayers: { A1: [p.id] } })`.
    - `deletePlayer(p)` rejects with `{ tournamentName: "Thursday night", date: "2026-12-10" }`.
  - **"a player with rated matches can't be deleted"**
    - Set `ratedMatches: 3` with the rules off, then `assertFails(api.deletePlayer({ ...p, ratedMatches: 3 }))`.
  - **"guests can read players, but not the club's name locks"**
    - As a guest, `getDocs(query(collection(db, "players"), where("clubId", "==", clubId)))` returns 1 doc.
    - Reading the lock fails.
  - **"outsiders and other clubs' admins can't add, rename or delete players"**
    - Eve (signed in, no club) and Sara as owner of her own club (`startClub(SARA)`) each get `assertFails` on `addPlayer` into Omar's club, and on `renamePlayer` and `deletePlayer` of Omar's player.
  - **"a player can't move to another club":** `assertFails(updateDoc(playerRef, { clubId: "club-sara" }))`.

- [ ] **Step 2: Run them to verify they fail**

Run: `npm run test:rules`
Expected: the new `players` tests FAIL (`api.addPlayer is not a function`). The existing 31 still pass.

- [ ] **Step 3: Add the rules to `firestore.rules`**

Add the two helpers next to the other functions. Put `playerNames` inside `match /clubs/{clubId}`, and the rest at the top level:

```
    // A name is unique within a club: its lock is clubs/{clubId}/playerNames/{nameKey}.
    function nameLockedBy(clubId, key, playerId) {
      return getAfter(/databases/$(database)/documents/clubs/$(clubId)/playerNames/$(key)).data.playerId == playerId;
    }
    function validName(d) {
      return d.name is string && d.name.size() >= 2 && d.name.size() <= 40
        && d.name.matches("^[A-Za-z .'-]+$")
        && d.nameKey == d.name.lower().replace("[^a-z0-9]", "") && d.nameKey.size() > 0;
    }

      match /playerNames/{nameKey} {          // inside clubs/{clubId}
        allow read: if isAdmin(clubId);
        allow create: if isAdmin(clubId)
          && getAfter(/databases/$(database)/documents/players/$(request.resource.data.playerId)).data.nameKey == nameKey
          && getAfter(/databases/$(database)/documents/players/$(request.resource.data.playerId)).data.clubId == clubId;
        // Freed only by renaming or deleting its player in the same batch. No updates.
        allow delete: if isAdmin(clubId) && (
          !existsAfter(/databases/$(database)/documents/players/$(resource.data.playerId))
          || getAfter(/databases/$(database)/documents/players/$(resource.data.playerId)).data.nameKey != nameKey);
      }

    // One global player list (the roadmap's shape). Public: rankings are shared by link.
    match /players/{playerId} {
      allow read: if true;
      allow create: if isAdmin(request.resource.data.clubId) && validName(request.resource.data)
        && request.resource.data.rating == 1000 && request.resource.data.ratedMatches == 0
        && request.resource.data.uid == null && request.resource.data.createdBy == request.auth.uid
        && nameLockedBy(request.resource.data.clubId, request.resource.data.nameKey, playerId);
      allow update: if isAdmin(resource.data.clubId)
        && request.resource.data.clubId == resource.data.clubId && validName(request.resource.data)
        && (request.resource.data.nameKey == resource.data.nameKey
            || nameLockedBy(resource.data.clubId, request.resource.data.nameKey, playerId));
      allow delete: if isAdmin(resource.data.clubId) && resource.data.ratedMatches == 0;
    }

    // "Which teams is this player on?" (Players page → Delete). Teams are public already.
    match /{path=**}/teams/{teamId} {
      allow read: if true;
    }
```

In `firestore.indexes.json`, add a `fieldOverrides` entry for collection group `teams`, field `playerIds`:
- keep the four default COLLECTION indexes: ascending, descending, and `arrayConfig: CONTAINS`;
- add `{ "arrayConfig": "CONTAINS", "queryScope": "COLLECTION_GROUP" }`.

- [ ] **Step 4: Implement `addPlayer`, `renamePlayer` and `deletePlayer` in `src/data/api.ts`**
  - **`addPlayer`:**
    1. Read the lock with `getDocFromServer`. If it exists, throw `NameTakenError(lock.playerId)`.
    2. In one `writeBatch`, set the lock to `{ playerId }` and the new `players` doc. The player has `createdAt: serverTimestamp()` and `createdBy: uid`.
    3. If the commit fails with `permission-denied`, read the lock from the server again. If it now exists, throw `NameTakenError`. Otherwise rethrow.
    4. Return the `Player` (without `createdAt`).
  - **`renamePlayer`:**
    - Same key: `updateDoc` the `name` only.
    - Different key: check the new lock as in `addPlayer`. Then one batch deletes the old lock, sets the new lock and updates `{ name, nameKey }`. A failed commit is handled the same way.
  - **`deletePlayer`:**
    1. Run `getDocsFromServer(query(collectionGroup(db, "teams"), where("playerIds", "array-contains", p.id), limit(1)))`.
    2. On a hit, read the parent tournament and throw `PlayerOnTeamError(name, date)`.
    3. Otherwise, one batch deletes the lock and the player.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm run test:rules`
Expected: all tests PASS (31 existing + 14 new). If a batch fails only because of the 20-lookups-per-request limit, split the batch rather than loosening a rule.

- [ ] **Step 6: Document the new data** in `docs/DATA_MODEL.md` under "Used now":
  - `players/{playerId}` (fields as in the spec's data model);
  - `clubs/{clubId}/playerNames/{nameKey}`;
  - teams' `playerIds`.

  Remove the "(future)" note on `playerIds`.

- [ ] **Step 7: Commit** `firestore.rules`, `firestore.indexes.json`, `src/data/api.ts`, `tests/rules/firestore.rules.test.ts` and `docs/DATA_MODEL.md` with the message "Add players with a per-club unique name lock".

---

### Task 4: Teams made of players (writes and tests)

**Files:**
- Modify: `src/data/api.ts`, `tests/rules/firestore.rules.test.ts`

**Interfaces:**
- Consumes: `addPlayer` (Task 3).
- Produces:
  ```ts
  export interface NewTournament { name; date; startTime; matchMinutes; teamsPerGroup;
    teamPlayers: Record<string, string[]> }     // replaces teamNames; seats not listed get []
  export async function saveTeamPlayers(tid: string, seats: Record<string, string[]>): Promise<void> // replaces saveTeamNames
  // resetTeams(t) now also sets playerIds: [] on all 10 seats
  ```
  - `createTournament` writes every seat as `{ group, slot, name: "", playerIds }`.
  - `saveTeamPlayers` updates only the seats it's given, plus `updatedAt` on the tournament, in one batch. It doesn't touch `name`.

- [ ] **Step 1: Update the tests first**
  - **`newTournament()`:** the helper uses `teamPlayers: {}`.
  - **Outsider test** (the old `saveTeamNames(tid, { A1: "Hacked" })`): becomes `saveTeamPlayers(tid, { A1: ["x"] })`, still `assertFails`.
  - **Admin edit** (`saveTeamNames(tid, { A1: "New name", B2: "Other" })`): becomes `saveTeamPlayers(tid, { A1: [p1.id], B2: [] })`, still `assertSucceeds`.
  - **Reset test on the 10-team format:**
    - Create two players first and pass `teamPlayers: { A1: [p1.id, p2.id] }`.
    - After `clearScores`, `peek("…/teams/A1")` matches `{ playerIds: [p1.id, p2.id] }`.
    - After `resetTeams`, it matches `{ name: "", playerIds: [] }`.
  - **New test, "teams are made of players and changing them keeps the scores":**
    1. Create the tournament with `teamPlayers: { A1: [p1.id, p2.id] }`. `peek` A1 matches `{ name: "", playerIds: [p1.id, p2.id] }`, and B1 matches `{ playerIds: [] }`.
    2. Save a score on `A-r0-0`.
    3. `saveTeamPlayers(tid, { A1: [p2.id], B1: [p1.id] })` saves both seats.
    4. The score on `A-r0-0` is unchanged.

- [ ] **Step 2: Run them to verify they fail**

Run: `npm run test:rules`
Expected: FAIL (`api.saveTeamPlayers is not a function`).

- [ ] **Step 3: Implement the changes in `src/data/api.ts`**
  - Replace `teamNames` with `teamPlayers` in `createTournament`.
  - Add `saveTeamPlayers` and remove `saveTeamNames`.
  - Make `resetTeams` set `{ name: "", playerIds: [] }`.
  - Update the `resetTeams` doc comment to "Clears every player, name and score."

- [ ] **Step 4: Run them to verify they pass**

Run: `npm run test:rules`
Expected: all PASS.

- [ ] **Step 5: Commit** `src/data/api.ts` and `tests/rules/firestore.rules.test.ts` with the message "Store teams as player IDs". The build is still red until Task 5 swaps the screens, which is expected. Don't deploy between tasks.

---

### Task 5: The player picker on New tournament and Edit teams

**Files:**
- Create: `src/components/PlayerPicker.tsx`, `src/components/TeamPlayersFields.tsx`, `src/devAuth.ts`
- Modify: `src/data/hooks.ts`, `src/pages/NewTournament.tsx`, `src/pages/TournamentPage.tsx` (TeamsTab only), `src/main.tsx`, `src/styles.css`
- Delete: `src/components/TeamNameFields.tsx`

**Interfaces:**
- Consumes:
  - `pickerOptions`, `checkName` (Task 1);
  - `SeatPlayers`, `fromTeams`, `toPlayerIds`, `takenBy` (Task 2);
  - `addPlayer`, `NameTakenError` (Task 3);
  - `saveTeamPlayers`, `NewTournament.teamPlayers` (Task 4);
  - `useOnline` (existing).
- Produces:
  ```ts
  // hooks.ts: live, sorted by name; null while loading
  export function useClubPlayers(clubId: string | undefined): Player[] | null
  // PlayerPicker.tsx
  export default function PlayerPicker(props: {
    inputId: string; label: string; value: string | null; players: Player[];
    taken: Map<string, string>; online: boolean;
    onChange: (playerId: string | null) => void; onAdd: (name: string) => Promise<Player>;
  }): JSX.Element
  // TeamPlayersFields.tsx
  export default function TeamPlayersFields(props: {
    n: TeamsPerGroup; values: SeatPlayers; onChange: (v: SeatPlayers) => void;
    players: Player[]; online: boolean; onAdd: (name: string) => Promise<Player>;
    hints?: Record<string, string>;   // seat → old typed name, shown as "was: …"
  }): JSX.Element
  // devAuth.ts: emulator-only test sign-in
  export async function devSignIn(email: string, name: string): Promise<string>  // returns uid
  ```

- [ ] **Step 1: Add `useClubPlayers`** to `src/data/hooks.ts`.
  - A live `onSnapshot` on `query(collection(db, "players"), where("clubId", "==", clubId))`, sorted by `name` in the client. No index is needed.

- [ ] **Step 2: Build `PlayerPicker`**
  - **With a value:** show the player's name with a ✕ button (`aria-label="Remove <name>"`) that calls `onChange(null)`.
  - **Without a value:** show a text input with `autoComplete="off"`, `autoCorrect="off"`, `autoCapitalize="words"`, `spellCheck={false}` and placeholder "Player 1" or "Player 2".
  - **The option list,** while the input is focused and not blank, in this order:
    1. The `matches`. A taken player shows greyed with "in A1", has `aria-disabled`, and does nothing when tapped.
    2. A "Did you mean" heading with the `similar` players, if there are any.
    3. The Add row: **+ Add "<name>" as a new player**. When `add.error` is set, it's disabled and shows the error. When offline, it's disabled with "Adding a player needs a connection.". While it runs, it reads "Adding…".
  - **Taps that survive the keyboard closing:** every option is a `<button type="button">` with `onPointerDown={(e) => e.preventDefault()}`, so the input doesn't lose focus before the tap lands. The action runs in `onClick`.
  - **Enter key:** with exactly one enabled match, Enter picks it.
  - **A name added by someone else just before:** on `NameTakenError`, show "That name is taken." with a button **Use <name>** that calls `onChange(err.playerId)`. The name comes from `players`, or the typed text if that list hasn't caught up yet.

- [ ] **Step 3: Build `TeamPlayersFields`** and use it on both screens. Delete `TeamNameFields.tsx`.
  - **Layout:** one column per group, as `TeamNameFields` has today. Each seat label (A1…) has two `PlayerPicker`s, and `taken` comes from `takenBy(values, n, seat, box)`. The hint shows under the boxes as "was: <name>".
  - **`NewTournament.tsx`:**
    - The "Team names" card becomes "Teams", with "You can leave these empty and fill them in later."
    - Submit passes `teamPlayers: toPlayerIds(values, n)`.
    - `onAdd` is `(name) => addPlayer(clubId, uid, name)`.
  - **`TeamsTab` in `TournamentPage.tsx`:**
    - **Opening Edit teams:** fills the state with `fromTeams(teams)`, and the hints with every seat that has a `name` but no `playerIds`.
    - **Save** calls `saveTeamPlayers(t.id, toPlayerIds(values, n))`.
    - **Club list:** comes from `useClubPlayers(isAdmin ? t.clubId : undefined)`.
    - **`uid`:** pass it in as a prop.
    - **Copy:**
      - The reset confirmation reads "Remove all players and scores?".
      - The format confirmation reads "…This clears all scores. Players stay.".
      - The note under the fields reads "Changing a team's players keeps its scores.".

- [ ] **Step 4: Add the emulator-only sign-in** for browser checks.
  - **`src/devAuth.ts`:** `devSignIn` calls `signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true, name })))` and returns the uid.
  - **`src/main.tsx`:** `if (usingEmulators) import("./devAuth").then((m) => ((window as any).x3DevSignIn = m.devSignIn));`
  - It does nothing against real Firebase, which rejects unsigned tokens.

- [ ] **Step 5: Type-check and run the unit tests**

Run: `npm run build && npm test`
Expected: the build succeeds and all unit tests pass.

- [ ] **Step 6: Check it in a browser.** Each item below is one check. Write the Playwright script in the scratchpad, not the repo.
  - **Setup:**
    1. Put `VITE_USE_EMULATORS=true` in `.env.local`, which git ignores.
    2. Start `npx firebase emulators:start --only auth,firestore --project demo-x3-padel` and `npx vite --port 5173` in the background.
    3. Seed through the emulator's REST API with the header `Authorization: Bearer owner`, which bypasses the rules:
       - `clubs/club1` `{ name: "SH-Court", ownerUid: "seed" }`;
       - `invites/omar@example.com` `{ clubId: "club1", role: "admin", email: "omar@example.com" }`;
       - players "Omar Elsharkawy", "Omar Elsayed" and "Ali Hassan", each with its lock.
    4. Open the app with `devices["iPhone 13"]`, run `await page.evaluate(() => x3DevSignIn("omar@example.com", "Omar"))`, and reload. The admin's home page shows.
  - **Suggestions:** on New tournament, A1 box 1, type "oma". Both Omars are listed first, then the Add row. Tap "Omar Elsharkawy": it becomes the chosen name.
  - **Taken players:** in A1 box 2 and in B1 box 1, type "omar". "Omar Elsharkawy" is greyed "in A1", and tapping it does nothing.
  - **Adding a player:** type "tarek  fahmy" and tap **+ Add "Tarek Fahmy" as a new player**. The chip shows "Tarek Fahmy", and the player exists in the emulator.
  - **Offline:** `context.setOffline(true)`, then type "Karim Adel". The Add row is disabled with "Adding a player needs a connection.", and "Ali Hassan" can still be picked. Then `setOffline(false)`.
  - **Create and edit:** tap Create tournament. On the Teams tab, open Edit teams: the chosen players are shown. Change one and save. The team schedule table still lists every seat.

  Expected: every check above holds, and the console shows no errors.

- [ ] **Step 7: Commit** the files listed under **Files** (`git rm` the deleted one) with the message "Pick team players with suggestions and add new players on the spot".

---

### Task 6: Show players' names on the tournament page and schedule image

**Files:**
- Modify: `src/data/hooks.ts`, `src/pages/TournamentPage.tsx`, `src/lib/exportImage.ts`, `src/styles.css`

**Interfaces:**
- Consumes: `teamLabels`, `labelFor`, `TeamLabel` (Task 2).
- Produces:
  ```ts
  // hooks.ts: live by ID, so a rename shows without a reload
  export function useTeamPlayers(teams: Team[]): { players: Map<string, Player>; loading: boolean }
  // exportImage.ts
  export async function renderScheduleImage(t: Tournament, teams: Team[], matches: Match[], labels: Record<string, TeamLabel>): Promise<Blob>
  ```

- [ ] **Step 1: Add `useTeamPlayers`.**
  - **Query:** the distinct player IDs on `teams`, sorted. Listen with `onSnapshot(query(collection(db, "players"), where(documentId(), "in", ids)))`.
  - **Limit:** at most 20 IDs fit one `in` query of 30.
  - **Re-subscribing:** only when the joined ID list changes.
  - **No IDs:** return `{ players: new Map(), loading: false }`.

- [ ] **Step 2: Use the labels on `TournamentPage`.**
  - **Loading:** wait for `data.loading || teamPlayers.loading`.
  - **Labels:** compute `labels` with `useMemo(() => teamLabels(data.teams, teamPlayers.players), …)`. Replace the `teamName` helper with `labelFor(labels, id)`.
  - **Match cards:** each side renders `label.lines` as separate block lines (`.side .name .line { display: block }`). The score input's `aria-label` uses `short`.
  - **`short` everywhere else:** the resting line, standings rows (instead of `r.name || teamName(...)`), the team schedule table (team and opponent), and the tiebreak buttons.
  - **Champion banner:** `lines.join(" & ")`.

- [ ] **Step 3: Pass `labels` into `renderScheduleImage`.** Its `name(id)` becomes `labelFor(labels, id)?.short ?? ""`. Everything else in the image is unchanged.

- [ ] **Step 4: Type-check and run the unit tests**

Run: `npm run build && npm test`
Expected: the build succeeds and all unit tests pass.

- [ ] **Step 5: Check it in a browser,** with the same setup as Task 5, Step 6.
  - **Seed:**
    - a tournament where A1 has players "Omar Elsharkawy" and "Mohamed Ahmed Hassan", B1 has "Omar Elsayed", and A2 has the old typed name "Old Team";
    - players with 40-character names, "Abdelrahman Mohamed Abdelaziz Elshafei" and one more of 40 characters, on seat A3.
  - **As a guest at 320×640:**
    - A1's match card shows both full names on two lines.
    - The standings show "Omar Elsharkawy & Mohamed H.", because Omar's short form collides with Omar Elsayed's.
    - A2 shows "Old Team".
    - The 40-character names wrap inside their card.
    - `document.documentElement.scrollWidth <= 320`.
  - **Live rename:** keep the page open. From a second, signed-in admin context, `renamePlayer` "Omar Elsayed" to "Omar Elsayed Fahmy". The guest page shows the new name within 2 seconds, without a reload.
  - **Schedule image:** tap Schedule image. A PNG downloads, and the console shows no errors.

  Expected: every check above holds.

- [ ] **Step 6: Commit** the files listed under **Files** with the message "Show players' names on tournaments and the schedule image".

---

### Task 7: The Players page

**Files:**
- Create: `src/pages/Players.tsx`
- Modify: `src/App.tsx`, `src/styles.css`, `CLAUDE.md`

**Interfaces:**
- Consumes:
  - `useClubPlayers` (Task 5);
  - `addPlayer`, `renamePlayer`, `deletePlayer`, `NameTakenError`, `PlayerOnTeamError` (Task 3);
  - `pickerOptions`, `checkName`, `tidyName` (Task 1);
  - `useOnline`.

- [ ] **Step 1: Build `src/pages/Players.tsx`** at route `/players`.
  - **Access:** admins only. It redirects to `/` like `Admins.tsx`.
  - **Header:** club name label, then `<h1>Players</h1>`.
  - **Add card:**
    - An input "Full name" and an **Add player** button.
    - Below it, live as you type: the `checkName` error, any "Did you mean" names from `pickerOptions(...).similar`, or "<name> is already a player." when `add` is null and the key exists.
    - Offline, the button is disabled with "Adding a player needs a connection.".
    - On success, it shows "Added <name>" and clears the input.
  - **Search box:** "Search players", which filters with `pickerOptions(players, q).matches` without the 6-item limit. Pass the full list when the box is blank.
  - **Rows:**
    - The name and a muted line "<rating rounded> · <ratedMatches> matches".
    - **Rename** opens an inline input with **Save** and **Cancel**. `NameTakenError` shows "<other name> already has that name."
    - **Delete** shows only when `ratedMatches === 0`, with an in-page confirmation: "Delete <name>?" **Delete** / **Keep**.
    - `PlayerOnTeamError` shows "<name> is on a team in <tournament> (<d Mon>). Take them off that team first."

- [ ] **Step 2: Wire it up** in `App.tsx`. Add `<Route path="/players" element={<Players />} />`, and a **Players** link in the top bar before **Admins**, shown under the same condition.

- [ ] **Step 3: Update `CLAUDE.md`.**
  - **v0.1 scope:** add "Players: a club-wide list with unique English names, picked per team with suggestions; Players page for admins."
  - **File map:** add `names.ts`, `teamPlayers.ts`, `PlayerPicker`, `TeamPlayersFields` and `Players`. Remove `TeamNameFields`.
  - **Data model:** add `players` and `playerNames`.
  - **Rules summary:** players and the name lock.
  - **Test count:** update it.

- [ ] **Step 4: Type-check and run the unit tests**

Run: `npm run build && npm test`
Expected: the build succeeds and all unit tests pass.

- [ ] **Step 5: Check it in a browser,** with the same setup as Task 5, Step 6.
  - **Add:** typing "Omar Elsharkawi" lists "Omar Elsharkawy" under Did you mean. Adding "Hany Salah" shows "Added Hany Salah", and the name appears in the list.
  - **Rename:** renaming "Hany Salah" to "Ali Hassan" shows "Ali Hassan already has that name.". Renaming it to "Hany Salah Eldin" succeeds.
  - **Delete:** deleting a player who is on a team shows the "is on a team in …" message. Deleting "Hany Salah Eldin" removes them.
  - **Layout:** at 320px wide, nothing scrolls sideways.

  Expected: every check above holds.

- [ ] **Step 6: Commit** `src/pages/Players.tsx`, `src/App.tsx`, `src/styles.css` and `CLAUDE.md` with the message "Add the Players page".

---

### Task 8: Final check

- [ ] **Step 1: Run everything**

Run: `npm test && npm run test:rules && npm run build`
Expected: all unit tests pass, all rules tests pass (31 existing + 15 new), and the build succeeds.

- [ ] **Step 2:** Stop the emulators and the dev server you started. Delete `.env.local`, then push the branch.

**Going live (after Omar merges):** deploying the new rules, the `teams.playerIds` index and the app needs a Firebase sign-in, because the CLI was signed out. Ask Omar for a new sign-in code (`npx firebase login --no-localhost`), then run `npm run deploy`. Afterwards, check that guests can read `players` and can't read `playerNames`. Phase 2 (rankings) gets its own plan once phase 1 is live.
