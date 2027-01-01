import type { Player } from "./types";

/**
 * Two names that are one person: which stays and which goes, or why they can't be joined. The one with rated matches stays
 * (its ranking is worked out from them), else `b`, the one picked. `canRemove`: one of your clubs added the name.
 */
export function keepAndDrop(a: Player, b: Player, canRemove: (p: Player) => boolean): { keep: Player; drop: Player } | { error: string } {
  if (a.uid && b.uid) return { error: `${a.name} and ${b.name} both have an account. Disconnect the one they don't use first.` };
  const extra = [a, b].filter((p) => p.ratedMatches === 0);
  if (!extra.length) return { error: `${a.name} and ${b.name} both have rated matches, so they can't be merged.` };
  const drop = extra.find(canRemove);
  return drop ? { keep: drop === a ? b : a, drop } : { error: `${extra[0].name} was added by another club. Ask one of its organizers to do this.` };
}
