// Player names: English only, unique within a club by their key.
import type { Player } from "./types";

/**
 * Trim, collapse spaces, capitalize the first letter of each word; the rest stays as typed ("McDonald").
 * iPhone "smart punctuation" types ’ for ' and – for -: those become the plain characters.
 */
export function tidyName(raw: string): string {
  return raw
    .replace(/[‘’ʼ`´]/g, "'")
    .replace(/[‐‑‒–—]/g, "-")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** What "the same name" means: lower-case, letters and digits only. firestore.rules checks the same rule. */
export const nameKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** An error message for the person typing, or null when the name can be saved. */
export function checkName(raw: string): string | null {
  const name = tidyName(raw);
  if (!name) return "Type a name.";
  if (!/^[A-Za-z .'-]+$/.test(name)) return "Use English letters only.";
  if (name.length > 40) return "Keep it to 40 characters.";
  if (name.split(" ").filter((w) => /[A-Za-z]/.test(w)).length < 2) return "Add a family name, like Omar Elsharkawy.";
  return null;
}

/** "Omar Elsharkawy" → "Omar E.": first word plus the last word's initial. */
export function shortName(name: string): string {
  const words = name.split(" ").filter(Boolean);
  if (words.length < 2) return name;
  const initial = words[words.length - 1].replace(/[^A-Za-z]/g, "").charAt(0).toUpperCase();
  return initial ? `${words[0]} ${initial}.` : words[0];
}

/** Nicknames: English letters and digits (with spaces and . ' -), at least one letter, up to 15. Empty = none. */
export function nicknameFormatError(raw: string): string | null {
  const nick = tidyName(raw);
  if (!nick) return null;
  if (!/^[A-Za-z0-9 .'-]+$/.test(nick) || !/[A-Za-z]/.test(nick)) return "Use English letters and numbers only.";
  if (nick.length > 15) return "Keep it to 15 characters.";
  return null;
}

/**
 * An error for the person typing, or null when the nickname can be saved. The shared list is the check: a nickname
 * may not read as another player's nickname, short form or name.
 */
export function checkNickname(raw: string, players: Player[], selfId: string): string | null {
  const format = nicknameFormatError(raw);
  if (format) return format;
  const k = nameKey(tidyName(raw));
  if (!k) return null;
  for (const p of players) {
    if (p.id === selfId) continue;
    if (p.nickname && nameKey(p.nickname) === k) return `${p.name} already has that nickname.`;
    const s = shortName(p.name);
    if (nameKey(s) === k) return `“${s}” is ${p.name}'s short name. Pick another nickname.`;
    if (p.nameKey === k) return `That's ${p.name}'s name. Pick another nickname.`;
  }
  return null;
}

/** What the schedule shows for a player: their nickname, else "Ahmed A.". */
export const displayShort = (p: Player): string => p.nickname || shortName(p.name);

export interface PickerOptions {
  /** Ranked, at most 6. */
  matches: Player[];
  /** "Did you mean", at most 3, never repeats a match. */
  similar: Player[];
  /** null when nothing is typed or the name already exists. */
  add: { name: string; error: string | null } | null;
}

const MAX_MATCHES = 6;
const MAX_SIMILAR = 3;

/** Keys of each word, so "Karim Omar" can be found from "omar". */
export const wordKeys = (name: string) => name.split(" ").map(nameKey).filter(Boolean);

/** 0: the name starts with it; 1: a later word starts with it; 2: it's inside a word; -1: no match. */
function rank(p: Player, key: string): number {
  if (p.nameKey.startsWith(key)) return 0;
  const words = wordKeys(p.name);
  for (let i = 1; i < words.length; i++) if (words.slice(i).join("").startsWith(key)) return 1;
  return p.nameKey.includes(key) ? 2 : -1;
}

export function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** The same word, but for one letter in a longer one: Mohamed, Mohammed. */
const sameWord = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && editDistance(a, b) <= 1);
/** The same, or one is the other cut short: Shafy and Abdelshafy, Sharkawy and Elsharkawy. */
const sameFamily = (a: string, b: string) => sameWord(a, b) || (Math.min(a.length, b.length) >= 4 && (a.endsWith(b) || b.endsWith(a)));

