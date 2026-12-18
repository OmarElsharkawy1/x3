import { describe, expect, it } from "vitest";
import { formatBuildTime } from "./buildInfo";

describe("formatBuildTime", () => {
  it("shows the build time in Cairo, 12-hour", () => {
    expect(formatBuildTime("2026-12-13T21:03:00Z")).toBe("13 Dec, 11:03 PM");
  });

  it("uses Cairo's summer time (UTC+3)", () => {
    expect(formatBuildTime("2026-07-01T09:05:00Z")).toBe("1 Jul, 12:05 PM");
  });
});
