import { useSyncExternalStore } from "react";

// Who you are, for "Your matches": a player's id, picked once and kept on this phone. Nothing is sent anywhere.
const KEY = "x3.me";
const listeners = new Set<() => void>();
let unsaved: string | null = null; // private mode: remembered until the page closes

const readMe = (): string | null => {
  try { return localStorage.getItem(KEY) ?? unsaved; } catch { return unsaved; }
};
export function setMe(playerId: string | null) {
  unsaved = playerId;
  try { if (playerId) localStorage.setItem(KEY, playerId); else localStorage.removeItem(KEY); } catch { /* kept in memory */ }
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  listeners.add(f);
  window.addEventListener("storage", f);
  return () => { listeners.delete(f); window.removeEventListener("storage", f); };
};
export const useMe = (): string | null => useSyncExternalStore(subscribe, readMe);
