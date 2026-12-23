import { useEffect, useState } from "react";
import type { Match, Team, Tournament } from "../../lib/types";
import type { Labels } from "./shared";

export type NightImage = "schedule" | "results";

/** Draws a night's schedule or results and opens the share sheet (or downloads it). `busy` is the one being drawn. */
export function useNightImage(t: Tournament, teams: Team[], matches: Match[], labels: Labels, flash: (m: string) => void) {
  const [busy, setBusy] = useState<null | NightImage>(null);
  // The drawing code loads just after the page, so the share sheet opens within the tap (iPhones refuse it later).
  useEffect(() => { const id = setTimeout(() => void import("../../lib/exportImage").catch(() => {}), 1500); return () => clearTimeout(id); }, []);
  const share = async (kind: NightImage) => {
    setBusy(kind);
    try {
      const { renderResultsImage, renderScheduleImage, shareOrDownload } = await import("../../lib/exportImage");
      const blob = await (kind === "results" ? renderResultsImage : renderScheduleImage)(t, teams, matches, labels);
      const r = await shareOrDownload(blob, `${t.name.replace(/[^\w-]+/g, "-")}-${kind}.png`);
      if (r === "downloaded") flash("Image saved");
    } catch (e) { console.error(e); flash("Couldn't make the image. Try again."); }
    finally { setBusy(null); }
  };
  return { busy, share };
}
