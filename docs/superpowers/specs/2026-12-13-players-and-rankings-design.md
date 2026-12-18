# Players and rankings: design

Status: phase 1 (players) and phase 2 (ratings, rankings) built and live (phase 2 on 2026-12-16, plan `docs/superpowers/plans/2026-12-16-ratings-phase-2.md`, whose Rulings record where it differs from this doc, e.g. staleness lives in `ratings/state`, not on tournaments). Date: 2026-12-13.

> **Update 2026-12-14 (Omar's decisions):** every club shares **one player list** and there is **one global ranking**.
> Names are unique across all clubs, the lock is the top-level `playerNames/{nameKey}`, and the Rankings page is a
> single public page for everyone (`/rankings`), not one per club. The sections below are updated to match; the
> clubs work is specified in `2026-12-14-clubs-shared-players-cup-design.md`.

## Why

Today a team is one typed box ("Omar & Ali"), so nothing ties a person's results together from one night to the next. Omar wants a list of players with **unique names**, so that each player carries a **ranking score** that follows them as partners change. The ranking is shared with the group on a public page.

## What Omar decided

- **Names are English only and unique across every club** (one shared list since 2026-12-14). If "Ahmed Mohamed" is taken, the new player adds a father's or grandfather's name ("Ahmed Mohamed Hassan").
- **Picking players:** typing in a player box suggests matching players. If the typed name isn't an existing player, the app offers **+ Add "…" as a new player**. A name that already exists can't be added again.
- **How teams appear:** full names on two lines on match cards. In tight spots (standings, team schedule table, schedule image) a short form: "Omar E. & Mohamed H.".
- **Rating:** one Elo rating per player (from the roadmap). A team's strength is the average of its two players. New players' ratings move faster at first. Ratings apply when an admin taps **Finalize night**. **Recalculate** replays finalized nights in order. Every change is logged per player and per match.
- **Margin counts, as score share (option B).** The result of a match for a team is its share of the games: 4–3 is 0.571, 3–3 is 0.5. A strong team that scrapes a narrow win over a weak team can lose rating. Omar accepted this.
- **Rankings are public:** a page shared by link, with rank, name, rating and matches played. Players with under 5 rated matches are marked "NEW".
- **Rating history is public too:** tapping a player on the Rankings page shows their recent matches with the points gained or lost, so anyone can see why a rating moved.
- **A new tournament each week.** Omar creates a new tournament for every night rather than resetting last week's page, so a finalized night can be locked.
- **Data shape (approach 1, below):** a global `players` collection, as the roadmap planned, with one name lock per name (`playerNames/{nameKey}`).

## Goals

1. An admin can fill a tournament's teams by picking two players per team, adding new players on the spot, with no duplicate names possible, even when two admins add at once.
2. Admins can fix a player's name (typo) without losing their history or rating.
3. Finalizing a night updates every player's rating from that night's matches, using the score-share Elo above.
4. Anyone with the link can see the one global ranking, and each player's match-by-match rating history.

## Non-goals (for now)

- Player accounts, phone sign-in, and player profiles beyond the rating history (no photo, bio or stats page). `uid` stays `null`.
- Seasons, strikes, badges, applications, payments, auto matchmaking (all still on the roadmap).
- Merging two existing player records into one.
- Arabic names or non-English letters.
- Changing the tournament format, schedule or standings rules.

## Anti-goals (this would count as failure even if it works)

- **Duplicates slipping in.** Two records for the same person split their ranking. The database itself must refuse a duplicate name, not just the screen.
- **Leaving the free Spark plan.** No Cloud Functions, no Storage, and the Rankings page must not re-read history on every visit.
- **Breaking existing tournaments.** Old tournaments with typed team names keep showing their names and simply don't count for ratings.
- **Slower match-night scoring.** Entering a score stays one tap per side, exactly as today.

## Constraints

- Free plan: everything runs in the browser. Ratings are calculated in an admin's browser and written by admins. The rules can check *who* writes, not the math. This is acceptable because only invited admins can write.
- Firestore has no unique constraint. Uniqueness comes from a lock document whose ID is the name key: Firestore treats a write to an existing ID as an update, which the rules refuse.
- Batched writes allow at most 20 `get()`/`exists()` lookups in the rules per batch. Big writes (a rename touching many records, a recalculation) must be split so each batch stays within that.
- Daily free quota: 50,000 reads and 20,000 writes. A recalculation must start from the earliest changed night, not from the beginning of time (see Recalculate).
- Existing conventions apply (CLAUDE.md): standings and the bracket stay calculated in the app, confirmations are shown in the page (never `confirm()`), tap targets are at least 44px, times use Africa/Cairo.

## Approaches considered

1. **Global `players` collection plus a name lock (chosen).**
   - `players/{playerId}` holds the player.
   - `playerNames/{nameKey}` is the uniqueness lock, shared by every club (was per club until 2026-12-14).
   - It matches the roadmap's shape for accounts and multi-club ratings, so there's nothing to migrate later. The cost is one extra lock document per player.
2. **Players inside the club** (`clubs/{clubId}/players`). Slightly simpler rules today, but the roadmap's rating follows a player across clubs, so this would need a data move later. Rejected.
3. **The name as the player's ID** (`players/{nameKey}`). Uniqueness comes for free, but a rename means a new ID and rewriting every team and rating record. Renaming is required. Rejected.

Also rejected: **calculating ratings on every Rankings visit** instead of storing them. It can never drift, but each visit re-reads all history, which exceeds the free daily read quota within about a year of weekly use.

## Data model (additions only, no migration)

```
players/{playerId}                      public read
  name            "Omar Elsharkawy"     display name, tidied (see Names)
  nameKey         "omarelsharkawy"      see Names
  clubId          home club (the club that added the player; only its admins can delete them)
  editedInClub    the club an admin renamed from (lets another club's admins fix a typo)
  rating          number, starts at 1000
  ratedMatches    number of matches that changed this rating
  uid             null                  (future: linked account)
  createdAt, createdBy

playerNames/{nameKey}                   the uniqueness lock, one per name across all clubs; signed-in read
  playerId

players/{playerId}/ratingEvents/{tid}_{matchId}   public read; one per player per rated match
  tid, matchId, date (the tournament date), order (position of the match within the night)
  before, after, delta
  gamesFor, gamesAgainst   the score from this player's side, as entered
  tiebreak        "won" | "lost" | absent (knockout decided on tiebreak)
  share           this player's team's score share (S)
  expected        expected share (E)
  k               the K used
  teammateId, opponentIds [2]

tournaments/{tid}                       + finalizedAt (timestamp | absent)
                                        + ratingsStale (bool; true when scores change after finalizing)
tournaments/{tid}/teams/{seat}          + playerIds: [id, id] | [id] | []   (the field already exists in types.ts as optional)
```

- **Teams don't store copies of player names.** The tournament page loads the players it needs by ID (at most 20 per tournament, one `in` query of up to 30 IDs), so a rename shows up everywhere at once. The extra reads are small: about 20 per page view.
- **Old teams** have `name` and no `playerIds`. Display falls back to `name`. New teams leave `name` empty.
- `status` keeps its current values. Finalizing is marked by `finalizedAt`.

## Names

- **Allowed:** English letters, spaces, hyphens, apostrophes and dots. 2 to 40 characters. **At least two words** (first name and family name). *(My call: a single first name is bound to collide.)*
- **Tidying on save:** trim, collapse repeated spaces, and capitalize the first letter of each word, leaving the rest as typed (so "McDonald" survives). *(My call.)*
- **Name key** (what "same name" means): lower-case, then remove everything that isn't a–z or 0–9. So "Omar El-Sharkawy", "omar elsharkawy" and "Omar  Elsharkawy" are all `omarelsharkawy` and count as the same name.
- **"Did you mean" before adding:** when the typed name isn't taken, list up to 3 existing players whose keys are close (for example an edit distance of 2 or less, or the same first and last word). This catches typos like "Omar Elsharkawi". *(My call. The exact similarity measure is the builder's.)*

