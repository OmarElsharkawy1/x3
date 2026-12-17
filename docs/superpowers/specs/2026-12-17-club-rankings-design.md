# Club rankings: one rating per club

Status: designed 2026-12-17, waiting for Omar's approval.

## Intent

Omar, 2026-12-17: "I only want a ranking list for each club", "a separate rating that counts only that club's nights", "Remove records we have now", "Keep the cup as SH-Padel's ranking". This replaces his earlier decision of one global rating that follows the player: each club now rates its players only on its own nights, and the overall rating and the "All clubs" ranking go away.

My reading of the why: the 15 Dec cup filled the one ranking with SH-Padel's players, and each club wants a list of the people who actually play its nights.

Done separately the same day, at Omar's request: the club SH-Court was renamed **X3** (its club record's name; Finances stays on).

## Goals

- Each club has its own ranking: everyone with a rated match in that club's nights, ranked by their rating at that club.
- A player's rating at a club starts at 1000 and moves only on that club's finalized nights. The math is today's: score-share Elo, K 48 for a player's first 10 matches at that club then 32, a level knockout's tiebreak counts as one extra game, NEW under 5 matches at that club.
- Finalize night, Undo finalize and Recalculate rankings work as today, club by club.
- The Grand Padel Tournament (15 Dec, SH-Padel, the only rated night) becomes SH-Padel's ranking with the numbers it has now.
- Each player's match history, per club.

## Non-goals

- Any ranking or rating across clubs (removed).
- Seasons and club leaderboard copies (still on the roadmap).
- Any change to scoring or to which matches count.

## Anti-goals

- A night at one club moving anyone's rating at another club.
- Two different numbers for one player on the same screen.
- Losing the cup's results.

## Constraints

- Free Spark plan: the recalculation stays in the admin's browser; no Functions.
- The rules enforce who writes ratings, not just the screens. Rankings and histories stay public to read.
- The recalculation keeps its guarantees: nights replay in date, start time, id order; matches by slot then court; a re-run after an interruption finishes the same.
- Mobile first: tap targets ≥ 44px, no horizontal scroll at 320px.

## Approaches

1. **A rating per club on the player record (picked).** `players/{pid}.ratings.{clubId}`, and each stored match record (event) gains `clubId`. One replay works club by club; finalizing writes no more than today; the cup's records become SH-Padel's by adding `clubId` and moving the numbers, with no recalculation.
2. **A ranking collection under each club** (`clubs/{cid}/ranking/{pid}` and its events). Rejected: it moves every stored record, needs new listing and rules, and the "a player with rated matches can't be deleted" rule can't look inside every club's collection, so the player would still need a total.
3. **Work the ratings out each time the page opens.** Rejected: every visit would read every match the club ever played, eating the free plan's daily reads.

(Omar was first offered "club numbers next to the overall ones" or "a separate ranking per club"; "Remove records we have now" settled it: no overall numbers at all.)

## Design

### Data

