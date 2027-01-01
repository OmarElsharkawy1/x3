/**
 * Back navigation (docs/superpowers/specs/2026-12-18-back-navigation-design.md): Back walks up the path from Home,
 * never through every screen visited. React Router numbers each history entry (history.state.idx: 0 for the first
 * app entry, +1 on push, the same on replace); the trail is the pathname at each index, kept per tab.
 */

/** What to do: go back `go` entries (then, once at the first entry, swap it for `then`), or swap this screen. */
export type Plan = { go: number; then?: string } | { replace: string };

const tidy = (p: string) => (p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p);

/** The screen above this one, for a Back with no earlier app screen (opened straight from a link). */
export function parentOf(pathname: string): string {
  const p = tidy(pathname);
  if (/^\/rankings\/c\/[^/]+\/p\/[^/]+$/.test(p)) return p.replace(/\/p\/[^/]+$/, "");
  if (/^\/rankings\/((c|p)\/[^/]+|how)$/.test(p)) return "/rankings";
  return "/";
}

/** The screen someone came to sign in from (/signin?from=/t/abc). Anything that isn't a screen of ours is Home. */
export function signInFrom(search: string): string {
  const from = new URLSearchParams(search).get("from") ?? "";
  return /^\/(?![/\\])/.test(from) && !/^\/signin\b/.test(from) ? from : "/";
}

/** The trail after landing on `pathname` at history index `idx`: entries past it are gone. */
export function recordTrail(trail: readonly string[], idx: number, pathname: string): string[] {
  const next = Array.from({ length: idx + 1 }, (_, i) => trail[i] ?? "");
  next[idx] = tidy(pathname);
  return next;
}

/** The Back button: the previous app screen if there is one, else this screen's parent in its place. */
export function backPlan(idx: number, pathname: string): Plan {
  return idx > 0 ? { go: -1 } : { replace: parentOf(pathname) };
}

/**
 * An "up" link to `target`: back to it if it's on the path, else swap this screen for it. Home is the root, so going
 * Home always returns to the first entry (and swaps it for Home if the path started elsewhere). null: already there.
 */
export function upPlan(trail: readonly string[], idx: number, target: string): Plan | null {
  const to = tidy(target);
  if (trail[idx] === to) return null;
  if (to === "/") return idx === 0 ? { replace: "/" } : trail[0] === "/" ? { go: -idx } : { go: -idx, then: "/" };
  for (let j = idx - 1; j >= 0; j--) if (trail[j] === to) return { go: j - idx };
  return { replace: to };
}
