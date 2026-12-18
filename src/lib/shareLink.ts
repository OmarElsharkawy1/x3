/** Opens the phone's share sheet for a link; where there's none, copies it and says so with flash. */
export async function shareLink(url: string, title: string, text: string, flash: (msg: string) => void) {
  const nav = navigator as any;
  if (nav.share) { try { await nav.share({ title, text, url }); return; } catch { /* fall through */ } }
  try { await navigator.clipboard.writeText(url); flash("Link copied"); } catch { prompt("Copy this link", url); }
}
