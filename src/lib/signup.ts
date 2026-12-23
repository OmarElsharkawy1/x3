import { neededPlayers } from "./nightPlayers";
import { cairoToday } from "./schedule";
import type { Account, Application, Entry, Gender, Match, Side, Tournament } from "./types";

// Player accounts and asking for a place on a night: what each person sees. The rules decide what they may write.

export const SIDE_NAMES: Record<Side, string> = { right: "Right", left: "Left", both: "Both sides" };
export const GENDER_NAMES: Record<Gender, string> = { m: "Male", f: "Female" };

/** Today, for a night: it runs past midnight, so the day changes at 5 AM. */
export const nightToday = (now: Date): string => cairoToday(new Date(now.getTime() - 5 * 3_600_000));

/** Players can ask to join: an organizer opened registration, and the night hasn't started or passed. */
export function isOpen(t: Pick<Tournament, "registration" | "finalizedAt" | "date">, matches: Match[], now: Date): boolean {
  return t.registration === "open" && t.finalizedAt == null && t.date >= nightToday(now)
    && !matches.some((m) => m.score1 != null || m.score2 != null);
}

export const placesLeft = (t: Pick<Tournament, "teamsPerGroup" | "format">, entries: Entry[]): number =>
  Math.max(0, neededPlayers(t) - entries.length);

/** Where someone who isn't running the night stands with it. */
export type JoinStep = "none" | "sign-in" | "sign-up" | "checking" | "refused" | "join" | "asked" | "declined" | "left" | "on-list" | "on-list-paid";

/** `undefined` = this phone doesn't know yet (loading, or no signal): say nothing rather than something wrong. */
export function joinStep({ user, account, open, entry, seat, application }: {
  user: boolean; account: Account | null | undefined; open: boolean; entry: Entry | null; seat: string | null; application: Application | null | undefined;
}): JoinStep {
  if (user && account?.status === "approved") {
    if (seat) return "none"; // "Your matches" has it from here
    if (entry) return entry.paid ? "on-list-paid" : "on-list";
    if (application === undefined) return "none";
    if (application?.status === "applied") return "asked";
    if (application?.status === "declined") return "declined";
    if (!open) return "none";
    return application ? "left" : "join";
  }
  if (!open) return "none";
  if (!user) return "sign-in";
  if (account === undefined) return "none";
  return account === null ? "sign-up" : account.status === "refused" ? "refused" : "checking";
}

/** When it reached the server; one still on its way counts as the newest. */
const askedAt = (a: Application) => (a.askedAt as { toMillis(): number } | null | undefined)?.toMillis() ?? Infinity;

/** A night's requests, the longest waiting first. Someone already on the list has their answer. */
export function requests(applications: Application[], entries: Entry[]): Record<"asked" | "declined" | "left", Application[]> {
  const on = new Set(entries.map((e) => e.id));
  const of = (status: Application["status"]) => applications.filter((a) => a.status === status && !on.has(a.id))
    .sort((a, b) => (askedAt(a) === askedAt(b) ? 0 : askedAt(a) - askedAt(b)));
  return { asked: of("applied"), declined: of("declined"), left: of("left") };
}

/** Two partners who both play right, or both left. */
export const sameSide = (a: Side | undefined, b: Side | undefined): boolean => a !== undefined && a !== "both" && a === b;

/** "9 right · 7 left · 2 both sides · 2 not set"; "" when nobody has said. */
export function sideCounts(sides: (Side | undefined)[]): string {
  const n = (s: Side | undefined) => sides.filter((x) => x === s).length;
  if (n(undefined) === sides.length) return "";
  return ([["right", "right"], ["left", "left"], ["both", "both sides"], [undefined, "not set"]] as const)
    .filter(([s]) => n(s)).map(([s, word]) => `${n(s)} ${word}`).join(" · ");
}
