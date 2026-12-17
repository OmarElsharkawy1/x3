# The night's player list: design

Status: design, not built. Date: 2026-12-17.

## Why

Today a tournament has no list of who is coming. Every team box searches the whole shared player list,
and the **Paid** ticks (Money tab, SH-Court only) are built from the teams, so nobody can be ticked
until they are on a team. That's backwards for how the nights run: people confirm and pay first,
and the teams are made once the organizers know who is confirmed (Omar).

Each tournament gets **its own list of the night's players**, with a **Paid** tick per player.
Players are added as they confirm, before any teams exist; the teams are then built only from that list.

## What Omar decided

- Each night has its own player list, filled before the teams.
- Each player on it has a **Paid** tick, there from the moment they're added (no team needed).
- **Paid is public**: anyone with the tournament link sees who has paid. Omar: seeing other people's ticks
  encourages the rest to pay.
- Teams are built **only from that list**.
- A player who hasn't paid **can** be put on a team; they show as **not paid**.
- Stored as **one record per player under the tournament** (not two lists on the tournament), because it's
  the shape the planned sign-ups and payments (roadmap: Applications, Payments) grow from, with no migration.

## Goals

- Tick who paid before the teams exist.
- Faster team building: the team boxes offer the night's ~20 players, not every player.
- One place for who's coming and who paid, seen the same way by organizers and players.

## Non-goals (for now)

- Players adding themselves, partner requests, a waitlist, InstaPay references (roadmap: Applications, Payments).
- Automatic, rating-balanced teams from the list (roadmap: Auto matchmaking). The list is what it will draw from.
- Amounts in public: the fee, expenses and profit stay private (Finances).

## Anti-goals (failure even if it works)