/**
 * Close to the typed name: a spelling within 2 edits; or the same first name with the same family name (or one cut short),
 * with their nickname, or with only names added ("Mohamed Abdelshafy Ahmed").
 */
export function isSimilar(p: Player, key: string, typedWords: string[]): boolean {
  if (editDistance(p.nameKey, key) <= 2) return true;
  const words = wordKeys(p.name);
  if (typedWords.length < 2 || words.length < 2 || !sameWord(words[0], typedWords[0])) return false;
  if (sameFamily(words[words.length - 1], typedWords[typedWords.length - 1])) return true;
  const nick = nameKey(p.nickname ?? "");
  if (nick.length > 2 && typedWords.includes(nick, 1)) return true;
  const [few, many] = words.length <= typedWords.length ? [words, typedWords] : [typedWords, words];
  return few.every((w) => many.some((m) => sameFamily(m, w)));
}

/** `limit` caps the matches: 6 in the picker, Infinity in a search of the whole list. */
export function pickerOptions(players: Player[], typed: string, limit = MAX_MATCHES): PickerOptions {
  const key = nameKey(typed);
  if (!key) return { matches: [], similar: [], add: null };

  const matches = players
    .map((p) => ({ p, r: rank(p, key) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.p.name.localeCompare(b.p.name))
    .slice(0, limit)
    .map((x) => x.p);

  if (players.some((p) => p.nameKey === key)) return { matches, similar: [], add: null };

  const shown = new Set(matches.map((p) => p.id));
  const typedWords = wordKeys(tidyName(typed));
  const similar = players
    .filter((p) => !shown.has(p.id) && isSimilar(p, key, typedWords))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, MAX_SIMILAR);

  return { matches, similar, add: { name: tidyName(typed), error: checkName(typed) } };
}

/** Who a new full name could already be, to ask "Are you…?" before it's added. Nobody when the name itself is on the list. */
export function mightBe(players: Player[], name: string): Player[] {
  const o = pickerOptions(players, name);
  return o.add ? [...o.matches, ...o.similar].slice(0, MAX_SIMILAR) : [];
}

/** The search box over a whole list (Players, a club's ranking): by any part of the name, best first, then by nickname. Everyone, as given, until something is typed. */
export function searchPlayers(players: Player[], typed: string): Player[] {
  if (!typed.trim()) return players;
  const key = nameKey(typed);
  if (!key) return []; // Arabic, say: names here are in English letters
  const byName = pickerOptions(players, typed, Infinity).matches;
  return [...byName, ...players.filter((p) => p.nickname && nameKey(p.nickname).startsWith(key) && !byName.includes(p))];
}

const MAX_OTHERS = 4;

/**
 * A team box on a night with a list: `matches` are tonight's players; `others` are players on the
 * shared list who aren't on tonight's list yet. Did-you-mean and "+ Add" are judged against everyone.
 */
export function nightPickerOptions(night: Player[], all: Player[], typed: string): PickerOptions & { others: Player[] } {
  const onNight = new Set(night.map((p) => p.id));
  const mine = pickerOptions(night, typed);
  const others = pickerOptions(all.filter((p) => !onNight.has(p.id)), typed, MAX_OTHERS).matches;
  const wide = pickerOptions(all, typed);
  const shown = new Set([...mine.matches, ...others].map((p) => p.id));
  return { matches: mine.matches, others, similar: wide.similar.filter((p) => !shown.has(p.id)), add: wide.add };
}

/**
 * Who Enter (the keyboard's Done) picks: the only free match, or nobody.
 * Never while the typed text could be added as a new player: "Omar Ali" isn't "Omar Alieldin";
 * and never while someone not on tonight's list matches too.
 */
export function enterPick(o: PickerOptions & { others?: Player[] }, taken: Map<string, string>): string | null {
  if (o.add && !o.add.error) return null;
  if (o.others?.length) return null;
  const free = o.matches.filter((p) => !taken.has(p.id));
  return free.length === 1 ? free[0].id : null;
}