## Screens

### Player picker (replaces the single team box)

Used on **New tournament** and in **Teams → Edit teams**. Each seat (A1…B5) gets two player boxes.

```
A1  [ Omar Els|                    ]  [ Ali Hassan          ✕ ]
      Omar Elsharkawy
      Omar Elsayed
      + Add "Omar Els" as a new player
```

- **Suggestions:** the club's whole player list is loaded once (a few dozen players) and filtered as you type, matching anywhere in the name key. Names whose words *start* with the typed text are listed first. Show up to 6.
- **Players already on another team** in this tournament are shown greyed with "in B3" and can't be picked.
- **Adding:** the last option is **+ Add "<tidied name>" as a new player**. Any "Did you mean" matches appear just above it. Tapping Add creates the player and lock in one batch and picks them. If the lock already exists (someone just added that name), show "That name is taken" and the existing player to pick instead.
- **Incomplete teams are allowed while setting up.** A seat can be saved with 0, 1 or 2 players.
- **Old typed names:** when editing a tournament whose team still has a typed `name` and no players, show "was: <name>" under the boxes as a hint.
- **Reset teams** clears `playerIds` as well as `name`. **Switching 8 ↔ 10** keeps players, as it keeps names today.

### Team display

- **Match cards:** each side shows the two full names on two lines.
- **Standings, team schedule table, tiebreak buttons and the schedule image:** short form "Omar E. & Mohamed H.", made of the first word plus the initial of the last word. If two players in the same tournament would get the same short form, those two show their full names instead.
- A team with no players and no typed name keeps today's fallback ("Group A · Team 1").