- A player on a team who isn't on the night's list.
- The same player on a night's list twice.
- Any money amount (fee, collected, profit) visible to players.
- Ticking Paid that needs a connection (the courts' signal is poor; ticks must queue offline like scores).
- Old nights losing their teams, scores or Paid ticks.

## Constraints

- Free Spark plan: no Cloud Functions; everything is client writes guarded by `firestore.rules`.
- Rules tested against the emulator for every new write path (`tests/rules/`).
- UI conventions: confirmations in the page (never `confirm()`), tap targets ≥ 44px, no sideways page scroll at 320px.
- Both tournament pages (8/10 teams and the 12-team cup) share the parts in `src/components/tournament/`;
  the list is one shared component.

## Approaches considered

1. **Two lists on the tournament document** (`players[]`, `paid[]`, ticked with arrayUnion/arrayRemove).
   Least work; the page already loads the tournament. No room for per-player details (who added them,
   a sign-up, a payment reference) without reshaping later.
2. **One record per player under the tournament** (picked by Omar). A small record per player: paid,
   who added them, when. Sign-ups, references and waitlist places later become fields on the same record.
   More work now; ~20 small reads per night (well inside the free quota).
3. *Keep Paid in the private money record* was ruled out by Omar's decision that Paid is public.

## Data model (additions)

```
tournaments/{tid}/entries/{playerId}     read: anyone · write: admins of the tournament's club
  paid: boolean
  clubId, tid                            copies, so the Finances page finds a club's entries in one query
  addedBy (uid), addedAt
  updatedBy, updatedAt                   on a Paid tick
```

- The document id is the player's id, so a player can be on a night's list only once.
- The rules check the player exists (`players/{playerId}`), `paid` is a boolean, `clubId`/`tid` match the
  tournament, and an update changes only `paid`, `updatedBy`, `updatedAt`. Writes use the same
  `get()` OR `getAfter()` pattern as teams and matches.
- Named `entries`, not `players`: a collection-group query on `players` would also match the top-level
  `players` collection.
- **Deleting a tournament keeps its entries.** The Finances page keeps a deleted night's money ("a deleted
  tournament keeps its money and says so"), and its collected amount now comes from these Paid ticks.
  The rules then refuse writes to them (no tournament to check), so they're frozen history.

## Screens

### The list (top of the Teams tab, both formats)

```
Players · 20 · 14 paid                      (admins) 20 needed for 10 teams
[ Add a player…                     ]       (admins)
Ali Hassan             ✓ Paid     A1    ✕   (✓ / ✕ admins only as buttons)
Karim Saleh            Not paid   no team
Omar Elsharkawy        ✓ Paid     A1
```

- Everyone sees the names, **Paid / Not paid**, and each player's team ("no team yet").
- Admins also get: the add box, a Paid tick per row (a 44px toggle; works offline), and remove (✕).
- **Add box:** the same type-ahead as the team boxes (`PlayerPicker` behavior and name rules): pick anyone
  from the shared list, or add a new name to the shared list and the night in one step (needs a
  connection, like adding a player today). Players already on the night are shown greyed.
- **Remove:** in-page confirmation. If the player is on a team: "Ali Hassan is on A1. Take them off the
  list and the team?"; if they've paid, the line says so. Removing from a team keeps the team's scores
  (like Edit teams) and marks a finalized night stale (like any team change).
- Header counts: players, paid, and for admins how many the format needs (16, 20 or 24).
- Order: by name (easiest for a player to find themselves). *My call.*
- Full names (names are unique). *My call.*

### Team boxes (Edit teams)

- Suggestions come **only from the night's list**; an unpaid player's suggestion and picked box say
  **not paid**.
- Typing a name that isn't on the night's list: matching players from the shared list appear under
  "Add to tonight's list"; picking one adds them to the night (unpaid) and fills the box. A brand-new
  name: "+ Add '…' as a new player" adds them to the shared list and the night. *My call: teams stay
  "only from the list" because these routes add to the list first.*
- Players already on another team are greyed, as today.

### New tournament

- The form no longer has the team boxes: name, date, start time, length, size only. *My call.*
- After **Create tournament** the page opens on the **Teams** tab, ready to add players.

### Money tab and Finances (only for the money people, as today)

- The Money tab's own Paid ticks go away; it shows "Paid 14 of 20 · Collected … · Owed …" from the
  night's list, and the names still unpaid, with a pointer to the Teams tab to tick.
- Finances totals and "Still owed" use the night's list for nights that have one.
- **Old typed-name nights** (no players on their teams, no list) keep today's ticks from the money record
  (e.g. 12 Dec's 20 ticks), unchanged.
- On those typed-name nights the Teams tab shows no player list (their teams have no players to list). *My call.*

## Behavior rules

- **Reset teams** clears the teams and scores, **not** the night's list or its Paid ticks. *My call.*
- 8 ↔ 10 and taking players off A5/B5 don't change the list.
- A **finalized** night's list stays editable (Paid has nothing to do with ratings); removing someone who's
  on a team is a team change and marks it stale.
- Ticking Paid is a single-document write with no read, so it queues offline.
- The Teams tab also shows the list to guests, read-only.

## Existing data (one-time carry-over, run once after deploy)

Live on 2026-12-17:
- **Grand Padel Tournament** (SH-Padel, cup, finalized): 24 players on teams, no money record.
- **10 Dec / 12 Dec X3 Padel** (SH-Court): typed team names only (no players). 12 Dec has 20 typed Paid
  ticks in its money record.
- **17 Dec X3 Padel** (SH-Court): no players yet.

Carry-over: every tournament with players on its teams gets an entry per player; `paid` = true where the
night's money record has that player's id ticked, otherwise false (Grand Padel: see Open questions).
Typed-name nights get no list and keep their money-record ticks. Run like the 2026-12-14 player-lock
move: a reviewed one-off script with Omar's sign-in, read back afterwards.

## Tests

- Rules (emulator): club admins add, tick, untick and remove; another club's admin, a signed-in outsider
  and a guest are refused; an entry for a player that doesn't exist is refused; an update touching other
  fields is refused; reading is open; deleting a tournament leaves entries and later writes to them fail.
- Unit: the Money tab's paid count/owed from entries vs. the old money-record ticks; the needed count per format.
- Browser (320px): add three players (one new), tick one offline, the team boxes offer only the list
  with "not paid", remove a player who's on a team, a guest sees Paid/Not paid and no controls,
  the New tournament form opens on Teams, no sideways scroll.

## Open questions (Omar)

1. Grand Padel Tournament's 24 players: mark them all paid, or leave them unticked for an admin to tick?
   (Unticked shows "Not paid" next to all 24 on a finished night.)

## Left to the builder

- The Finances page's query for a club's entries (collection group on `entries` by `clubId`; add the index).
- Exact component split (one shared `NightPlayers` component; the picker gaining a "night list + shared
  list" mode).
- Whether adding a brand-new player and their entry is one batch or two writes.
