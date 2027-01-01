import { useEffect, useRef, useState } from "react";
import { shareOrDownload } from "../../lib/imageFile";
import type { Match, Team, Tournament } from "../../lib/types";
import type { Labels } from "./shared";

export type NightImage = "schedule" | "results";

/**
 * Draws a night's schedule or results: `open` to look at it (`made`, for ImageViewer), `share` to send it in one tap.
 * `busy` is the one being drawn.
 */
export function useNightImage(t: Tournament, teams: Team[], matches: Match[], labels: Labels, flash: (m: string) => void) {
  const [busy, setBusy] = useState<null | NightImage>(null);
  const [made, setMade] = useState<null | { kind: NightImage; file: File }>(null);
  const tile = useRef<HTMLElement | null>(null);
  // The drawing code loads just after the page, so the share sheet opens within the tap (iPhones refuse it later).
  useEffect(() => { const id = setTimeout(() => void import("../../lib/exportImage").catch(() => {}), 1500); return () => clearTimeout(id); }, []);
  const make = async (kind: NightImage, then: (file: File) => unknown) => {
    setBusy(kind);
    try {
      const { renderResultsImage, renderScheduleImage } = await import("../../lib/exportImage");
      const blob = await (kind === "results" ? renderResultsImage : renderScheduleImage)(t, teams, matches, labels);
      await then(new File([blob], `${t.name.replace(/[^\w-]+/g, "-")}-${kind}.png`, { type: "image/png" }));
    } catch (e) { console.error(e); flash("Couldn't make the image. Try again."); }
    finally { setBusy(null); }
  };
  return {
    busy, made,
    share: (kind: NightImage) => make(kind, async (file) => { if (await shareOrDownload(file) === "downloaded") flash("Image saved"); }),
    open: (kind: NightImage, from: HTMLElement) => { tile.current = from; return make(kind, (file) => setMade({ kind, file })); },
    close: () => { setMade(null); tile.current?.focus(); },
  };
}
