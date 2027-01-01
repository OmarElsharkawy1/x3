// What happens to a picture once it's drawn: the phone's share sheet, or a download.

export const canShareFile = (file: File): boolean => Boolean((navigator as any).canShare?.({ files: [file] }));

/** The phone's share sheet (WhatsApp, Save Image…). Closing it without choosing isn't a failure. */
export async function shareFile(file: File): Promise<"shared" | "cancelled" | "failed"> {
  try { await (navigator as any).share({ files: [file], title: file.name }); return "shared"; }
  catch (e: any) { return e?.name === "AbortError" ? "cancelled" : "failed"; }
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** In one tap: the share sheet on phones, a download elsewhere. */
export async function shareOrDownload(file: File): Promise<"shared" | "cancelled" | "downloaded"> {
  if (canShareFile(file)) {
    const r = await shareFile(file);
    if (r !== "failed") return r;
  }
  downloadFile(file);
  return "downloaded";
}
