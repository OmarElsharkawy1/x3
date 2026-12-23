import { describe, expect, it } from "vitest";
import { buildCupMatches } from "./cup";
import { currentSlot, liveSlot, minutesInto, myNight, resolveMatches } from "./night";
import { buildMatches } from "./schedule";
import type { Match, Team, Tournament } from "./types";

const T: Tournament = { id: "t", clubId: "c", name: "N", date: "2026-12-24", startTime: "21:00", matchMinutes: 20, courts: 4,
  teamsPerGroup: 4, knockoutCourts: { sf1: 2, sf2: 3, final: 2 }, status: "active", createdBy: "x" };
const teams = (n: number, groups = ["A", "B"]): Team[] => groups.flatMap((g) => Array.from({ length: n }, (_, i) =>
  ({ id: `${g}${i + 1}`, group: g as Team["group"], slot: i + 1, name: "", playerIds: [`${g}${i + 1}x`, `${g}${i + 1}y`] })));
const night = (scores: Record<string, [number, number]>, base = buildMatches(T)): Match[] =>
  base.map((m) => (scores[m.id] ? { ...m, score1: scores[m.id][0], score2: scores[m.id][1] } : m));
const round = (r: number): Record<string, [number, number]> => Object.fromEntries(["A", "B"].flatMap((g) => [0, 1].map((k) => [`${g}-r${r}-${k}`, [5, 2]])));
/** Cairo is UTC+2 in winter. */
const cairo = (s: string) => new Date(`${s}:00+02:00`);

describe("which round is on", () => {
  it("is the first round before any score", () => expect(currentSlot(night({}))).toBe(0));
  it("moves on when a round is complete", () => expect(currentSlot(night(round(0)))).toBe(1));
  it("stays while a round is half entered", () => expect(currentSlot(night({ ...round(0), "A-r1-0": [4, 3] }))).toBe(1));
  it("isn't held back by a score somebody forgot", () => {
    const { "A-r0-0": _, ...missing } = round(0);
    expect(currentSlot(night({ ...missing, ...round(1) }))).toBe(2);
  });
  it("is none when the final is played", () => {
    expect(currentSlot(night({ ...round(0), ...round(1), ...round(2), SF1: [5, 1], SF2: [5, 1], F: [5, 1] }))).toBeNull();
  });
});

describe("the clock, in Cairo", () => {
  it("counts from the night's own date, past midnight too", () => {
    expect(minutesInto(T, cairo("2026-12-24T21:10"))).toBe(10);
    expect(minutesInto(T, cairo("2026-12-25T00:30"))).toBe(210);
    expect(minutesInto(T, cairo("2026-12-24T18:00"))).toBe(-180);
  });
  it("a round is on now only while the night is on", () => {
    expect(liveSlot(T, night({}), cairo("2026-12-24T20:30"))).toBeNull(); // not started
    expect(liveSlot(T, night({}), cairo("2026-12-24T21:05"))).toBe(0);
    expect(liveSlot(T, night(round(0)), cairo("2026-12-24T20:55"))).toBe(1); // scores are in: they started early
    expect(liveSlot(T, night(round(0)), cairo("2026-12-25T01:00"))).toBe(1); // running late
    expect(liveSlot(T, night({}), cairo("2026-12-27T21:05"))).toBeNull(); // never played
  });
});

describe("knockout teams", () => {
  it("are filled in from the tables, for both formats", () => {
    const m = resolveMatches(T, teams(4), night({ ...round(0), ...round(1), ...round(2) }));
    const sf1 = m.find((x) => x.id === "SF1")!;
    expect([sf1.team1, sf1.team2]).toEqual(["A1", "B2"]);
    expect(m.find((x) => x.id === "F")!.team1).toBeNull();
    const cup = { ...T, format: "cup12" as const, teamsPerGroup: 3 as const };
    const all = Object.fromEntries(["A", "B", "C", "D"].flatMap((g) => [0, 1, 2].map((r) => [`${g}-r${r}-0`, [6, 2] as [number, number]])));
    const c = resolveMatches(cup, teams(3, ["A", "B", "C", "D"]), night(all, buildCupMatches()));
    expect([c.find((x) => x.id === "QF1")!.team1, c.find((x) => x.id === "QF1")!.team2]).toEqual(["A1", "B2"]);
  });
});

describe("a player's night", () => {
  it("lists their matches in order, with who they play, the result and what's next", () => {
    const me = myNight(T, teams(4), night({ ...round(0), "A-r1-0": [3, 3] }), "A1y")!;
    expect(me.team).toBe("A1");
    expect(me.partner).toBe("A1x");
    expect(me.rows.map((r) => [r.slot, r.court, r.opponent, r.result])).toEqual([
      [0, 1, "A2", "won"], [1, 1, "A3", "drew"], [2, 1, "A4", null],
    ]);
    expect(me.next?.opponent).toBe("A4");
    expect(me.rows[0].score).toEqual([5, 2]);
  });
  it("says when they rest, on a 10-team night", () => {
    const ten = { ...T, teamsPerGroup: 5 as const };
    const me = myNight(ten, teams(5), buildMatches(ten), "A1x")!;
    expect(me.rows).toHaveLength(4);
    expect(me.restSlot).toBe(0);
  });
  it("follows them into the knockouts, with the tiebreak", () => {
    const ms = night({ ...round(0), ...round(1), ...round(2), SF1: [4, 4] }).map((m) => (m.id === "SF1" ? { ...m, tiebreakWinner: 2 as const } : m));
    const me = myNight(T, teams(4), ms, "A1x")!;
    expect(me.rows.at(-1)).toMatchObject({ id: "SF1", opponent: "B2", result: "lost" });
    expect(me.next).toBeNull();
  });
  it("is nothing for someone who isn't playing, or whose seat this size doesn't use", () => {
    expect(myNight(T, teams(4), night({}), "nobody")).toBeNull();
    expect(myNight(T, teams(5), night({}), "A5x")).toBeNull();
  });
});