### Players page (admins), `/players`

- The club's players, sorted by name, with a search box, a rating and the number of rated matches.
- **Add player** (same rules as the picker).
- **Rename:** one batch that deletes the old lock, creates the new lock and updates `name`/`nameKey`. Refused if the new key is taken.
- **Delete:** only for players with 0 rated matches who aren't on any team in a tournament that hasn't been finalized. *(Checking the second condition needs a collection-group query on `teams` by `playerIds`. The builder may simplify this to "0 rated matches" and clear the player from unfinalized teams in the same action.)*
- Linked from the top bar next to **Admins**.

### Finalize night (tournament page, admins)

- A **Finalize night** button appears once at least one match has a score.
- An in-page confirmation lists any matches without a score ("3 matches have no score and won't count"). It refuses (and says which) if any *scored* match has a team without exactly two players.
- On confirm, the app reads the current ratings of the players involved and replays the night's scored matches in order (by slot, then court). It writes the new `rating`/`ratedMatches` on each player and a `ratingEvents` doc per player per match. Finally it sets `finalizedAt`.
- After finalizing, the page shows "Finalized · ratings updated" and the button is gone.
- **A finalized night is locked.** Its rating changes would otherwise be lost without warning.
  - **Refused:** Reset teams, Clear all scores, switching 8 ↔ 10, and Delete. The buttons are hidden, and the rules also refuse deleting a finalized tournament.
  - **Still allowed:** fixing a single score or tiebreak, changing a team's players, and changing the date. These mark the night stale (see Recalculate).
- **Undo finalize** (admins, in-page confirmation) takes a night back out of the rankings: it recalculates from that night's date without it, deleting its events, and then clears `finalizedAt`. The night is then an ordinary unfinalized night again, which can be edited, reset or deleted. This is the way to remove a night entered by mistake. *(My call.)*
- **A knockout left level with no tiebreak winner picked** counts as a match without a score: the confirmation lists it with the unscored ones. *(My call.)*
- **Order between nights matters.** Finalizing a night that's dated *before* an already-finalized night triggers a recalculation from that date (see Recalculate) instead of a plain apply.

### Recalculate

- **When needed:** any of these on a finalized night sets `ratingsStale: true` on that tournament:
  - editing a score, a tiebreak or a team's players
  - changing the night's **date**, which changes the replay order. The recalculation then starts from the earlier of the old and new dates. *(My call.)*

  Admins then see a banner on that tournament and on the Rankings page: "Scores changed after finalizing. **Recalculate rankings**".
