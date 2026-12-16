// Ratings: score-share Elo for doubles, replayed over finalized nights.
// See docs/superpowers/specs/2026-12-13-players-and-rankings-design.md ("Rating math").
import type { Match, Team, Tournament } from "./types";

export const START_RATING = 1000;
export const K_NEW = 48;
export const K_SETTLED = 32;
/** A player's first NEW_MATCHES rated matches use K_NEW, so new players find their level quickly. */
export const NEW_MATCHES = 10;
/** The Rankings page marks players with fewer rated matches than this as "NEW". */
export const NEW_BADGE_UNDER = 5;

export const kFor = (ratedMatches: number) => (ratedMatches < NEW_MATCHES ? K_NEW : K_SETTLED);
/** Team 1's expected share of the games, from the two teams' ratings. */
export const expected = (r1: number, r2: number) => 1 / (1 + 10 ** ((r2 - r1) / 400));
export const round1 = (x: number) => Math.round(x * 10) / 10;

/**
 * The games a match is rated on. A knockout level on games counts its tiebreak as one extra
 * game for the winner. null when it doesn't count: no score, 0–0, or a level knockout with no tiebreak.
 */
export function ratedGames(m: Match): { g1: number; g2: number; tiebreak: 1 | 2 | null } | null {
  const { score1: s1, score2: s2 } = m;
  if (s1 == null || s2 == null || s1 + s2 === 0) return null;
  if (m.stage !== "group" && s1 === s2) {
    if (!m.tiebreakWinner) return null;
    return m.tiebreakWinner === 1 ? { g1: s1 + 1, g2: s2, tiebreak: 1 } : { g1: s1, g2: s2 + 1, tiebreak: 2 };
  }
  return { g1: s1, g2: s2, tiebreak: null };
}

/** Nights replay in this order: date, start time, then tournament id. */
export const nightKey = (t: Pick<Tournament, "id" | "date" | "startTime">) => `${t.date}T${t.startTime}~${t.id}`;
/** players/{playerId}/ratingEvents/{eventId}: one per player per rated match. */
export const eventId = (tid: string, matchId: string) => `${tid}_${matchId}`;
const matchKey = (t: Tournament, m: Match) => `${nightKey(t)}~${String(m.slot).padStart(2, "0")}~${m.court}`;

export interface RatingEvent {
  tid: string;
  matchId: string;
  date: string;
  /** Sorts events in replay order across every night. */
  key: string;
  before: number;
  after: number;
  delta: number;
  /** The player's rated matches before this one. */
  nBefore: number;
  gamesFor: number;
  gamesAgainst: number;
  tiebreak?: "won" | "lost";
  share: number;
  expected: number;
  k: number;
  teammateId: string;
  opponentIds: [string, string];
}
export interface StoredEvent extends RatingEvent { playerId: string }
export interface Night { t: Tournament; teams: Team[]; matches: Match[] }
export type Ratings = Record<string, { rating: number; ratedMatches: number }>;

const pair = (teams: Map<string, Team>, id: string | null) => {
  const p = id ? teams.get(id)?.playerIds ?? [] : [];
  return p.length === 2 ? (p as [string, string]) : null;
};

/** What finalizing would rate: counted matches, ones with no usable score, and scored ones missing a player. */
export function finalizeCheck(teams: Team[], matches: Match[]) {
  const byId = new Map(teams.map((t) => [t.id, t]));
  const counted: Match[] = [], unscored: Match[] = [], incomplete: Match[] = [];
  for (const m of matches) {
    if (!ratedGames(m)) unscored.push(m);
    else if (!pair(byId, m.team1) || !pair(byId, m.team2)) incomplete.push(m);
    else counted.push(m);
  }
  return { counted, unscored, incomplete };
}

/**
 * Replays every finalized night dated `from` or later. Players start from the `before` of their
 * first stored event on or after `from` (or their current values if they have none), so nothing
 * older is read. Returns the events to write, every affected player's final values, and the stored
 * events the replay no longer makes.
 */
export function replay(input: { from: string; nights: Night[]; existing: StoredEvent[]; players: Ratings }) {
  const { from } = input;
  const existing = input.existing.filter((e) => e.date >= from);
  const cur: Ratings = {};
  const first = new Map<string, StoredEvent>();
  for (const e of existing) {
    const f = first.get(e.playerId);
    if (!f || e.key < f.key) first.set(e.playerId, e);
  }
  for (const [pid, e] of first) cur[pid] = { rating: e.before, ratedMatches: e.nBefore };
  const get = (pid: string) => (cur[pid] ??= { ...(input.players[pid] ?? { rating: START_RATING, ratedMatches: 0 }) });

  const nights = input.nights
    .filter((n) => n.t.finalizedAt != null && n.t.date >= from)
    .sort((a, b) => (nightKey(a.t) < nightKey(b.t) ? -1 : nightKey(a.t) > nightKey(b.t) ? 1 : 0));
  const events: StoredEvent[] = [];
  for (const { t, teams, matches } of nights) {
    const byId = new Map(teams.map((x) => [x.id, x]));
    const order = [...finalizeCheck(teams, matches).counted].sort((a, b) => a.slot - b.slot || a.court - b.court);
    for (const m of order) {
      const g = ratedGames(m)!;
      const sides = [pair(byId, m.team1)!, pair(byId, m.team2)!];
      const team = sides.map((s) => (get(s[0]).rating + get(s[1]).rating) / 2);
      const e1 = expected(team[0], team[1]);
      const s1 = g.g1 / (g.g1 + g.g2);
      const made: StoredEvent[] = [];
      sides.forEach((players, side) => {
        const share = side === 0 ? s1 : 1 - s1, exp = side === 0 ? e1 : 1 - e1;
        const [gf, ga] = side === 0 ? [g.g1, g.g2] : [g.g2, g.g1];
        players.forEach((pid, i) => {
          const p = get(pid), k = kFor(p.ratedMatches), delta = round1(k * (share - exp));
          made.push({
            playerId: pid, tid: t.id, matchId: m.id, date: t.date, key: matchKey(t, m),
            before: p.rating, after: round1(p.rating + delta), delta, nBefore: p.ratedMatches,
            gamesFor: gf - (g.tiebreak === side + 1 ? 1 : 0), gamesAgainst: ga - (g.tiebreak === 2 - side ? 1 : 0),
            ...(g.tiebreak ? { tiebreak: g.tiebreak === side + 1 ? "won" as const : "lost" as const } : {}),
            share: round4(share), expected: round4(exp), k,
            teammateId: players[1 - i], opponentIds: sides[1 - side],
          });
        });
      });
      // Both teams are rated on the ratings from before the match.
      for (const e of made) cur[e.playerId] = { rating: e.after, ratedMatches: e.nBefore + 1 };
      events.push(...made);
    }
  }
  const made = new Set(events.map((e) => `${e.playerId}/${eventId(e.tid, e.matchId)}`));
  const obsolete = existing
    .map((e) => ({ playerId: e.playerId, id: eventId(e.tid, e.matchId) }))
    .filter((x) => !made.has(`${x.playerId}/${x.id}`));
  return { events, players: cur, obsolete };
}

const round4 = (x: number) => Math.round(x * 10000) / 10000;
