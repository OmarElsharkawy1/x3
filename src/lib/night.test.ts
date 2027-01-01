import { describe, expect, it } from "vitest";
import { buildCupMatches } from "./cup";
import { currentSlot, isOn, isOver, liveSlot, minutesInto, myNight, resolveMatches, whenNext } from "./night";
import { buildMatches, yearToShow } from "./schedule";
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
  it("doesn't move for one score typed in the wrong round, or one match played early", () => {
    expect(currentSlot(night({ ...round(0), "A-r2-0": [4, 3] }))).toBe(1);
    const ten = buildMatches({ ...T, teamsPerGroup: 5 });
    const r0 = Object.fromEntries(ten.filter((m) => m.slot === 0).map((m) => [m.id, [5, 2] as [number, number]]));
    const r3 = ten.filter((m) => m.slot === 3).slice(0, 2).map((m) => [m.id, [5, 2]]);
    expect(currentSlot(night({ ...r0, ...Object.fromEntries(r3) }, ten))).toBe(1); // two early courts don't either
  });
  it("moves past a forgotten score once the next round has two in", () => {
    const { "A-r0-0": _, ...missing } = round(0);
    expect(currentSlot(night({ ...missing, "A-r1-0": [4, 3] }))).toBe(0);
    expect(currentSlot(night({ ...missing, "A-r1-0": [4, 3], "B-r1-0": [4, 3] }))).toBe(1);
  });
  it("moves past a round nobody entered once a later one is nearly full", () => {
    const { "A-r1-0": _, ...most } = round(1);
    expect(currentSlot(night(most))).toBe(1);
  });
  it("stays on a semi-final that's level until someone picks the tiebreak", () => {
    const level = night({ ...round(0), ...round(1), ...round(2), SF1: [5, 5], SF2: [5, 1] });
    expect(currentSlot(level)).toBe(3);
    expect(currentSlot(level.map((m) => (m.id === "SF1" ? { ...m, tiebreakWinner: 1 as const } : m)))).toBe(4);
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
  it("sends them to their own next match, whatever was scored early elsewhere", () => {
    // Round 1 is done and one round-3 match was played early: the next match is still round 2.
    const early = night({ ...round(0), "B-r2-0": [4, 3] });
    expect(myNight(T, teams(4), early, "A1x")!.next).toMatchObject({ slot: 1, court: 1 });
    // Their own round-3 match was the early one.
    expect(myNight(T, teams(4), night({ ...round(0), "A-r2-0": [4, 3] }), "A1x")!.next).toMatchObject({ slot: 1 });
  });
  it("knows when they're out: the groups are done, or they lost their knockout", () => {
    const groups = { ...round(0), ...round(1), ...round(2) };
    expect(myNight(T, teams(4), night(round(0)), "A4x")!.out).toBe(false);
    expect(myNight(T, teams(4), night(groups), "A1x")!.out).toBe(false);
    expect(myNight(T, teams(4), night(groups), "A4x")!.out).toBe(true);
    expect(myNight(T, teams(4), night({ ...groups, SF1: [5, 1] }), "B2x")!.out).toBe(true);
    expect(myNight(T, teams(4), night({ ...groups, SF1: [5, 1] }), "A1x")!.out).toBe(false); // waiting for the final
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

describe("whether tonight's night is on, from the clock alone (Home doesn't read scores)", () => {
  const at = (s: string) => isOn(T, cairo(s)); // 21:00, five 20-minute slots: planned to end 22:40
  it("is on from the start time to a while after the planned end", () => {
    expect(at("2026-12-24T20:59")).toBe(false);
    expect(at("2026-12-24T21:00")).toBe(true);
    expect(at("2026-12-24T23:00")).toBe(true);
    expect(at("2026-12-24T23:20")).toBe(false);
  });
  it("counts the cup's longer night past midnight", () => {
    const cup: Tournament = { ...T, format: "cup12", teamsPerGroup: 3, matchMinutes: 35 }; // six slots: ends 00:30
    expect(isOn(cup, cairo("2026-12-25T00:20"))).toBe(true);
    expect(isOn(cup, cairo("2026-12-25T01:30"))).toBe(false);
  });
});

describe("whether the night is over", () => {
  const over = (s: string, t: Tournament = T) => isOver(t, cairo(s)); // planned to end 22:40
  it("isn't before it, while it's played, or while it runs late past midnight", () => {
    expect(over("2026-12-20T12:00")).toBe(false);
    expect(over("2026-12-24T22:00")).toBe(false);
    expect(over("2026-12-25T01:30")).toBe(false);
  });
  it("is once it's finalized, whatever the time", () => {
    expect(over("2026-12-24T22:45", { ...T, finalizedAt: 1 as any })).toBe(true);
  });
  it("is 3 hours after its planned end when nobody finalized it", () => {
    expect(over("2026-12-25T01:41")).toBe(true);
    expect(over("2026-12-24T21:30", { ...T, startTime: "16:00" })).toBe(true); // an afternoon one doesn't wait for the night
  });
  it("is at 5 AM at the latest", () => {
    const long: Tournament = { ...T, format: "cup12", teamsPerGroup: 3, matchMinutes: 60 }; // planned to end at 3 AM
    expect(over("2026-12-25T04:59", long)).toBe(false);
    expect(over("2026-12-25T05:01", long)).toBe(true);
  });
});

describe("when a player's next match is", () => {
  const when = (scores: Record<string, [number, number]>, slot: number, clock: string, base = buildMatches(T), t = T) => whenNext(t, night(scores, base), slot, cairo(clock));
  it("is on now when its round is", () => expect(when(round(0), 1, "2026-12-24T21:25")).toEqual({ now: true, after: null, late: false }));
  it("comes after the round before it, with its time while that's still to come", () => {
    expect(when(round(0), 2, "2026-12-24T21:25")).toEqual({ now: false, after: "Round 2", late: false });
  });
  it("has no time once that has passed and the round before isn't finished", () => {
    expect(when(round(0), 2, "2026-12-24T21:45")).toEqual({ now: false, after: "Round 2", late: true });
  });
  it("is just its time before the night starts", () => expect(when({}, 0, "2026-12-24T18:30")).toEqual({ now: false, after: null, late: false }));
  it("names the knockouts", () => {
    const all = { ...round(0), ...round(1), ...round(2) };
    expect(when(all, 4, "2026-12-24T22:05").after).toBe("the semi-finals");
    expect(when({ ...round(0), ...round(1) }, 3, "2026-12-24T21:45").after).toBe("Round 3");
    const cup = { ...T, format: "cup12" as const, teamsPerGroup: 3 as const };
    expect(whenNext(cup, buildCupMatches(), 4, cairo("2026-12-24T21:05")).after).toBe("the quarter-finals");
  });
});

describe("the year beside a night's date", () => {
  it("isn't shown for last week's night in a new year, or anything this year", () => {
    expect(yearToShow("2026-12-26", "2027-01-01")).toBeNull();
    expect(yearToShow("2027-01-02", "2026-12-30")).toBeNull();
    expect(yearToShow("2027-01-09", "2027-12-20")).toBeNull();
  });
  it("is once the same day and month comes round again", () => {
    expect(yearToShow("2026-01-10", "2027-01-01")).toBe("2026");
  });
});
