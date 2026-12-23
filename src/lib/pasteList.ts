// The night's list, to and from a WhatsApp message.
import { checkName, editDistance, isSimilar, nameKey, shortName, tidyName, wordKeys } from "./names";
import { nightDate, slotTime } from "./schedule";
import type { Player, Tournament } from "./types";

/** "[24/12/2026, 9:14 PM] Omar: " or "24/12/2026, 9:14 pm - Omar: ", in front of each message copied from a chat. */
const CHAT = /^\[?\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?,?\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?\]?\s*(?:-\s*)?[^:]{1,40}:\s*/i;
const NUMBER = /^[*_]?\s*[\d٠-٩]{1,3}(?:\s*[.)\-–—]\s*|\s+|$)/;
/** "9 PM" and "300 EGP" start with a number too: when the names are numbered "1.", those aren't names. */
const DOTTED = /^[*_]?\s*[\d٠-٩]{1,3}\s*[.)\-–—]/;
const BULLET = /^\s*[-–—•*·▪●]+\s*/;
const BETWEEN = /\s+(?:and|with|w\/|vs?\.?|و)\s+|\s[-–—]\s|[&+/,;]/i;
const PLACE = /^(?:court|team|group)\s*\w{1,2}\s*[:.)-]\s*/i; // "Court 1: Ali & Omar"
const PHONE = /\+?\d[\d\s-]{7,}\d/g;

/** playing: in. reserve: on a waiting list, or "maybe". out: cancelled or struck through. */
export type Standing = "playing" | "reserve" | "out";
const word = (list: string) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${list})(?![\\p{L}\\p{M}])`, "giu");
const OUT = word("cancell?ed|canceling|cancelling|cancel|dropped out|dropped|withdrew|injured|absent|not (?:coming|playing|joining)|(?:can'?t|cannot|won'?t) (?:come|make it|make|play|join)|out|اعتذر\\p{L}*|معتذر\\p{L}*|مش جاي\\p{L}*|مش هيجي|كنسل|ملغي|[اأ]?لغى");
const OUT_MARK = /[❌✖🚫⛔]/u;
const RESERVE = word("reserves?|waiting(?: list)?|waitlist|stand ?by|subs?|substitute|maybe|not sure|tbc|احتياط\\p{L}*|انتظار");
const UNPAID = word("(?:not|hasn'?t|didn'?t) (?:paid|pay|yet)|unpaid|مدفعش");
const PAID = word("paid|دفع");
const PAID_MARK = /[✅✔☑💰💵💸💳]/u;
const GUEST = /\+\s*([1-3])(?![\d\p{L}])|\bplus one\b|\+\s*(?:a\s+)?(?:guest|friend)\b/iu;

/** Lines of their own that say who the names under them are. After a colon or a dash, names can follow on the line. */
const HEADINGS: [Standing, RegExp][] = [
  ["reserve", /^(?:the\s+)?(?:reserves?|waiting(?:\s*list)?|wait\s*list|stand\s?by|subs?|substitutes?|backups?|extras?|(?:قائمة\s+)?(?:ال)?(?:احتياط\p{L}*|انتظار))(?![\p{L}])/iu],
  ["out", /^(?:out|cancell?ed|cancellations?|not\s+(?:coming|playing)|apolog(?:y|ies)|excused|(?:ال)?(?:معتذر|اعتذار)\p{L}*)(?![\p{L}])/iu],
  ["playing", /^(?:the\s+)?(?:players?|playing|confirmed|main(?:\s*list)?|in|(?:ال)?(?:أساسي|اساسي|مؤكد|لاعب)\p{L}*)(?![\p{L}])/iu],
];
/** A line with no number and one of these is about the night, not a person. */
const ABOUT = word("hi|hello|hey|guys|today|tonight|tomorrow|see you|padel|tournament|list|courts?|night|am|pm|egp|pounds?|pay|payment|instapay|please|pls|location|fees?|deadline|players?|teams?|sun|mon|tue|wed|thu|fri|sat|(?:sun|mon|tues|wednes|thurs|fri|satur)day");

export interface ReadName { typed: string; standing: Standing; paid: boolean; /** Someone's "+1": a player with no name. */ guest: boolean }

const clean = (s: string) => s
  .replace(/[^\p{L}\p{M}\p{N} .'‐‑‒–—-]/gu, " ") // ticks, emoji
  .replace(/\s+/g, " ").replace(/^[\s.'\-–—]+|[\s.'\-–—]+$/g, "");

/** The people on one line, with what the line says about them. */
function namesOn(line: string, section: Standing): ReadName[] {
  // Struck through: "~Ali~", or a line drawn through each letter. Every name inside gets a mark that survives the split.
  let s = line.replace(/~([^~]+)~/g, (_, x: string) => `\u0001${x.replace(new RegExp(BETWEEN, "gi"), (sep) => `${sep}\u0001`)}`);
  if (s.includes("\u0336")) s = s.replace(/[^&+/,;]*\u0336[^&+/,;]*/g, (x) => `\u0001${x.replace(/\u0336/g, "")}`);
  const out = OUT_MARK.test(s) || s.search(OUT) >= 0;
  const reserve = s.search(RESERVE) >= 0 || /\p{L}\s*\?/u.test(s); // "Ali?"
  const paid = s.search(UNPAID) < 0 && (PAID_MARK.test(s) || s.search(PAID) >= 0);
  const guest = s.match(GUEST);
  const rest = s.replace(guest?.[0] ?? "\u0000", " ").replace(/\([^)]*\)|\[[^\]]*\]/g, " ").replace(PHONE, " ")
    .replace(OUT, " ").replace(RESERVE, " ").replace(UNPAID, " ").replace(PAID, " ").replace(word("confirmed|done"), " ");
  const people = rest.split(BETWEEN).flatMap((x): ReadName[] => {
    const typed = clean(x);
    if (!/\p{L}/u.test(typed) || /^[ap]\.?m$/i.test(typed)) return [];
    return [{ typed, standing: out || x.includes("\u0001") ? "out" : reserve ? "reserve" : section, paid, guest: false }];
  });
  const host = people.at(-1);
  if (guest && host) for (let i = 0; i < Number(guest[1] ?? 1); i++) people.push({ ...host, typed: `${host.typed}'s +1`, paid: false, guest: true });
  return people;
}

