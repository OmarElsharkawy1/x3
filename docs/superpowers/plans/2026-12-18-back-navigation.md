# Back navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Back walks up the path from Home instead of through every screen visited, and every screen but Home has a ‹ Back button in the top bar.

**Architecture:** React Router numbers history entries in `history.state.idx` (0 = first app entry, +1 on push, unchanged on replace). A per-tab record of the pathname at each index (the trail, in sessionStorage) lets the Back button pop when there is an earlier app screen and swap for the parent when there isn't, and lets "up" links pop straight back to their target. Pure decisions live in `src/lib/trail.ts`; the hook and link live in `src/nav.tsx`.

**Tech Stack:** React 19, react-router-dom 7.18, vitest, Playwright checks against the emulators.

**Spec:** `docs/superpowers/specs/2026-12-18-back-navigation-design.md`

## Global Constraints

- Tap targets at least 44px; no horizontal page scroll (check at 320px wide).
- The Back button's accessible name is "Back"; it never leaves the app.
- From Home, one system Back leaves the app, after any sequence of taps.
- Copy stays as it is; no new screens.
- Spark plan only: this is client code, no rules or index change.

## Review Focus

1. A tournament opened from a WhatsApp link (first entry), then Back: goes Home, doesn't leave the app. (t26)
2. A reload in the middle of a path: the trail and the index survive, so Back still pops to the previous screen. (t26)
3. Switching tournament tabs, then going deeper, then Back: the tab switch must keep the router's index on the entry. (t26)
4. Going Home from a path that didn't start at Home (link-opened tournament → rankings → player → logo): Home ends up the only entry. (unit + t26)
5. The top bar at 320px with Back, Players, Admins and the avatar: no horizontal scroll, every control ≥ 44px. (t26)

---

### Task 1: The trail decisions

**Files:**
- Create: `src/lib/trail.ts`
- Test: `src/lib/trail.test.ts`

**Interfaces:**
- Produces:
  - `type Plan = { go: number; then?: string } | { replace: string }`
  - `parentOf(pathname: string): string`
  - `recordTrail(trail: readonly string[], idx: number, pathname: string): string[]`: the trail cut to `idx + 1` entries with `pathname` at `idx`; missing earlier entries are `""`.
  - `backPlan(idx: number, pathname: string): Plan`: `{ go: -1 }` when `idx > 0`, else `{ replace: parentOf(pathname) }`.
  - `upPlan(trail: readonly string[], idx: number, target: string): Plan | null`: `null` when `trail[idx] === target`. For `"/"`: `idx === 0` → `{ replace: "/" }`; `trail[0] === "/"` → `{ go: -idx }`; else `{ go: -idx, then: "/" }`. Other targets: the nearest `j < idx` with `trail[j] === target` → `{ go: j - idx }`, else `{ replace: target }`.

- [ ] **Step 1: Write the failing tests** (`describe("trail")`)

```ts
it("parentOf", () => {
  for (const p of ["/t/abc", "/new", "/players", "/admins", "/finances", "/rankings", "/nope/deep", "/"]) expect(parentOf(p)).toBe("/");
  expect(parentOf("/rankings/c/X")).toBe("/rankings");
  expect(parentOf("/rankings/c/X/")).toBe("/rankings");
  expect(parentOf("/rankings/c/X/p/P")).toBe("/rankings/c/X");
  expect(parentOf("/rankings/p/P")).toBe("/rankings");
});
it("recordTrail", () => {
  expect(recordTrail(["/", "/t/a", "/players"], 1, "/rankings/c/x")).toEqual(["/", "/rankings/c/x"]);
  expect(recordTrail(["/"], 0, "/players")).toEqual(["/players"]);
  expect(recordTrail([], 2, "/x")).toEqual(["", "", "/x"]);
});
it("backPlan", () => {
  expect(backPlan(2, "/players")).toEqual({ go: -1 });
  expect(backPlan(0, "/rankings/c/X/p/P")).toEqual({ replace: "/rankings/c/X" });
  expect(backPlan(0, "/t/a")).toEqual({ replace: "/" });
});
it("upPlan", () => {
  const deep = ["/", "/t/a", "/rankings/c/x", "/rankings/c/x/p/1"];
  expect(upPlan(deep, 3, "/")).toEqual({ go: -3 });
  expect(upPlan(deep, 3, "/rankings/c/x")).toEqual({ go: -1 });
  expect(upPlan(["/t/a", "/rankings/c/x", "/rankings/c/x/p/1"], 2, "/")).toEqual({ go: -2, then: "/" });
  expect(upPlan([], 2, "/")).toEqual({ go: -2, then: "/" });
  expect(upPlan(["/rankings/c/x/p/1"], 0, "/")).toEqual({ replace: "/" });
  expect(upPlan(["/rankings/c/x/p/1"], 0, "/rankings/c/x")).toEqual({ replace: "/rankings/c/x" });
  expect(upPlan(["/", "/players"], 1, "/players")).toBeNull();
  expect(upPlan(["/"], 0, "/")).toBeNull();
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/trail.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/lib/trail.ts`** to the Interfaces above (strip one trailing slash before matching).
- [ ] **Step 4: Run** `npx vitest run src/lib/trail.test.ts`. Expected: 4 passed.
- [ ] **Step 5: Commit** `git add src/lib/trail.ts src/lib/trail.test.ts && git commit -m "Back navigation: the trail decisions"`

