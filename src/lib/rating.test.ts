import { describe, expect, it } from "vitest";
import { eventId, expected, finalizeCheck, kFor, nightKey, ratedGames, replay, type Night, type StoredEvent } from "./rating";
import type { Match, Team, Tournament } from "./types";

const night = (id: string, date: string, startTime = "21:00", finalized = true): Tournament => ({
  id, clubId: "c", name: id, date, startTime, matchMinutes: 20, courts: 4, teamsPerGroup: 4,
  knockoutCourts: { sf1: 2, sf2: 3, final: 2 }, status: "active", createdBy: "u",
  ...(finalized ? { finalizedAt: { seconds: 1 } } : {}),
});
const team = (id: string, playerIds: string[]): Team => ({ id, group: id[0] as "A", slot: Number(id[1]), name: "", playerIds });
const match = (id: string, team1: string, team2: string, s1: number | null, s2: number | null, slot: number, court = 1, extra: Partial<Match> = {}): Match => ({
  id, stage: "group", group: "A", round: slot, slot, court, team1, team2, score1: s1, score2: s2, tiebreakWinner: null, ...extra,
});
const teams = [team("A1", ["p1", "p2"]), team("A2", ["p3", "p4"]), team("A3", ["p5", "p6"])];
const fresh = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, { rating: 1000, ratedMatches: 0 }]));
const ALL = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"];

describe("rating math", () => {
  it("expects an even share between equal teams and more for the stronger one", () => {
    expect(expected(1000, 1000)).toBe(0.5);
    expect(expected(1100, 1000)).toBeCloseTo(0.6401, 4);
  });
  it("moves new players faster for their first 10 rated matches", () => {
    expect(kFor(0)).toBe(48);
    expect(kFor(9)).toBe(48);
    expect(kFor(10)).toBe(32);
  });
  it("rates games, counting a knockout tiebreak as one extra game", () => {
    expect(ratedGames(match("m", "A1", "A2", 4, 3, 0))).toEqual({ g1: 4, g2: 3, tiebreak: null });
    expect(ratedGames(match("m", "A1", "A2", 3, 3, 0))).toEqual({ g1: 3, g2: 3, tiebreak: null });
    const ko = { stage: "semi" as const, group: null };
    expect(ratedGames(match("SF1", "A1", "B2", 3, 3, 4, 2, { ...ko, tiebreakWinner: 2 }))).toEqual({ g1: 3, g2: 4, tiebreak: 2 });
    expect(ratedGames(match("SF1", "A1", "B2", 3, 3, 4, 2, ko))).toBeNull();
    expect(ratedGames(match("m", "A1", "A2", 0, 0, 0))).toBeNull();
    expect(ratedGames(match("m", "A1", "A2", 4, null, 0))).toBeNull();
  });
  it("sorts nights by date, start time, then id", () => {
    expect(nightKey(night("t1", "2026-12-10"))).toBe("2026-12-10T21:00~t1");
    expect(eventId("t1", "A-r0-0")).toBe("t1_A-r0-0");
  });
});

describe("finalizeCheck", () => {
  it("sorts matches into counted, unscored and incomplete", () => {
    const ts = [...teams, team("B1", ["q1"]), team("B2", ["q2", "q3"])];
    const ms = [
      match("A-r0-0", "A1", "A2", 4, 2, 0),
      match("A-r1-0", "A1", "A3", null, null, 1),
      match("B-r0-0", "B1", "B2", 4, 1, 0, 3),
      match("SF1", "A1", "B2", 3, 3, 4, 2, { stage: "semi", group: null }),
    ];
    const r = finalizeCheck(ts, ms);
    expect(r.counted.map((m) => m.id)).toEqual(["A-r0-0"]);
    expect(r.unscored.map((m) => m.id)).toEqual(["A-r1-0", "SF1"]);
    expect(r.incomplete.map((m) => m.id)).toEqual(["B-r0-0"]);
  });
});

