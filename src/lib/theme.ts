/**
 * Light / dark theme, saved per device.
 *
 * `index.html` has a tiny inline script that applies the saved choice before the page paints
 * (so there's no flash of the wrong theme) and follows the phone while the choice is System.
 * Keep its logic in step with `resolveTheme` below.
 */
export type ThemeChoice = "system" | "light" | "dark";

export const THEME_KEY = "x3.theme";

export function parseChoice(raw: string | null | undefined): ThemeChoice {
  return raw === "light" || raw === "dark" ? raw : "system";
}

export function resolveTheme(choice: ThemeChoice, systemDark: boolean): "light" | "dark" {
  if (choice === "system") return systemDark ? "dark" : "light";
  return choice;
}

export function readChoice(): ThemeChoice {
  try {
    return parseChoice(localStorage.getItem(THEME_KEY));
  } catch {
    return "system";
  }
}

/** Saves the choice on this device and applies it to the page right away. */
export function saveChoice(choice: ThemeChoice): void {
  try {
    if (choice === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    // Storage can be blocked (private browsing); the choice still applies until the page closes.
  }
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = resolveTheme(choice, systemDark);
}
