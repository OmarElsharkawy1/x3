import { describe, expect, it } from "vitest";
import { parseChoice, resolveTheme } from "./theme";

describe("parseChoice", () => {
  it("keeps a saved light or dark choice", () => {
    expect(parseChoice("dark")).toBe("dark");
    expect(parseChoice("light")).toBe("light");
  });

  it("treats a missing or unknown value as System", () => {
    expect(parseChoice(null)).toBe("system");
    expect(parseChoice(undefined)).toBe("system");
    expect(parseChoice("")).toBe("system");
    expect(parseChoice("blue")).toBe("system");
  });
});

describe("resolveTheme", () => {
  it("follows the phone on System", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("ignores the phone on Light or Dark", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});
