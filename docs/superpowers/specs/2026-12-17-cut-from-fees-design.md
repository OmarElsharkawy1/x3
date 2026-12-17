# A profit cut taken from fees minus courts

Status: approved by Omar 2026-12-17 ("Always get the full 10%", answering the one open question of the design he was shown).

## Intent

On Saturday nights the profit goes 90% to Hagar and 10% to Omar. Omar wants his 10% worked out from the fees collected minus the courts cost, so snacks and other expenses don't shrink it. Hagar takes what's left, so snacks and other come out of her share. (My reading: Hagar buys the Saturday snacks and extras, so they're her cost; Omar's 10% is a cut of the takings after the court booking.)

On 12 Dec (19 × 200 = 3,800 collected, courts 2,000, other 240, profit 1,560): today Hagar 1,404 and Omar 156; with the cut, Omar 10% × 1,800 = 180 and Hagar 1,560 − 180 = 1,380.

## Decided by Omar

- Omar's 10% is from (fees collected − courts), not from the profit.
- **Always the full 10%:** when snacks and other eat most of the profit, Omar still gets his full cut and Hagar's share goes below zero (she covers it). Example: 3,800 collected, courts 2,000, snacks 1,700: profit 100, Omar 180, Hagar −80.

## Design (approved as shown)

- **A tick per person row** in the split editor (the weekday rules on the Finances page, and "Change for this night" on a Money tab): **From fees minus courts**.
- **A ticked row** gets its percentage of (fees − courts), paid first, rounded down to whole pounds.
- **Unticked rows** share what's left of the profit by their percentages, so they share snacks and other.
- **The Tournament fund** can't be ticked. At least one row stays unticked ("someone has to cover snacks and other").
- The Saturday rule gets Omar's row ticked. 12 Dec keeps the split it has (it can be ticked there with "Change for this night").
- The Money tab shows "10% of fees − courts" on a ticked row; the Finances page's per-person totals and nights follow the new amounts.

## Approaches considered

1. **A tick per row, stored on the split (picked).** Works for any rule or night, needs no new setting, and a night keeps the split it was given.
2. **Hard-code "Omar's share" for Saturdays.** Rejected: rules are data the owner edits, and this would break the next time the split changes.
3. **One club-wide switch "splits count from fees minus courts".** Rejected: it would also move Hagar's base and leave nobody covering snacks unless another setting said who.

## My calls (Omar can correct)

- **Fees don't cover the courts** (fees − courts ≤ 0): a ticked row gets 0, never a minus.
- **What's left is shared by the unticked rows, profit or loss.** With a tick in the split, a minus is shared by the unticked rows by their percentages, people included (Hagar covers it on Saturdays). Splits with no tick keep today's rule exactly (a loss is taken by the fund's share; people get 0).
- **Rounding:** each unticked row's share of what's left is rounded toward zero to whole pounds; the leftover pounds go to the first unticked row, so the amounts always add up to the profit.
- **A minus on the Money tab** reads "Hagar Mohammed covers 80."
- **Data:** `fromFeesMinusCourts: true` on the split row, stored only when ticked; the money rules accept it unchanged (they don't check the split's shape).
- A ticked fund row (not possible from the editor) is treated as unticked; a split whose rows are all ticked (refused by the editor) is shared as if nothing were ticked.

## Not in scope

- Changing past nights (12 Dec) automatically.
- Any change to splits without a tick.
