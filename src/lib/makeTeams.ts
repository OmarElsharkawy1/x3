// Balanced teams from the night's list: strongest with weakest, a right with a left, groups dealt in a zig-zag, recent partners kept apart.
import { sameSide } from "./signup";
import type { SeatPlayers } from "./teamPlayers";
import type { GroupId, Side } from "./types";

export interface Rated { id: string; rating: number; side?: Side }
export interface MadeTeams {
  seats: SeatPlayers;
  /** The lowest and highest team rating (the average of its two players). */
  low: number;
  high: number;
  /** Partners from a recent night it couldn't keep apart. */
  repeats: [string, string][];
  /** Partners who both play right, or both left. */
  sameSide: [string, string][];
}

/** Two partners, whichever way round. */
export const pairKey = (a: string, b: string) => [a, b].sort().join("|");

/** Playing with a recent partner again counts as badly as a team this many points off the average. */
const REPEAT_POINTS = 60;
/** Two rights or two lefts together: worth avoiding, but not at the price of last week's partner. */
const SAME_SIDE_POINTS = 40;
/** Ratings are blurred by up to this much either way, so asking again gives different teams that are as close. */
const BLUR = 15;

/** `n` teams in each of `groups`. More players than places isn't allowed: whoever asks decides who's off the list. */
export function makeTeams(players: Rated[], groups: GroupId[], n: number, recent: Set<string>, random: () => number = Math.random): MadeTeams {
  const real = new Map(players.map((p) => [p.id, p.rating]));
  const order = players.map((p) => ({ ...p, rating: p.rating + (random() * 2 - 1) * BLUR })).sort((a, b) => b.rating - a.rating);
  const teams: [Rated, Rated][] = [];
  for (let i = 0, j = order.length - 1; i < j; i++, j--) teams.push([order[i], order[j]]);
  const alone = order.length % 2 ? order[(order.length - 1) / 2] : null;

  // Trade partners between two teams while it helps.
  const avg = (t: [Rated, Rated]) => (t[0].rating + t[1].rating) / 2;
  const mean = teams.reduce((s, t) => s + avg(t), 0) / (teams.length || 1);
  const again = (t: [Rated, Rated]) => recent.has(pairKey(t[0].id, t[1].id));
  const clash = (t: [Rated, Rated]) => sameSide(t[0].side, t[1].side);
  const cost = (t: [Rated, Rated]) => (avg(t) - mean) ** 2 + (again(t) ? REPEAT_POINTS ** 2 : 0) + (clash(t) ? SAME_SIDE_POINTS ** 2 : 0);
  for (let better = true; better;) {
    better = false;
    for (let i = 0; i < teams.length; i++) {
      for (let j = i + 1; j < teams.length; j++) {
        const [[a, b], [c, d]] = [teams[i], teams[j]];
        for (const [x, y] of [[[a, d], [c, b]], [[a, c], [b, d]]] as [Rated, Rated][][]) {
          if (cost(x) + cost(y) < cost(teams[i]) + cost(teams[j]) - 0.01) {
            teams[i] = x; teams[j] = y; better = true;
            break;
          }
        }
      }
    }
  }

  // A B B A A B …: the strongest team in A, the next two in B, and so on.
  teams.sort((a, b) => avg(b) - avg(a));
  const seats: SeatPlayers = {};
  const dealt: string[] = [];
  for (let slot = 1; slot <= n; slot++) for (const g of slot % 2 ? groups : [...groups].reverse()) dealt.push(`${g}${slot}`);
  dealt.forEach((seat, i) => {
    seats[seat] = teams[i] ? [teams[i][0].id, teams[i][1].id] : i === teams.length && alone ? [alone.id, null] : [null, null];
  });
  const averages = teams.map((t) => (real.get(t[0].id)! + real.get(t[1].id)!) / 2);
  return {
    seats, low: Math.min(...averages), high: Math.max(...averages),
    repeats: teams.filter(again).map(([a, b]) => [a.id, b.id]),
    sameSide: teams.filter(clash).map(([a, b]) => [a.id, b.id]),
  };
}
