import { describe, expect, it } from "vitest";
import { minutesFromText, settleMinutes } from "./minutes";

describe("match length typing", () => {
  it("takes a whole number from 5 to 90 as you type, and waits on anything else", () => {
    expect(minutesFromText("35")).toBe(35);
    expect(minutesFromText("5")).toBe(5);
    expect(minutesFromText("90")).toBe(90);
    expect(minutesFromText("3")).toBeNull(); // the first key of 35
    expect(minutesFromText("")).toBeNull();
    expect(minutesFromText("350")).toBeNull();
    expect(minutesFromText("2.5")).toBeNull();
  });
  it("settles the box when you leave it: below 5 is 5, above 90 is 90, empty keeps the last length", () => {
    expect(settleMinutes("3", 20)).toBe(5);
    expect(settleMinutes("350", 20)).toBe(90);
    expect(settleMinutes("", 35)).toBe(35);
    expect(settleMinutes("40", 20)).toBe(40);
  });
});
