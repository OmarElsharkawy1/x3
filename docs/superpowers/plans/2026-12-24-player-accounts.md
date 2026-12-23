# Player accounts and registering for a night: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Players sign in, say who they are, male or female and which side they play; an organizer approves the account once, and confirms each person who asks to join a night.

**Architecture:** `accounts/{uid}` is the request and the link to a player in the shared list; approving fills `players/{pid}.uid`. A night has `registration: "open"` and one request per player in `applications/{pid}`; confirming turns it into today's `entries/{pid}`. Which card a player sees, places left and the waiting list are worked out in the browser (`src/lib/signup.ts`); the rules enforce who may write what.

**Tech Stack:** as the project: React 19, TypeScript, Firestore (Spark), vitest, rules-unit-testing, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-player-accounts-design.md`

## Global Constraints

- Free Spark plan: no Functions, no Storage, no SMS. No new Firestore index.
- Organizers stay invite-only. A night's link works with no account.
- Male/female is readable by organizers and that player only, never on `players/{id}`.
- The organizer confirms each person each night: nothing puts a player on `entries` but an organizer.
- Organizer-only code and the sign-up form load when opened, not in the main file.
- Sizes and colours from the design scales; 44px taps; 4.5:1 in both themes; no sideways scroll at 320px; questions in the page.
- Words: "Right", "Left", "Both sides"; "Male", "Female"; "Join", "Confirm", "Decline", "waiting list".

## Rulings (where the spec is silent)

1. Registration counts as open only while the night is still to be played: `registration == "open"`, not finalized, no score yet, date not past (5 AM Cairo, as on Home).
2. Organizers of the night don't get the Join card: they add themselves on the list.
3. Declined for a night: the player can't ask again for that night; an organizer can still confirm them.
4. Adding someone to the list any way (picker, paste, Save teams) removes their request.
5. A linked player can't be deleted from the Players page until the account is disconnected.
6. When an account is approved, side and male/female move to the player; the account keeps only the link.
7. A player's Home lists only nights that are open or that they're on.

## Review Focus

1. Two people claim the same player, or an organizer approves on two phones: the second approval is refused and says who has it (Task 1).
2. A player crafts a write to confirm themselves, mark themselves paid, or read others' requests or male/female: refused (Task 1).
3. A new name taken between asking and approving: the organizer is offered that player instead of an error (Tasks 1, 3).
4. A player leaves while an organizer puts them on a team: the organizer sees it and can fix it (Tasks 2, 3).
5. No signal: a player isn't told "sign up" when the phone just doesn't know their account yet (Task 4).

---

### Task 1: The database

**Files:** Modify `src/lib/types.ts`, `src/data/api.ts`, `firestore.rules`; test `tests/rules/firestore.rules.test.ts`.

**Interfaces, produces:**
- `type Side = "right" | "left" | "both"`; `type Gender = "m" | "f"`; `Player.side?: Side`; `Tournament.registration?: "open"`
- `interface Account { id; displayName; email; status: "waiting" | "approved" | "refused"; playerId: string | null; name: string | null; gender?: Gender; side?: Side; tid: string | null; askedAt?; decidedBy?; decidedAt? }`
- `interface Application { id /* playerId */; uid; clubId; tid; status: "applied" | "declined" | "left"; askedAt?; decidedBy?; decidedAt? }`
- `askForAccount(user, { playerId, name, gender, side, tid })`, `withdrawAccount(uid)`
- `approveAccount(a: Account, by: { uid; clubId }, o?: { playerId?: string; night?: NightClub; add?: boolean }): Promise<string>` (the player's id): one batch: link, side, male/female, a new player with its name lock, and the night (`add` → `entries`, else a request with `a.askedAt`). Throws `NameTakenError` or `PlayerHasAccountError`.
- `refuseAccount(a, uid)`, `disconnectAccount(p: Player)`
- `saveDetails(playerId, { side?, gender? })` for the player; `renamePlayer(p, name, clubId, nickname?, details?: { side: Side | null; gender: Gender | null })` for organizers, one write
- `setRegistration(t, open)`, `applyToNight(t, playerId, uid)`, `takeBackApplication(t, playerId)`, `declineApplication(t, playerId, uid)`, `leaveNight(t, playerId, uid)`; confirming is `addEntry`, which now also removes the request; `deleteTournament` removes requests; `deletePlayer` removes `playerPrivate`

- [ ] Rules tests first, `describe("player accounts")`: asks and is approved as an existing player (uid, side, private male/female, account keeps only the link); approved as a new player with its lock; approved as someone else; two claims on one player, second approval fails with `PlayerHasAccountError`; a taken new name gives `NameTakenError`; refused, changed and sent again; disconnect frees both and the player can be claimed again; a stranger can't approve, read other accounts, fake an email, claim a taken player or write a player's uid; the player changes only their own side and male/female; organizers read male/female, others don't; a linked player can't be deleted; an organizer sets details with a rename in one write.
- [ ] `describe("registering for a night")`: join only when open, linked and not on the list; the time is the server's; the organizer sees requests, confirms (request gone, entry unpaid), declines (no asking again); take back; leave when unpaid, refused when paid; asking again after leaving; a player can't confirm themselves, ask for someone else, or read others' requests; approve and add in one step, and approve only keeps the place in the queue; another club's organizer can't; deleting a night removes its requests.
- [ ] Run `npm run test:rules`: the new tests FAIL (functions missing), the 84 pass. Implement. Run: all pass. `npx tsc -b` clean. Commit.

### Task 2: What each person sees, and sides in the teams

**Files:** Create `src/lib/signup.ts`, `src/lib/signup.test.ts`; modify `src/lib/makeTeams.ts`, `src/lib/makeTeams.test.ts`, `src/lib/nightPlayers.ts` (+ test).

**Interfaces, produces:**
- `SIDE_NAMES`, `GENDER_NAMES`; `isOpen(t, matches, now): boolean` (Ruling 1); `placesLeft(t, entries): number`
- `joinStep(o: { user: boolean; account: Account | null | undefined; open: boolean; entry: Entry | null; seat: string | null; application: Application | null | undefined }): "none" | "sign-in" | "sign-up" | "checking" | "refused" | "join" | "asked" | "declined" | "left" | "on-list" | "on-list-paid"` (`undefined` = not known yet → "none")
- `requests(applications, entries)`: `{ asked: Application[]; declined: Application[]; left: Application[] }`, asked oldest first, nobody already on the list
- `sameSide(a?: Side, b?: Side): boolean`; `sideCounts(sides)` → "9 right · 7 left · 2 both · 2 not set"
- `Rated.side?: Side`; `MadeTeams.sameSide: [string, string][]`; cost `SAME_SIDE_POINTS = 40` < `REPEAT_POINTS = 60`

- [ ] Tests first, one per state of `joinStep`, `isOpen` (finalized, scored, yesterday, 2 AM the same night), `requests` order and filter, `sameSide`; `makeTeams`: 4 rights and 4 lefts of equal rating never share a side; "both" and unset go with anyone; a recent partner is avoided before a same side. Run: FAIL. Implement. Run `npm test`: PASS. Commit.

### Task 3: Organizers

**Files:** Create `src/components/Choice.tsx` (a labelled pick-one row), `src/components/AccountRequest.tsx`, `src/components/tournament/Registration.tsx`, `src/components/Waiting.tsx`; modify `src/data/hooks.ts` (`useWaitingAccounts(on)`, `useGenders(on)`, `useApplications(tid, on)`), `src/pages/Players.tsx`, `src/pages/Home.tsx`, `NightPlayers.tsx`, `TeamsEditor.tsx`, `TeamPlayersFields.tsx`, `PlayerPicker.tsx`, `src/data/backup.ts`, `src/styles.css`; test `tests/e2e/accounts.spec.ts`.

- [ ] Browser tests first: approving from the Players page and from the night; "It's someone else"; a taken new name; confirm, decline, waiting list when full; setting details by hand; Home's note; the team maker's words about sides. Run: FAIL. Implement. PASS. Commit.

### Task 4: Players

**Files:** Create `src/components/SignUpForm.tsx`, `src/components/tournament/JoinCard.tsx`, `src/pages/PlayerHome.tsx`; modify `src/data/hooks.ts` (`Session.account`, `useMyNight(tid, playerId)`, `useComingNights(on)`), `src/App.tsx` (`/me`), `src/pages/Home.tsx`, `src/components/AccountMenu.tsx`, `Frame.tsx`, `src/styles.css`; test `tests/e2e/accounts.spec.ts`, `tests/e2e/offline.spec.ts`.

- [ ] Browser tests first: from a night's link, sign in, sign up, be approved and see it live; join, take back, leave; full night; signing up from Home; changing side; offline shows no sign-up form. Run: FAIL. Implement. PASS. Commit.

### Task 5: Whole-app checks and docs

- [ ] Add every new panel to `tests/e2e/a11y.spec.ts` (320px, both themes). All unit, rules and browser tests; `npm run build`, main file size before and after; look at every new screen at 320 and 390 in both themes; `CLAUDE.md`, `docs/DATA_MODEL.md`. Commit. Publishing (rules, then the app) waits for Omar.
