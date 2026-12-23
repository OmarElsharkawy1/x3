import { describe, expect, it } from "vitest";
import { makeTeams, pairKey, type Rated } from "./makeTeams";
import type { GroupId } from "./types";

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