### Task 2: The Back button, up links and every navigation site

**Files:**
- Create: `src/nav.tsx`
- Modify: `src/App.tsx`, `src/styles.css`, `src/components/tournament/Frame.tsx`, `src/pages/Rankings.tsx`, `src/pages/PlayerHistory.tsx`, `src/pages/NewTournament.tsx`, `src/components/tournament/Header.tsx`, `src/components/AccountMenu.tsx`, `src/pages/TournamentPage.tsx`
- Test: `/tmp/claude-0/s/215553188631/scratchpad/check/t26.cjs` (Playwright, emulators + vite)

**Interfaces:**
- Consumes: Task 1's `parentOf`, `recordTrail`, `backPlan`, `upPlan`, `Plan`.
- Produces:
  - `useTrail(): void`, mounted once in `App`: on every location change records `location.pathname` at `history.state?.idx ?? 0` in sessionStorage key `x3.trail` (in-memory fallback), and applies a pending `then` with `navigate(then, { replace: true })` once the index is 0.
  - `useNav(): { back(): void; up(target: string): void }`: run a `Plan` (`go` → `navigate(go)`, keeping `then` pending; `replace` → `navigate(to, { replace: true })`; `null` → nothing).
  - `UpLink({ to, className?, children, ...aria })`: a `Link` whose plain left click calls `up(to)` (modifier clicks keep the browser's behavior).

- [ ] **Step 1: Write t26** (seeded like t24: two clubs, a night with players, rated events, `clubNames`). Checks, each by URL and by `history.state.idx` after the move:
  1. No Back button on Home; on a tournament it's there, named "Back", ≥ 44×44.
  2. Home → tournament → Players → Back returns to the tournament (Omar's answer).
  3. Home → Players → Admins → Players: idx stays 1; Back → Home.
  4. Club ranking A → chip B → chip A: idx unchanged; Back → Home.
  5. Home → tournament → Player rankings → player → "← club rankings": idx 2; logo → Home at idx 0.
  6. Tournament opened directly (idx 0) → Player rankings → player → logo: Home, idx 0, and one `goBack()` leaves to `about:blank`.
  7. Player history opened directly: Back → club ranking (idx 0) → Back → `/rankings` → Back → Home.
  8. Guest opens a tournament link: Back → Home (sign-in screen), idx 0.
  9. Home → New tournament → Create: the night at idx 1; Back → Home. Home → New tournament → Cancel: Home at idx 0.
  10. Tournament → Teams tab → Player rankings → Back: the tournament on its Teams tab, idx 1 (tab switch kept the index).
  11. Reload on a player history reached from Home: Back pops to the club ranking.
  12. Delete a tournament from its Details: Home at idx 0. Switch club from the account menu: Home at idx 0.
  13. At 320px wide on a tournament (signed in, Players and Admins shown): no horizontal scroll, Back/Players/Admins/avatar each ≥ 44px.
- [ ] **Step 2: Run t26.** Expected: FAIL at check 1 (no Back button).
- [ ] **Step 3: Implement `src/nav.tsx`, mount `useTrail()` in `App`, add the Back button** (chevron SVG, `className="iconbtn back"`, before the brand, hidden on `/`), make the brand an `UpLink to="/"`; fit the bar at 320px (narrower gaps on small screens; the PADEL word may hide under 360px when Back shows).
- [ ] **Step 4: Wire the sites:** Frame tabs keep the entry's state (`history.replaceState(history.state, "", …)`); Players/Admins links `replace` when on `/players` or `/admins`; club chips `replace`; "See every club's rankings", "← {club} rankings", "Go home" (tournament not found, page not found) and a guest's "Sign in" become `UpLink`s; New tournament navigates to the night with `replace` and Cancel calls `up("/")`; deleting a tournament and switching club call `up("/")`.
- [ ] **Step 5: Run t26** and the earlier checks that walk these screens (t7, t17, t18, t24). Expected: all PASS.
- [ ] **Step 6: Run** `npm test` and `npm run build`. Expected: all pass; build OK.
- [ ] **Step 7: Commit** `git commit -m "Back navigation: a Back button, and Back walks up the path"`

### Task 3: Docs and release

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1:** CLAUDE.md: a **Navigation** bullet in v0.1 scope (the rule, the Back button, deeper/sideways/up, the trail per tab), `src/lib/trail.ts` and `src/nav.tsx` in the file map, the test list in Commands.
- [ ] **Step 2: Release** hosting only (`.env.local` moved aside for the build, restored after); check the live release with `live-hosting.cjs`. Expected: a new release with the new bundle name.
- [ ] **Step 3: Commit and push** to `claude/quirky-pascal-6tzi5i`.
