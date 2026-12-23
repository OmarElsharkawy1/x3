import { describe, expect, it } from "vitest";
import { listText, matchName, parseNames } from "./pasteList";
import { nameKey } from "./names";
import type { Player } from "./types";

const P = (id: string, name: string, nickname?: string): Player => ({ id, name, nameKey: nameKey(name), nickname, clubId: "c", ratedMatches: 0, uid: null, createdBy: "x" });
const all = [P("1", "Omar Elsharkawy"), P("2", "Ahmed Awad", "Awad"), P("3", "Ahmed Aly"), P("4", "Hagar Mohammed"), P("5", "Omar Alieldin")];

describe("reading a pasted list", () => {
  it("takes one name a line, without numbers, bullets, ticks or notes", () => {
    expect(parseNames("1. Omar Elsharkawy ✅\n2) ahmed awad (paid)\n3 - Hagar Mohammed 💸\n\n4-Ahmed Aly")).toEqual(["Omar Elsharkawy", "ahmed awad", "Hagar Mohammed", "Ahmed Aly"]);
    expect(parseNames("• Omar Elsharkawy\n- Ahmed Aly\n* Hagar Mohammed")).toEqual(["Omar Elsharkawy", "Ahmed Aly", "Hagar Mohammed"]);
  });
  it("skips a heading when the names are numbered", () => {
    expect(parseNames("Padel Night List\nThursday 9 PM\n1. Omar Elsharkawy\n2. Ahmed Aly\n3.\nPlease pay")).toEqual(["Omar Elsharkawy", "Ahmed Aly"]);
  });
  it("splits a pair on one line, and a list on one line", () => {
    expect(parseNames("1. Omar Elsharkawy & Ahmed Aly\n2. Awad + Hagar Mohammed\n3. Ahmed Awad / Omar Alieldin")).toEqual(["Omar Elsharkawy", "Ahmed Aly", "Awad", "Hagar Mohammed", "Ahmed Awad", "Omar Alieldin"]);
    expect(parseNames("Omar Elsharkawy, Ahmed Aly, Awad")).toEqual(["Omar Elsharkawy", "Ahmed Aly", "Awad"]);
  });
  it("reads messages copied out of a chat", () => {
    expect(parseNames("[24/12/2026, 9:14:03 PM] Omar: Ahmed Aly\n[24/12, 21:15] Hagar M: Hagar Mohammed\n24/12/2026, 9:16 pm - Sara: Awad")).toEqual(["Ahmed Aly", "Hagar Mohammed", "Awad"]);
  });
  it("keeps a name once, and hyphens and apostrophes inside names", () => {
    expect(parseNames("Omar El-Sharkawy\nomar elsharkawy\nAwad’s Friend")).toEqual(["Omar El-Sharkawy", "Awad's Friend"]);
    expect(parseNames("  \n---\n✅")).toEqual([]);
  });
});

describe("finding a pasted name on the player list", () => {
  it("is sure of a full name, however it's spelled out, and of a nickname", () => {
    expect(matchName("omar el sharkawy", all)).toMatchObject({ pick: "1", sure: true });
    expect(matchName("awad", all)).toMatchObject({ pick: "2", sure: true });
  });
  it("guesses when a first name or short form fits one player only", () => {
    expect(matchName("Hagar", all)).toMatchObject({ pick: "4", sure: false, options: [{ id: "4" }] });
    expect(matchName("Omar E.", all)).toMatchObject({ pick: "1", sure: false });
  });
  it("asks when several fit", () => {
    const m = matchName("Ahmed", all);
    expect(m.pick).toBeNull();
    expect(m.options.map((p) => p.id)).toEqual(["3", "2"]);
    expect(m.newName).toBeNull(); // one word can't be a new player
  });
  it("never picks someone else for a full name: it asks, with the close ones first", () => {
    expect(matchName("Omar Ali", all)).toMatchObject({ pick: null, options: [{ id: "5" }], newName: "Omar Ali" });
    expect(matchName("Ahmed Ali", all)).toMatchObject({ pick: null, newName: "Ahmed Ali" });
    expect(matchName("Ahmed Ali", all).options.map((p) => p.id)).toContain("3");
  });
  it("never adds a new player by itself, and says why a name can't be added", () => {
    expect(matchName("ziad kamel", all)).toEqual({ typed: "ziad kamel", pick: null, sure: false, options: [], newName: "Ziad Kamel", why: null });
    expect(matchName("أحمد علي", all)).toMatchObject({ pick: null, options: [], newName: null, why: "Use English letters only." });
  });
});

describe("the list as a message", () => {
  it("is numbered, with who has paid, and reads back as the same names", () => {
    const rows = [{ name: "Ahmed Aly", paid: true }, { name: "Omar Elsharkawy", paid: false }];
    const text = listText({ name: "Padel Night", date: "2026-12-24", startTime: "21:00" }, rows, "https://x/t/1");
    expect(text).toBe("*Padel Night*\nThursday 24 December, 9:00 PM\n\n1. Ahmed Aly ✅\n2. Omar Elsharkawy\n\nPaid ✅ 1 of 2\nhttps://x/t/1");
    expect(parseNames(text)).toEqual(["Ahmed Aly", "Omar Elsharkawy"]);
  });
});
