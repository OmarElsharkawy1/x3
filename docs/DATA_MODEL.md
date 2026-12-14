# X3 Padel data model

## Used now (v0.1)

```
users/{uid}                         self only
  displayName, email, photoUrl, clubId, createdAt

clubs/{clubId}                      admins of the club
  name, ownerUid, createdAt
  clubs/{clubId}/admins/{uid}       role: owner | admin, email, displayName, addedAt

  ── Finances: only the owner and the admins the owner switches on ──
  clubs/{clubId}/moneyAccess/{uid}  the "Can see money" switch
    displayName, email, grantedAt
    · created only by the owner, for an existing admin; deleted with the admin
  clubs/{clubId}/money/{tid}        one night's money (tid = the tournament's id)
    tournamentName, date            snapshots, so a deleted tournament's money still shows
    fee                             EGP per player, the same for everyone
    paid: [playerId | "A1#1", …]    who paid; changed with arrayUnion / arrayRemove
    courts, snacks, other           expenses in EGP (missing = 0)
    split: [{ to: uid | "fund", name, pct }]   whole percentages adding up to 100
    updatedBy, updatedAt
    · the first write stores the fee default (last same-weekday night) and the weekday's split
  clubs/{clubId}/moneySettings/rules
    rules: { "0".."6": split }      by weekday, Sunday = 0; a day without a rule goes to the fund

invites/{email}                     the invited person + club admins
  clubId, role: "admin", email, invitedBy, createdAt

players/{playerId}                  read: anyone · write: admins of the player's club
  name ("Omar Elsharkawy", tidied), nameKey ("omarelsharkawy": lower-case, a–z and 0–9 only)
  clubId (home club), rating (starts at 1000), ratedMatches, uid (null until accounts exist)
  createdBy, createdAt

clubs/{clubId}/playerNames/{nameKey}   admins of the club · the name's uniqueness lock
  playerId
  · created in the same batch as the player (or a rename); the rules refuse a second lock
    with the same key, and only free a lock when its player is renamed or deleted

tournaments/{tid}                   read: anyone with the link · write: club admins
  clubId, name, date (YYYY-MM-DD), startTime ("21:00"), matchMinutes (20), courts (4)
  teamsPerGroup: 4 | 5
  knockoutCourts: { sf1: 2, sf2: 3, final: 2 }
  status: "active" | "completed", createdBy, createdAt, updatedAt

  tournaments/{tid}/teams/{A1..A5, B1..B5}
    group, slot, name, playerIds ([id, id] | [id] | [])
    · all 10 seats always exist; slot 5 is ignored in the 8-team format
    · new teams are players (name ""); old ones have a typed name and no playerIds, and show it

  tournaments/{tid}/matches/{id}
    id: "A-r{round}-{k}" | "B-r{round}-{k}" | "SF1" | "SF2" | "F"
    stage: group | semi | final, group, round, slot (time slot), court
    team1, team2 (team ids; knockouts are filled when a score is saved)
    placeholder1, placeholder2 ("1st Group A" …)
    score1, score2 (games, null = not played), tiebreakWinner: 1 | 2 | null
    updatedBy
```

Standings and the bracket are **calculated in the app** from the matches, never stored, so they can't disagree with the scores. Money totals, shares and the fund balance are calculated the same way from `money/{tid}` (`src/lib/money.ts`). Times are calculated from `startTime + slot × matchMinutes`.

## How it grows into the full SRS model (no migration)

| Planned | Added as |
|---|---|
| Ratings (phase 2) | `players/{id}/ratingEvents/{tid}_{matchId}`; tournaments get `finalizedAt`, `ratingsStale` |
| Club membership, strikes, suspensions | `clubs/{cid}/members/{playerId}` + `/strikes` (per club) |
| Seasons | `clubs/{cid}/seasons/{sid}` + `/results/{playerId}`; members get `seasonStartRating` |
| Applications, payments | `tournaments/{tid}/applications`, `tournaments/{tid}/payments` |
| Badges | `clubs/{cid}/badgeTypes`, `clubs/{cid}/badges` (admin-only), counts on the player |
| Inbox | `users/{uid}/notifications` |
| Phone login | `users/{uid}/private/contact`, `phoneIndex/{e164}`, `otpSessions/{hash}` (Cloud Functions, Blaze plan) |
