import { describe, expect, it } from "vitest";
import { backPlan, parentOf, recordTrail, upPlan, signInFrom } from "./trail";

describe("trail", () => {
  it("parentOf", () => {
    for (const p of ["/t/abc", "/new", "/players", "/admins", "/finances", "/rankings", "/nope/deep", "/"]) expect(parentOf(p)).toBe("/");
    expect(parentOf("/rankings/c/X")).toBe("/rankings");
    expect(parentOf("/rankings/c/X/")).toBe("/rankings");
    expect(parentOf("/rankings/c/X/p/P")).toBe("/rankings/c/X");
    expect(parentOf("/rankings/p/P")).toBe("/rankings");
    expect(parentOf("/rankings/how")).toBe("/rankings");
  });
  it("recordTrail", () => {
    expect(recordTrail(["/", "/t/a", "/players"], 1, "/rankings/c/x")).toEqual(["/", "/rankings/c/x"]);
    expect(recordTrail(["/"], 0, "/players")).toEqual(["/players"]);
    expect(recordTrail([], 2, "/x")).toEqual(["", "", "/x"]);
  });
  it("backPlan", () => {
    expect(backPlan(2, "/players")).toEqual({ go: -1 });
    expect(backPlan(0, "/rankings/c/X/p/P")).toEqual({ replace: "/rankings/c/X" });
    expect(backPlan(0, "/t/a")).toEqual({ replace: "/" });
  });
  it("upPlan", () => {
    const deep = ["/", "/t/a", "/rankings/c/x", "/rankings/c/x/p/1"];
    expect(upPlan(deep, 3, "/")).toEqual({ go: -3 });
    expect(upPlan(deep, 3, "/rankings/c/x")).toEqual({ go: -1 });
    expect(upPlan(["/t/a", "/rankings/c/x", "/rankings/c/x/p/1"], 2, "/")).toEqual({ go: -2, then: "/" });
    expect(upPlan([], 2, "/")).toEqual({ go: -2, then: "/" });
    expect(upPlan(["/rankings/c/x/p/1"], 0, "/")).toEqual({ replace: "/" });
    expect(upPlan(["/rankings/c/x/p/1"], 0, "/rankings/c/x")).toEqual({ replace: "/rankings/c/x" });
    expect(upPlan(["/", "/players"], 1, "/players")).toBeNull();
    expect(upPlan(["/"], 0, "/")).toBeNull();
  });
});

describe("signInFrom: the screen someone came to sign in from", () => {
  it("is the screen in the address", () => {
    expect(signInFrom("?from=%2Ft%2Fabc")).toBe("/t/abc");
    expect(signInFrom("?from=/rankings/c/x3")).toBe("/rankings/c/x3");
  });
  it("is Home when there's none", () => {
    expect(signInFrom("")).toBe("/");
    expect(signInFrom("?from=")).toBe("/");
  });
  it("never leaves the app, or goes round in a circle", () => {
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "t/abc", "/signin", "/signin/", "/signin?from=/signin"]) {
      expect(signInFrom(`?from=${encodeURIComponent(bad)}`), bad).toBe("/");
    }
  });
});
