# Nicknames: short design

Approved by Omar on 2026-12-18 ("The nickname", answering the one open question on the proposal).

## Why

Omar: "In the schedule we take the first name then the first letter of the second name. However, sometimes names get duplicated, like Ahmed Awad / Ahmed Ameer. So I want to add a nickname option to avoid that confusion."

The short form is the first word plus the last word's initial (`shortName()`). When both players of a clash play the same night, `teamLabels()` already shows both full names. The confusion is the night only one of them plays: Winter Tournament (19 Dec) shows "Awad's F. & Ahmed A.", and people who know both Ahmeds can't tell which. The shared list has five such pairs today (Ahmed Aly / Ahmed Awad, Ahmed Talal / Ahmed A Two, Mohamed Moghazy / Mohamed Meneem, Menna Hatem / Menna Hassan, Yassin C Three / Yassin D Three).

## Goals

- Each player can have one optional **nickname**, shared by every club (the player list is shared).
- A player with a nickname shows as **just the nickname** wherever the short form shows today: the schedule image, the group tables, each team's schedule, the Champions line ("Awad & Omar E.").
- No nickname: shown exactly as now.

## Non-goals

- Match cards keep full names on two lines; rankings, player history and the night's list keep full names.
- Picking players by nickname, and searching the Players page by nickname.
- Players setting their own nickname (no player accounts yet).

## Anti-goals

- A nickname must not create a new clash: no two players share one, and a nickname can't be another player's short form or name.

## How it works

- **Where it's set:** the Players page. The pencil's **Rename** button becomes **Name & nickname**, opening one form with *Name* and *Nickname (optional)*, saved in one write. Any club's admin can set it, like a rename. An empty box removes the nickname. The row shows "Ahmed Awad · Awad".
- **Rules for a nickname:** tidied like a name (spaces collapsed, each word capitalized); English letters, digits, spaces and . ' -, with at least one letter; up to 15 characters.
- **Uniqueness (checked in the app against the shared list):** refused when its key (`nameKey`) equals another player's nickname, another player's short form ("Ahmed A."), or another player's name. My call, not Omar's: no database lock for nicknames as names have; if two players on one night ever end up showing the same text, the night falls back to full names as today.
- **The night's fallback** is keyed on what would show (nickname or short form), so a nickname equal to someone's short form on the same night still falls back to full names.
- **The database:** `players/{id}.nickname` (missing = none). The rename rule also allows `nickname`, checked for the same format; nothing else changes.

## Approaches

1. **A nickname field on the player, shown in place of the short form (picked).** One optional field, one rule change, every screen that uses `teamLabels()` follows.
2. **First name plus nickname ("Ahmed (Awad)").** Clearer to someone who doesn't know the nickname, but longer and cut off in the image. Omar chose the nickname alone.
3. **Telling clashes apart automatically across the shared list ("Ahmed Aw." / "Ahmed Al.").** No typing, but it's not what people call each other, and Omar asked for nicknames.

## Left to the builder

Form layout, copy of the errors, and the order of checks.