describe("replay", () => {
  const t1: Night = {
    t: night("t1", "2026-12-10"),
    teams,
    // Listed out of order on purpose: play is by slot, then court.
    matches: [match("A-r1-0", "A1", "A3", 3, 3, 1), match("A-r0-0", "A1", "A2", 4, 2, 0)],
  };

  it("matches the hand-worked example", () => {
    const out = replay({ from: "2026-12-10", nights: [t1], existing: [], players: fresh(ALL) });
    const e = (pid: string, mid: string) => out.events.find((x) => x.playerId === pid && x.matchId === mid)!;
    expect(e("p1", "A-r0-0")).toMatchObject({ before: 1000, delta: 8, after: 1008, k: 48, expected: 0.5, nBefore: 0, gamesFor: 4, gamesAgainst: 2, teammateId: "p2", opponentIds: ["p3", "p4"] });
    expect(e("p1", "A-r0-0").share).toBeCloseTo(0.6667, 4);
    expect(e("p3", "A-r0-0")).toMatchObject({ after: 992, delta: -8 });
    expect(e("p1", "A-r1-0")).toMatchObject({ before: 1008, delta: -0.6, after: 1007.4, nBefore: 1 });
    expect(e("p5", "A-r1-0")).toMatchObject({ before: 1000, delta: 0.6, after: 1000.6 });
    expect(out.players.p1).toEqual({ rating: 1007.4, ratedMatches: 2 });
    expect(out.players.p3).toEqual({ rating: 992, ratedMatches: 1 });
    expect(out.players.p7).toBeUndefined();
    expect(out.events.map((x) => eventId(x.tid, x.matchId))).toContain("t1_A-r0-0");
    expect(out.obsolete).toEqual([]);
  });

  it("orders nights by date, then start time, then id, and skips unfinalized and earlier nights", () => {
    const solo = (id: string, date: string, start: string, finalized = true): Night => ({
      t: night(id, date, start, finalized), teams, matches: [match("A-r0-0", "A1", "A2", 4, 2, 0)],
    });
    const out = replay({
      from: "2026-12-10",
      nights: [solo("late", "2026-12-10", "22:00"), solo("early", "2026-12-10", "20:00"), solo("open", "2026-12-10", "19:00", false), solo("old", "2026-12-09", "21:00")],
      existing: [],
      players: fresh(ALL),
    });
    expect(out.events.filter((x) => x.playerId === "p1").map((x) => x.tid)).toEqual(["early", "late"]);
  });

  it("restores each player from their first stored event on or after the start date", () => {
    const old: StoredEvent = {
      playerId: "p1", tid: "t1", matchId: "A-r0-0", date: "2026-12-10", key: "2026-12-10T21:00~t1~00~1",
      before: 1010, after: 1020, delta: 10, nBefore: 3, gamesFor: 4, gamesAgainst: 2, share: 0.6667, expected: 0.5, k: 48,
      teammateId: "p2", opponentIds: ["p3", "p4"],
    };
    const later = { ...old, matchId: "A-r1-0", key: "2026-12-10T21:00~t1~01~1", before: 1020, after: 1019, nBefore: 4 };
    const players = { ...fresh(ALL), p1: { rating: 1019, ratedMatches: 5 }, p7: { rating: 1050, ratedMatches: 12 } };
    const out = replay({ from: "2026-12-10", nights: [t1], existing: [later, old], players });
    expect(out.events.find((x) => x.playerId === "p1" && x.matchId === "A-r0-0")).toMatchObject({ before: 1010, nBefore: 3 });
    expect(out.players.p1.ratedMatches).toBe(5);
    expect(out.players.p7).toBeUndefined();
  });

  it("lists stored events the replay no longer makes, and restores their players", () => {
    const gone: StoredEvent = {
      playerId: "p7", tid: "t1", matchId: "A-r2-0", date: "2026-12-10", key: "2026-12-10T21:00~t1~02~1",
      before: 1040, after: 1050, delta: 10, nBefore: 9, gamesFor: 4, gamesAgainst: 0, share: 1, expected: 0.5, k: 48,
      teammateId: "p8", opponentIds: ["p1", "p2"],
    };
    const players = { ...fresh(ALL), p7: { rating: 1050, ratedMatches: 10 } };
    const out = replay({ from: "2026-12-10", nights: [t1], existing: [gone], players });
    expect(out.obsolete).toEqual([{ playerId: "p7", id: "t1_A-r2-0" }]);
    expect(out.players.p7).toEqual({ rating: 1040, ratedMatches: 9 });
  });

  it("skips a scored match whose team no longer has two players", () => {
    const n: Night = { ...t1, teams: [team("A1", ["p1"]), teams[1], teams[2]] };
    const out = replay({ from: "2026-12-10", nights: [n], existing: [], players: fresh(ALL) });
    expect(out.events).toEqual([]);
  });
});
