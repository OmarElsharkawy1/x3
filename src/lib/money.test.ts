import { describe, expect, it } from "vitest";
import {
  FUND, FUND_NAME, defaultFee, listPayers, paidKeys, payers, shares, splitError, splitFor, summarize, totals, weekdayOf,
  type MoneyNight, type Split,
} from "./money";
import type { Entry, Team } from "./types";

const HAGAR = { to: "hagar", name: "Hagar Mohammed" };
const OMAR = { to: "omar", name: "Omar Elsharkawy" };
const ANAS = { to: "anas", name: "Anas" };
const fund = (pct = 100) => ({ to: FUND, name: FUND_NAME, pct });
const saturday: Split = [{ ...HAGAR, pct: 90 }, { ...OMAR, pct: 10 }];
const amounts = (rows: { amount: number }[]) => rows.map((r) => r.amount);

describe("weekdayOf", () => {
  it("gives Sunday 0 to Saturday 6 from the tournament date", () => {
    expect(weekdayOf("2026-12-12")).toBe(6);
    expect(weekdayOf("2026-12-10")).toBe(4);
  });
});

describe("splitFor", () => {
  it("uses the rule for the night's weekday", () => {
    expect(splitFor({ rules: { "6": saturday } }, "2026-12-12")).toEqual(saturday);
  });
  it("sends every other night to the fund", () => {
    expect(splitFor({ rules: { "6": saturday } }, "2026-12-10")).toEqual([fund()]);
    expect(splitFor(null, "2026-12-12")).toEqual([fund()]);
  });
});

describe("splitError", () => {
  it("needs at least one row", () => {
    expect(splitError([])).toBe("Add at least one person or the fund.");
  });
  it("needs whole percentages from 1 to 100", () => {
    expect(splitError([{ ...HAGAR, pct: 0 }, { ...OMAR, pct: 100 }])).toBe("Percentages must be whole numbers from 1 to 100.");
    expect(splitError([{ ...HAGAR, pct: 50.5 }, { ...OMAR, pct: 49.5 }])).toBe("Percentages must be whole numbers from 1 to 100.");
  });
  it("lists each person once", () => {
    expect(splitError([{ ...HAGAR, pct: 50 }, { ...HAGAR, pct: 50 }])).toBe("Each person can appear only once.");
  });
  it("must add up to 100%", () => {
    expect(splitError([{ ...HAGAR, pct: 90 }, { ...OMAR, pct: 5 }])).toBe("Percentages add up to 95%, not 100%.");
  });
  it("accepts a valid split", () => {
    expect(splitError(saturday)).toBeNull();
  });
});

describe("shares", () => {
  it("splits a profit by percentage", () => {
    expect(amounts(shares(1750, saturday))).toEqual([1575, 175]);
  });
  it("gives leftover pounds to the first row", () => {
    expect(amounts(shares(2350, [fund(50), { ...HAGAR, pct: 25 }, { ...ANAS, pct: 25 }]))).toEqual([1176, 587, 587]);
  });
  it("takes a loss from the fund", () => {
    expect(amounts(shares(-300, [fund()]))).toEqual([-300]);
  });
  it("never takes a loss from people", () => {
    expect(amounts(shares(-300, saturday))).toEqual([0, 0]);
    expect(amounts(shares(-301, [fund(50), { ...HAGAR, pct: 50 }]))).toEqual([-150, 0]);
  });
  it("shares nothing when there's no profit", () => {
    expect(amounts(shares(0, [fund()]))).toEqual([0]);
  });
});

describe("totals", () => {
  it("collects the fee from each paid player and takes off the expenses", () => {
    const paid = Array.from({ length: 18 }, (_, i) => `p${i}`);
    expect(totals({ fee: 300, paid, courts: 3200, snacks: 450, other: 0 })).toEqual({ collected: 5400, expenses: 3650, profit: 1750, feesMinusCourts: 2200 });
  });
});

