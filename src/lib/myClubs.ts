// The clubs you organize, remembered on this device so the app opens on them at once: with no signal, or a slow one,
// the check with the server can take forever. Only for showing screens: firestore.rules decide what anyone may change.
import type { Membership, Memberships } from "../data/api";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const keyFor = (uid: string) => `x3.clubs.${uid}`;
const isMembership = (m: any): m is Membership =>
  typeof m?.clubId === "string" && typeof m.clubName === "string" && (m.role === "owner" || m.role === "admin") && typeof m.finances === "boolean";

export function rememberedClubs(uid: string, store: Store = localStorage): Memberships | null {
  try {
    const { current, all } = JSON.parse(store.getItem(keyFor(uid)) ?? "null");
    if (!Array.isArray(all) || !all.length || !all.every(isMembership)) return null;
    return { all, current: all.find((m) => m.clubId === current) ?? all[0] };
  } catch {
    return null;
  }
}

export function rememberClubs(uid: string, m: Memberships, store: Store = localStorage): void {
  try {
    if (!m.all.length) store.removeItem(keyFor(uid));
    else store.setItem(keyFor(uid), JSON.stringify({ current: m.current?.clubId, all: m.all }));
  } catch { /* private mode: just don't remember */ }
}

export function forgetClubs(uid: string, store: Store = localStorage): void {
  try { store.removeItem(keyFor(uid)); } catch { /* nothing was remembered */ }
}
