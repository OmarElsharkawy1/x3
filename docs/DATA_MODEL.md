# X3 Padel data model

## Used now (v0.1)

```
users/{uid}                         self only
  displayName, email, photoUrl, createdAt
  clubIds: [clubId, …]              every club you're an admin in (the account menu's club switcher)
  clubId                            the current club (the one the app opens on, on any device)

clubs/{clubId}                      admins of the club
  name, ownerUid, createdAt
  finances: true | missing          only clubs with true have Money and Finances (X3); the rules check it
  clubs/{clubId}/admins/{uid}       role: owner | admin, email, displayName, addedAt

  ── Finances: only in clubs with finances: true, for the owner and the admins the owner switches on ──
  clubs/{clubId}/moneyAccess/{uid}  the "Can see money" switch
    displayName, email, grantedAt
    · created only by the owner, for an existing admin; deleted with the admin
  clubs/{clubId}/money/{tid}        one night's money (tid = the tournament's id)
    tournamentName, date            snapshots, so a deleted tournament's money still shows
    fee                             EGP per player, the same for everyone
    paid: [playerId | "A1#1", …]    who paid; changed with arrayUnion / arrayRemove
    courts, snacks, other           expenses in EGP (missing = 0)
    split: [{ to: uid | "fund", name, pct, fromFeesMinusCourts? }]   whole percentages adding up to 100;
                                    fromFeesMinusCourts: true (stored only when set, never on the fund) = the row's % of
                                    fees − courts, paid first; the other rows share what's left (a minus included)
    updatedBy, updatedAt
    · the first write stores the fee default (last same-weekday night) and the weekday's split
  clubs/{clubId}/moneySettings/rules
    rules: { "0".."6": split }      by weekday, Sunday = 0; a day without a rule goes to the fund

invites/{email}                     the invited person + club admins
  clubId, role: "admin", email, invitedBy, createdAt

players/{playerId}                  read: anyone · one list shared by every club
  name ("Omar Elsharkawy", tidied), nameKey ("omarelsharkawy": lower-case, a–z and 0–9 only)
  clubId (home club: the club that added the player)
  ratings: { [clubId]: { rating, ratedMatches } }   a player's numbers at each club where they have a rated match;
                                    each club starts everyone at 1000 and counts only its own nights; missing = none there
  ratedMatches                      the total across clubs, only so a player with rated matches can't be deleted
  uid                               the account linked to them (accounts/{uid}), or null; a linked player can't be deleted
  side (optional)                   "right" | "left" | "both"; public. Set by any organizer, or by the player once linked
  createdBy, createdAt
  editedInClub                      the club an admin last renamed from
  nickname (optional)               shown instead of the short form ("Awad" for Ahmed Awad); letters and digits with a letter,
                                    up to 15; the app keeps it unlike any other player's nickname, short form or name
  · any club's admins add or rename; only the home club's admins delete (and only with 0 rated matches)
  · ratings and ratedMatches are written only by recalculate() (any club's admin may write those two fields);
    a new player has neither club numbers nor an overall rating (an old app's rating: 1000 is accepted and ignored)

  players/{playerId}/ratingEvents/{tid}_{matchId}   read: anyone · write: any club's admin
    one per player per rated match; the id makes a re-run overwrite, never duplicate
    tid, clubId (the night's club: whose numbers it moves), matchId, date (the night's), key ("{date}T{startTime}~{tid}~{slot 00}~{court}": replay order)
    before, after, delta (that club's rating, to 0.1), nBefore (matches at that club before it), k (48 or 32)
    gamesFor, gamesAgainst (the score from this player's side), tiebreak: "won" | "lost" | missing
    share, expected (4 decimals), teammateId, opponentIds [id, id]
    (the player is the parent document; it isn't stored)
    · recalculating from date D restores each player at each club to the before/nBefore of their first event there on or after D

accounts/{uid}                      a player who signed up · read: themselves + any club's admins
  displayName, email                from their Google account
  status: "waiting" | "approved" | "refused"
  playerId | name                   who they say they are: someone on the list, or a new full name (the other is null)
  gender, side                      what they sent; on approval these move to the player and are deleted here
  tid                               the night they signed up from, or null
  askedAt, decidedBy, decidedAt
  · the person creates it, and may change or delete it until it's approved; any club's admin approves or refuses
  · approving links both ways in one batch (accounts/{uid}.playerId and players/{id}.uid); a new name also makes
    the player and its name lock. Disconnecting deletes the account and sets the player's uid to null
  · merging two names that are one person moves playerId (and the uid) to the player who stays; the other player, their
    name lock and playerPrivate are deleted, and their entries, applications and team seats move to the player who stays
  · it never makes anyone an admin

playerPrivate/{playerId}            read: any club's admins + the linked player
  gender: "m" | "f"                 its own document, because rules are per document and players are public

clubNames/{clubId}                  read: anyone · write: the club's owner
  name                              the club's name on its public ranking (clubs/{clubId} itself is admins only)

ratings/state                       read: anyone · write: any club's admin
  stale: { [tid]: "YYYY-MM-DD" }    finalized nights changed since they were rated (a score, tiebreak, players,
                                    date or start time), with the date to replay from; finalize and undo write it too,
                                    and recalculate() deletes the entries it read once it has written everything

playerNames/{nameKey}               read: signed in · the name's uniqueness lock, across all clubs
  playerId
  · created in the same batch as the player (or a rename); the rules refuse a second lock
    with the same key, and only free a lock when its player is renamed or deleted
  · was clubs/{clubId}/playerNames until 2026-12-14 (copied across once, old locks deleted)

tournaments/{tid}                   read: anyone with the link · write: club admins
  clubId, name, date (YYYY-MM-DD), startTime ("21:00"), matchMinutes (20), courts (4)
  teamsPerGroup: 4 | 5, or 3 for the cup
  format: "cup12" | missing         missing = an 8/10-team night; "cup12" = the 12-team cup
                                    (4 groups of 3, first to 6 games); set at creation, never changed
  knockoutCourts: { sf1: 2, sf2: 3, final: 2 }
  status: "active" | "completed", createdBy, createdAt, updatedAt
  registration: "open" | missing    players can ask to join (also needs: not finalized, no score yet, date not past)
  finalizedAt                       set = the night counts for the ratings; a finalized night can't be deleted

  tournaments/{tid}/teams/{A1..A5, B1..B5}      8/10-team nights
  tournaments/{tid}/teams/{A1..A3, …, D1..D3}   the cup
    group, slot, name, playerIds ([id, id] | [id] | [])
    · all 10 seats always exist on 8/10-team nights; slot 5 is ignored in the 8-team format
    · new teams are players (name ""); old ones have a typed name and no playerIds, and show it

  tournaments/{tid}/matches/{id}
    id: "A-r{round}-{k}" | "B-r{round}-{k}" | "SF1" | "SF2" | "F"
        cup: "{A..D}-r{0..2}-0" (group g on court 1..4) | "QF1".."QF4" (courts 1–4) | "SF1" | "SF2" | "F"
    stage: group | quarter | semi | final, group, round, slot (time slot), court
    team1, team2 (team ids; knockouts are filled when a score is saved)
    placeholder1, placeholder2 ("1st Group A" …)
    score1, score2 (games, null = not played), tiebreakWinner: 1 | 2 | null
    updatedBy

  tournaments/{tid}/entries/{playerId}           the night's player list · read: anyone · write: the club's admins
    paid (bool, public on purpose), clubId (the tournament's club), tid, addedBy, addedAt, updatedBy, updatedAt
    · one record per player (the id is the player id); everyone on a team is on it
    · Reset teams and deleting the tournament keep it; the money pages count Paid from it when a night has one
    · the linked player may delete their own while it isn't paid, leaving a "left" application in the same batch
      (the rules can't look through the teams, so "not once you're on a team" is the app's check)
    · old typed-name nights have none, and keep their Paid ticks in money/{tid}.paid

  tournaments/{tid}/applications/{playerId}      asking for a place · read: the club's admins + the linked player
    uid, clubId (the tournament's club), tid, askedAt, decidedBy, decidedAt
    status: "applied" | "declined" | "left"
    · created by the linked player while registration is open; they can take it back, and ask again after leaving, not after a decline
    · confirming = adding the player to entries, which deletes this in the same batch; there's no "confirmed" status
    · a full night's applications are its waiting list, oldest first; nobody moves up without an admin
```

