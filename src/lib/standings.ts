import type { GroupId, Match, StandingRow, Team, TeamsPerGroup } from "./types";

export const hasResult = (m: Match) => m.score1 != null && m.score2 != null;

/**
 * Group table. Win 3, draw 1. Ranked by points, game difference, games won,
 * head-to-head, then seat order.
 */
export function standings(group: GroupId, teams: Team[], matches: Match[], n: TeamsPerGroup): StandingRow[] {
  const inGroup = teams.filter((t) => t.group === group && t.slot <= n).sort((a, b) => a.slot - b.slot);
  const rows = new Map<string, StandingRow>();
  inGroup.forEach((t) => rows.set(t.id, { teamId: t.id, name: t.name, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }));
  const gm = matches.filter((m) => m.stage === "group" && m.group === group);
  gm.forEach((m) => {
    if (!hasResult(m) || !m.team1 || !m.team2) return;
    const A = rows.get(m.team1), B = rows.get(m.team2);
    if (!A || !B) return;
    const a = m.score1!, b = m.score2!;
    A.p++; B.p++; A.gf += a; A.ga += b; B.gf += b; B.ga += a;
    if (a > b) { A.w++; B.l++; A.pts += 3; }
    else if (b > a) { B.w++; A.l++; B.pts += 3; }
    else { A.d++; B.d++; A.pts++; B.pts++; }
  });
  const h2h = (x: StandingRow, y: StandingRow) => {
    const m = gm.find((m) => (m.team1 === x.teamId && m.team2 === y.teamId) || (m.team1 === y.teamId && m.team2 === x.teamId));
    if (!m || !hasResult(m)) return 0;
    const xs = m.team1 === x.teamId ? m.score1! : m.score2!;
    const ys = m.team1 === x.teamId ? m.score2! : m.score1!;
    return ys - xs;
  };
  const order = new Map(inGroup.map((t, i) => [t.id, i]));
  return [...rows.values()].sort(
    (x, y) =>
      y.pts - x.pts ||
      (y.gf - y.ga) - (x.gf - x.ga) ||
      y.gf - x.gf ||
      h2h(x, y) ||
      order.get(x.teamId)! - order.get(y.teamId)!,
  );
}

export function groupDone(group: GroupId, matches: Match[]) {
  const gm = matches.filter((m) => m.stage === "group" && m.group === group);
  return gm.length > 0 && gm.every(hasResult);
}

/** Winner team id of a knockout match, or null if undecided. */
export function koWinner(m: Match | undefined, t1: string | null, t2: string | null): string | null {
  if (!m || !t1 || !t2 || !hasResult(m)) return null;
  if (m.score1! > m.score2!) return t1;
  if (m.score2! > m.score1!) return t2;
  return m.tiebreakWinner === 1 ? t1 : m.tiebreakWinner === 2 ? t2 : null;
}

export interface Bracket {
  sf1: [string | null, string | null];
  sf2: [string | null, string | null];
  final: [string | null, string | null];
  champion: string | null;
}

/** Fills SF1 = A1 v B2, SF2 = B1 v A2, Final = winners, from current results. */
export function bracket(teams: Team[], matches: Match[], n: TeamsPerGroup): Bracket {
  const sA = standings("A", teams, matches, n), sB = standings("B", teams, matches, n);
  const dA = groupDone("A", matches), dB = groupDone("B", matches);
  const sf1: [string | null, string | null] = [dA ? sA[0]?.teamId ?? null : null, dB ? sB[1]?.teamId ?? null : null];
  const sf2: [string | null, string | null] = [dB ? sB[0]?.teamId ?? null : null, dA ? sA[1]?.teamId ?? null : null];
  const byId = (id: string) => matches.find((m) => m.id === id);
  const w1 = koWinner(byId("SF1"), ...sf1);
  const w2 = koWinner(byId("SF2"), ...sf2);
  const final: [string | null, string | null] = [w1, w2];
  return { sf1, sf2, final, champion: koWinner(byId("F"), w1, w2) };
}
