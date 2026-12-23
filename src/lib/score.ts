// Typing scores with a thumb, in the dark: what a key means in a box that already holds a number.

/**
 * What the box should hold after a key. The first key after opening a box that has a score replaces the score: the app
 * selects the old number, and some phones drop that selection, which would make a 4 and a 5 into 45. After the first
 * key (`fresh` is false) typing adds digits as usual.
 */
export function typedScore(before: string, raw: string, fresh: boolean): string {
  if (!fresh || !before || raw.length !== before.length + 1) return raw;
  if (raw.startsWith(before)) return raw.slice(-1);
  if (raw.endsWith(before)) return raw[0];
  return raw;
}

/** More games than anyone wins in one match: nearly always two keys typed as one number. */
export const unlikelyScore = (v: number | null) => v !== null && v > 15;
