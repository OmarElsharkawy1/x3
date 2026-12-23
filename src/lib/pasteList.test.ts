import { describe, expect, it } from "vitest";
import { listText, matchName, parseList, readList } from "./pasteList";
import { nameKey } from "./names";
import type { Player } from "./types";

const P = (id: string, name: string, nickname?: string): Player => ({ id, name, nameKey: nameKey(name), nickname, clubId: "c", ratedMatches: 0, uid: null, createdBy: "x" });
const all = [P("1", "Omar Elsharkawy"), P("2", "Ahmed Awad", "Awad"), P("3", "Ahmed Aly"), P("4", "Hagar Mohammed"), P("5", "Omar Alieldin")];

const parseNames = (text: string) => parseList(text).names.map((n) => n.typed);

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
  it("keeps hyphens and apostrophes inside names", () => {
    expect(parseNames("Omar El-Sharkawy\nAwad’s Friend")).toEqual(["Omar El-Sharkawy", "Awad's Friend"]);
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

/** What people really send: keycaps, a struck name, notes, a guest, a waiting list. */
const REAL = `*Padel Thursday 24/12* 🎾
9 PM - SH Courts
300 EGP per player

1️⃣ Omar Elsharkawy ✅
2️⃣ Awad ✅
3️⃣ ~Ahmed Aly~
4️⃣ Hagar Mohammed (cancelled)
5️⃣ Omar Alieldin +1
🔟 Kareem Fekry
1️⃣1️⃣ Ziad Kamel (paid)

Reserves
1️⃣ Baher Gamal
2️⃣ Salma Ayman`;
const more = [...all, P("6", "Kareem Fekry"), P("7", "Ziad Kamel"), P("8", "Baher Gamal"), P("9", "Salma Ayman")];

describe("a real message", () => {
  const read = readList(REAL, more);
  const who = (standing: string) => read.rows.filter((r) => r.standing === standing).map((r) => r.typed);

  it("puts only the people playing in, number ten included", () => {
    expect(who("playing")).toEqual(["Omar Elsharkawy", "Awad", "Omar Alieldin", "Omar Alieldin's +1", "Kareem Fekry", "Ziad Kamel"]);
  });
  it("keeps cancelled people and reserves apart", () => {
    expect(who("out")).toEqual(["Ahmed Aly", "Hagar Mohammed"]);
    expect(who("reserve")).toEqual(["Baher Gamal", "Salma Ayman"]);
  });
  it("asks who a +1 is, instead of dropping them", () => {
    expect(read.rows.find((r) => r.typed.endsWith("+1"))).toMatchObject({ pick: null, sure: false, newName: null });
  });
  it("knows who has a paid tick", () => {
    expect(read.rows.filter((r) => r.paid).map((r) => r.typed)).toEqual(["Omar Elsharkawy", "Awad", "Ziad Kamel"]);
  });
  it("says which lines it didn't read as names", () => {
    expect(read.skipped).toEqual(["Padel Thursday 24/12", "9 PM - SH Courts", "300 EGP per player"]);
  });
});

describe("who is really playing", () => {
  const standing = (text: string) => readList(text, more).rows.map((r) => [r.typed, r.standing]);
  it("reads the ways people say they're out", () => {
    for (const s of ["~Awad~", "Awad - out", "Awad ❌", "Awad (not coming)", "Awad can’t make it", "A\u0336w\u0336a\u0336d\u0336", "Awad (اعتذر)"]) {
      expect(standing(`1. Ziad Kamel\n2. ${s}`), s).toEqual([["Ziad Kamel", "playing"], ["Awad", "out"]]);
    }
  });
  it("strikes only the one struck out of a pair", () => {
    expect(standing("1. ~Awad~ & Ziad Kamel\n2. ~Baher Gamal & Salma Ayman~")).toEqual([
      ["Awad", "out"], ["Ziad Kamel", "playing"], ["Baher Gamal", "out"], ["Salma Ayman", "out"]]);
  });
  it("takes a waiting list with no numbers, on one line, or in Arabic, and goes back to players after it", () => {
    expect(standing("1. Awad\n2. Ziad Kamel\nWaiting list:\nBaher Gamal\nSalma Ayman").slice(2)).toEqual([["Baher Gamal", "reserve"], ["Salma Ayman", "reserve"]]);
    expect(standing("1. Awad\n2. Ziad Kamel\nSubs: Baher Gamal, Salma Ayman").slice(2)).toEqual([["Baher Gamal", "reserve"], ["Salma Ayman", "reserve"]]);
    expect(standing("احتياطي\n1. Awad\nPlayers\n1. Ziad Kamel")).toEqual([["Awad", "reserve"], ["Ziad Kamel", "playing"]]);
    expect(standing("1. Awad (reserve)\n2. Ziad Kamel maybe")).toEqual([["Awad", "reserve"], ["Ziad Kamel", "reserve"]]);
  });
  it("takes a player whose line lost its number", () => {
    expect(standing("1. Awad\nZiad Kamel\n3. Baher Gamal").map((x) => x[0])).toEqual(["Awad", "Ziad Kamel", "Baher Gamal"]);
    expect(readList("1. Awad\nMona Zaki\n3. Baher Gamal", more).skipped).toEqual(["Mona Zaki"]);
    expect(readList("1. Awad\n2. Baher Gamal\nSharkawy", more).rows[2]).toMatchObject({ typed: "Sharkawy", pick: "1", sure: false });
  });
  it("counts someone named twice once, and says so", () => {
    const r = readList("1. Ahmed Awad\n2. Awad\n3. Mona Zaki\n4. mona zaki", more);
    expect(r.rows.map((x) => x.typed)).toEqual(["Ahmed Awad", "Mona Zaki"]);
    expect(r.twice).toEqual(["Ahmed Awad", "Mona Zaki"]);
  });
  it("believes the later word that someone is out", () => {
    expect(standing("1. Awad\n2. Ziad Kamel\nOut: Awad")).toEqual([["Awad", "out"], ["Ziad Kamel", "playing"]]);
  });
  it("doesn't take prices, times, phone numbers or places for people", () => {
    expect(standing("Padel Night List\nThursday 9 PM\n20 players\nAwad 0100 123 4567\nZiad Kamel\nPlease pay by InstaPay").map((x) => x[0])).toEqual(["Awad", "Ziad Kamel"]);
  });
});

describe("other shapes of list", () => {
  it("reads teams by court, a question mark as not sure, and skips the greeting", () => {
    const read = (text: string) => readList(text, more).rows.map((r) => [r.typed, r.standing]);
    expect(read("Court 1: Awad & Ziad Kamel vs Baher Gamal & Salma Ayman").map((x) => x[0])).toEqual(["Awad", "Ziad Kamel", "Baher Gamal", "Salma Ayman"]);
    expect(read("Hi guys, tonight at 9\nAwad\nZiad Kamel?\nSee you there!")).toEqual([["Awad", "playing"], ["Ziad Kamel", "reserve"]]);
  });
});

describe("names people shorten", () => {
  it("finds a family name without its El, as a guess", () => {
    expect(matchName("Sharkawy", all)).toMatchObject({ pick: "1", sure: false });
    expect(matchName("Omar Sharkawy", all)).toMatchObject({ pick: "1", sure: false });
  });
  it("offers one misspelt word's close names, without picking", () => {
    expect(matchName("Hager", all)).toMatchObject({ pick: null, options: [{ id: "4" }] });
    expect(matchName("Sharkawi", all)).toMatchObject({ pick: null, options: [{ id: "1" }] });
  });
  it("doesn't guess someone the message already names in full", () => {
    const r = readList("1. Hagar Mohammed\n2. Hagar", all).rows[1];
    expect(r).toMatchObject({ typed: "Hagar", pick: null, options: [{ id: "4" }] });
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
