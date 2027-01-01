import { describe, expect, it } from "vitest";
import { keepAndDrop } from "./samePerson";
import type { Player } from "./types";

const P = (name: string, o: Partial<Player> = {}): Player => ({ id: name, name, nameKey: name, clubId: "x3", ratedMatches: 0, uid: null, createdBy: "omar", ...o });
const mine = (p: Player) => p.clubId === "x3";

describe("two names, one person", () => {
  it("keeps the one picked, and removes the one it was opened on", () => {
    const [a, b] = [P("Extra"), P("Real")];
    expect(keepAndDrop(a, b, mine)).toEqual({ keep: b, drop: a });
  });
  it("always keeps the one with rated matches, whichever way round it's asked", () => {
    const [real, extra] = [P("Real", { ratedMatches: 8 }), P("Extra", { uid: "u1" })];
    expect(keepAndDrop(extra, real, mine)).toEqual({ keep: real, drop: extra });
    expect(keepAndDrop(real, extra, mine)).toEqual({ keep: real, drop: extra });
  });
  it("only removes a name one of your clubs added", () => {
    const [ours, theirs] = [P("Ours"), P("Theirs", { clubId: "sh" })];
    expect(keepAndDrop(theirs, ours, mine)).toEqual({ keep: theirs, drop: ours });
    expect(keepAndDrop(theirs, { ...ours, ratedMatches: 3 }, mine)).toEqual({ error: "Theirs was added by another club. Ask one of its organizers to do this." });
  });
  it("says why when both have rated matches, or both have an account", () => {
    expect(keepAndDrop(P("A", { ratedMatches: 1 }), P("B", { ratedMatches: 2 }), mine)).toEqual({ error: "A and B both have rated matches, so they can't be merged." });
    expect(keepAndDrop(P("A", { uid: "1" }), P("B", { uid: "2" }), mine)).toEqual({ error: "A and B both have an account. Disconnect the one they don't use first." });
  });
});