Ratings are calculated in the admin's browser (`src/lib/rating.ts`, score-share Elo) when a night is finalized or the rankings are recalculated, and stored on the players, per club, with one event per match. Standings and the bracket are **calculated in the app** from the matches, never stored, so they can't disagree with the scores. Money totals, shares and the fund balance are calculated the same way from `money/{tid}` (`src/lib/money.ts`). Times are calculated from `startTime + slot × matchMinutes`.

## How it grows into the full SRS model (no migration)

| Planned | Added as |
|---|---|
| Club membership, strikes, suspensions | `clubs/{cid}/members/{playerId}` + `/strikes` (per club) |
| Seasons | `clubs/{cid}/seasons/{sid}` + `/results/{playerId}`; members get `seasonStartRating` |
| Joining as a pair, payments | fields on `tournaments/{tid}/applications`, `tournaments/{tid}/payments` |
| Badges | `clubs/{cid}/badgeTypes`, `clubs/{cid}/badges` (admin-only), counts on the player |
| Inbox | `users/{uid}/notifications` |
| Phone login | `users/{uid}/private/contact`, `phoneIndex/{e164}`, `otpSessions/{hash}` (Cloud Functions, Blaze plan) |

## Backups

The free plan makes none. The club's owner downloads one from the Admins page (`src/data/backup.ts`): a JSON file with `documents`, each path
→ its fields. Dates are `{"$time": "2026-12-24T19:00:00.000Z"}`. To restore, write each document back at its path with admin access
(the Firebase Admin SDK), turning `$time` into a timestamp. Name locks (`playerNames/{nameKey}` = `{playerId}`) aren't in the file: make them from
the players' `nameKey`. The players and `ratings/state` are shared by every club, so restoring those affects all of them.
