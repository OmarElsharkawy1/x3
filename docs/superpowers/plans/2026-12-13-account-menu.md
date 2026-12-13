# Account Menu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tapping the avatar opens a dropdown account menu with the admin's identity, a System/Light/Dark theme choice, the app version with update check, and Sign out. Tapping the avatar no longer signs out.

**Architecture:**
- **Theme:** an inline script in `index.html` sets `data-theme="light|dark"` on `<html>` before first paint. It reads `localStorage["x3.theme"]` and the phone's color scheme, and re-runs when the phone's scheme changes.
- **CSS:** dark colors key off `:root[data-theme="dark"]` instead of the media query.
- **React:** the menu saves the choice and applies it with the same pure logic from `src/lib/theme.ts`.
- **Version and updates:** the version is a build timestamp injected by Vite. The update check uses the service-worker registration from `useRegisterSW`.

**Tech Stack:** React 19 + TS, Vite 6 (`define`), vite-plugin-pwa (`useRegisterSW`), vitest (node env), Playwright browser checks against the emulators.

**Spec:** `docs/superpowers/specs/2026-12-13-account-menu-design.md`

## Global Constraints

- Free Spark plan: the menu adds no Firestore reads or writes.
- Tap targets ≥ 44px; no sideways page scroll at 320px; mobile first.
- No `confirm()`; Sign out has no confirmation.
- Times show in Africa/Cairo, 12-hour ("11:03 PM").
- Theme saved per device in `localStorage["x3.theme"]`: `"light"` or `"dark"`. A missing value means System.
- Brand colors stay; dark palette values are unchanged, only how they're switched on.

## Review Focus

1. **localStorage throws or holds junk** (private mode, an old value). The page must still render, and follow the phone.
2. **Phone switches dark ↔ light while the app is open on System.** The page follows. On Light or Dark it doesn't.
3. **Signed in but not invited (no membership).** The menu opens with email, Appearance, version and Sign out, and no club line.
4. **Menu open, then the user navigates** (back button, or tapping Players or Admins). The menu closes.
5. **The update check runs offline, or no service worker is registered** (dev server). It shows a plain message and never hangs on "Checking…".

Coverage:
- #1 and #2 are covered by Task 1's unit tests and Task 2's browser check (emulated color scheme).
- #3, #4 and #5 are covered by Task 2's browser check.

---

### Task 1: Theme switching

**Files:**
- Create: `src/lib/theme.ts`, `src/lib/theme.test.ts`
- Modify: `index.html` (inline script in `<head>`, before the stylesheet link), `src/styles.css` (the 3 `prefers-color-scheme: dark` blocks → `[data-theme="dark"]`)

**Interfaces:**
- Produces:
  - `type ThemeChoice = "system" | "light" | "dark"`
  - `const THEME_KEY = "x3.theme"`
  - `parseChoice(raw: string | null | undefined): ThemeChoice`
  - `resolveTheme(choice: ThemeChoice, systemDark: boolean): "light" | "dark"`
  - `readChoice(): ThemeChoice`: reads localStorage; any exception → `"system"`.
  - `saveChoice(choice: ThemeChoice): void`: `"system"` removes the key; it also sets `document.documentElement.dataset.theme` from `resolveTheme(choice, matchMedia("(prefers-color-scheme: dark)").matches)`; storage exceptions are ignored, but the theme is still applied.

- [ ] **Step 1: Write the failing tests** in `src/lib/theme.test.ts`:
  - `parseChoice("dark")` → `"dark"`
  - `parseChoice("light")` → `"light"`
  - `parseChoice(null)`, `parseChoice("")` and `parseChoice("blue")` → `"system"`
  - `resolveTheme("system", true)` → `"dark"`
  - `resolveTheme("system", false)` → `"light"`
  - `resolveTheme("light", true)` → `"light"`
  - `resolveTheme("dark", false)` → `"dark"`
- [ ] **Step 2: Run it.** `npx vitest run src/lib/theme.test.ts`. Expected: FAIL, because `./theme` can't be resolved.
- [ ] **Step 3: Implement `src/lib/theme.ts`** with the interfaces above.
- [ ] **Step 4: Run it.** Same command. Expected: PASS.
- [ ] **Step 5: Inline script and CSS.**
  - **The script:** an IIFE in a `<script>`, plain ES5, wrapped in try/catch.
    - It sets `document.documentElement.dataset.theme` to `"dark"` when the stored value is `"dark"`, or when it isn't `"light"` and `matchMedia("(prefers-color-scheme: dark)").matches`. Otherwise it sets `"light"`.
    - It adds a `change` listener on that media query that re-reads storage and re-applies.
    - In the catch, it falls back to the media query alone.
  - **The CSS:**
    - `:root[data-theme="dark"] { …the existing dark variables… }` replaces the `@media` around them.
    - `.seg` and `.tabs` dark overrides become `:root[data-theme="dark"] .seg …` and `:root[data-theme="dark"] .tabs …`.
