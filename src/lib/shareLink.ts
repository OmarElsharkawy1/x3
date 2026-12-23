/** Opens the phone's share sheet; where there's none, copies the text and says so with flash. */
async function share(data: ShareData, copy: string, copied: string, flash: (msg: string) => void) {
  if (navigator.share) {
    try { await navigator.share(data); return; } catch (e) { if ((e as Error)?.name === "AbortError") return; /* closed the sheet; else copy */ }
  }
  try { await navigator.clipboard.writeText(copy); flash(copied); } catch { flash("Couldn't share or copy from this browser."); }
}

export const shareLink = (url: string, title: string, text: string, flash: (msg: string) => void) =>
  share({ title, text, url }, url, "Link copied", flash);

/** A message to paste into a chat, like the night's list. */
export const shareText = (text: string, flash: (msg: string) => void) => share({ text }, text, "List copied", flash);
