// The night's list, to and from a WhatsApp message.
import { checkName, isSimilar, nameKey, shortName, tidyName, wordKeys } from "./names";
import { nightDate, slotTime } from "./schedule";
import type { Player, Tournament } from "./types";

/** "[24/12/2026, 9:14 PM] Omar: " or "24/12/2026, 9:14 pm - Omar: ", in front of each message copied from a chat. */
const CHAT = /^\[?\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?,?\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?\]?\s*(?:-\s*)?[^:]{1,40}:\s*/i;
const NUMBER = /^[*_]?\s*[\d٠-٩]{1,3}(?:\s*[.)\-–—]\s*|\s+|$)/;
const BULLET = /^\s*[-–—•*·▪●]+\s*/;

/** The names in a pasted message, as typed, in order. Headings are skipped when the names are numbered. */
export function parseNames(text: string): string[] {
  const lines = text
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "") // direction marks WhatsApp adds
    .replace(/((?:\d\uFE0F?\u20E3)+)/g, (m) => `${m.replace(/\D/g, "")}. `) // 1️⃣
    .split(/\r?\n/)
    .map((l) => l.trim().replace(CHAT, ""))
    .filter(Boolean);
  const numbered = lines.filter((l) => NUMBER.test(l));
  const seen = new Set<string>();
  return (numbered.length > 1 ? numbered : lines)
    .flatMap((l) => l.replace(NUMBER, "").replace(BULLET, "")
      .replace(/\([^)]*\)|\[[^\]]*\]/g, " ") // notes: "(paid)"
      .split(/\s+(?:and|with|w\/)\s+|\s[-–—]\s|[&+/,;]/i))
    .map((n) => n
      .replace(/[^\p{L}\p{M}\p{N} .'‘’ʼ`´‐‑‒–—-]/gu, " ") // ticks, emoji
      .replace(/[‘’ʼ`´]/g, "'")
      .replace(/\s+(?:not\s+)?(?:paid|confirmed|done)\s*$/i, "")
      .replace(/\s+/g, " ").replace(/^[\s.'\-–—]+|[\s.'\-–—]+$/g, ""))
    .filter((n) => {
      if (!/\p{L}/u.test(n)) return false;
      if (!n.includes(" ")) return true; // two people can both be "Omar"
      const k = nameKey(n) || n;
      return !seen.has(k) && Boolean(seen.add(k));
    });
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

export function matchName(typed: string, players: Player[]): PastedName {
  const none = { typed, pick: null, sure: false, options: [], newName: null, why: null };
  const key = nameKey(typed);
  const error = checkName(typed);
  if (!key) return { ...none, why: error };
  const exact = players.find((p) => p.nameKey === key) ?? players.find((p) => p.nickname && nameKey(p.nickname) === key);
  if (exact) return { ...none, pick: exact.id, sure: true, options: [exact] };

  const words = wordKeys(tidyName(typed));
  const full = !error && words[words.length - 1].length > 1; // "Omar E." is short for someone, not a new name
  const fits = (p: Player) => p.nameKey.startsWith(key) || nameKey(shortName(p.name)) === key
    || wordKeys(p.name).slice(1).some((w) => w.startsWith(key)) || (full && isSimilar(p, key, words));
  const options = players.filter(fits).sort((a, b) => a.name.localeCompare(b.name));
  return {
    ...none, options,
    pick: !full && options.length === 1 ? options[0].id : null,
    newName: full ? tidyName(typed) : null,
    why: !options.length && !full ? error ?? "Type the full family name." : null,
  };
}

/** The list as a WhatsApp message (paid ticks are public: Omar's decision, they encourage paying). */
export function listText(t: Pick<Tournament, "name" | "date" | "startTime">, rows: { name: string; paid: boolean }[], url: string): string {
  return [
    `*${t.name}*`, `${nightDate(t.date)}, ${slotTime(t.startTime, 0, 0)}`, "",
    ...rows.map((r, i) => `${i + 1}. ${r.name}${r.paid ? " ✅" : ""}`), "",
    `Paid ✅ ${rows.filter((r) => r.paid).length} of ${rows.length}`, url,
  ].join("\n");
}
