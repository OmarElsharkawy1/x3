import { describe, expect, it } from "vitest";
import { buildCupMatches, cupBracket, cupEndTime, cupScoreError, CUP_SEATS, finishTime, teamCount } from "./cup";
import { endTime } from "./schedule";
import { standings } from "./standings";
import type { Match, Team } from "./types";

const teams: Team[] = CUP_SEATS.map((id) => ({ id, group: id[0] as Team["group"], slot: Number(id[1]), name: id, playerIds: [] }));
const score = (ms: Match[], id: string, a: number, b: number) => ms.map((m) => (m.id === id ? { ...m, score1: a, score2: b } : m));

describe("12-team cup schedule", () => {
  const ms = buildCupMatches();
  const by = (id: string) => ms.find((m) => m.id === id)!;

  it("has 12 group matches, 4 quarter-finals, 2 semi-finals and a final", () => {
    expect(ms).toHaveLength(19);
    expect(ms.filter((m) => m.stage === "group")).toHaveLength(12);
    expect(ms.filter((m) => m.stage === "quarter").map((m) => m.id)).toEqual(["QF1", "QF2", "QF3", "QF4"]);
  });

  it("each group plays on its own court: 1v2, then 1v3, then 2v3", () => {
    const a = ms.filter((m) => m.group === "A");
    expect(a.map((m) => [m.slot, m.court, m.team1, m.team2])).toEqual([[0, 1, "A1", "A2"], [1, 1, "A1", "A3"], [2, 1, "A2", "A3"]]);
    expect(ms.filter((m) => m.group === "D").every((m) => m.court === 4)).toBe(true);
  });

  it("quarter-finals on courts 1–4, semis on 2 and 3, the final on 2", () => {
    expect(["QF1", "QF2", "QF3", "QF4"].map((id) => [by(id).slot, by(id).court])).toEqual([[3, 1], [3, 2], [3, 3], [3, 4]]);
    expect([by("QF1").placeholder1, by("QF1").placeholder2]).toEqual(["1st Group A", "2nd Group B"]);
    expect([by("SF1").slot, by("SF1").court, by("SF2").court]).toEqual([4, 2, 3]);
    expect([by("SF1").placeholder1, by("SF2").placeholder2]).toEqual(["Winner QF1", "Winner QF4"]);
    expect([by("F").stage, by("F").slot, by("F").court]).toEqual(["final", 5, 2]);
  });

  it("ends after 6 slots: 21:00 with 35-minute matches ends at 12:30 AM", () => {
    expect(cupEndTime({ startTime: "21:00", matchMinutes: 35 })).toBe("12:30 AM");
  });
});

describe("12-team cup standings and bracket", () => {
  it("a circle of wins is settled by game difference; the third team is out", () => {
    let ms = buildCupMatches();
    ms = score(ms, "A-r0-0", 6, 2); // A1 beats A2
    ms = score(ms, "A-r1-0", 5, 6); // A3 beats A1
    ms = score(ms, "A-r2-0", 6, 4); // A2 beats A3
    expect(standings("A", teams, ms, 3).map((r) => r.teamId)).toEqual(["A1", "A3", "A2"]);
  });

  it("a quarter-final waits for both of its groups", () => {
    let ms = buildCupMatches();
    ["A-r0-0", "A-r1-0", "A-r2-0"].forEach((id) => (ms = score(ms, id, 6, 3)));
    expect(cupBracket(teams, ms).qf[0]).toEqual(["A1", null]);
    ["B-r0-0", "B-r1-0", "B-r2-0"].forEach((id) => (ms = score(ms, id, 6, 3)));
    // A: A1 two wins; A2 beat A3. B the same.
    const b = cupBracket(teams, ms);
    expect(b.qf[0]).toEqual(["A1", "B2"]);
    expect(b.qf[2]).toEqual(["B1", "A2"]);
    expect(b.qf[1]).toEqual([null, null]);
  });

  it("winners go through to the semis, the final and the champion", () => {
    let ms = buildCupMatches();
    ms.filter((m) => m.stage === "group").forEach((m) => (ms = score(ms, m.id, 6, 1)));
    ms = score(ms, "QF1", 6, 4); // A1
    ms = score(ms, "QF2", 2, 6); // D2
    ms = score(ms, "QF3", 6, 5); // B1
    ms = score(ms, "QF4", 6, 0); // D1
    let b = cupBracket(teams, ms);
    expect([b.sf1, b.sf2]).toEqual([["A1", "D2"], ["B1", "D1"]]);
    ms = score(ms, "SF1", 6, 3);
    ms = score(ms, "SF2", 4, 6);
    ms = score(ms, "F", 5, 6);
    b = cupBracket(teams, ms);
    expect(b.final).toEqual(["A1", "D1"]);
    expect(b.champion).toBe("D1");
  });
});

describe("cupScoreError", () => {
  it("one team has exactly 6 and the other 0 to 5", () => {
    for (const [a, b] of [[6, 0], [6, 5], [5, 6], [0, 6]]) expect(cupScoreError(a, b)).toBeNull();
    for (const [a, b] of [[6, 6], [4, 3], [7, 5], [6, 7], [0, 0]]) expect(cupScoreError(a, b)).toBe("One team needs 6 games (6–0 to 6–5).");
  });
  it("a half-entered score is fine", () => {
    expect(cupScoreError(4, null)).toBeNull();
    expect(cupScoreError(null, null)).toBeNull();
  });
});

describe("teamCount", () => {
  it("counts 12 teams for a cup and 2 groups' worth otherwise", () => {
    expect(teamCount({ format: "cup12", teamsPerGroup: 3 })).toBe(12);
    expect(teamCount({ teamsPerGroup: 4 })).toBe(8);
    expect(teamCount({ teamsPerGroup: 5 })).toBe(10);
  });
});

describe("finishTime", () => {
  it("uses the cup's 6 slots for a cup and the night's own schedule otherwise", () => {
    expect(finishTime({ format: "cup12", startTime: "21:00", matchMinutes: 35, teamsPerGroup: 3 })).toBe("12:30 AM");
    expect(finishTime({ startTime: "21:00", matchMinutes: 20, teamsPerGroup: 4 })).toBe(endTime({ startTime: "21:00", matchMinutes: 20, teamsPerGroup: 4 }));
  });
});
