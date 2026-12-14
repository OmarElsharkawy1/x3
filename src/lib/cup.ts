import { endTime, ROUNDS, slotTime } from "./schedule";
import { groupDone, koWinner, standings } from "./standings";
import type { GroupId, Match, Team, Tournament } from "./types";

/**
 * The 12-team cup (format "cup12"): groups A–D of 3 teams, each group on its own
 * court (A on 1 … D on 4), first to 6 games, no draws. The top 2 of each group
 * play the quarter-finals; two teams from one group can only meet again in the final.
 */
export const CUP_GROUPS: GroupId[] = ["A", "B", "C", "D"];
export const CUP_SEATS = CUP_GROUPS.flatMap((g) => [1, 2, 3].map((s) => `${g}${s}`));
export const CUP_SLOTS = 6; // 3 group rounds, quarter-finals, semi-finals, final
export const CUP_MINUTES = 35;
export const CUP_KO_COURTS = { sf1: 2, sf2: 3, final: 2 };
const PLACE = ["1st", "2nd"];

/** QF1 A1 v B2, QF2 C1 v D2, QF3 B1 v A2, QF4 D1 v C2: [group, place] per side. */
export const CUP_QF: { id: string; court: number; sides: [[GroupId, number], [GroupId, number]] }[] = [
  { id: "QF1", court: 1, sides: [["A", 1], ["B", 2]] },
  { id: "QF2", court: 2, sides: [["C", 1], ["D", 2]] },
  { id: "QF3", court: 3, sides: [["B", 1], ["A", 2]] },
  { id: "QF4", court: 4, sides: [["D", 1], ["C", 2]] },
];

const blank = { score1: null, score2: null, tiebreakWinner: null } as const;
const ko = (id: string, stage: Match["stage"], slot: number, court: number, p1: string, p2: string): Match => ({
  id, stage, group: null, round: slot, slot, court, team1: null, team2: null, placeholder1: p1, placeholder2: p2, ...blank,
});

/** All 19 match documents: 12 group matches, QF1–QF4, SF1, SF2, F. */
export function buildCupMatches(): Match[] {
  const out: Match[] = [];
  ROUNDS[3].forEach((rd, r) => CUP_GROUPS.forEach((g, gi) => {
    const [a, b] = rd.pairs[0];
    out.push({ id: `${g}-r${r}-0`, stage: "group", group: g, round: r, slot: r, court: gi + 1,
      team1: `${g}${a + 1}`, team2: `${g}${b + 1}`, ...blank });
  }));
  CUP_QF.forEach((q) => out.push(ko(q.id, "quarter", 3, q.court,
    `${PLACE[q.sides[0][1] - 1]} Group ${q.sides[0][0]}`, `${PLACE[q.sides[1][1] - 1]} Group ${q.sides[1][0]}`)));
  out.push(ko("SF1", "semi", 4, CUP_KO_COURTS.sf1, "Winner QF1", "Winner QF2"));
  out.push(ko("SF2", "semi", 4, CUP_KO_COURTS.sf2, "Winner QF3", "Winner QF4"));
  out.push(ko("F", "final", 5, CUP_KO_COURTS.final, "Winner SF1", "Winner SF2"));
  return out;
}

type Pair = [string | null, string | null];
export interface CupBracket { qf: Pair[]; sf1: Pair; sf2: Pair; final: Pair; champion: string | null }

/** Fills the knockouts from current results. A quarter-final side stays empty until its group is done. */
export function cupBracket(teams: Team[], matches: Match[]): CupBracket {
  const place = (g: GroupId, n: number) => (groupDone(g, matches) ? standings(g, teams, matches, 3)[n - 1]?.teamId ?? null : null);
  const by = (id: string) => matches.find((m) => m.id === id);
  const qf = CUP_QF.map((q) => q.sides.map(([g, n]) => place(g, n)) as Pair);
  const w = qf.map((sides, i) => koWinner(by(CUP_QF[i].id), ...sides));
  const sf1: Pair = [w[0], w[1]], sf2: Pair = [w[2], w[3]];
  const final: Pair = [koWinner(by("SF1"), ...sf1), koWinner(by("SF2"), ...sf2)];
  return { qf, sf1, sf2, final, champion: koWinner(by("F"), ...final) };
}

/** First to 6: one team has exactly 6 and the other 0–5. A half-entered score is fine. */
export function cupScoreError(a: number | null, b: number | null): string | null {
  if (a == null || b == null) return null;
  const ok = (x: number, y: number) => x === 6 && y >= 0 && y <= 5;
  return ok(a, b) || ok(b, a) ? null : "One team needs 6 games (6–0 to 6–5).";
}

export const cupEndTime = (t: Pick<Tournament, "startTime" | "matchMinutes">) => slotTime(t.startTime, t.matchMinutes, CUP_SLOTS);

/** How many teams a tournament has: 12 for the cup, otherwise two groups of `teamsPerGroup`. */
export const teamCount = (t: Pick<Tournament, "format" | "teamsPerGroup">) => (t.format === "cup12" ? 12 : t.teamsPerGroup * 2);

/** When a tournament ends: the cup's last slot, or the 8/10-team night's. */
export const finishTime = (t: Pick<Tournament, "format" | "startTime" | "matchMinutes" | "teamsPerGroup">) =>
  (t.format === "cup12" ? cupEndTime(t) : endTime(t));
