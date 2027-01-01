// A night as it's being played: which round is on, and one player's own matches.
import { cupBracket, CUP_QF, CUP_SLOTS } from "./cup";
import { restingSlot, roundCount } from "./schedule";
import { nightToday } from "./signup";
import { bracket, groupDone, hasResult, koWinner } from "./standings";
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

/** Nothing left to enter: both scores, and in a knockout that ended level, who won the tiebreak. */
export const isFinished = (m: Match) => hasResult(m) && (m.stage === "group" || m.score1 !== m.score2 || Boolean(m.tiebreakWinner));

/**
 * The time slot being played, going by the scores: the first one not finished. A round with a forgotten score counts as
 * finished once play has clearly moved on (two later scores), and so does one nobody entered once a later round is more
 * than half in. One score typed in the wrong round, or a match played early, moves nothing. null when nothing is left.
 */
export function currentSlot(matches: Match[]): number | null {
  const slots = [...new Set(matches.map((m) => m.slot))].sort((a, b) => a - b).map((slot) => {
    const ms = matches.filter((m) => m.slot === slot);
    return { slot, all: ms.length, done: ms.filter(isFinished).length };
  });
  const finished = (s: (typeof slots)[number]) => {
    const later = slots.filter((x) => x.slot > s.slot);
    return s.done === s.all || later.some((x) => x.done > x.all / 2)
      || (s.done >= s.all / 2 && later.reduce((n, x) => n + x.done, 0) >= 2);
  };
  return slots.find((s) => !finished(s))?.slot ?? null;
}

/** Minutes since the night's start time, in Cairo. Negative before it; keeps counting past midnight. */
export function minutesInto(t: Pick<Tournament, "date" | "startTime">, now: Date): number {
  const [day, time] = now.toLocaleString("sv-SE", { timeZone: "Africa/Cairo" }).split(" ");
  const days = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${t.date}T00:00:00Z`)) / 86_400_000);
  const mins = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
  return days * 1440 + mins(time) - mins(t.startTime);
}

const plannedMinutes = (t: Tournament) => (isCup(t) ? CUP_SLOTS : roundCount(t.teamsPerGroup) + 2) * t.matchMinutes;

/** Whether the night is being played, going by the clock alone: from its start to half an hour after its planned end. */
export function isOn(t: Tournament, now: Date): boolean {
  const into = minutesInto(t, now);
  return into >= 0 && into <= plannedMinutes(t) + 30;
}

/** Nights run late: how long after the planned end a round can still be "on now". */
const LATE_MINUTES = 180;

/** Whether the night is behind us: finalized, or well past its planned end, or its day is over (that's at 5 AM). */
export const isOver = (t: Tournament, now: Date): boolean =>
  t.finalizedAt != null || t.date < nightToday(now) || minutesInto(t, now) > plannedMinutes(t) + LATE_MINUTES;

/** The slot to mark "On now": null before the night (unless scores are already in), after it, or on one never played. */
export function liveSlot(t: Tournament, matches: Match[], now: Date): number | null {
  const slot = currentSlot(matches);
  if (slot === null) return null;
  const into = minutesInto(t, now);
  const length = plannedMinutes(t);
  if (into > length + LATE_MINUTES || into < -LATE_MINUTES) return null;
  return into >= 0 || matches.some(hasResult) ? slot : null;
}

/** What a slot is called after "after": "Round 3", "the quarter-finals". */
function slotName(t: Tournament, slot: number): string {
  const rounds = roundCount(t.teamsPerGroup);
  if (slot < rounds) return `Round ${slot + 1}`;
  return `the ${(isCup(t) ? ["quarter-finals", "semi-finals", "final"] : ["semi-finals", "final"])[slot - rounds]}`;
}

export interface WhenNext {
  /** Its round is being played. */
  now: boolean;
  /** What it comes after, while the night is on. null before the night, and on now. */
  after: string | null;
  /** Its planned time has passed and the round before isn't finished: the time would only mislead. */
  late: boolean;
}

/** When a player's next match is: on now, or after which round. The scores say what's on, not the clock: nights run late. */
export function whenNext(t: Tournament, matches: Match[], slot: number, now: Date): WhenNext {
  const live = liveSlot(t, matches, now);
  if (live === null) return { now: false, after: null, late: false };
  if (live >= slot) return { now: true, after: null, late: false };
  return { now: false, after: slotName(t, slot - 1), late: minutesInto(t, now) >= slot * t.matchMinutes };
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
export interface MyNight { team: string; partner: string | null; rows: MyMatch[]; next: MyMatch | null; restSlot: number | null; /** Their night is over: not through from the group, or beaten in a knockout. */ out: boolean }

/** One player's team, matches (knockouts once they're through) and next match. null if they aren't on a team tonight. */
export function myNight(t: Tournament, teams: Team[], matches: Match[], playerId: string | null): MyNight | null {
  const team = playerId ? teams.find((x) => x.slot <= t.teamsPerGroup && x.playerIds?.includes(playerId)) : undefined;
  if (!team) return null;
  const all = resolveMatches(t, teams, matches);
  const rows = all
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
  const knockouts = all.filter((m) => m.stage !== "group" && (m.team1 === team.id || m.team2 === team.id));
  const out = groupDone(team.group, matches) && knockouts.every((m) => { const w = koWinner(m, m.team1, m.team2); return w !== null && w !== team.id; });
  return { out, team: team.id, partner: team.playerIds!.find((p) => p !== playerId) ?? null, rows, next, restSlot: rest ?? null };
}
