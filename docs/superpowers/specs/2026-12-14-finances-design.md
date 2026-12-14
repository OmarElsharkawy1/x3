# Finances: design

Approved by Omar on 14 Dec 2026 ("looks right, go ahead and build it").

## Why

Omar, Hagar and Anas organize two weekly nights:
- **Saturday:** profit is split 90% to Hagar and 10% to Omar.
- **Thursday:** nobody takes the profit; the leftover money buys things for the next tournaments.

They want to record each night's money in the app instead of a spreadsheet, see the profit, and see a summary. Omar called it temporary. The roadmap's full Payments feature (InstaPay, payments per player) will replace it later, so this stays simple and separate.

## Goals (Omar's)

- **Who can see it:**
  - Only the people Omar allows can see or edit any money: Sharkawy, Hagar and Anas.
  - Other admins can't, even if more admins join later.
  - Guests with a tournament link never can.
- **Per night:**
  - **Fee:** one fixed fee per tournament. Every player pays exactly that; there are no partial amounts.
  - **Paid ticks:** every player in that night's teams gets a **Paid** tick.
  - **Expenses:** three amounts with no item lists: **Courts**, **Snacks**, **Other**.
  - **Profit:** collected minus expenses.
- **Where the profit goes:**
  - **Saturday nights:** Hagar 90%, Omar 10%.
  - **Every other night:** the **Tournament fund**.
  - Recipients can only be the people who can see money, or the fund.
- **Summary:** each night, the totals, what each person received, the fund balance, and who still owes.

## Non-goals

- Partial or different fees per player.
- Item lists or notes for expenses, and spending recorded straight from the fund.
- Which organizer holds the cash or paid the courts, and settling up between organizers.
- Real payment processing, InstaPay, receipts.
- Any money on public pages.

## Anti-goals

- Money leaks to a non-money admin or a guest, by any route (screen, API or rules).
- Changing the profit rule rewrites past nights.
- Entering a night takes more than a minute of typing.

## Constraints

- **Cost:** free Spark plan; no Cloud Functions.
- **Currency:** EGP, whole pounds.
- **Layout:** tap targets of at least 44px, no sideways page scroll at 320px.
- **Confirmations:** shown in the page, never `confirm()`.
- **Public tournaments:** tournaments, teams and matches are public to read, so no money field may go on them.

## Approaches

The **how** was handed to me. These are the ways I weighed storing it:

- **A. Private records under the club, plus an access list the owner controls (picked).**
  - **Storage:**
    - `clubs/{clubId}/money/{tournamentId}` holds each night.
    - `clubs/{clubId}/moneySettings/rules` holds the profit rule.
    - `clubs/{clubId}/moneyAccess/{uid}` holds who may see money.
  - **Enforcement:** the rules allow these only to the owner and listed admins.
  - **Trade-off:** it's the same pattern as the Admins list and invites, so it's easy to test. It's cheap to remove when the Payments feature arrives.
- **B. Fields on the tournament documents.** Rejected: tournaments are public to read.
- **C. A hard-coded list of three emails in the rules.** Rejected: adding or removing someone would need a redeploy, and Anas isn't an admin yet.

## The design

**Access**
- **The owner** always has access.
- **Everyone else:** on the **Admins** page, the owner has a **Can see money** switch for each other admin. It's off by default. Switching it on creates `moneyAccess/{uid}`, holding displayName and email; switching it off deletes it.
- **Removing an admin** deletes their access in the same batch. Their access also stops on its own, because every money rule also requires the admin record.
- **Without access:** an admin never sees the Money tab, the Finances button or the switches.

**Money tab** on a tournament (fourth tab, only for people with access)
- **Fee per player (EGP):** one number.
  - It defaults to the fee of the most recent earlier night on the same weekday; otherwise it's empty.
  - It saves on blur or Enter.
- **Paid list:** one row per payer, each with a tick.
  - **Payers:** every player on the night's teams (the active seats only), in seat order.
  - **Older nights with typed team names:** two rows per team, "Team name · player 1" and "· player 2".
  - **Ticks** save at once, with `arrayUnion` / `arrayRemove`, so two people ticking at once can't overwrite each other.
  - **Someone ticked and then taken off a team:** they stay listed as "not on a team anymore" and still count. The money was collected.
