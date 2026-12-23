// Screens load in parts. A page left open across a release can ask for a part that no longer exists: reload to get the
// new version, at most once a minute so a real failure (no signal) doesn't loop.
const KEY = "x3.chunkReload";
const QUIET_MS = 60_000;

export function mayReloadForChunk(now: number, store: Pick<Storage, "getItem" | "setItem"> = sessionStorage): boolean {
  try {
    if (now - Number(store.getItem(KEY) ?? -Infinity) < QUIET_MS) return false;
    store.setItem(KEY, String(now));
    return true;
  } catch {
    return false;
  }
}
