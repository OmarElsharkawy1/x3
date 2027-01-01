// Ratings: score-share Elo for doubles, replayed over finalized nights.
// See docs/superpowers/specs/2026-12-13-players-and-rankings-design.md ("Rating math").
import type { Match, Player, Team, Tournament } from "./types";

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
/** What a match does to a player: K × (the share of the games they won − the share expected), to one decimal. */
export const ratingChange = (k: number, share: number, exp: number) => round1(k * (share - exp));
/** +8.0, −6.1, 0.0 */
export const signed = (d: number) => `${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d).toFixed(1)}`;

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
  /** The club whose ranking this match counts for (the night's club). */
  clubId: string;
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
/** A player's numbers at one club. */
export type Standing = { rating: number; ratedMatches: number };
/** playerId → clubId → standing. */
export type Ratings = Record<string, Record<string, Standing>>;

/** A player's numbers at one club, or null if they have no rated match there. */
export function clubStanding(p: Pick<Player, "ratings">, clubId: string): Standing | null {
  const s = p.ratings?.[clubId];
  return s && s.ratedMatches > 0 ? s : null;
}

/** A club's ranking: players with a rated match there, highest first, ties by name; equal ratings share a place (1, 2, 2, 4). */
export function clubRanking(players: Player[], clubId: string) {
  const list = players
    .flatMap((p) => { const s = clubStanding(p, clubId); return s ? [{ p, s }] : []; })
    .sort((a, b) => b.s.rating - a.s.rating || a.p.name.localeCompare(b.p.name));
  return list.map((r) => ({ ...r, place: list.findIndex((q) => q.s.rating === r.s.rating) + 1 }));
}

/** The club where a player has the most rated matches (then the higher rating, then the club id), or null with none. */
export function mainClub(p: Pick<Player, "ratings">): string | null {
  let best: [string, Standing] | null = null;
  for (const [c, s] of Object.entries(p.ratings ?? {})) {
    if (s.ratedMatches <= 0) continue;
    if (!best || s.ratedMatches > best[1].ratedMatches || (s.ratedMatches === best[1].ratedMatches &&
      (s.rating > best[1].rating || (s.rating === best[1].rating && c < best[0])))) best = [c, s];
  }
  return best?.[0] ?? null;
}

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
 * Replays every finalized night dated `from` or later. Each club rates on its own numbers: a player
 * starts at a club from the `before` of their first stored event there on or after `from` (or their
 * stored numbers at that club, or 1000 with none), so nothing older is read. Returns the events to
 * write, the final numbers of every (player, club) pair it touched, and the stored events the
 * replay no longer makes.
 */
export function replay(input: { from: string; nights: Night[]; existing: StoredEvent[]; players: Ratings }) {
  const { from } = input;
  const existing = input.existing.filter((e) => e.date >= from);
  // State per (club, player), keyed "clubId|playerId".
  const cur = new Map<string, Standing>();
  const at = (clubId: string, pid: string) => `${clubId}|${pid}`;
  const first = new Map<string, StoredEvent>();
  for (const e of existing) {
    const f = first.get(at(e.clubId, e.playerId));
    if (!f || e.key < f.key) first.set(at(e.clubId, e.playerId), e);
  }
  for (const [k, e] of first) cur.set(k, { rating: e.before, ratedMatches: e.nBefore });
  const get = (clubId: string, pid: string) => {
    const k = at(clubId, pid);
    let s = cur.get(k);
    if (!s) cur.set(k, (s = { ...(input.players[pid]?.[clubId] ?? { rating: START_RATING, ratedMatches: 0 }) }));
    return s;
  };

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
      const team = sides.map((s) => (get(t.clubId, s[0]).rating + get(t.clubId, s[1]).rating) / 2);
      const e1 = expected(team[0], team[1]);
      const s1 = g.g1 / (g.g1 + g.g2);
      const made: StoredEvent[] = [];
      sides.forEach((players, side) => {
        const share = side === 0 ? s1 : 1 - s1, exp = side === 0 ? e1 : 1 - e1;
        const [gf, ga] = side === 0 ? [g.g1, g.g2] : [g.g2, g.g1];
        players.forEach((pid, i) => {
          const p = get(t.clubId, pid), k = kFor(p.ratedMatches), delta = ratingChange(k, share, exp);
          made.push({
            playerId: pid, tid: t.id, clubId: t.clubId, matchId: m.id, date: t.date, key: matchKey(t, m),
            before: p.rating, after: round1(p.rating + delta), delta, nBefore: p.ratedMatches,
            gamesFor: gf - (g.tiebreak === side + 1 ? 1 : 0), gamesAgainst: ga - (g.tiebreak === 2 - side ? 1 : 0),
            ...(g.tiebreak ? { tiebreak: g.tiebreak === side + 1 ? "won" as const : "lost" as const } : {}),
            share: round4(share), expected: round4(exp), k,
            teammateId: players[1 - i], opponentIds: sides[1 - side],
          });
        });
      });
      // Both teams are rated on the ratings from before the match.
      for (const e of made) cur.set(at(e.clubId, e.playerId), { rating: e.after, ratedMatches: e.nBefore + 1 });
      events.push(...made);
    }
  }
  const made = new Set(events.map((e) => `${e.playerId}/${eventId(e.tid, e.matchId)}`));
  const obsolete = existing
    .map((e) => ({ playerId: e.playerId, id: eventId(e.tid, e.matchId) }))
    .filter((x) => !made.has(`${x.playerId}/${x.id}`));
  const players: Ratings = {};
  for (const [k, s] of cur) {
    const [clubId, pid] = [k.slice(0, k.indexOf("|")), k.slice(k.indexOf("|") + 1)];
    (players[pid] ??= {})[clubId] = s;
  }
  return { events, players, obsolete };
}

const round4 = (x: number) => Math.round(x * 10000) / 10000;
