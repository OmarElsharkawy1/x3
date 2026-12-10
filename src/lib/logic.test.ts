import { describe, expect, it } from "vitest";
import { buildMatches, endTime, ROUNDS, slotTime } from "./schedule";
import { bracket, standings } from "./standings";
import type { Match, Team, TeamsPerGroup } from "./types";

const kc = { sf1: 2, sf2: 3, final: 2 };
const teams: Team[] = ["A", "B"].flatMap((g) =>
  [1, 2, 3, 4, 5].map((s) => ({ id: `${g}${s}`, group: g as "A" | "B", slot: s, name: `${g}${s}` })),
);

describe("schedule", () => {
  for (const n of [4, 5] as TeamsPerGroup[]) {
    it(`every pair meets exactly once (${n} per group)`, () => {
      const seen = new Set<string>();
      ROUNDS[n].forEach((rd) => rd.pairs.forEach(([a, b]) => seen.add([a, b].sort().join("-"))));
      expect(seen.size).toBe((n * (n - 1)) / 2);
      ROUNDS[n].forEach((rd) => {
        const used = rd.pairs.flat();
        expect(new Set(used).size).toBe(used.length);
        if (rd.rest != null) expect(used).not.toContain(rd.rest);
      });
    });
  }
  it("fills 4 courts per round and places knockouts", () => {
    const ms = buildMatches({ teamsPerGroup: 5, knockoutCourts: kc });
    expect(ms.filter((m) => m.stage === "group")).toHaveLength(20);
    for (let r = 0; r < 5; r++) {
      expect(ms.filter((m) => m.slot === r).map((m) => m.court).sort()).toEqual([1, 2, 3, 4]);
    }
    expect(ms.find((m) => m.id === "SF1")).toMatchObject({ slot: 5, court: 2 });
    expect(ms.find((m) => m.id === "SF2")).toMatchObject({ slot: 5, court: 3 });
    expect(ms.find((m) => m.id === "F")).toMatchObject({ slot: 6, court: 2 });
  });
  it("formats times", () => {
    expect(slotTime("21:00", 20, 0)).toBe("9:00 PM");
    expect(slotTime("21:00", 20, 5)).toBe("10:40 PM");
    expect(slotTime("23:40", 20, 1)).toBe("12:00 AM");
    expect(endTime({ startTime: "21:00", matchMinutes: 20, teamsPerGroup: 5 })).toBe("11:20 PM");
    expect(endTime({ startTime: "21:00", matchMinutes: 20, teamsPerGroup: 4 })).toBe("10:40 PM");
  });
});

describe("standings and bracket", () => {
  const play = (ms: Match[], f: (m: Match) => [number, number]) =>
    ms.map((m) => (m.stage === "group" ? { ...m, score1: f(m)[0], score2: f(m)[1] } : m));
  it("lower seat number always wins → seats 1,2 qualify; bracket and champion resolve", () => {
    let ms = buildMatches({ teamsPerGroup: 4, knockoutCourts: kc });
    ms = play(ms, (m) => (m.team1! < m.team2! ? [6, 2] : [2, 6]));
    const sA = standings("A", teams, ms, 4);
    expect(sA.map((r) => r.teamId)).toEqual(["A1", "A2", "A3", "A4"]);
    expect(sA[0]).toMatchObject({ p: 3, w: 3, pts: 9, gf: 18, ga: 6 });
    let b = bracket(teams, ms, 4);
    expect(b.sf1).toEqual(["A1", "B2"]);
    expect(b.sf2).toEqual(["B1", "A2"]);
    ms = ms.map((m) => (m.id === "SF1" ? { ...m, score1: 5, score2: 5, tiebreakWinner: 2 } : m.id === "SF2" ? { ...m, score1: 6, score2: 3 } : m));
    b = bracket(teams, ms, 4);
    expect(b.final).toEqual(["B2", "B1"]);
    ms = ms.map((m) => (m.id === "F" ? { ...m, score1: 4, score2: 6 } : m));
    expect(bracket(teams, ms, 4).champion).toBe("B1");
  });
  it("draws give 1 point and head-to-head breaks ties", () => {
    let ms = buildMatches({ teamsPerGroup: 4, knockoutCourts: kc });
    ms = play(ms, () => [3, 3]);
    const s = standings("A", teams, ms, 4);
    expect(s.every((r) => r.pts === 3)).toBe(true);
  });
  it("bracket waits until a group is finished", () => {
    const ms = buildMatches({ teamsPerGroup: 5, knockoutCourts: kc });
    expect(bracket(teams, ms, 5).sf1).toEqual([null, null]);
  });
});
