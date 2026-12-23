import { describe, expect, it } from "vitest";
import { forgetClubs, rememberClubs, rememberedClubs } from "./myClubs";

const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const X3 = { clubId: "x3", clubName: "X3", role: "owner" as const, finances: true };
const SH = { clubId: "sh", clubName: "SH-Padel", role: "admin" as const, finances: false };

describe("the clubs remembered on this device", () => {
  it("come back for the same person only", () => {
    const s = store();
    rememberClubs("omar", { current: SH, all: [X3, SH] }, s);
    expect(rememberedClubs("omar", s)).toEqual({ current: SH, all: [X3, SH] });
    expect(rememberedClubs("sara", s)).toBeNull();
  });
  it("are forgotten on sign-out, and when the person has no club left", () => {
    const s = store();
    rememberClubs("omar", { current: X3, all: [X3] }, s);
    forgetClubs("omar", s);
    expect(rememberedClubs("omar", s)).toBeNull();
    rememberClubs("omar", { current: X3, all: [X3] }, s);
    rememberClubs("omar", { current: null, all: [] }, s);
    expect(rememberedClubs("omar", s)).toBeNull();
  });
  it("ignore anything unreadable, and storage that isn't allowed", () => {
    const s = store();
    s.setItem("x3.clubs.omar", "{nonsense");
    expect(rememberedClubs("omar", s)).toBeNull();
    s.setItem("x3.clubs.omar", JSON.stringify({ current: "x3", all: [{ clubId: 5 }] }));
    expect(rememberedClubs("omar", s)).toBeNull();
    const blocked = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); }, removeItem: () => { throw new Error("denied"); } };
    expect(rememberedClubs("omar", blocked)).toBeNull();
    expect(() => { rememberClubs("omar", { current: X3, all: [X3] }, blocked); forgetClubs("omar", blocked); }).not.toThrow();
  });
});
