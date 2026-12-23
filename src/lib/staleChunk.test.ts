import { describe, expect, it } from "vitest";
import { mayReloadForChunk } from "./staleChunk";

const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe("a part of the app that's gone after a new release", () => {
  it("reloads once, not in a loop", () => {
    const s = store();
    expect(mayReloadForChunk(1_000_000, s)).toBe(true);
    expect(mayReloadForChunk(1_005_000, s)).toBe(false);
    expect(mayReloadForChunk(1_061_000, s)).toBe(true); // a later release, a minute on
  });
  it("doesn't reload when it can't remember that it did", () => {
    const blocked = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } };
    expect(mayReloadForChunk(1, blocked)).toBe(false);
  });
});
