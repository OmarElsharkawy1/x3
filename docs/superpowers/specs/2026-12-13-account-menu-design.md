# Account menu: design (short)

## Why

Tapping the avatar in the top bar signs the admin out at once (`src/App.tsx`). Omar hits it by accident. He wants the avatar to open an account menu instead, with a place for personal settings like light and dark mode.

## Goals

- **No sign-out on the avatar itself.** Tapping the avatar opens a menu and never signs out by itself.
- **Theme choice.** A **System / Light / Dark** setting for the app's look.
- **Version and updates.** The app's version, plus a way to get a newer one. This helps admins who are stuck on an old cached version.
- **Sign out.** It stays in the menu, at the bottom.

## Non-goals

- **Changing the profile picture** (Omar: skip for now). It only ever shows on his own avatar. The avatar keeps the Google photo. Uploading would need Storage, which needs the paid Blaze plan; the free route would be a small copy in Firestore. Revisit when players get accounts.
- **Syncing the theme across devices.**
- **A theme switch for guests** (people opening a tournament link). They have no avatar and keep following their phone's setting.
- **Moving the Players and Admins links into the menu.** They stay in the top bar.

## Anti-goals (fails even if it works)

- The page flashes in the wrong theme when the app opens.
- Signing out stays easy to do by accident.
- The menu gets in the way of scoring after it closes.

## Constraints

- **Cost:** free Spark plan. The menu adds no Firestore reads or writes.
- **Layout:** tap targets at least 44px, no sideways page scroll, mobile first.
- **Confirmations:** shown in the page, never `confirm()`.
- **Signed-in non-admins:** the menu also works for someone signed in but not invited (the "not an organizer" screen). It shows their email, Appearance, version and Sign out, with no club line. That screen keeps its own Sign out button.

## Approaches

- **A. Dropdown from the avatar (picked by Omar).** It opens under the avatar, over the current page, and closes on a tap outside. It suits a short list, and you never leave the tournament you're scoring.
- **B. Bottom sheet.** It feels native and has room for long lists. But it's heavier: swipe to close and a dimmed backdrop. Its reachability argument is weak (NN/g), and this list is short.
- **C. Account page.** Simplest, with room to grow. But it leaves the current page just to switch the theme or sign out.

## The design

```
┌───────────────────────────────┐
│ (photo) Omar Elsharkawy        │
│         SH-Court · Owner       │
│         email                  │
├───────────────────────────────┤
│ Appearance                     │
│ [ System ][ Light ][ Dark ]    │
├───────────────────────────────┤
│ Version 13 Dec, 11:03 PM       │
│ [Check for updates]            │
├───────────────────────────────┤
│ Sign out                       │
└───────────────────────────────┘
```

- **Opening and closing:**
  - Tapping the avatar opens the menu under it, aligned right, at most 320px wide and never wider than the screen minus a margin.
  - It closes on a tap outside, on Escape, on moving to another page, or after Sign out.
  - Choosing a theme keeps it open, so you see the change. Tapping the avatar again closes it.
- **Header:**
  - The Google photo, or the plain circle if there isn't one.
  - The display name.
  - "<club> · Owner" or "<club> · Admin" for club members.
  - The email.
- **Appearance:**
  - **Look:** a three-way segmented control (the existing `.seg` style), defaulting to System.
  - **Storage:** saved on this phone only, as `localStorage["x3.theme"]`. No value means System.
  - **No flash:** a tiny inline script in `index.html` sets `data-theme` on `<html>` before the app loads.
  - **CSS:** the dark colors apply when the choice is Dark, or when it's System and the phone is dark. The three existing dark-mode blocks in `src/styles.css` follow the same rule.
  - **On System,** the app still follows the phone live when the phone's setting changes.
- **Version:**
  - **Label:** the build time in Cairo time, e.g. "Version 13 Dec, 11:03 PM".
  - **New version waiting:** an **Update now** button, which does the same as the update banner's Reload.
  - **Otherwise:** **Check for updates** asks the service worker to look. It then shows "Up to date", or **Update now** if it found a new version.
- **Sign out:**
  - The last row, in the danger color.
  - Signs out at once and closes the menu, with no confirmation, since opening the menu is already the protection.
- **Avatar button:**
  - Its label becomes "Account menu".
  - Its hover text becomes "Signed in as <email>".
  - It tells assistive tech whether the menu is open.
- **Accessibility:**
  - The menu is an `aria-label="Account"` panel, not `role="menu"`, because it holds a segmented control.
  - Focus moves into the panel when it opens.
  - Escape returns focus to the avatar.

## Calls left to the builder

- **Exact spacing and styling.** Match the existing cards and `.seg` control.
- **Animation:** none, or a short fade.
- **Version text:** the exact format.
- **Theme helper:** whether the theme logic lives in a small module with unit tests (recommended). For example, reading and saving the choice, and working out whether dark is on.

## How we'll know it works

A browser check at phone widths (390px and 320px) that confirms:

- Tapping the avatar opens the menu and leaves you signed in.
- A tap outside, or Escape, closes it.
- Light and Dark change the page colors.
- The choice survives a reload, and `data-theme` is already set before the app loads.
- System follows the emulated phone setting.
- Sign out works.
- The menu's buttons are at least 44px.
- There's no sideways page scroll and no console errors.

The existing checks, unit tests, rules tests and build stay green.