describe("payers", () => {
  const seat = (id: string, playerIds: string[], name = ""): Team => ({ id, group: id[0] as "A" | "B", slot: Number(id[1]), name, playerIds });
  const teams = [
    seat("A1", ["p1", "p2"]), seat("A2", []), seat("A3", []), seat("A4", []), seat("A5", ["p9"]),
    seat("B1", []), seat("B2", [], "Ali & Tarek"), seat("B3", []), seat("B4", []), seat("B5", ["p8"]),
  ];
  const names = new Map([["p1", "Omar Elsharkawy"], ["p2", "Ali Hassan"], ["p9", "Seat Five"]]);

  it("lists the active seats' players in seat order, two per typed team", () => {
    expect(payers(teams, 4, names, [])).toEqual([
      { key: "p1", name: "Omar Elsharkawy", onTeam: true },
      { key: "p2", name: "Ali Hassan", onTeam: true },
      { key: "B2#1", name: "Ali & Tarek · player 1", onTeam: true },
      { key: "B2#2", name: "Ali & Tarek · player 2", onTeam: true },
    ]);
  });

  it("keeps someone who paid and then left the teams, so their money still counts", () => {
    const list = payers(teams, 4, names, ["p1", "gone"]);
    expect(list.at(-1)).toEqual({ key: "gone", name: "Removed player", onTeam: false });
    expect(totals({ fee: 300, paid: ["p1", "gone"], courts: 0, snacks: 0, other: 0 }).collected).toBe(600);
  });
});

describe("summarize", () => {
  const night = (id: string, date: string, profit: number, split: Split): MoneyNight => ({
    id, tournamentName: id, date, fee: profit > 0 ? profit : 0, paid: profit > 0 ? ["x"] : [],
    courts: profit < 0 ? -profit : 0, snacks: 0, other: 0, split,
  });
  it("adds up the nights, the fund and each person", () => {
    const s = summarize([night("sat", "2026-12-12", 1750, saturday), night("thu", "2026-12-10", -300, [fund()])]);
    expect(s).toMatchObject({ collected: 1750, expenses: 300, profit: 1450, fund: -300 });
    expect(s.people).toEqual([{ to: "hagar", name: "Hagar Mohammed", total: 1575 }, { to: "omar", name: "Omar Elsharkawy", total: 175 }]);
  });
});

describe("defaultFee", () => {
  const n = (date: string, fee: number) => ({ id: date, tournamentName: "", date, fee, paid: [], courts: 0, snacks: 0, other: 0, split: [fund()] });
  const nights = [n("2026-12-05", 300), n("2026-12-10", 250)];
  it("copies the fee of the last night on the same weekday", () => {
    expect(defaultFee(nights, "2026-12-12")).toBe(300);
    expect(defaultFee(nights, "2026-12-17")).toBe(250);
  });
  it("has no default for a new weekday", () => {
    expect(defaultFee(nights, "2026-12-13")).toBeNull();
  });
});

describe("payers in a 12-team cup", () => {
  it("lists 24 players in A1, A2, A3, B1 … D3 order", () => {
    const seats = ["D3", "B1", "A2", "C1", "A1", "D1", "B3", "C3", "A3", "B2", "C2", "D2"];
    const teams: Team[] = seats.map((id) => ({ id, group: id[0] as Team["group"], slot: Number(id[1]), name: "", playerIds: [`${id}a`, `${id}b`] }));
    const list = payers(teams, 3, new Map(), []);
    expect(list).toHaveLength(24);
    expect(list.filter((_, i) => i % 2 === 0).map((p) => p.key.slice(0, 2))).toEqual(
      ["A1", "A2", "A3", "B1", "B2", "B3", "C1", "C2", "C3", "D1", "D2", "D3"]);
  });
});

