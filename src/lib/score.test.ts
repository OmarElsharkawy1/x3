import { describe, expect, it } from "vitest";
import { typedScore, unlikelyScore } from "./score";

describe("typing over a score", () => {
  it("replaces the number that was there, whichever side of it the cursor is on", () => {
    expect(typedScore("4", "45", true)).toBe("5");
    expect(typedScore("4", "54", true)).toBe("5");
    expect(typedScore("12", "125", true)).toBe("5");
    expect(typedScore("4", "5", true)).toBe("5"); // the phone selected the old number itself
    expect(typedScore("4", "44", true)).toBe("4");
  });
  it("leaves an empty box, a delete, and every key after the first alone", () => {
    expect(typedScore("", "4", true)).toBe("4");
    expect(typedScore("4", "", true)).toBe("");
    expect(typedScore("12", "1", true)).toBe("1");
    expect(typedScore("1", "10", false)).toBe("10");
    expect(typedScore("0", "0", true)).toBe("0");
  });
  it("asks about a number nobody reaches in one match", () => {
    expect(unlikelyScore(15)).toBe(false);
    expect(unlikelyScore(16)).toBe(true);
    expect(unlikelyScore(null)).toBe(false);
  });
});
