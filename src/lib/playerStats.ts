// What a player's rated matches add up to, for their page and the ranking.
import type { StoredEvent } from "./rating";

export interface PlayerStats {
  won: number; drawn: number; lost: number;
  games: number; gamesWon: number;
  /** The partner they've gained the most points with, over at least two matches and not a loss. */
  best: { id: string; matches: number; delta: number } | null;
}

const round1 = (x: number) => Math.round(x * 10) / 10;

export function playerStats(events: StoredEvent[]): PlayerStats {
  const s: PlayerStats = { won: 0, drawn: 0, lost: 0, games: 0, gamesWon: 0, best: null };
  const partners = new Map<string, { matches: number; delta: number }>();
  for (const e of events) {
    const diff = e.gamesFor - e.gamesAgainst || (e.tiebreak === "won" ? 1 : e.tiebreak === "lost" ? -1 : 0);
    if (diff > 0) s.won++; else if (diff < 0) s.lost++; else s.drawn++;
    s.games += e.gamesFor + e.gamesAgainst;
    s.gamesWon += e.gamesFor;
    const p = partners.get(e.teammateId) ?? { matches: 0, delta: 0 };
    partners.set(e.teammateId, { matches: p.matches + 1, delta: round1(p.delta + e.delta) });
  }
  for (const [id, p] of partners) {
    if (p.matches >= 2 && p.delta > 0 && (!s.best || p.delta > s.best.delta)) s.best = { id, ...p };
  }
  return s;
}

/** The rating before the first of these matches, then after each one, oldest first. `events` are newest first. */
export function ratingLine(events: StoredEvent[]): { rating: number; event: StoredEvent | null }[] {
  if (!events.length) return [];
  const old = [...events].reverse();
  return [{ rating: old[0].before, event: null }, ...old.map((event) => ({ rating: event.after, event }))];
}

/** playerId → points gained or lost on one night. */
export function nightChanges(events: StoredEvent[], tid: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of events) if (e.tid === tid) out[e.playerId] = round1((out[e.playerId] ?? 0) + e.delta);
  return out;
}
