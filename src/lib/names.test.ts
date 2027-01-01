import { describe, expect, it } from "vitest";
import { checkName, checkNickname, displayShort, enterPick, nameKey, nicknameFormatError, nightPickerOptions, pickerOptions, searchPlayers, shortName, tidyName, mightBe } from "./names";
import type { Player } from "./types";

const P = (name: string, id = nameKey(name)): Player =>
  ({ id, name, nameKey: nameKey(name), clubId: "c", ratedMatches: 0, uid: null, createdBy: "u" });
const club = ["Omar Elsharkawy", "Omar Elsayed", "Ali Hassan", "Mohamed Ahmed Hassan", "Karim Omar"].map((n) => P(n));
const names = (ps: Player[]) => ps.map((p) => p.name);

describe("names", () => {
  it("tidies spacing and capitalizes each word, keeping the rest as typed", () => {
    expect(tidyName("  omar   elsharkawy ")).toBe("Omar Elsharkawy");
    expect(tidyName("ronald mcDonald")).toBe("Ronald McDonald");
  });
  it("iPhone curly apostrophes and long dashes count as plain ones", () => {
    expect(tidyName("mo’men adel")).toBe("Mo'men Adel");
    expect(tidyName("Omar O‘Brien")).toBe("Omar O'Brien");
    expect(tidyName("Sara Abdel–Aziz")).toBe("Sara Abdel-Aziz");
    expect(checkName("Mo’men Adel")).toBeNull();
  });
  it("keys ignore case, spaces and punctuation", () => {
    expect(nameKey("Omar El-Sharkawy")).toBe("omarelsharkawy");
    expect(nameKey("omar  elsharkawy")).toBe("omarelsharkawy");
    expect(nameKey("O'Brien Jr.")).toBe("obrienjr");
  });
  it("accepts English first and family names only", () => {
    expect(checkName("Omar Elsharkawy")).toBeNull();
    expect(checkName("mary-jane o'brien")).toBeNull();
    expect(checkName("   ")).toBe("Type a name.");
    expect(checkName("Omar")).toBe("Add a family name, like Omar Elsharkawy.");
    expect(checkName("عمر الشرقاوي")).toBe("Use English letters only.");
    expect(checkName("Omar 2")).toBe("Use English letters only.");
    expect(checkName("A".repeat(20) + " " + "B".repeat(20))).toBe("Keep it to 40 characters.");
  });
  it("short form is the first name plus the last name's initial", () => {
    expect(shortName("Omar Elsharkawy")).toBe("Omar E.");
    expect(shortName("Mohamed Ahmed Hassan")).toBe("Mohamed H.");
  });
});

