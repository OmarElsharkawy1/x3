import type { Entry, Team, TeamsPerGroup, Tournament } from "./types";

/** Two players a team: 16 for 8 teams, 20 for 10, 24 for the cup. */
export function neededPlayers(t: Pick<Tournament, "teamsPerGroup" | "format">): number {
  return t.format === "cup12" ? 24 : t.teamsPerGroup * 4;
}

/** Seats this night uses: on an 8-team night, seat 5 of each group is unused. */
const inUse = (teams: Team[], n: TeamsPerGroup) => teams.filter((x) => x.slot <= n);

/** The seat a player is on tonight ("A1"), or null. */
export function seatOf(teams: Team[], n: TeamsPerGroup, playerId: string): string | null {
  return inUse(teams, n).find((x) => x.playerIds?.includes(playerId))?.id ?? null;
}

/** An old night with typed team names and no players: it has no list (and gets none). */
export function isTypedNight(teams: Team[], n: TeamsPerGroup, entries: Entry[]): boolean {
  if (entries.length) return false;
  const used = inUse(teams, n);
  return used.some((x) => x.name) && used.every((x) => !x.playerIds?.length);
}

/** Whether any team is made: a player, or an old typed name, on a seat this night uses. */
export const hasTeams = (teams: Team[], n: TeamsPerGroup) => inUse(teams, n).some((x) => x.playerIds?.length || x.name);

/** Every team this night uses has its two players (or an old typed name): there's a whole schedule to share. */
export function teamsFull(teams: Team[], n: TeamsPerGroup): boolean {
  const used = inUse(teams, n);
  return used.length > 0 && used.every((x) => (x.playerIds?.length ? x.playerIds.length === 2 : Boolean(x.name)));
}

export interface NightRow { id: string; name: string; paid: boolean; seat: string | null }

/** The list as shown: by name, a deleted player last as "Unknown player". */
export function nightRows(entries: Entry[], names: Map<string, string>, teams: Team[], n: TeamsPerGroup): NightRow[] {
  const rows = entries.map((e) => ({ id: e.id, name: names.get(e.id) ?? "", paid: e.paid === true, seat: seatOf(teams, n, e.id) }));
  rows.sort((a, b) => (!a.name !== !b.name ? (a.name ? -1 : 1) : a.name.localeCompare(b.name)));
  return rows.map((r) => ({ ...r, name: r.name || "Unknown player" }));
}