- `players/{pid}`:
  - `ratings: { [clubId]: { rating, ratedMatches } }`: a player's numbers at each club where they have a rated match. Missing = none anywhere.
  - `ratedMatches`: kept as the **total across clubs**, only for the delete guard (a player with rated matches can't be deleted). Not shown anywhere.
  - `rating` (the overall rating) is **removed** from every player. New players are created without it.
- `players/{pid}/ratingEvents/{tid}_{matchId}`: same ids and fields as today, plus `clubId` (the tournament's club). `before`, `after`, `delta`, `nBefore`, `k` and `expected` are that club's numbers.
- `clubNames/{clubId}`: `{ name }`, public to read: the club names guests see on the rankings. Written by hand when a club is created or renamed, like clubs themselves. Now: X3 and SH-Padel.
- Index: `ratingEvents` (collection scope) `clubId` ASC, `key` DESC, for a player's history at one club.

### The replay (`src/lib/rating.ts`, `planRecalculation` in `api.ts`)

- State is kept per club and player. A player's starting numbers at a club: the `before`/`nBefore` of their first stored event at that club on or after `from`; else their stored `ratings[club]`; else 1000 and 0.
- Nights and matches replay in today's order; each match moves the numbers of its night's club only.
- Writes, in today's order: events (with `clubId`); then each changed player's `ratings.<club>` for the clubs that changed and `ratedMatches` = the sum over their clubs; then obsolete events; then the stale marks it read.

### Rules

- Any club's admin may update a player's `ratings` (a map) and `ratedMatches` (an int ≥ 0), nothing else. `rating` can't be written any more, so an app that hasn't updated is refused when it tries to rate a night: its Finalize fails safely, the night stays marked stale, and the next Recalculate from an updated app rates it.
- Creating a player: `ratedMatches` 0 and no `ratings`; a leftover `rating: 1000` from an app that hasn't updated is still accepted (and ignored), so adding a player keeps working on old apps.
- `clubNames`: anyone reads; only the club's owner writes, and only `name` (a non-empty string).

### Screens

- **`/rankings`**: "Rankings" and one button per club (from `clubNames`, by name). This is where the sign-in screen's link goes.
- **`/rankings/c/:clubId`**, a club's ranking:
  - The club's name above "Rankings"; a chip for each other club to switch; **Share link** (this club's link).
  - Everyone with a rated match at the club, highest rating first, ties by name, equal ratings share a place (1, 2, 2, 4), NEW under 5 matches there, "N matches" there. Tapping a name opens their history at this club.
  - Note: "Everyone starts at 1000 at each club, and only this club's nights count. Ratings change after an organizer finalizes a night, by each team's share of the games compared with what the ratings expected. NEW means fewer than 5 rated matches here. Tap a name to see their matches."
  - Empty: "No rated matches at X3 yet. The ranking appears once an organizer finalizes a night." An unknown club: "This club isn't on the list." with a link to `/rankings`.
  - Admins still get the "Recalculate rankings" banner when a night is marked stale.
- **`/rankings/c/:clubId/p/:playerId`**: the player's matches at that club, newest first, 20 at a time, as today; the header shows their rating and matches there; "← X3 rankings" goes back. None there: "No rated matches at X3 yet."
- **Old links** (`/rankings/p/:playerId`, shared before): open the player's history at the club where they have the most matches; with none, `/rankings`.
- **Links:** Home's Rankings (signed in) opens your current club's ranking; a tournament's "Player rankings" opens that night's club; the sign-in screen and the "not an organizer" screen open `/rankings`.
- **Players page** (admins): each player's line shows their rating and matches at the current club, or "Not rated here yet".

### Moving today's records

- Precondition, checked first: every finalized night is SH-Padel's (today only the Grand Padel Tournament is).
- Then, by hand with the owner's command-line access: every stored event gets `clubId` = SH-Padel; every player with rated matches gets `ratings.SH-Padel` = their current rating and matches; every player loses `rating`. This is exact: the cup's numbers are already a replay from 1000 of SH-Padel's nights alone.
- Check afterwards: the new replay, run read-only over the live data from the first finalized night, gives exactly the stored numbers.
- If the precondition fails (say X3's 17 Dec night was finalized from an old app): instead mark the earliest finalized night stale and let the new Recalculate replay everything from it.
- Order: publish the new rules, index and app first, then move the records. Tell Omar to update the app before finalizing tonight.

## My calls (Omar can correct)

- The total across clubs stays on the player only so a rated player can't be deleted; it's never shown.
- K and NEW count only the matches at that club.
- Club names become public (just the name, in their own record).
- `/rankings` is a club picker; signed in, Home goes straight to your current club.
- The Players page shows the current club's numbers.
- Old history links go to the player's club with the most matches.

## Left to the builder

- Component and hook structure, query shapes, test layout.