describe("picker options", () => {
  it("matches anywhere; names starting with it first, then other words, then mid-word", () => {
    expect(names(pickerOptions(club, "omar").matches)).toEqual(["Omar Elsayed", "Omar Elsharkawy", "Karim Omar"]);
    expect(names(pickerOptions(club, "has").matches)).toEqual(["Ali Hassan", "Mohamed Ahmed Hassan"]);
    expect(names(pickerOptions(club, "shark").matches)).toEqual(["Omar Elsharkawy"]);
    expect(names(pickerOptions(club, "omar els").matches)).toEqual(["Omar Elsayed", "Omar Elsharkawy"]);
  });
  it("shows at most 6 matches", () => {
    const many = Array.from({ length: 8 }, (_, i) => P(`Ahmed ${"Abcdefgh"[i]}ly`));
    expect(pickerOptions(many, "ahmed").matches).toHaveLength(6);
  });
  it("the Players page search can list every match, in the same order", () => {
    const many = Array.from({ length: 8 }, (_, i) => P(`Ahmed ${"Abcdefgh"[i]}ly`));
    expect(pickerOptions(many, "ahmed", Infinity).matches).toHaveLength(8);
    expect(names(pickerOptions(club, "omar", Infinity).matches)).toEqual(names(pickerOptions(club, "omar").matches));
  });
  it("offers Add with the tidied name, unless the name already exists", () => {
    expect(pickerOptions(club, "omar el-sharkawy").add).toBeNull();
    expect(names(pickerOptions(club, "omar el-sharkawy").matches)).toEqual(["Omar Elsharkawy"]);
    expect(pickerOptions(club, "tarek  fahmy").add).toEqual({ name: "Tarek Fahmy", error: null });
    expect(pickerOptions(club, "tarek").add).toEqual({ name: "Tarek", error: "Add a family name, like Omar Elsharkawy." });
    expect(pickerOptions(club, "  ")).toEqual({ matches: [], similar: [], add: null });
  });
  it("did you mean: a close spelling, or the same first and last name", () => {
    expect(names(pickerOptions(club, "Omar Elsharkawi").similar)).toEqual(["Omar Elsharkawy"]);
    expect(names(pickerOptions(club, "Mohamed Hassan").similar)).toEqual(["Mohamed Ahmed Hassan"]);
    expect(pickerOptions(club, "Omar Els").similar).toEqual([]); // both Omars are already matches
  });
  it("did you mean: a family name cut short, a nickname, or a name added", () => {
    const shafy: Player = { ...P("Mohamed Abdelshafy"), nickname: "Shafy" };
    const who = (typed: string, list = [shafy]) => names(pickerOptions(list, typed).similar);
    expect(who("Mohamed A. Shafy")).toEqual(["Mohamed Abdelshafy"]);
    expect(who("Mohammed Abdel Shafy", [P("Mohamed Abdelshafy")])).toEqual(["Mohamed Abdelshafy"]);
    expect(who("Mohamed Abdelshafy Ahmed")).toEqual(["Mohamed Abdelshafy"]);
    expect(who("Omar Sharkawy", [P("Omar Elsharkawy")])).toEqual(["Omar Elsharkawy"]);
    expect(who("Mohamed Bebo", [{ ...P("Mohamed Tarek"), nickname: "Bebo" }])).toEqual(["Mohamed Tarek"]);
    // Another person with the same family name, or whose family name is someone's nickname.
    expect(who("Karim Shafy")).toEqual([]);
    expect(who("Mohamed Samir")).toEqual([]);
  });
  it("who a new name could already be: close names, and longer ones that start the same", () => {
    const list = [P("Ahmed Mohamed Talal"), P("Ahmed Mohamad"), P("Karim Saleh")];
    expect(names(mightBe(list, "Ahmed Mohamed"))).toEqual(["Ahmed Mohamed Talal", "Ahmed Mohamad"]);
    expect(mightBe(list, "Karim Saleh")).toEqual([]); // that is Karim: nobody to ask about
    expect(mightBe(list, "Tarek Fahmy")).toEqual([]);
  });
  it("Enter picks the only free match, but never over a new name being typed", () => {
    const none = new Map<string, string>();
    expect(enterPick(pickerOptions(club, "elsh"), none)).toBe("omarelsharkawy");
    expect(enterPick(pickerOptions(club, "omar"), none)).toBeNull(); // three Omars
    expect(enterPick(pickerOptions(club, "omar"), new Map([["omarelsayed", "A1"], ["karimomar", "B2"]]))).toBe("omarelsharkawy");
    expect(enterPick(pickerOptions(club, "Ali Hassan"), none)).toBe("alihassan"); // the name exists
    const more = [...club, P("Omar Alieldin")];
    expect(enterPick(pickerOptions(more, "Omar Ali"), none)).toBeNull(); // a new full name, not Omar Alieldin
    expect(enterPick(pickerOptions(more, "omar ali"), none)).toBeNull();
    expect(enterPick(pickerOptions(more, "alie"), none)).toBe("omaralieldin"); // one word: can't be a new name
  });
});

