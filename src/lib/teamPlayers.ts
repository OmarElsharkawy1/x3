// Teams made of players: the editing state for the seats, and how a team is shown.
import { displayShort, nameKey } from "./names";
import type { Player, Team, TeamsPerGroup } from "./types";

/** Editing state: seat ("A1") → its two player boxes. */
export type SeatPlayers = Record<string, [string | null, string | null]>;

const slotOf = (seat: string) => Number(seat.slice(1));

export function fromTeams(teams: Team[]): SeatPlayers {
  return Object.fromEntries(teams.map((t) => [t.id, [t.playerIds?.[0] ?? null, t.playerIds?.[1] ?? null]]));
}

/** What gets saved: seats in this format only, without empty boxes. */
export function toPlayerIds(values: SeatPlayers, n: TeamsPerGroup): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(values)
      .filter(([seat]) => slotOf(seat) <= n)
      .map(([seat, ids]) => [seat, ids.filter((id): id is string => Boolean(id))]),
  );
}

/** Players already chosen in any other box (this seat's other box included) → the seat they're in. */
export function takenBy(values: SeatPlayers, n: TeamsPerGroup, seat: string, box: 0 | 1): Map<string, string> {
  const taken = new Map<string, string>();
  Object.entries(values).forEach(([s, ids]) => {
    if (slotOf(s) > n) return;
    ids.forEach((id, b) => {
      if (id && !(s === seat && b === box)) taken.set(id, s);
    });
  });
  return taken;
}

export interface TeamLabel {
  /** Match cards: one full name per line. */
  lines: string[];
  /** Everywhere else: "Omar E. & Mohamed H.". */
  short: string;
}

const UNKNOWN = "Unknown player";
const fallback = (id: string): TeamLabel => {
  const text = `Group ${id[0]} · Team ${id.slice(1)}`;
  return { lines: [text], short: text };
};

export function teamLabels(teams: Team[], players: Map<string, Player>): Record<string, TeamLabel> {
  // What would show (a nickname, else the short form) shared by two different players in this tournament falls back
  // to full names.
  const holders = new Map<string, Set<string>>();
  teams.forEach((t) =>
    (t.playerIds ?? []).forEach((id) => {
      const p = players.get(id);
      if (!p) return;
      const s = nameKey(displayShort(p));
      holders.set(s, (holders.get(s) ?? new Set()).add(id));
    }),
  );
  const shortOf = (p: Player) => {
    const s = displayShort(p);
    return (holders.get(nameKey(s))?.size ?? 0) > 1 ? p.name : s;
  };

  return Object.fromEntries(
    teams.map((t): [string, TeamLabel] => {
      const ids = t.playerIds ?? [];
      if (ids.length > 0) {
        const ps = ids.map((id) => players.get(id));
        return [t.id, {
          lines: ps.map((p) => p?.name ?? UNKNOWN),
          short: ps.map((p) => (p ? shortOf(p) : UNKNOWN)).join(" & "),
        }];
      }
      if (t.name) return [t.id, { lines: [t.name], short: t.name }];
      return [t.id, fallback(t.id)];
    }),
  );
}

export function labelFor(labels: Record<string, TeamLabel>, id: string | null): TeamLabel | null {
  if (!id) return null;
  return labels[id] ?? fallback(id);
}