- [ ] **Step 6: Run `npm test` and `npm run build`.** Expected: all unit tests pass, and the build succeeds.
- [ ] **Step 7: Commit.** `src/lib/theme.ts src/lib/theme.test.ts index.html src/styles.css`

### Task 2: The account menu

**Files:**
- Create: `src/components/AccountMenu.tsx`, `src/lib/buildInfo.ts`, `src/lib/buildInfo.test.ts`, `src/globals.d.ts`
- Modify: `vite.config.ts` (`define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) }`), `src/App.tsx` (the avatar button → `<AccountMenu …/>`; keep `useRegisterSW` there and pass the update props), `src/styles.css` (menu styles)
- Test: browser check `t9.cjs` in the session scratchpad, against the emulators

**Interfaces:**
- Consumes: `readChoice`, `saveChoice` and `ThemeChoice` from Task 1; `Membership` (`clubName`, `role: "owner" | "admin"`) from `src/data/api.ts`; `signOut()` from `src/data/api.ts`.
- Produces:
  - `formatBuildTime(iso: string): string`: Cairo time, `"13 Dec, 11:03 PM"`.
  - `AccountMenu` props: `{ user: User; membership: Membership | null; needRefresh: boolean; onUpdate: () => void; checkForUpdate: () => Promise<"found" | "none"> }`.
  - In `App`, `checkForUpdate`:
    - Uses the registration from `useRegisterSW({ onRegisteredSW(_, r) { regRef.current = r } })`.
    - No registration → reject with an Error, which the menu shows as "Updates aren't available here".
    - Otherwise it awaits `r.update()` and returns `"found"` if `r.installing || r.waiting`, else `"none"`.
    - A rejected `update()` (offline) → the menu shows "Couldn't check. Check your connection".

- [ ] **Step 1: Write the failing test** in `src/lib/buildInfo.test.ts`:
  - `formatBuildTime("2026-12-13T21:03:00Z")` → `"13 Dec, 11:03 PM"`
  - `formatBuildTime("2026-07-01T09:05:00Z")` → `"1 Jul, 12:05 PM"` (Cairo is UTC+3 in summer)
- [ ] **Step 2: Run it.** `npx vitest run src/lib/buildInfo.test.ts`. Expected: FAIL, because the module isn't found.
- [ ] **Step 3: Implement `formatBuildTime`** with `Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", … })` parts. Then check that the test passes.
- [ ] **Step 4: Write the browser check `t9.cjs`** (390px; one pass at 320px). Expected before the menu exists: it fails at "tapping the avatar keeps you signed in". It checks:
  - Tapping the avatar keeps you signed in, and opens a panel labelled "Account".
  - The panel shows the name, "SH-Court · Owner" and the email.
  - A tap outside closes it, and so does Escape, which returns focus to the avatar.
  - Navigating to /players with the menu open closes it.
  - Dark sets `data-theme="dark"` and a dark page background; Light sets light.
  - The choice survives a reload, and `data-theme` is present at `DOMContentLoaded`, before React mounts.
  - On System with emulated `colorScheme: "dark"`, the page is dark; switching the emulation to light updates it live.
  - A junk `x3.theme` value still renders and follows the phone.
  - "Check for updates" on the dev server shows "Updates aren't available here" and never stays on "Checking…".
  - A signed-in user without a club sees the menu without a club line.
  - Sign out returns to the signed-out home screen.
  - Every button in the panel is ≥ 44px tall; there's no sideways scroll at 320px; there are no console errors.
- [ ] **Step 5: Run `t9.cjs`.** Expected: FAIL at the avatar step.
- [ ] **Step 6: Implement `AccountMenu`, its wiring in App and its styles.**
  - **Behavior:**
    - The avatar button has `aria-label="Account menu"`, `aria-haspopup="dialog"`, `aria-expanded` and `title="Signed in as <email>"`.
    - The panel has `role="dialog"` and `aria-label="Account"`, and gets focus on open.
    - It closes on: `pointerdown` outside the wrapper, Escape, a `useLocation()` change, and Sign out.
    - Theme buttons use `aria-pressed` and keep the panel open.
  - **Layout:**
    - The panel is absolutely positioned under the avatar, with `right: 0` and width `min(320px, calc(100vw - 24px))`.
    - It uses the surface background and `var(--fg)` text.
  - **Content:**
    - **Header:** the photo or the blank circle, display name, club line, email.
    - **Appearance:** System / Light / Dark.
    - **Version:** "Version <formatBuildTime(__BUILD_TIME__)>" with Update now, Check for updates, or a status message.
    - **Sign out:** in the danger color.
- [ ] **Step 7: Run `t9.cjs`, then t5–t8, `npm test`, `npm run test:rules` and `npm run build`.** Expected: all pass.
- [ ] **Step 8: Commit.** The new files plus `vite.config.ts src/App.tsx src/styles.css`. Update CLAUDE.md's file map and v0.1 scope with the account menu in the same commit.