describe("night picker options", () => {
  // The shared list is `club`; tonight's list holds two of them.
  const night = club.filter((p) => ["Omar Elsharkawy", "Ali Hassan"].includes(p.name));

  it("suggests only tonight's players as matches", () => {
    const o = nightPickerOptions(night, club, "omar");
    expect(names(o.matches)).toEqual(["Omar Elsharkawy"]);
  });
  it("offers shared-list players who aren't on tonight's list separately", () => {
    const o = nightPickerOptions(night, club, "omar");
    expect(names(o.others)).toEqual(["Omar Elsayed", "Karim Omar"]);
    expect(names(o.matches)).not.toContain("Omar Elsayed");
  });
  it("doesn't offer to add a name someone on the shared list already has", () => {
    const o = nightPickerOptions(night, club, "omar elsayed");
    expect(o.add).toBeNull();
    expect(names(o.others)).toEqual(["Omar Elsayed"]);
  });
  it("offers to add a brand-new name", () => {
    const o = nightPickerOptions(night, club, "Hazem Nabil");
    expect(o.add).toEqual({ name: "Hazem Nabil", error: null });
    expect(o.matches).toEqual([]);
    expect(o.others).toEqual([]);
  });
  it("Enter never picks a player who isn't on tonight's list", () => {
    expect(enterPick(nightPickerOptions(night, club, "omar elsayed"), new Map())).toBeNull();
    // "Ali Hassan" is on tonight's list, but "Mohamed Ahmed Hassan" from the shared list matches too.
    expect(enterPick(nightPickerOptions(night, club, "hassan"), new Map())).toBeNull();
    expect(enterPick(nightPickerOptions(night, club, "ali"), new Map())).toBe(nameKey("Ali Hassan"));
  });
});

describe("nicknames", () => {
  it("format", () => {
    expect(nicknameFormatError("")).toBeNull();
    expect(nicknameFormatError("  awad ")).toBeNull();
    expect(nicknameFormatError("Ahmed 2")).toBeNull();
    expect(nicknameFormatError("22")).toBe("Use English letters and numbers only.");
    expect(nicknameFormatError("Awad!")).toBe("Use English letters and numbers only.");
    expect(nicknameFormatError("Abcdefghijklmnop")).toBe("Keep it to 15 characters.");
  });
  it("unique against nicknames, short forms and names", () => {
    const list = [P("Ahmed Aly", "a1"), { ...P("Ahmed Awad", "a2"), nickname: "Awad" }, P("Omar Elsharkawy", "o1")];
    expect(checkNickname("awad", list, "a1")).toBe("Ahmed Awad already has that nickname.");
    expect(checkNickname("Awad", list, "a2")).toBeNull();
    expect(checkNickname("Ahmed A", list, "a2")).toBe("“Ahmed A.” is Ahmed Aly's short name. Pick another nickname.");
    expect(checkNickname("Omar Elsharkawy", list, "a1")).toBe("That's Omar Elsharkawy's name. Pick another nickname.");
    expect(checkNickname("Aly", list, "a1")).toBeNull();
    expect(checkNickname("", list, "a1")).toBeNull();
  });
  it("displayShort", () => {
    expect(displayShort(P("Ahmed Awad"))).toBe("Ahmed A.");
    expect(displayShort({ ...P("Ahmed Awad"), nickname: "Awad" })).toBe("Awad");
  });
});

describe("searchPlayers", () => {
  const P = (name: string, nickname?: string) => ({ id: name, name, nameKey: nameKey(name), nickname }) as unknown as Player;
  const all = [P("Tarek Omar"), P("Omar Elsharkawy", "Sharko"), P("Ahmed Awad", "Awad"), P("Ahmed Ameer")];
  const found = (typed: string) => searchPlayers(all, typed).map((p) => p.name);

  it("is everyone, in the order given, until something is typed", () => {
    expect(found("")).toEqual(all.map((p) => p.name));
    expect(found("   ")).toEqual(all.map((p) => p.name));
  });
  it("finds any part of the name, however many there are, best first", () => {
    expect(found("omar")).toEqual(["Omar Elsharkawy", "Tarek Omar"]);
    expect(found("Omar El-Sh")).toEqual(["Omar Elsharkawy"]);
    expect(searchPlayers(Array.from({ length: 12 }, (_, i) => P(`Ahmed ${"abcdefghijkl"[i]}`)), "ahmed")).toHaveLength(12);
  });
  it("finds a nickname too, once", () => {
    expect(found("sharko")).toEqual(["Omar Elsharkawy"]);
    expect(found("awad")).toEqual(["Ahmed Awad"]);
  });
  it("finds nobody for a name nobody has, or one typed in Arabic", () => {
    expect(found("zeyad")).toEqual([]);
    expect(found("عمر")).toEqual([]);
  });
});
