# Club switcher, SH-Padel, one player list, and the 12-team cup: design

Approved pieces of a conversation with Omar on 14 Dec 2026. Built in the order below. Each piece ships on its own.

## Why

Omar's friend is running a 12-team tournament in a new club, **SH-Padel**. Omar owns it, and Omar and Hagar help run it. Players often play in both clubs, so Omar wants **one player list and one ranking** for everyone. The friend's format isn't the app's usual two groups, so the app needs a **12-team format**.

## Goals (Omar's)

1. **Club switcher:** one Google account can be an admin in several clubs and switch between them.
2. **SH-Padel:**
   - Omar is the owner; Hagar and the friend are admins.
   - It has **no Finances**: no Money tab and no Finances page, for anyone.
3. **One player list** for all clubs, as the single source of truth that every club reads from. Names are unique across the app. **One global ranking** (the Rankings page is phase 2; this changes it to a single page).
4. **12-team format:**
   - 4 groups of 3, one group per court.
   - Bottom team of each group goes out.
   - Quarter-finals, semi-finals, final.
   - First to 6 games wins.
5. **Separate screens for the 12-team format, built from shared components,** so code and fixes aren't doubled.

## Non-goals

- The Rankings page itself (phase 2).
- Creating clubs from the app: it stays invite-only, and SH-Padel is created by hand.
- Switching a tournament between the 12-team format and the 8/10-team formats.
- Seasons.

## Anti-goals

- SH-Padel admins seeing SH-Court's money, or any money existing in SH-Padel.
- The same person ending up as two players.
- Any change to how existing 8- and 10-team nights look or behave.

## Constraints

- **Cost:** free Spark plan; no Cloud Functions. The rules enforce access, not just the screens.
- **Layout:** tap targets ≥ 44px; no sideways page scroll at 320px; confirmations in the page, never `confirm()`.
- **Offline:** switching clubs and entering scores keep working offline (the persistent cache).

## Approaches (decided)

1. **Club list:**
   - **Chosen: on the person's own record** (`users/{uid}.clubIds` plus the current `clubId`). Fast start; one save to switch.
   - **Rejected:** searching every club's admin list at sign-in (slower start, broader read rule).
2. **Unique names:**
   - **Chosen: one shared name record per name, in a single top-level place,** next to one top-level player list that every club reads.
   - **Rejected:** per-club records checked against each other. That can't stop two admins adding the same name at the same moment.
3. **12-team format:**
   - **Chosen (Omar): its own screens, built from components shared with the existing tournament page.** The shared parts are the header, the collapsible rounds, the match card, the group table, each team's schedule and the schedule-image drawing.
   - **Not chosen:** teaching the existing screens a third format.

## The design

### 1. Club switcher

- **Your record:**
  - `users/{uid}` keeps `clubId` (the current club) and gains `clubIds: string[]`.
  - Old records without `clubIds` count as `[clubId]`.
  - The list is only an index: each club's `admins/{uid}` record is still what grants access.
- **Sign-in:**
  - The app checks `admins/{uid}` in each listed club, and builds the list of memberships: club name, role, and whether the club has Finances.
  - A club whose admin record is gone drops off the list.
  - A pending invite is now accepted even for someone already in a club. It adds that club and makes it current for that sign-in.
- **Account menu:**
  - A **Club** section lists your clubs, each with its role, and a tick on the current one.
  - Tapping another club saves it as current; Home, Players, Admins and Finances follow it.
  - The section only shows with two or more clubs.
- **Tournament pages:** you can edit a tournament if you're an admin of **its** club, whichever club is current. The Money tab follows that club's Finances setting and your money access there.

### 2. SH-Padel and Finances per club

- **Finances setting:** `clubs/{clubId}.finances: true`, set by hand on SH-Court only.
  - The rules' `canSeeMoney` also requires the club's `finances == true`. Without it, money records can't be read or written in that club, owner included.
  - The Money tab, the Finances button and page, and the **Can see money** switches don't appear.
- **SH-Padel is created by hand:**
  - the club record (`name: "SH-Padel"`, `ownerUid`: Omar);
  - Omar's `admins` record with `role: "owner"`;
  - SH-Padel added to Omar's `clubIds`.
- **Then Omar switches to SH-Padel and invites Hagar and the friend** from its Admins page. They accept by signing in again.

### 3. One player list