/**
 * The names in a pasted message, as typed, in order, and the lines that weren't read as names. When the names are
 * numbered, a line without a number is skipped, unless `isPlayer` knows it.
 */
export function parseList(text: string, isPlayer: (typed: string) => boolean = () => false): { names: ReadName[]; skipped: string[] } {
  const lines = text
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "") // direction marks WhatsApp adds
    .replace(/((?:\d\uFE0F?\u20E3)+)/g, (m) => `${m.replace(/\D/g, "")}. `) // 1️⃣
    .replace(/🔟/gu, "10. ")
    .replace(/[‘’ʼ`´]/g, "'")
    .split(/\r?\n/)
    .map((l) => l.trim().replace(CHAT, ""))
    .filter((l) => /\p{L}/u.test(l) && !/^https?:\/\//.test(l));
  const dotted = lines.filter((l) => DOTTED.test(l)).length > 1;
  const numbered = (l: string) => (dotted ? DOTTED : NUMBER).test(l);
  const anyNumbers = lines.filter(numbered).length > 1;

  // Each heading starts a section; whether its names are numbered is judged within it.
  const sections: { standing: Standing; lines: string[] }[] = [{ standing: "playing", lines: [] }];
  for (const l of lines) {
    const plain = clean(l.replace(/[:(].*$/, "")).replace(/[\d\s.-]+$/, "");
    const head = numbered(l) ? undefined : HEADINGS.find(([, r]) => r.test(plain));
    const alone = head && plain.replace(head[1], "").trim() === "";
    if (!head || !alone) { sections.at(-1)!.lines.push(l); continue; }
    const after = l.match(/[:]\s*(.*)$/)?.[1] ?? "";
    sections.push({ standing: head[0], lines: /\p{L}/u.test(after) ? [after] : [] });
  }

  const names: ReadName[] = [];
  const skipped: string[] = [];
  for (const { standing, lines: ls } of sections) {
    const strict = anyNumbers && ls.some(numbered);
    for (const l of ls) {
      const isNumbered = strict && numbered(l);
      const people = namesOn(l.replace(NUMBER, "").replace(BULLET, "").replace(PLACE, ""), standing);
      const known = people.some((n) => isPlayer(n.typed));
      if (people.length && (isNumbered || known || (!strict && l.search(ABOUT) < 0))) names.push(...people);
      else if (!isNumbered || people.length) skipped.push(l.replace(/[^\p{L}\p{M}\p{N}\p{P} ]/gu, "").replace(/[*_~]/g, "").replace(/\s+/g, " ").trim());
    }
  }
  return { names, skipped };
}

export interface PastedName {
  typed: string;
  /** The player it is, or null: whoever pasted has to choose. */
  pick: string | null;
  /** true: the whole name or the nickname. false: a guess worth a look. */
  sure: boolean;
  /** Players it could be, by name. */
  options: Player[];
  /** What it'd be called as a new player. Never picked by itself: a misspelling would put someone on the shared list twice. */
  newName: string | null;
  /** Why it can't be a new player, when nobody on the list fits either. */
  why: string | null;
}

/** Words without El/Al in front, which people leave out: "Omar El-Sharkawy" and "Omar Sharkawy" → omar, sharkawy. */
const bare = (name: string) => wordKeys(name.replace(/-/g, " ")).filter((w) => w !== "el" && w !== "al").map((w) => w.replace(/^(?:el|al)(?=.{4})/, ""));

export function matchName(typed: string, players: Player[]): PastedName {
  const none = { typed, pick: null, sure: false, options: [], newName: null, why: null };
  const key = nameKey(typed);
  const error = checkName(typed);
  if (!key) return { ...none, why: error };
  const exact = players.find((p) => p.nameKey === key) ?? players.find((p) => p.nickname && nameKey(p.nickname) === key);
  if (exact) return { ...none, pick: exact.id, sure: true, options: [exact] };

  const words = wordKeys(tidyName(typed));
  const full = !error && words[words.length - 1].length > 1; // "Omar E." is short for someone, not a new name
  const plain = bare(tidyName(typed)).join("");
  const byName = (a: Player, b: Player) => a.name.localeCompare(b.name);
  const fits = (p: Player) => p.nameKey.startsWith(key) || nameKey(shortName(p.name)) === key
    || wordKeys(p.name).slice(1).some((w) => w.startsWith(key)) || (full && isSimilar(p, key, words))
    || bare(p.name).join("") === plain || (!full && plain.length > 2 && bare(p.name).some((w) => w.startsWith(plain)));
  let options = players.filter(fits).sort(byName);
  const same = players.filter((p) => bare(p.name).join("") === plain); // the whole name, but for an El
  const pick = full ? (same.length === 1 ? same[0].id : null) : options.length === 1 ? options[0].id : null;
  if (!options.length && words.length === 1 && key.length > 3) { // one misspelt word: offered, never picked
    options = players.filter((p) => bare(p.name).some((w) => editDistance(w, plain) <= (plain.length > 5 ? 2 : 1))).sort(byName);
  }
  return {
    ...none, options, pick,
    newName: full ? tidyName(typed) : null,
    why: !options.length && !full ? error ?? "Type the full family name." : null,
  };
}

export type PastedRow = PastedName & { standing: Standing; paid: boolean };
export interface PastedList {
  rows: PastedRow[];
  /** Lines not read as names. */
  skipped: string[];
  /** People the message names twice: they count once. */
  twice: string[];
}

/** A pasted message, read against the player list. */
export function readList(text: string, players: Player[]): PastedList {
  const { names, skipped } = parseList(text, (typed) => matchName(typed, players).pick !== null);
  const rows: PastedRow[] = [];
  const twice: string[] = [];
  const at = new Map<string, PastedRow>();
  for (const { typed, standing, paid, guest } of names) {
    const m = guest ? { typed, pick: null, sure: false, options: [], newName: null, why: null } : matchName(typed, players);
    const row: PastedRow = { ...m, standing, paid };
    // Two people can both be "Omar", so only a sure match or a whole name counts as the same person.
    const id = m.sure ? m.pick! : typed.includes(" ") && !guest ? nameKey(typed) || typed : null;
    const first = id ? at.get(id) : undefined;
    if (!first) { rows.push(row); if (id) at.set(id, row); continue; }
    if (first.standing === standing) twice.push(first.typed);
    first.paid ||= paid;
    if (standing === "out" || first.standing === "out") first.standing = "out"; // whoever wrote "out" knew more
    else if (standing === "playing") first.standing = "playing";
  }
  // "Hagar" isn't a guess for Hagar Mohammed when Hagar Mohammed is on the message too.
  const taken = new Set(rows.filter((r) => r.sure).map((r) => r.pick));
  for (const r of rows) if (!r.sure && r.pick) { if (taken.has(r.pick)) r.pick = null; else taken.add(r.pick); }
  return { rows, skipped, twice };
}

/** The list as a WhatsApp message (paid ticks are public: Omar's decision, they encourage paying). */
export function listText(t: Pick<Tournament, "name" | "date" | "startTime">, rows: { name: string; paid: boolean }[], url: string): string {
  return [
    `*${t.name}*`, `${nightDate(t.date)}, ${slotTime(t.startTime, 0, 0)}`, "",
    ...rows.map((r, i) => `${i + 1}. ${r.name}${r.paid ? " ✅" : ""}`), "",
    `Paid ✅ ${rows.filter((r) => r.paid).length} of ${rows.length}`, url,
  ].join("\n");
}
