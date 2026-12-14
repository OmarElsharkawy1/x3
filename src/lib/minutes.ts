/** Match length limits, in minutes. */
export const MIN_MINUTES = 5, MAX_MINUTES = 90;

/** The length the typed text means, or null while it isn't a whole number from 5 to 90 yet (like the "3" of 35). */
export function minutesFromText(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const n = Number(text);
  return n >= MIN_MINUTES && n <= MAX_MINUTES ? n : null;
}

/** The length once you leave the box: raised to 5 or lowered to 90, and an empty box keeps `last`. */
export function settleMinutes(text: string, last: number): number {
  if (!/^\d+$/.test(text.trim())) return last;
  return Math.max(MIN_MINUTES, Math.min(MAX_MINUTES, Number(text)));
}
