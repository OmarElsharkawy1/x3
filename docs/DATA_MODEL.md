# X3 Padel data model

## Used now (v0.1)

```
users/{uid}                         self only
  displayName, email, photoUrl, clubId, createdAt

clubs/{clubId}                      admins of the club
  name, ownerUid, createdAt
  clubs/{clubId}/admins/{uid}       role: owner | admin, email, displayName, addedAt

invites/{email}                     the invited person + club admins
  clubId, role: "admin", email, invitedBy, createdAt

tournaments/{tid}                   read: anyone with the link · write: club admins
  clubId, name, date (YYYY-MM-DD), startTime ("21:00"), matchMinutes (20), courts (4)
  teamsPerGroup: 4 | 5
  knockoutCourts: { sf1: 2, sf2: 3, final: 2 }
  status: "active" | "completed", createdBy, createdAt, updatedAt

  tournaments/{tid}/teams/{A1..A5, B1..B5}
    group, slot, name, playerIds? (future)
    · all 10 seats always exist; slot 5 is ignored in the 8-team format

  tournaments/{tid}/matches/{id}
    id: "A-r{round}-{k}" | "B-r{round}-{k}" | "SF1" | "SF2" | "F"
    stage: group | semi | final, group, round, slot (time slot), court
    team1, team2 (team ids; knockouts are filled when a score is saved)
    placeholder1, placeholder2 ("1st Group A" …)
    score1, score2 (games, null = not played), tiebreakWinner: 1 | 2 | null
    updatedBy
```

Standings and the bracket are **calculated in the app** from the matches, never stored, so they can't disagree with the scores. Times are calculated from `startTime + slot × matchMinutes`.

## How it grows into the full SRS model (no migration)

| Planned | Added as |
|---|---|
| Global players with one rating | `players/{playerId}` (uid nullable for pre-created players) + `players/{id}/ratingEvents/{matchId}`; teams get `playerIds` |
| Club membership, strikes, suspensions | `clubs/{cid}/members/{playerId}` + `/strikes` (per club) |
| Seasons | `clubs/{cid}/seasons/{sid}` + `/results/{playerId}`; members get `seasonStartRating` |
| Applications, payments | `tournaments/{tid}/applications`, `tournaments/{tid}/payments` |
| Badges | `clubs/{cid}/badgeTypes`, `clubs/{cid}/badges` (admin-only), counts on the player |
| Inbox | `users/{uid}/notifications` |
| Phone login | `users/{uid}/private/contact`, `phoneIndex/{e164}`, `otpSessions/{hash}` (Cloud Functions, Blaze plan) |
