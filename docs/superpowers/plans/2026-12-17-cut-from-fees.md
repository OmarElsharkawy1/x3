# A Profit Cut From Fees Minus Courts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a split row take its percentage of (fees collected − courts) instead of the profit, with the unticked rows sharing what's left, profit or loss.

**Architecture:** One optional flag on `SplitRow` (`fromFeesMinusCourts: true`), honoured by `shares()` in `src/lib/money.ts`; every screen that shows amounts already goes through `shares()`/`summarize()`, so the UI work is the editor's tick and the labels. No rules or schema migration: money documents aren't shape-checked.

**Tech Stack:** React 19 + TS, vitest, Playwright checks against the emulators.

**Spec:** `docs/superpowers/specs/2026-12-17-cut-from-fees-design.md`

## Global Constraints

- Whole pounds; a ticked row is rounded down; the amounts always add up to the profit.
- Splits without a tick behave exactly as today (all existing `shares` tests stay green unchanged).
- Copy: tick label `From fees minus courts`; row label `10% of fees − courts`; minus note `Hagar Mohammed covers 80.`; editor error `Someone has to cover snacks and other: untick "From fees minus courts" on at least one row.`
- Mobile first: tap targets ≥ 44px, no horizontal page scroll at 320px. In-page confirmations only.
- Free Spark plan; deploy hosting only (rules and indexes don't change).

## Review Focus

1. Switching a ticked row's recipient to the Tournament fund → the tick goes away and isn't saved (t23 checks it).
2. Saving an unticked split must not write `fromFeesMinusCourts: undefined` (Firestore refuses undefined fields) → the key is omitted (Task 2's editor builds rows without it; t23 saves an unticked rule).
3. A Finances night row with a tick and a minus shows every row, not "Nothing paid out on a loss" (t23).
4. 320px: the tick and "10% of fees − courts" don't widen the page (t23 checks scrollWidth).
5. Old 12 Dec night (no tick) keeps 1,404 / 156 (Task 1 test "leaves splits without a tick as they were" uses that night's numbers).

---

### Task 1: The cut in the money logic

**Files:**
- Modify: `src/lib/money.ts`
- Test: `src/lib/money.test.ts`

**Interfaces:**
- Produces:
  - `SplitRow { to: string; name: string; pct: number; fromFeesMinusCourts?: boolean }`
  - `totals(night)` → `{ collected, expenses, profit, feesMinusCourts }` (`feesMinusCourts = collected − courts`)
  - `shares(profit: number, split: Split, feesMinusCourts: number = profit)` → `(SplitRow & { amount: number })[]` in split order
  - `isCut(r: SplitRow): boolean` (ticked and not the fund) and `hasCut(split: Split): boolean` (some row isCut and some row doesn't)
  - `splitError(split)` gains the "Someone has to cover…" message (checked after the 100% check)

- [ ] **Step 1: Write the failing tests** (new `describe("a cut from fees minus courts")`, `OMAR_CUT = { ...OMAR, pct: 10, fromFeesMinusCourts: true }`, `sat2 = [{ ...HAGAR, pct: 90 }, OMAR_CUT]`)

```ts
it("pays the cut from fees minus courts and the rest to the others", () => {
  expect(amounts(shares(1560, sat2, 1800))).toEqual([1380, 180]); // 12 Dec
});
it("still pays the full cut when snacks eat the profit", () => {
  expect(amounts(shares(100, sat2, 1800))).toEqual([-80, 180]);
});
it("pays no cut when the fees don't cover the courts", () => {
  expect(amounts(shares(-500, sat2, -500))).toEqual([-500, 0]);
});
it("rounds the cut down and gives the leftover to the first unticked row", () => {
  const s = [{ ...HAGAR, pct: 60 }, { ...ANAS, pct: 30 }, OMAR_CUT];
  expect(amounts(shares(1001, s, 1505))).toEqual([568, 283, 150]);
  expect(amounts(shares(-100, s, 1000))).toEqual([-134, -66, 100]);
});
it("leaves splits without a tick as they were", () => {
  expect(amounts(shares(1560, saturday, 1800))).toEqual([1404, 156]);
  expect(amounts(shares(-300, saturday, 0))).toEqual([0, 0]);
});
it("ignores a tick on the fund, and a split where every row is ticked", () => {
  expect(amounts(shares(1000, [{ ...fund(90), fromFeesMinusCourts: true }, { ...OMAR, pct: 10 }], 2000))).toEqual([900, 100]);
  expect(amounts(shares(1000, [{ ...HAGAR, pct: 90, fromFeesMinusCourts: true }, OMAR_CUT], 2000))).toEqual([900, 100]);
});
it("refuses a split with nobody left to cover snacks and other", () => {
  expect(splitError([{ ...HAGAR, pct: 90, fromFeesMinusCourts: true }, OMAR_CUT]))
    .toBe('Someone has to cover snacks and other: untick "From fees minus courts" on at least one row.');
  expect(splitError(sat2)).toBeNull();
  expect(splitError([{ ...fund(90) }, OMAR_CUT])).toBeNull();
});
it("works out fees minus courts in totals, and summarize uses it", () => {
  const n: MoneyNight = { id: "d12", tournamentName: "X3 Padel", date: "2026-12-12", fee: 200,
    paid: Array.from({ length: 19 }, (_, i) => `p${i}`), courts: 2000, snacks: 0, other: 240, split: sat2 };
  expect(totals(n)).toEqual({ collected: 3800, expenses: 2240, profit: 1560, feesMinusCourts: 1800 });
  expect(summarize([n]).people).toEqual([{ to: "hagar", name: "Hagar Mohammed", total: 1380 }, { to: "omar", name: "Omar Elsharkawy", total: 180 }]);
});
```

Also update the existing `totals` test's expected object to include `feesMinusCourts: 2200`.

- [ ] **Step 2: Run to watch them fail**

Run: `npx vitest run src/lib/money.test.ts`
Expected: the new tests FAIL (amounts as today's split, no `feesMinusCourts`, no error message).

- [ ] **Step 3: Implement in `src/lib/money.ts`**

`shares`: when `!hasCut(split)` keep today's body exactly. Otherwise:

```
base = max(feesMinusCourts, 0)
cut row amount = floor(base × pct / 100)
rest = profit − Σ cuts; U = Σ pct of the other rows
other row amount = sign(rest) × floor(|rest| × pct / U); then the first other row += rest − Σ other amounts
```

`summarize` passes `t.feesMinusCourts`.

- [ ] **Step 4: Run the tests**

Run: `npm test`
Expected: all pass (98 + 8 new).

- [ ] **Step 5: Commit** `src/lib/money.ts src/lib/money.test.ts` — "Money: a split row can take its cut from fees minus courts".

### Task 2: The tick, the labels, docs and release

**Files:**
- Modify: `src/components/SplitEditor.tsx`, `src/pages/MoneyTab.tsx`, `src/pages/Finances.tsx`, `src/styles.css`, `CLAUDE.md`, `docs/DATA_MODEL.md`
- Test: `/tmp/claude-0/s/215553188631/scratchpad/check/t23.cjs` (new); re-run t10, t11, t14

**Interfaces:**
- Consumes: Task 1's `isCut`, `hasCut`, `shares(profit, split, feesMinusCourts)`, `totals().feesMinusCourts`.

- [ ] **Step 1: Write t23** (emulators + vite; `seedMoneyClub()`, a Saturday night `t1` on 2026-12-12 with 4 players in the list, all paid, fee 1000, courts 2000; profit path). Checks:
  - Finances → edit Saturday → Omar's row has a checkbox labelled `From fees minus courts`; the fund row has none (switch Hagar's row to the fund: no checkbox; switch back).
  - Tick both rows → the error copy shows and Save rule is disabled; untick Hagar → save → rules text reads `Hagar Mohammed 90% · Omar Elsharkawy 10% of fees − courts`; the stored rule has `fromFeesMinusCourts: true` on Omar's row only and no such key on Hagar's.
  - Money tab of t1 (new money record takes the rule): snacks 0 → Hagar 1,800 / Omar 200 ("10% of fees − courts"); snacks 1,900 → profit 100 → Hagar −100, Omar 200, note `Hagar Mohammed covers 100.`
  - Finances night row shows `Hagar Mohammed −100 · Omar Elsharkawy 200`; Hagar's total −100, Omar's 200.
  - "Change for this night" → untick Omar → save → Hagar 90 / Omar 10 of a 100 profit (90 / 10).
  - 320px: `document.documentElement.scrollWidth <= 320` on the editor and the Money tab; the checkbox label is ≥ 44px tall.

Run: `node t23.cjs` → Expected: FAIL (no checkbox).

- [ ] **Step 2: Implement**
  - SplitEditor: `Row` gains `cut: boolean`; a `<label className="split-cut">` row under each non-fund row spanning the grid (checkbox + `From fees minus courts`, min-height 44px); `result` sets `fromFeesMinusCourts: true` only when `cut && to !== FUND` (key omitted otherwise).
  - MoneyTab: `shares(profit, night.split, feesMinusCourts)`; ticked row's label `{pct}% of fees − courts`; when `hasCut(split)`, the note lists each negative row as `{name} covers {egp(-amount)}.` and today's loss note shows only without a cut.
  - Finances: `NightRow` uses the base and shows every row when `hasCut`; `splitText` adds ` of fees − courts` to ticked rows.

- [ ] **Step 3: Run** `node t23.cjs` and re-run `t10.cjs t11.cjs t14.cjs`; `npm test`; `npm run build`.
Expected: every check PASS; build OK.

- [ ] **Step 4: Docs** — CLAUDE.md "Where profit goes" bullet: the tick and the rule (ticked row: % of fees − courts, always paid; unticked rows share the rest, a minus included); DATA_MODEL: `split[{to,name,pct,fromFeesMinusCourts?}]`.

- [ ] **Step 5: Commit, push, deploy hosting, tick Omar's row in the live Saturday rule** (read `clubs/Tb3eugiN0bkmk1zGUw2J/moneySettings/rules`, set `fromFeesMinusCourts: true` on Omar's row of `"6"` only, write back, re-read). 12 Dec's money record is not touched.
Expected: live-hosting shows the new bundle; the re-read rule has the tick.
