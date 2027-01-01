import type { GroupId, Match, TeamsPerGroup, Tournament } from "./types";

/**
 * Round-robin rounds per group. Indexes are team slots minus 1.
 * 4 teams: 3 rounds, 2 matches each, nobody rests.
 * 5 teams: 5 rounds, 2 matches each, one team rests per round.
 * Each round fills 4 courts: Group A on courts 1–2, Group B on courts 3–4.
 */
export const ROUNDS: Record<TeamsPerGroup, { pairs: [number, number][]; rest: number | null }[]> = {
  // The 12-team cup's groups of 3 (src/lib/cup.ts): 1v2, 1v3, 2v3, each group on its own court.
  3: [
    { pairs: [[0, 1]], rest: 2 },
    { pairs: [[0, 2]], rest: 1 },
    { pairs: [[1, 2]], rest: 0 },
  ],
  4: [
    { pairs: [[0, 1], [2, 3]], rest: null },
    { pairs: [[0, 2], [1, 3]], rest: null },
    { pairs: [[0, 3], [1, 2]], rest: null },
  ],
  5: [
    { pairs: [[1, 4], [2, 3]], rest: 0 },
    { pairs: [[0, 2], [3, 4]], rest: 1 },
    { pairs: [[1, 3], [0, 4]], rest: 2 },
    { pairs: [[2, 4], [0, 1]], rest: 3 },
    { pairs: [[0, 3], [1, 2]], rest: 4 },
  ],
};

export const GROUPS: GroupId[] = ["A", "B"];
export const teamId = (g: GroupId, slot: number) => `${g}${slot}`;

export function roundCount(n: TeamsPerGroup) {
  return ROUNDS[n].length;
}

/** All match documents for a format. Group matches first, then SF1, SF2, F. */
export function buildMatches(t: Pick<Tournament, "teamsPerGroup" | "knockoutCourts">): Match[] {
  const n = t.teamsPerGroup;
  const out: Match[] = [];
  ROUNDS[n].forEach((rd, r) => {
    rd.pairs.forEach(([a, b], k) => {
      GROUPS.forEach((g) => {
        out.push({
          id: `${g}-r${r}-${k}`,
          stage: "group",
          group: g,
          round: r,
          slot: r,
          court: (g === "A" ? 1 : 3) + k,
          team1: teamId(g, a + 1),
          team2: teamId(g, b + 1),
          score1: null,
          score2: null,
          tiebreakWinner: null,
        });
      });
    });
  });
  const R = ROUNDS[n].length;
  const ko = (id: string, stage: "semi" | "final", slot: number, court: number, p1: string, p2: string): Match => ({
    id, stage, group: null, round: slot, slot, court,
    team1: null, team2: null, placeholder1: p1, placeholder2: p2,
    score1: null, score2: null, tiebreakWinner: null,
  });
  out.push(ko("SF1", "semi", R, t.knockoutCourts.sf1, "1st Group A", "2nd Group B"));
  out.push(ko("SF2", "semi", R, t.knockoutCourts.sf2, "1st Group B", "2nd Group A"));
  out.push(ko("F", "final", R + 1, t.knockoutCourts.final, "Winner SF1", "Winner SF2"));
  return out;
}

/** Clock time for a slot, e.g. slotTime("21:00", 20, 2) => "9:40 PM". */
export function slotTime(start: string, minutes: number, slot: number, withSuffix = true): string {
  const [h, m] = start.split(":").map(Number);
  const total = h * 60 + m + slot * minutes;
  const hh = Math.floor(total / 60) % 24;
  const mm = total % 60;
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  const suffix = hh < 12 ? "AM" : "PM";
  return `${h12}:${String(mm).padStart(2, "0")}${withSuffix ? " " + suffix : ""}`;
}

/** "9:00 – 11:20 PM", or "9:00 PM – 12:30 AM" across midnight. */
export const timeRange = (start: string, end: string) => `${start.slice(-2) === end.slice(-2) ? start.slice(0, -3) : start} – ${end}`;

/** End time of the whole night (after the final). */
export function endTime(t: Pick<Tournament, "startTime" | "matchMinutes" | "teamsPerGroup">) {
  return slotTime(t.startTime, t.matchMinutes, roundCount(t.teamsPerGroup) + 2);
}

/** Resting team slot (1-based) for a group round, or null. */
export function restingSlot(n: TeamsPerGroup, round: number): number | null {
  const r = ROUNDS[n][round]?.rest;
  return r == null ? null : r + 1;
}

/** Today's date in Cairo, "2026-12-24". */
export const cairoToday = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

/** The year to write beside a day and month, when they could be mistaken for a closer one's: another year, over 6 months away. */
export function yearToShow(date: string, today = cairoToday()): string | null {
  const days = Math.abs(Date.parse(date) - Date.parse(today)) / 86_400_000;
  return date.slice(0, 4) !== today.slice(0, 4) && days > 183 ? date.slice(0, 4) : null;
}

/** "Thursday 24 December". */
export const nightDate = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
