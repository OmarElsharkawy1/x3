# Back navigation: short design

Approved by Omar on 2026-12-18 ("Back to the tournament", answering the one open question on the proposal).

## Why

Omar: "When i route to a new screen the screens get over each other, not replace. After i route to many screens the user needs to use back too many times to get out of the app." And: "add back button as iOS users don't have a back button in the phone."

The installed app on iPhone has no swipe-back and no Back key, so it needs its own Back button. On Android, every tap that should swap or return a screen adds a history entry instead, so the system Back walks through every screen visited.

## Goals

- **One rule:** Back walks up the path from Home to where you are, never through every screen you visited. From Home, Back leaves the app.
- A **‹ Back** button at the top left of the top bar on every screen except Home, at least 44px, accessible name "Back".

## Non-goals

- No bottom tab bar, no gestures, no page transitions.
- Browser Forward is not managed.

## Anti-goals

- The Back button must never leave the app (opened from a WhatsApp link, Back goes up a level instead).
- Leaving the app from Home must not take more than one Back press after any sequence of taps.

## How each move behaves

| Move | Kind |
|---|---|
| Home → a tournament, New tournament, Rankings, Finances; Finances → a night's Money tab; a tournament → Player rankings; rankings picker → a club; a club's ranking → a player | **Deeper:** adds a screen |
| Players or Admins (top bar) from any other screen | **Deeper** (Omar: from Players opened inside a tournament, Back returns to the tournament) |
| Players ↔ Admins; a club chip on a club's ranking; the tournament tabs (already) | **Sideways:** swaps the screen |
| "← {club} rankings", the X3 Padel logo, Cancel on New tournament, after deleting a tournament, switching club, "Go home", "See every club's rankings", a guest's "Sign in" on a tournament | **Up:** returns to that earlier screen if it's on the path, else swaps the current screen for it. Going Home empties the path. |
| Creating a tournament | Swaps the form for the new night |

**The Back button** goes to the previous screen when there is one in the app; opened straight from a link, it swaps the screen for its parent: a tournament, New tournament, Players, Admins, Finances and the rankings picker → Home; a club's ranking → the rankings picker; a player → their club's ranking; anything else → Home.

## Approaches

1. **Track the path from the router's history index (picked).** React Router numbers each history entry (`history.state.idx`: 0 for the first app entry, +1 on push, same on replace). A small record of the path at each index, kept per tab, tells the Back button whether there's a previous screen and tells an "up" link how many steps back its target is. Links that go sideways use `replace`.
2. **Each push carries its own trail in the link's state.** Every link in the app would have to pass state; one missed link breaks Back. Rejected.
3. **Always swap, never add.** Back would then leave the app from anywhere, and Omar wants Back from Players to return to the tournament. Rejected.

## Found while looking

The tournament tabs call `history.replaceState(null, …)`, which wipes the router's index on that entry. Tabs must keep the entry's state.

## Left to the builder

The icon (a chevron), the exact file split, and how the top bar fits at 320px (no horizontal scroll).
