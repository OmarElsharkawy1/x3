import { describe, expect, it } from "vitest";
import { dropFromDraft, getDraft, isUnsaved, putDraft, seatsKey, swapInDraft } from "./teamDraft";
import { hasTeams } from "./nightPlayers";
import type { Team } from "./types";

const team = (id: string, playerIds: string[], name = ""): Team => ({ id, group: id[0] as Team["group"], slot: Number(id[1]), name, playerIds });

describe("teams not saved yet", () => {
  const base = seatsKey({ A1: ["p1", "p2"], B1: [null, null] }, 4);
  it("knows a change from none, whatever order the seats come in", () => {
    expect(isUnsaved({ seats: { B1: [null, null], A1: ["p1", "p2"] }, hints: {}, made: null, base }, 4)).toBe(false);
    expect(isUnsaved({ seats: { A1: ["p1", "p3"], B1: [null, null] }, hints: {}, made: null, base }, 4)).toBe(true);
    expect(isUnsaved(null, 4)).toBe(false);
  });
  it("ignores seats this size doesn't have", () => {
    expect(isUnsaved({ seats: { A1: ["p1", "p2"], A5: ["p9", null] }, hints: {}, made: null, base }, 4)).toBe(false);
  });
  it("is kept per tournament until it's thrown away", () => {
    const d = { seats: { A1: ["p1", null] as [string, null] }, hints: {}, made: null, base };
    putDraft("t1", d);
    expect(getDraft("t1")).toBe(d);
    expect(getDraft("t2")).toBeNull();
    putDraft("t1", null);
    expect(getDraft("t1")).toBeNull();
  });
  it("loses a player taken off the night's list, from the teams it started from too", () => {
    putDraft("t1", { seats: { A1: ["p1", "p3"], B1: [null, null] }, hints: {}, made: null, base });
    dropFromDraft("t1", "p1");
    expect(getDraft("t1")!.seats).toEqual({ A1: [null, "p3"], B1: [null, null] });
    expect(getDraft("t1")!.base).toBe(seatsKey({ A1: ["p2", null] }, 4));
    dropFromDraft("t1", "p2"); // on the saved teams only
    expect(getDraft("t1")!.base).toBe(seatsKey({}, 4));
    putDraft("t1", null);
    dropFromDraft("t1", "p1"); // nothing being edited
    expect(getDraft("t1")).toBeNull();
  });
  it("follows a player whose two names became one", () => {
    putDraft("t1", { seats: { A1: ["p1", "p3"], B1: [null, null] }, hints: {}, made: null, base });
    swapInDraft("t1", "p1", "p9");
    expect(getDraft("t1")!.seats).toEqual({ A1: ["p9", "p3"], B1: [null, null] });
    expect(getDraft("t1")!.base).toBe(seatsKey({ A1: ["p9", "p2"] }, 4));
    swapInDraft("t1", "p3", "p9"); // already in a box: once is enough
    expect(getDraft("t1")!.seats).toEqual({ A1: ["p9", null], B1: [null, null] });
    putDraft("t1", null);
    swapInDraft("t1", "p1", "p9"); // nothing being edited
    expect(getDraft("t1")).toBeNull();
  });
});

describe("whether a night has teams", () => {
  it("needs a player or an old typed name on a seat in use", () => {
    expect(hasTeams([team("A1", []), team("B1", [])], 4)).toBe(false);
    expect(hasTeams([team("A1", ["p1"])], 4)).toBe(true);
    expect(hasTeams([team("A1", [], "Omar & Ali")], 4)).toBe(true);
    expect(hasTeams([team("A5", ["p1"])], 4)).toBe(false);
  });
});