- **Players:** `players/{playerId}` is the one list. The `clubId` field stays, meaning the club that added the player.
- **Name records:** the lock moves to a top-level `playerNames/{nameKey}`, which holds `playerId`. The rules refuse a second record with the same key, so a name is unique across the app.
- **Who can change players** *(my calls)*:
  - **Add and rename:** any admin of any club. The write names the club the writer is acting in, and the rules check they're an admin there.
  - **Delete:** an admin of the club that added the player. A delete request carries no data, so the rules can only check that club. Omar is an admin in both clubs anyway.
  - **Delete is still refused** while the player is on any team in any club's tournament (the existing check).
- **Migration:** SH-Court's existing `clubs/{clubId}/playerNames/*` records are copied to `playerNames/*` once, by hand. The old ones are then deleted.
- **Screens:** the Players page and every player picker show and suggest everyone.
- **Ranking:** a player's rating already lives on the player, so it's global. The phase-2 spec changes to **one Rankings page for everyone** (`docs/superpowers/specs/2026-12-13-players-and-rankings-design.md`).

### 4. The 12-team format ("12 teams · 4 groups of 3")

- **Tournament:**
  - `format: "cup12"`. Tournaments without a format are today's two-group format, unchanged.
  - Seats are `A1–A3, B1–B3, C1–C3, D1–D3` (12 team records), in groups A to D.
  - Default match length is 35 minutes and default start is 21:00. Both can be edited.
- **New tournament page:** the format choice becomes 8 teams / 10 teams / 12 teams (4 groups of 3).
- **Group stage**, one court per group (A on court 1, B on court 2, C on court 3, D on court 4):
  - Fixed order, so the shared schedule image can show every match ahead of time *(my call, replacing the "loser plays next" order, which would make the image say "Loser of match 1")*:
    - slot 1: 1 v 2 (3 rests)
    - slot 2: 1 v 3 (2 rests)
    - slot 3: 2 v 3 (1 rests)
  - **Standings:** win 3 points; ties broken by game difference, games won, head-to-head, then seat order (the existing chain). The top 2 go through; 3rd is out.
- **Knockouts:**
  - **Quarter-finals (slot 4):**
    - QF1: A1 v B2, court 1
    - QF2: C1 v D2, court 2
    - QF3: B1 v A2, court 3
    - QF4: D1 v C2, court 4
  - **Semi-finals (slot 5):** SF1 = QF1 winner v QF2 winner, on court 2. SF2 = QF3 winner v QF4 winner, on court 3.
  - **Final (slot 6):** on court 2.
  - Two teams from the same group can only meet again in the final.
- **Scores:**
  - In every match, a score saves only when one team has exactly 6 and the other 0–5. Otherwise it says "One team needs 6 games (6–0 to 6–5)."
  - No draws and no tiebreak picker.
- **Screens** at `/t/:id`, chosen by the tournament's format:
  - **Tabs:** Matches, Standings (four group tables, then the bracket), Teams, and Money (when allowed).
  - **Same as today:** share link, schedule image, edit details, edit teams, reset teams, clear all scores, delete.
  - **No format switching.**
- **Shared components** (extracted from today's tournament page and used by both formats):
  - the header and actions;
  - the collapsible round section;
  - the match card, with its score rule passed in;
  - the group table and each team's schedule;
  - the team editor.
- **Shared logic** (generalized):
  - standings for any group list and group size;
  - the schedule-image drawing, which takes rounds and matches so both formats use one renderer;
  - the Money tab's payer list, for any number of groups and seats.

## Left to the builder

Component and file names, exact copy beyond the strings above, the schedule image's layout for 4 groups, and how the club section looks within the menu's existing style.

## How we'll know it works

**Unit tests**
- Cup schedule: slots, courts and who rests.
- 3-team standings, including a circular tie settled by game difference.
- Quarter-final pairings and the bracket.
- The first-to-6 score rule.
- Payers for 12 seats.
- Club list fallback, where an old record has no `clubIds`.

**Rules tests**
- A shared name refuses a duplicate across clubs, including two clubs adding it at once.
- An admin of another club can add and rename, but not delete, another club's player.
- No money can be read or written in a club without `finances`, by its owner included.
- Accepting an invite while already in a club works.
- A club listed in `clubIds` without an admin record gives nothing.

**Browser checks at 320px and 390px**
- Switching clubs: Home, Players and Admins follow the current club, and it's remembered after a reload.
- In SH-Padel there's no Money tab, no Finances button and no switches.
- The picker suggests a player who was added in the other club.
- A full cup night: enter group scores, see the standings, the quarter-finals fill, then the semi-finals and the final.
- An invalid score like 4–3 is refused.
- Schedule image and Teams tab work for the cup.
- Existing 8- and 10-team pages are unchanged (the earlier checks still pass).
