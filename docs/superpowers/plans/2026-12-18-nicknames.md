# Nicknames Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each player can have an optional nickname that shows in place of "Ahmed A." everywhere the short form shows.

**Architecture:** One optional field `players/{id}.nickname`. `teamLabels()` shows the nickname instead of `shortName()`, with the night's clash fallback keyed on what would show. `renamePlayer()` saves name and nickname in one write; the rename rule allows `nickname` in the same format. Uniqueness is checked in the app against the shared list.

**Tech Stack:** React 19 + TS, Firestore rules, vitest, `@firebase/rules-unit-testing`, Playwright checks.

**Spec:** `docs/superpowers/specs/2026-12-18-nicknames-design.md`

## Global Constraints

- Nickname: tidied with `tidyName()`; English letters, digits, spaces and `. ' -`, at least one letter; at most 15 characters; empty = none.
- Refused when `nameKey(nickname)` equals another player's nickname key, another player's `nameKey(shortName(name))`, or another player's `nameKey`.
- Shown as just the nickname where the short form shows; match cards, rankings, history and the night's list keep full names.
- Any club's admin can set it (the rename rule's `canEditPlayer`).
- Tap targets ≥ 44px, no horizontal scroll at 320px, in-page messages only.

## Review Focus

1. A nickname equal to another player's short form when both play one night: both show full names. (Task 1 test)
2. Clearing the box removes the nickname: the field is deleted, the short form returns. (Task 2 test)
3. A rename and a nickname change saved together: one write, both land. (Task 2 test)
4. An app that hasn't updated renames a player who has a nickname: the nickname stays. (Task 2 test: a rename without the nickname argument keeps it)
5. A hand-made write of a 16-character or punctuation-only nickname: the database refuses it. (Task 2 test)

---

### Task 1: Nicknames in the names and labels

**Files:**
- Modify: `src/lib/types.ts` (Player gets `nickname?: string`), `src/lib/names.ts`, `src/lib/teamPlayers.ts`
- Test: `src/lib/names.test.ts`, `src/lib/teamPlayers.test.ts`

**Interfaces:**
- Produces:
  - `nicknameFormatError(raw: string): string | null`: "Use English letters and numbers only." or "Keep it to 15 characters."; null for a good or empty nickname.
  - `checkNickname(raw: string, players: Player[], selfId: string): string | null`: the format error, else `` `${other.name} already has that nickname.` ``, `` `“${short}” is ${other.name}'s short name. Pick another nickname.` ``, `` `That's ${other.name}'s name. Pick another nickname.` `` (first match wins, in that order per player); null when free or empty.
  - `displayShort(p: Player): string`: `p.nickname || shortName(p.name)`.
  - `teamLabels()` short form uses `displayShort`, clashes keyed by `nameKey(displayShort(p))`.

- [ ] **Step 1: Write the failing tests**

```ts
// names.test.ts, describe("nicknames")
it("format", () => {
  expect(nicknameFormatError("")).toBeNull();
  expect(nicknameFormatError("  awad ")).toBeNull();
  expect(nicknameFormatError("Ahmed 2")).toBeNull();
  expect(nicknameFormatError("22")).toBe("Use English letters and numbers only.");
  expect(nicknameFormatError("Awad!")).toBe("Use English letters and numbers only.");
  expect(nicknameFormatError("Abcdefghijklmnop")).toBe("Keep it to 15 characters.");
});
it("unique against nicknames, short forms and names", () => {
  const list = [P("Ahmed Aly", "a1"), { ...P("Ahmed Awad", "a2"), nickname: "Awad" }, P("Omar Elsharkawy", "o1")];
  expect(checkNickname("awad", list, "a1")).toBe("Ahmed Awad already has that nickname.");
  expect(checkNickname("Awad", list, "a2")).toBeNull();
  expect(checkNickname("Ahmed A", list, "a2")).toBe("“Ahmed A.” is Ahmed Aly's short name. Pick another nickname.");
  expect(checkNickname("Omar Elsharkawy", list, "a1")).toBe("That's Omar Elsharkawy's name. Pick another nickname.");
  expect(checkNickname("Aly", list, "a1")).toBeNull();
  expect(checkNickname("", list, "a1")).toBeNull();
});
it("displayShort", () => {
  expect(displayShort(P("Ahmed Awad"))).toBe("Ahmed A.");
  expect(displayShort({ ...P("Ahmed Awad"), nickname: "Awad" })).toBe("Awad");
});
// teamPlayers.test.ts
it("a nickname shows in place of the short form; match cards keep full names", () => {
  const ps = new Map([...players, ["p5", { ...P("Ahmed Awad", "p5"), nickname: "Awad" }]]);
  expect(teamLabels([team("A1", { playerIds: ["p5", "p2"] })], ps).A1).toEqual({ lines: ["Ahmed Awad", "Ali Hassan"], short: "Awad & Ali H." });
});
it("a nickname that matches another player's short form on the same night: both show full names", () => {
  const ps = new Map([...players, ["p5", { ...P("Ahmed Awad", "p5"), nickname: "Ali H" }]]);
  expect(teamLabels([team("A1", { playerIds: ["p5", "p2"] })], ps).A1.short).toBe("Ahmed Awad & Ali Hassan");
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/names.test.ts src/lib/teamPlayers.test.ts`. Expected: FAIL (imports missing).
- [ ] **Step 3: Implement** in `names.ts` and `teamPlayers.ts` to the Interfaces.
- [ ] **Step 4: Run** the same. Expected: PASS.
- [ ] **Step 5: Commit** "Nicknames: shown in place of the short form"

