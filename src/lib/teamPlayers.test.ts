import { describe, expect, it } from "vitest";
import { fromTeams, labelFor, takenBy, teamLabels, toPlayerIds } from "./teamPlayers";
import { nameKey } from "./names";
import type { Player, Team } from "./types";

// Same helper as in names.test.ts (don't import a test file: its tests would run twice).
const P = (name: string, id = nameKey(name)): Player =>
  ({ id, name, nameKey: nameKey(name), clubId: "c", ratedMatches: 0, uid: null, createdBy: "u" });

const players = new Map(
  [P("Omar Elsharkawy", "p1"), P("Ali Hassan", "p2"), P("Omar Elsayed", "p3"), P("Mohamed Ahmed Hassan", "p4")].map((p) => [p.id, p]),
);
const team = (id: string, extra: Partial<Team> = {}): Team => ({ id, group: id[0] as "A" | "B", slot: +id.slice(1), name: "", ...extra });

describe("seats", () => {
  it("round-trips teams, dropping empty boxes and seats beyond the format", () => {
    expect(fromTeams([team("A1", { playerIds: ["p1", "p2"] }), team("A2", { playerIds: ["p3"] }), team("A3")]))
      .toEqual({ A1: ["p1", "p2"], A2: ["p3", null], A3: [null, null] });
    expect(toPlayerIds({ A1: [null, "p2"], A2: [null, null], A5: ["p1", null] }, 4)).toEqual({ A1: ["p2"], A2: [] });
  });
  it("lists every other box's player with its seat, so nobody is picked twice", () => {
    const v = { A1: ["p1", "p2"], B3: ["p3", null], A5: ["p4", null] } as const;
    expect(takenBy(v as any, 4, "A1", 0)).toEqual(new Map([["p2", "A1"], ["p3", "B3"]]));
  });
});

describe("team labels", () => {
  it("full names on lines, short forms joined with &", () => {
    expect(teamLabels([team("A1", { playerIds: ["p2", "p4"] })], players).A1)
      .toEqual({ lines: ["Ali Hassan", "Mohamed Ahmed Hassan"], short: "Ali H. & Mohamed H." });
  });
  it("players whose short forms collide in the tournament show full names", () => {
    const L = teamLabels([team("A1", { playerIds: ["p1", "p2"] }), team("B1", { playerIds: ["p3"] })], players);
    expect(L.A1.short).toBe("Omar Elsharkawy & Ali H.");
    expect(L.B1).toEqual({ lines: ["Omar Elsayed"], short: "Omar Elsayed" });
  });
  it("a nickname shows in place of the short form; match cards keep full names", () => {
    const ps = new Map([...players, ["p5", { ...P("Ahmed Awad", "p5"), nickname: "Awad" }]]);
    expect(teamLabels([team("A1", { playerIds: ["p5", "p2"] })], ps).A1).toEqual({ lines: ["Ahmed Awad", "Ali Hassan"], short: "Awad & Ali H." });
  });
  it("a nickname that matches another player's short form on the same night: both show full names", () => {
    const ps = new Map([...players, ["p5", { ...P("Ahmed Awad", "p5"), nickname: "Ali H" }]]);
    expect(teamLabels([team("A1", { playerIds: ["p5", "p2"] })], ps).A1.short).toBe("Ahmed Awad & Ali Hassan");
  });
  it("players win over an old typed name; old names and empty seats look as today", () => {
    const L = teamLabels([team("A1", { name: "Omar & Ali", playerIds: ["p2"] }), team("A2", { name: "Omar & Ali" }), team("A3")], players);
    expect(L.A1.short).toBe("Ali H.");
    expect(L.A2).toEqual({ lines: ["Omar & Ali"], short: "Omar & Ali" });
    expect(L.A3).toEqual({ lines: ["Group A · Team 3"], short: "Group A · Team 3" });
    expect(labelFor(L, "B4")).toEqual({ lines: ["Group B · Team 4"], short: "Group B · Team 4" });
    expect(labelFor(L, null)).toBeNull();
  });
  it("a deleted or not-yet-loaded player shows as Unknown player", () => {
    expect(teamLabels([team("A1", { playerIds: ["gone", "p2"] })], players).A1)
      .toEqual({ lines: ["Unknown player", "Ali Hassan"], short: "Unknown player & Ali H." });
  });
});
