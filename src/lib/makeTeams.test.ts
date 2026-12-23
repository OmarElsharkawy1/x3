import { describe, expect, it } from "vitest";
import { makeTeams, pairKey, type Rated } from "./makeTeams";
import type { GroupId, Side } from "./types";

/** Always the same "random" numbers, so a failure can be repeated. */
const seeded = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const field = (n: number, step = 12): Rated[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, rating: 1000 + (n / 2 - i) * step }));
const AB: GroupId[] = ["A", "B"];
const run = (ps: Rated[], n: number, groups = AB, recent = new Set<string>(), seed = 7) => makeTeams(ps, groups, n, recent, seeded(seed));
const avgOf = (ps: Rated[], ids: (string | null)[]) => ids.reduce((s, id) => s + ps.find((p) => p.id === id)!.rating, 0) / ids.length;

describe("balanced teams", () => {
  it("puts everyone on exactly one team, in every format", () => {
    for (const [count, n, groups] of [[16, 4, AB], [20, 5, AB], [24, 3, ["A", "B", "C", "D"]]] as [number, number, GroupId[]][]) {
      const r = run(field(count), n, groups);
      const ids = Object.values(r.seats).flat();
      expect(new Set(ids).size).toBe(count);
      expect(ids).toHaveLength(count);
      expect(Object.keys(r.seats).sort()).toEqual(groups.flatMap((g) => Array.from({ length: n }, (_, i) => `${g}${i + 1}`)));
    }
  });
  it("pairs strong with weak, so the teams come out close", () => {
    const ps = field(20); // 228 points between the best and the weakest
    const r = run(ps, 5);
    expect(r.high - r.low).toBeLessThan(30);
    const best = Object.values(r.seats).find((x) => x.includes("p0"))!.find((x) => x !== "p0")!;
    expect(Number(best.slice(1))).toBeGreaterThanOrEqual(15);
  });
  it("deals the teams so the groups are level", () => {
    const ps = field(20).map((p, i) => ({ ...p, rating: p.rating + (i % 3) * 40 }));
    const r = run(ps, 5);
    const group = (g: string) => avgOf(ps, Object.entries(r.seats).filter(([s]) => s.startsWith(g)).flatMap(([, ids]) => ids));
    expect(Math.abs(group("A") - group("B"))).toBeLessThan(10);
  });
  it("keeps recent partners apart", () => {
    const ps = field(16);
    for (let seed = 1; seed <= 20; seed++) {
      const last = run(ps, 4, AB, new Set(), seed);
      const recent = new Set(Object.values(last.seats).map(([a, b]) => pairKey(a!, b!)));
      const next = run(ps, 4, AB, recent, seed);
      expect(next.repeats).toEqual([]);
      expect(Object.values(next.seats).some(([a, b]) => recent.has(pairKey(a!, b!)))).toBe(false);
      expect(next.high - next.low).toBeLessThan(40);
    }
  });
  it("says which partners it had to repeat", () => {
    const ps = field(4);
    const every = new Set(ps.flatMap((a) => ps.map((b) => pairKey(a.id, b.id))));
    expect(run(ps, 4, AB, every).repeats).toHaveLength(2);
  });
  it("gives other teams when asked again", () => {
    const show = (seed: number) => Object.values(run(field(20), 5, AB, new Set(), seed).seats).map(([a, b]) => pairKey(a!, b!)).sort().join();
    expect(new Set([1, 2, 3, 4, 5, 6].map(show)).size).toBeGreaterThan(3);
  });
  it("leaves the last places empty when the list is short; the odd one out waits for a partner", () => {
    const r = run(field(17), 5);
    const full = Object.values(r.seats).filter(([a, b]) => a && b);
    const half = Object.entries(r.seats).filter(([, [a, b]]) => a && !b);
    expect(full).toHaveLength(8);
    expect(half).toHaveLength(1);
    expect(new Set(Object.values(r.seats).flat().filter(Boolean)).size).toBe(17);
    expect(Object.values(r.seats).filter(([a]) => !a)).toHaveLength(1);
  });
});

describe("sides", () => {
  const seated = (m: ReturnType<typeof makeTeams>) => Object.values(m.seats).filter((s) => s[0] && s[1]) as [string, string][];
  const eight = (sides: (Side | undefined)[]) => sides.map((side, i) => ({ id: `${side?.[0] ?? "x"}${i}`, rating: 1000, side }));

  it("a right plays with a left", () => {
    const list = eight(["right", "right", "right", "right", "left", "left", "left", "left"]);
    for (let k = 1; k <= 30; k++) {
      const m = makeTeams(list, ["A", "B"], 2, new Set(), seeded(k));
      expect(m.sameSide).toEqual([]);
      for (const [a, b] of seated(m)) expect([a[0], b[0]].sort()).toEqual(["l", "r"]);
    }
  });
  it("both sides, or nobody has said, goes with anyone", () => {
    const list = eight(["right", "right", "right", "right", "both", "both", undefined, undefined]);
    for (let k = 1; k <= 30; k++) expect(makeTeams(list, ["A", "B"], 2, new Set(), seeded(k)).sameSide).toEqual([]);
  });
  it("names the pairs it couldn't avoid", () => {
    const m = makeTeams(eight(["right", "right", "right", "left"]), ["A", "B"], 1, new Set(), seeded(3));
    expect(m.sameSide).toHaveLength(1);
    expect(m.sameSide[0].every((id) => id.startsWith("r"))).toBe(true);
  });
  it("last week's partner is worse than sharing a side", () => {
    // r0 & l2 and r1 & l3 were partners, and so were r0 & l3: only r0 & r1 is new.
    const list = eight(["right", "right", "left", "left"]);
    const m = makeTeams(list, ["A", "B"], 1, new Set([pairKey("r0", "l2"), pairKey("r1", "l3"), pairKey("r0", "l3"), pairKey("r1", "l2")]), seeded(5));
    expect(m.repeats).toEqual([]);
    expect(m.sameSide).toHaveLength(2);
  });
});