describe("money from the night's list", () => {
  const E = (id: string, paid: boolean): Entry => ({ id, paid, clubId: "c", tid: "t", addedBy: "u" });
  const names = new Map([["p1", "Omar Elsharkawy"], ["p2", "Ali Hassan"], ["p3", "Karim Saleh"]]);

  it("lists one payer per list record, by name, with Unknown player for a deleted player", () => {
    expect(listPayers([E("p1", true), E("gone", false), E("p2", false)], names)).toEqual([
      { key: "p2", name: "Ali Hassan", onTeam: true },
      { key: "p1", name: "Omar Elsharkawy", onTeam: true },
      { key: "gone", name: "Unknown player", onTeam: true },
    ]);
  });
  it("counts Paid from the list when the night has one, even if the money record has ticks", () => {
    expect(paidKeys({ paid: ["p3", "A1#1"] }, [E("p1", true), E("p2", false), E("p3", false)])).toEqual(["p1"]);
  });
  it("keeps the money record's ticks on a night with no list", () => {
    expect(paidKeys({ paid: ["A1#1", "A1#2"] }, [])).toEqual(["A1#1", "A1#2"]);
  });
  it("collects the fee for each paid player on the list", () => {
    const night: MoneyNight = { id: "t", tournamentName: "Thursday", date: "2026-12-17", fee: 300, paid: ["p3"],
      courts: 0, snacks: 0, other: 0, split: [fund()] };
    const entries = [E("p1", true), E("p2", true), E("p3", false)];
    expect(summarize([{ ...night, paid: paidKeys(night, entries) }]).collected).toBe(600);
  });
});

describe("a cut from fees minus courts", () => {
  const OMAR_CUT = { ...OMAR, pct: 10, fromFeesMinusCourts: true };
  const sat2: Split = [{ ...HAGAR, pct: 90 }, OMAR_CUT];
  it("pays the cut from fees minus courts and the rest to the others", () => {
    expect(amounts(shares(1560, sat2, 1800))).toEqual([1380, 180]); // 12 Dec
  });
  it("still pays the full cut when snacks eat the profit", () => {
    expect(amounts(shares(100, sat2, 1800))).toEqual([-80, 180]);
  });
  it("pays no cut when the fees don't cover the courts", () => {
    expect(amounts(shares(-500, sat2, -500))).toEqual([-500, 0]);
  });
  it("rounds the cut down and gives the leftover to the first unticked row", () => {
    const s: Split = [{ ...HAGAR, pct: 60 }, { ...ANAS, pct: 30 }, OMAR_CUT];
    expect(amounts(shares(1001, s, 1505))).toEqual([568, 283, 150]);
    expect(amounts(shares(-100, s, 1000))).toEqual([-134, -66, 100]);
  });
  it("leaves splits without a tick as they were", () => {
    expect(amounts(shares(1560, saturday, 1800))).toEqual([1404, 156]);
    expect(amounts(shares(-300, saturday, 0))).toEqual([0, 0]);
  });
  it("ignores a tick on the fund, and a split where every row is ticked", () => {
    expect(amounts(shares(1000, [{ ...fund(90), fromFeesMinusCourts: true }, { ...OMAR, pct: 10 }], 2000))).toEqual([900, 100]);
    expect(amounts(shares(1000, [{ ...HAGAR, pct: 90, fromFeesMinusCourts: true }, OMAR_CUT], 2000))).toEqual([900, 100]);
  });
  it("refuses a split with nobody left to cover snacks and other", () => {
    expect(splitError([{ ...HAGAR, pct: 90, fromFeesMinusCourts: true }, OMAR_CUT]))
      .toBe('Someone has to cover snacks and other: untick "From fees minus courts" on at least one row.');
    expect(splitError(sat2)).toBeNull();
    expect(splitError([{ ...fund(90) }, OMAR_CUT])).toBeNull();
  });
  it("works out fees minus courts in totals, and summarize uses it", () => {
    const n: MoneyNight = { id: "d12", tournamentName: "X3 Padel", date: "2026-12-12", fee: 200,
      paid: Array.from({ length: 19 }, (_, i) => `p${i}`), courts: 2000, snacks: 0, other: 240, split: sat2 };
    expect(totals(n)).toEqual({ collected: 3800, expenses: 2240, profit: 1560, feesMinusCourts: 1800 });
    expect(summarize([n]).people).toEqual([{ to: "hagar", name: "Hagar Mohammed", total: 1380 }, { to: "omar", name: "Omar Elsharkawy", total: 180 }]);
  });
});