- **Summary line:** "Paid 18 of 20 · Collected 5,400 · Owed 600".
- **Expenses:** Courts, Snacks and Other, three numbers that each save on blur.
- **Profit:** collected − (courts + snacks + other). A negative profit shows as "Loss".
- **Split:** each recipient with their percentage and amount, plus **Change for this night**, which opens the split editor.
- **Creating the record:** the first save of any field creates it, filling in the defaults: the fee default, zeros, an empty paid list, and the split from the rule for the night's weekday.

**Split rules** (pure functions in `src/lib/money.ts`, unit tested)
- **A split** is a list of `{to: "fund" | uid, name, pct}`.
  - Percentages are whole numbers from 1 to 100 and must add up to 100.
  - Each recipient appears at most once.
- **Profit of zero or more:** each share is rounded down to whole pounds, and the leftover pounds go to the first row.
- **A loss:**
  - Fund rows take their share of the loss, rounded down, so the fund balance goes down.
  - People's shares are 0; they never go below zero.
  - So a 100% fund night is covered fully by the fund, and a Saturday shows a loss with nothing paid out.

**Profit rules** (on the Finances page)
- **The rule:** "Saturday nights: Hagar 90%, Omar 10%" and "All other nights: Tournament fund". Any weekday can have a rule; days without one go to the fund.
- **Editing:** edit or remove a day's rule, or add one for another day.
- **Snapshots:** a night takes a snapshot of the rule when its money record is created, so later rule changes don't touch past nights.

**Finances page** (`/finances`, reached from a **Finances** button next to **+ New tournament** on Home)
- **Totals across all nights:** collected, expenses, profit, the fund balance, and the total for each person.
- **Each night, newest first:** date, name, collected, expenses, profit, and where it went. Each links to that night's Money tab.
- **Still owed:** players who haven't paid, grouped by player, with the amount and the nights. Names come from the club's player list and the teams of each night. Nights whose tournament was deleted keep their totals, but have no owed list.
- **Profit rules,** as above.

**Data**
- `clubs/{clubId}/money/{tid}`:
  - `tournamentName`, `date`: snapshots, refreshed on every save.
  - `fee`, `courts`, `snacks`, `other`: integers ≥ 0.
  - `paid`: string[] of payer keys, either playerId or "A1#1".
  - `split`: the split list.
  - `updatedBy`, `updatedAt`.
- `clubs/{clubId}/moneySettings/rules`: `{ rules: { "0".."6": split } }`, keyed by weekday with Sunday as 0.
- `clubs/{clubId}/moneyAccess/{uid}`: `{ displayName, email, grantedAt }`.

**Rules**
- **`canSeeMoney(clubId)`:** the person is an admin, and is either the owner or has a `moneyAccess` doc.
- **`money` and `moneySettings`:** read and write if `canSeeMoney`.
- **`moneyAccess`:**
  - **Read:** if `canSeeMoney`, or it's your own doc.
  - **Create:** owner only, for an existing admin.
  - **Delete:** the owner, or the person themselves.

## Left to the builder

Exact layout and copy within these rules, number formatting (`5,400`), and the empty states.

## How we'll know it works

**Rules tests**
- Money people read and write night and settings docs.
- Refused: a non-money admin, a guest, another club's admin, and a removed admin who still has an access doc.
- Only the owner grants access, and only to an admin.
- Removing an admin also takes away their access.

**Unit tests**
- Splits and rounding, losses, validity, weekday, payers for player and typed teams, and the totals.

**Browser checks at 320px and 390px**
- Ticks, fee and expenses persist; profit and split are right; the split can be changed per night.
- The rule applies by weekday.
- On Finances: totals, fund balance, the owed list, and adding or editing a rule.
- A non-money admin sees no Money tab, no Finances button and no switches.
- No sideways scroll, and buttons are at least 44px.