### Task 2: Saving a nickname (api and rules)

**Files:**
- Modify: `src/data/api.ts`, `firestore.rules`
- Test: `tests/rules/firestore.rules.test.ts` (describe "players")

**Interfaces:**
- Consumes: `nicknameFormatError`, `tidyName`.
- Produces: `renamePlayer(p: Player, rawName: string, clubId: string, rawNickname?: string): Promise<Player>`. `rawNickname` undefined: the nickname isn't touched. Else tidied; a format error throws `Error(message)`; empty deletes the field (`deleteField()`); unchanged isn't written. One `updateDoc` or the existing batch; returns the player with `nickname` set or removed.
- Rules: the rename branch's `hasOnly` adds `"nickname"`, and `validNickname(request.resource.data)`: no `nickname`, or a string of 1–15 characters matching `^[A-Za-z0-9 .'-]+$` and containing a letter.

- [ ] **Step 1: Write the failing rules tests**
  - "an admin sets, changes and clears a nickname; another club's admin can too": `renamePlayer(p, p.name, clubId, "awad")` → stored `nickname: "Awad"`; returns `{ nickname: "Awad" }`; as SARA (other club) `renamePlayer(r, r.name, sara, "Wadi")` succeeds; `renamePlayer(r2, r2.name, sara, "")` → stored record has no `nickname`.
  - "a rename and a nickname in one write; a rename without a nickname keeps it": `renamePlayer(p, "Ahmed Awaad", clubId, "Awad")` → name, nameKey, nickname all stored, `playerNames/ahmedawaad` locked; then `renamePlayer(r, "Ahmed Awad", clubId)` keeps `nickname: "Awad"`.
  - "the database refuses a bad nickname, and outsiders": hand-made `updateDoc(players/p, { nickname: "Abcdefghijklmnop" })`, `{ nickname: "22" }`, `{ nickname: "Awad!" }`, `{ nickname: 5 }` all fail; a guest's and an outsider's `{ nickname: "Awad" }` fail; `{ nickname: "Awad", ratedMatches: 3 }` fails; the api throws "Use English letters and numbers only." for `"Awad!"`.
- [ ] **Step 2: Run** `npm run test:rules`. Expected: the three new tests FAIL; the other 81 pass.
- [ ] **Step 3: Implement** the api and the rule.
- [ ] **Step 4: Run** `npm run test:rules`. Expected: 84 passed.
- [ ] **Step 5: Commit** "Nicknames: saved with the name, checked by the database"

### Task 3: The Players page

**Files:**
- Modify: `src/pages/Players.tsx`
- Test: `/tmp/claude-0/s/215553188631/scratchpad/check/t27.cjs`; update `t7.cjs` if it taps "Rename"

**Interfaces:**
- Consumes: `checkNickname`, `renamePlayer(p, name, clubId, nickname)`, `displayShort` (Task 1, 2).

- [ ] **Step 1: Write t27** (seedClub players + "Ahmed Aly", "Ahmed Awad"; a night with Ahmed Awad on A1):
  1. The pencil shows **Name & nickname**; it opens a form with *Name* (filled) and *Nickname (optional)*, hint "Shows on the schedule in place of “Ahmed A.”".
  2. Typing "Ahmed A" and Save shows "“Ahmed A.” is Ahmed Aly's short name. Pick another nickname." and saves nothing.
  3. "awad" + Save: the row shows "Ahmed Awad · Awad"; the stored record has `nickname: "Awad"`.
  4. On the night, the Teams tab's team schedule and the group table show "Awad & …"; the match card shows "Ahmed Awad".
  5. Clearing the box + Save: the row shows "Ahmed Awad" alone; the record has no nickname; the night shows "Ahmed A." again.
  6. At 320px the open form has no sideways scroll; Save and Cancel are ≥ 44px tall.
- [ ] **Step 2: Run t27.** Expected: FAIL at check 1.
- [ ] **Step 3: Implement** the form (one Save: `checkName`, then `checkNickname`, then `renamePlayer(p, name, clubId, nickname)`; errors in the row banner as today) and the row's " · Awad".
- [ ] **Step 4: Run** t27, t7, `npm test`, `npm run build`. Expected: all PASS.
- [ ] **Step 5: Commit** "Nicknames: set on the Players page"

### Task 4: Docs and release

- [ ] **Step 1:** CLAUDE.md (Players bullet, data model `nickname`, rules summary, rules test count) and docs/DATA_MODEL.md.
- [ ] **Step 2: Release:** `firebase deploy --only firestore:rules` first (the new app writes `nickname`), then hosting (`.env.local` moved aside for the build). Check the live release with `live-hosting.cjs`.
- [ ] **Step 3: Commit and push** to `claude/quirky-pascal-6tzi5i`.
