/**
 * The clubs a user record lists. Records from before the club switcher have
 * only `clubId`; newer ones list every club in `clubIds`, with `clubId` the
 * one the app opens on.
 */
export function clubIdsOf(u: { clubId?: string | null; clubIds?: string[] } | undefined): string[] {
  const out: string[] = [];
  for (const id of [...(u?.clubIds ?? []), u?.clubId]) if (id && !out.includes(id)) out.push(id);
  return out;
}