- **What it does:** it takes the earliest stale or affected night. It restores each player's rating as it was before that night, from the `before` value of their earliest event on or after that date, or 1000 if they have none. `ratedMatches` is restored the same way, by counting the player's events before that date. It then replays every finalized night from that date onward in order (date, then `finalizedAt`, then match order), rewriting events and ratings and clearing `ratingsStale`. Events of the replayed nights that the replay no longer produces must be deleted, for example a match whose score was cleared. *(My call. Otherwise stale events keep showing in a player's history.)*
- **Splitting the work:** writes go in batches of at most 450 operations, and the rules' lookups per batch stay within the limit. If it's interrupted, running it again must produce the same result. Event IDs are deterministic, so the work is idempotent.

### Rankings page (public), `/rankings`

```
RANKINGS
 1  Omar Elsharkawy      1084   23 matches
 2  Ali Hassan           1061   19 matches
 3  Mohamed Ahmed Hassan 1040    4 matches  NEW
```

- Every player with at least 1 rated match, from every club, sorted by rating. Ties are listed alphabetically.
- "NEW" when `ratedMatches` < 5.
- A **Share link** button (same pattern as tournaments). It's linked from the home dashboard and from each tournament page.
- A query on `players` with `ratedMatches > 0`, ordered by `rating` desc (a single-field order; check whether the inequality needs an index).
- No club name in the header, so club documents stay private.
- Tapping a player opens their rating history.

### Rating history (public), `/rankings/p/:playerId`

```
Omar Elsharkawy · 1084 · 23 matches

13 Dec  with Ali H.     v Mohamed A. & Karim S.   4–3   +0.8
13 Dec  with Ali H.     v Tarek F. & Amr N.       2–4   −6.1
06 Dec  with Hassan M.  v Ziad K. & Omar S.       5–1  +11.0
```

- The player's events, newest first (by `date`, then `order`), 20 at a time with **Show more**.
- Each row shows the date, partner, opponents, the score (with "TB" when decided on tiebreak) and the change, green for a gain and red for a loss.
- Names come from the player list, which the page already has from the Rankings query. A player from outside that list shows as "Unknown player".
- A short note at the top explains the rule in one sentence: "Points depend on your share of the games compared with what the ratings expected, so a narrow win over a weaker team can lose points."
- Reads: one page of 20 events per visit, which is small.

## Rating math (score-share Elo)

All constants live in one module (`src/lib/rating.ts`) with unit tests.

- **Team rating** = the average of its two players' current ratings.
- **Expected share** for team 1: `E1 = 1 / (1 + 10^((R2 − R1) / 400))`, and `E2 = 1 − E1`.
- **Actual share** for team 1: `S1 = g1 / (g1 + g2)` from the games, and `S2 = 1 − S1`.
  - **Knockout decided on tiebreak** (games level): the tiebreak counts as one extra game for its winner (3–3 plus tiebreak becomes 4–3).
  - **A match with no score**, or 0–0, doesn't count.
- **Each player's change:** `delta = K_player × (S_team − E_team)`, rounded to one decimal place. Ratings are stored to one decimal place and shown rounded to whole numbers.
- **K:** 48 for a player's first 10 rated matches, then 32. *(My call. The point is that new players move faster. The values are tunable constants.)* Under score share, a 4–3 win between equal teams moves an established player by about +2.3, and 6–0 by +16.
- **Ratings update after every match,** in order within the night, not once per night.

## Rules (firestore.rules) and tests

- **`clubs/{clubId}`:** unchanged (private; the global Rankings page needs no club name).
- **`players`** (as built in phase 1, with the 2026-12-14 shared list):
  - Public read.
  - Create: only by an admin of `clubId`, and only if the lock `playerNames/{nameKey}` exists after the batch and points to this player.
  - Update: by admins of `clubId` or of `editedInClub` (any club's admins can fix a typo). `clubId` can't change. A name change requires the lock for the new key to exist after the batch and point to this player.
  - Delete: by admins of `clubId`, only when `ratedMatches == 0`.
- **`playerNames`** (top level):
  - Read: any signed-in user. Create: only together with its player, as above.
  - No updates. Delete: when its player is deleted or renamed away from it in the same batch.
- **`ratingEvents`:** public read. Writes by admins of the club whose night is being finalized, which can include players from other clubs now that the list is shared. *(Open for phase 2: how the rules check this.)*
- **Tournament `finalizedAt` / `ratingsStale`:** covered by the existing tournament update rule (admins). Add: tournament **delete** is refused when `finalizedAt` exists.
- **Team `playerIds`:** the rules don't check that the IDs exist or belong to the club. Only admins write teams, and the picker only offers the club's players. *(My call.)*
- **Lookup limit:** a finalize batch writes events for up to 20 players. Each event write looks up its player and the admin record, which may exceed 20 lookups per batch. The builder checks this in the emulator, which enforces the limit, and splits the batch (for example per match) if needed.
- **Tests:** extend `tests/rules/firestore.rules.test.ts` (which runs the real `api.ts`), with at least these cases:
  - Two admins adding the same name: the second fails.
  - Keys that differ only in case or punctuation collide.
  - Rename to a taken name fails.
  - Outsiders and guests can't add, rename or delete players, or write ratings.
  - Guests can read players, rankings, events and the club's name, but still not its admins or invites.
  - A finalized tournament can't be deleted; an unfinalized one still can.
  - The finalize batch and the recalculate batches pass the rules.
  - Unit tests for `rating.ts`: the expected value, score share, the tiebreak rule, K switching, and a replay that matches a hand-calculated example.

## Delivery

One design, built in **two phases**, each shippable on its own:

1. **Players:** the data, rules and tests, the picker, the Players page, and the team display changes. After this, teams are made of real players, but nothing is rated yet.
2. **Rankings:** `rating.ts`, Finalize night with the lock and Undo finalize, ratingsStale and Recalculate, the Rankings page and the rating history.

Nights played after phase 1 and before phase 2 can be finalized once phase 2 ships. Finalizing in date order rates them correctly.

## Left to the builder

- Component structure, styling within the brand conventions, and keyboard/focus behaviour of the picker (it must work well with the iPhone keyboard).
- The exact similarity measure for "Did you mean".
- How the tournament page loads players (a one-time `in` query versus a live listener), as long as a rename shows up without a reload on the admin's own screen.
- Whether Delete on the Players page checks unfinalized teams or uses the simplified rule (see Players page).
- Index definitions (`firestore.indexes.json`) for the new queries.
- How Finalize resumes if it's split into several batches and interrupted part-way.
- Add player, Finalize, Undo finalize and Recalculate need a connection (they read before writing); the builder decides how to say so when offline.
