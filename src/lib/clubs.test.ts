import { describe, expect, it } from "vitest";
import { clubIdsOf } from "./clubs";

describe("clubIdsOf", () => {
  it("an older record with only clubId lists that club", () => {
    expect(clubIdsOf({ clubId: "a" })).toEqual(["a"]);
  });
  it("drops repeats and keeps the stored order", () => {
    expect(clubIdsOf({ clubId: "a", clubIds: ["b", "a", "b"] })).toEqual(["b", "a"]);
  });
  it("adds the current club when the list misses it", () => {
    expect(clubIdsOf({ clubIds: ["b"], clubId: "a" })).toEqual(["b", "a"]);
  });
  it("no record, no clubs", () => {
    expect(clubIdsOf(undefined)).toEqual([]);
    expect(clubIdsOf({ clubId: null as unknown as string, clubIds: [] })).toEqual([]);
  });
});
