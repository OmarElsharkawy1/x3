// A night as it's being played: which round is on, and one player's own matches.
import { cupBracket, CUP_QF, CUP_SLOTS } from "./cup";
import { restingSlot, roundCount } from "./schedule";
import { bracket, hasResult, koWinner } from "./standings";
import type { Match, Team, Tournament } from "./types";

const isCup = (t: Pick<Tournament, "format">) => t.format === "cup12";

/** The matches with the knockouts' teams filled in from the current results (stored ones are only written with a score). */
export function resolveMatches(t: Tournament, teams: Team[], matches: Match[]): Match[] {
  const sides: Record<string, [string | null, string | null]> = {};
  if (isCup(t)) {
    const b = cupBracket(teams, matches);
    CUP_QF.forEach((q, i) => { sides[q.id] = b.qf[i]; });
    Object.assign(sides, { SF1: b.sf1, SF2: b.sf2, F: b.final });
  } else {
    const b = bracket(teams, matches, t.teamsPerGroup);
    Object.assign(sides, { SF1: b.sf1, SF2: b.sf2, F: b.final });
  }
  return matches.map((m) => (sides[m.id] ? { ...m, team1: sides[m.id][0], team2: sides[m.id][1] } : m));
}

/**
 * The time slot being played, going by the scores: the last one with a score while it's incomplete, else the next
 * incomplete one. A score forgotten in an earlier round doesn't hold it back. null when nothing is left.
 */
export function currentSlot(matches: Match[]): number | null {
  const last = Math.max(-1, ...matches.filter(hasResult).map((m) => m.slot));
  const open = matches.filter((m) => !hasResult(m) && m.slot >= last).map((m) => m.slot);
  return open.length ? Math.min(...open) : null;
}

/** Minutes since the night's start time, in Cairo. Negative before it; keeps counting past midnight. */
export function minutesInto(t: Pick<Tournament, "date" | "startTime">, now: Date): number {
  const [day, time] = now.toLocaleString("sv-SE", { timeZone: "Africa/Cairo" }).split(" ");
  const days = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${t.date}T00:00:00Z`)) / 86_400_000);
  const mins = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
  return days * 1440 + mins(time) - mins(t.startTime);
}

/** Nights run late: how long after the planned end a round can still be "on now". */
const LATE_MINUTES = 180;

/** The slot to mark "On now": null before the night (unless scores are already in), after it, or on one never played. */
export function liveSlot(t: Tournament, matches: Match[], now: Date): number | null {
  const slot = currentSlot(matches);
  if (slot === null) return null;
  const into = minutesInto(t, now);
  const length = (isCup(t) ? CUP_SLOTS : roundCount(t.teamsPerGroup) + 2) * t.matchMinutes;
  if (into > length + LATE_MINUTES || into < -LATE_MINUTES) return null;
  return into >= 0 || matches.some(hasResult) ? slot : null;
}

export interface MyMatch {
  id: string;
  slot: number;
  court: number;
  stage: Match["stage"];
  round: number;
  opponent: string;
  /** Their games first. null until both are in. */
  score: [number, number] | null;
  result: "won" | "lost" | "drew" | null;
}
export interface MyNight { team: string; partner: string | null; rows: MyMatch[]; next: MyMatch | null; restSlot: number | null }

/** One player's team, matches (knockouts once they're through) and next match. null if they aren't on a team tonight. */
export function myNight(t: Tournament, teams: Team[], matches: Match[], playerId: string | null): MyNight | null {
  const team = playerId ? teams.find((x) => x.slot <= t.teamsPerGroup && x.playerIds?.includes(playerId)) : undefined;
  if (!team) return null;
  const rows = resolveMatches(t, teams, matches)
    .filter((m) => m.team1 && m.team2 && (m.team1 === team.id || m.team2 === team.id))
    .sort((a, b) => a.slot - b.slot)
    .map((m): MyMatch => {
      const first = m.team1 === team.id;
      const score: [number, number] | null = hasResult(m) ? (first ? [m.score1!, m.score2!] : [m.score2!, m.score1!]) : null;
      const winner = m.stage === "group" ? null : koWinner(m, m.team1, m.team2);
      const result = !score ? null
        : score[0] !== score[1] ? (score[0] > score[1] ? "won" : "lost")
        : m.stage === "group" ? "drew" : winner ? (winner === team.id ? "won" : "lost") : null;
      return { id: m.id, slot: m.slot, court: m.court, stage: m.stage, round: m.round, opponent: (first ? m.team2 : m.team1)!, score, result };
    });
  const now = currentSlot(matches);
  const next = rows.find((r) => !r.score && now !== null && r.slot >= now) ?? null;
  const rest = Array.from({ length: roundCount(t.teamsPerGroup) }, (_, r) => r).find((r) => restingSlot(t.teamsPerGroup, r) === team.slot);
  return { team: team.id, partner: team.playerIds!.find((p) => p !== playerId) ?? null, rows, next, restSlot: rest ?? null };
}
