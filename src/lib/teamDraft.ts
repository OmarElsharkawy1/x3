import { useCallback, useSyncExternalStore } from "react";
import type { MadeTeams } from "./makeTeams";
import { toPlayerIds, type SeatPlayers } from "./teamPlayers";
import type { TeamsPerGroup } from "./types";

/** What Make balanced teams said about the teams it made. */
export type Made = MadeTeams & { left: number; checked: boolean; unrated: string[]; of: number };

/**
 * Teams being edited and not saved, one per tournament: picking 20 players takes a while, and a look at another tab,
 * at WhatsApp or a reload mustn't lose them. Kept on this phone until they're saved or thrown away.
 */
export interface TeamDraft {
  seats: SeatPlayers;
  /** Seat → its old typed name. */
  hints: Record<string, string>;
  made: Made | null;
  /** The saved teams this started from (seatsKey), to tell a change from none, and to notice someone else's. */
  base: string;
}

/** The players per seat as text, the same for the same teams whatever order they come in. */
export const seatsKey = (seats: SeatPlayers, n: TeamsPerGroup) =>
  JSON.stringify(Object.entries(toPlayerIds(seats, n)).filter(([, ids]) => ids.length).sort(([a], [b]) => (a < b ? -1 : 1)));

export const isUnsaved = (d: TeamDraft | null, n: TeamsPerGroup) => d !== null && seatsKey(d.seats, n) !== d.base;

const drafts = new Map<string, TeamDraft | null>();
const listeners = new Set<() => void>();
const keyOf = (tid: string) => `x3.teamDraft.${tid}`;

export function getDraft(tid: string): TeamDraft | null {
  if (!drafts.has(tid)) {
    let kept: TeamDraft | null = null;
    try { kept = JSON.parse(sessionStorage.getItem(keyOf(tid)) ?? "null"); } catch { /* start without one */ }
    drafts.set(tid, kept);
  }
  return drafts.get(tid) ?? null;
}

export function putDraft(tid: string, d: TeamDraft | null) {
  drafts.set(tid, d);
  try {
    if (d) sessionStorage.setItem(keyOf(tid), JSON.stringify(d));
    else sessionStorage.removeItem(keyOf(tid));
  } catch { /* private mode: kept until the page closes */ }
  listeners.forEach((f) => f());
}

/** Someone came off the night's list, and with it off their team: off the teams being edited too, or saving would put them back. */
export function dropFromDraft(tid: string, playerId: string) {
  const d = getDraft(tid);
  if (!d) return;
  const saved = (JSON.parse(d.base) as [string, string[]][]).map(([seat, ids]) => [seat, ids.filter((id) => id !== playerId)] as const);
  putDraft(tid, {
    ...d,
    seats: Object.fromEntries(Object.entries(d.seats).map(([seat, [a, b]]) => [seat, [a === playerId ? null : a, b === playerId ? null : b]])),
    base: JSON.stringify(saved.filter(([, ids]) => ids.length)),
  });
}

/** Two names turned out to be one person: teams being edited follow. In a box already, they're only there once. */
export function swapInDraft(tid: string, from: string, into: string) {
  const d = getDraft(tid);
  if (!d) return;
  const twice = Object.values(d.seats).flat().includes(into);
  const now = (id: string | null) => (id === from ? (twice ? null : into) : id);
  const saved = (JSON.parse(d.base) as [string, string[]][]).map(([seat, ids]) => [seat, ids.map((id) => (id === from ? into : id))] as const);
  putDraft(tid, { ...d, seats: Object.fromEntries(Object.entries(d.seats).map(([seat, [a, b]]) => [seat, [now(a), now(b)]])), base: JSON.stringify(saved) });
}

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useTeamDraft = (tid: string): TeamDraft | null => useSyncExternalStore(subscribe, useCallback(() => getDraft(tid), [tid]));
