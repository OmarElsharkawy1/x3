import { describe, expect, it } from "vitest";
import { isTypedNight, neededPlayers, nightRows, seatOf, teamsFull } from "./nightPlayers";
import type { Entry, Team } from "./types";

const T = (id: string, playerIds: string[] = [], name = ""): Team =>
  ({ id, group: id[0] as Team["group"], slot: Number(id.slice(1)), name, playerIds });
const E = (id: string, paid = false): Entry => ({ id, paid, clubId: "c", tid: "t", addedBy: "u" });

describe("neededPlayers", () => {
  it("is two players a team: 16, 20, and 24 for the cup", () => {
    expect(neededPlayers({ teamsPerGroup: 4 })).toBe(16);
    expect(neededPlayers({ teamsPerGroup: 5 })).toBe(20);
    expect(neededPlayers({ teamsPerGroup: 3, format: "cup12" })).toBe(24);
  });
});

describe("seatOf", () => {
  const teams = [T("A1", ["p1", "p2"]), T("A5", ["p3"]), T("B1", ["p4"])];
  it("finds the seat a player is on", () => {
    expect(seatOf(teams, 5, "p2")).toBe("A1");
    expect(seatOf(teams, 5, "p3")).toBe("A5");
  });
  it("ignores seat 5 on an 8-team night", () => {
    expect(seatOf(teams, 4, "p3")).toBeNull();
  });
  it("is null for a player on no team", () => {
    expect(seatOf(teams, 5, "p9")).toBeNull();
  });
});

describe("isTypedNight", () => {
  it("is true for typed team names with no players and no list", () => {
    expect(isTypedNight([T("A1", [], "Omar & Ali"), T("A2")], 4, [])).toBe(true);
  });
  it("is false once the night has a list record", () => {
    expect(isTypedNight([T("A1", [], "Omar & Ali")], 4, [E("p1")])).toBe(false);
  });
  it("is false for an empty new night", () => {
    expect(isTypedNight([T("A1"), T("B1")], 4, [])).toBe(false);
  });
  it("is false when the night has players on its teams", () => {
    expect(isTypedNight([T("A1", [], "Omar & Ali"), T("A2", ["p1"])], 4, [])).toBe(false);
  });
  it("ignores a typed name left on seat 5 of an 8-team night", () => {
    expect(isTypedNight([T("A5", [], "Old team"), T("A1")], 4, [])).toBe(false);
  });
});

describe("teamsFull", () => {
  const four = (g: string) => [1, 2, 3, 4].map((s) => T(`${g}${s}`, [`${g}${s}a`, `${g}${s}b`]));
  const eight = [...four("A"), ...four("B")];
  const but = (id: string, playerIds: string[], name = "") => eight.map((x) => (x.id === id ? T(id, playerIds, name) : x));
  it("is true once every team has its two players", () => {
    expect(teamsFull(eight, 4)).toBe(true);
  });
  it("is false while a team is empty or has one player", () => {
    expect(teamsFull(but("B4", []), 4)).toBe(false);
    expect(teamsFull(but("B4", ["p1"]), 4)).toBe(false);
    expect(teamsFull(but("B4", ["p1"], "Old name"), 4)).toBe(false);
  });
  it("counts only the seats the night uses", () => {
    expect(teamsFull([...eight, T("A5"), T("B5")], 4)).toBe(true);
    expect(teamsFull([...eight, T("A5"), T("B5")], 5)).toBe(false);
  });
  it("takes an old typed name as a whole team", () => {
    expect(teamsFull(but("A1", [], "Omar & Ali"), 4)).toBe(true);
  });
  it("is false for a night with no teams at all", () => {
    expect(teamsFull([], 4)).toBe(false);
  });
});

describe("nightRows", () => {
  const names = new Map([["p1", "Omar Elsharkawy"], ["p2", "Ali Hassan"], ["p3", "Karim Saleh"]]);
  it("sorts by name, marks each player's seat and Paid, and names a missing player", () => {
    const rows = nightRows([E("p1", true), E("p2"), E("p3"), E("gone")], names, [T("A1", ["p1", "p2"])], 5);
    expect(rows).toEqual([
      { id: "p2", name: "Ali Hassan", paid: false, seat: "A1" },
      { id: "p3", name: "Karim Saleh", paid: false, seat: null },
      { id: "p1", name: "Omar Elsharkawy", paid: true, seat: "A1" },
      { id: "gone", name: "Unknown player", paid: false, seat: null },
    ]);
  });
});
