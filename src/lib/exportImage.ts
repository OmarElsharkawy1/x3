import { endTime, ROUNDS, slotTime } from "./schedule";
import { bracket } from "./standings";
import { labelFor, type TeamLabel } from "./teamPlayers";
import type { Match, Team, Tournament } from "./types";

// Fixed print palette (brand colors), independent of the app theme.
const C = {
  bg: "#F5F5F2", card: "#FFFFFF", line: "#E2E0D8", fg: "#0B1426", muted: "#5E6675",
  navy: "#0B1426", gold: "#D4AF5A", A: "#2F6FB5", B: "#7A4FB5", C: "#0E8A7D", D: "#B45F24", band: "#EEEDE6",
};
const DISP = 'Montserrat, "Arial Narrow", Arial, sans-serif';
const BODY = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';

function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number, size: number, weight: string, fam: string) {
  let s = size;
  for (; s > 13; s--) {
    ctx.font = `${weight} ${s}px ${fam}`;
    if (ctx.measureText(text).width <= maxW) return text;
  }
  ctx.font = `${weight} ${s}px ${fam}`;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t + "…";
}

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function renderScheduleImage(t: Tournament, teams: Team[], matches: Match[], labels: Record<string, TeamLabel>): Promise<Blob> {
  try {
    await Promise.all([
      document.fonts.load(`800 64px Montserrat`),
      document.fonts.load(`700 28px Montserrat`),
      document.fonts.load(`600 20px Inter`),
      document.fonts.load(`500 17px Inter`),
    ]);
  } catch { /* fall back to system fonts */ }

  const n = t.teamsPerGroup;
  const name = (id: string | null) => labelFor(labels, id)?.short ?? "";
  const W = 1080, P = 56;
  const c = document.createElement("canvas");
  c.width = W; c.height = 4000;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, c.height);

  // Header band
  ctx.fillStyle = C.navy; ctx.fillRect(0, 0, W, 190);
  let y = P;
  ctx.fillStyle = "#fff"; ctx.font = `800 64px ${DISP}`; ctx.fillText("X3", P, y + 56);
  const markW = ctx.measureText("X3").width, x3w = ctx.measureText("X3 ").width;
  ctx.strokeStyle = C.gold; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(P + markW / 2, y + 62, markW * 0.62, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke();
  ctx.fillStyle = C.gold; ctx.font = `700 22px ${DISP}`;
  ctx.fillText("P A D E L", P + x3w + 6, y + 54);
  ctx.fillStyle = "#fff"; ctx.textAlign = "right";
  ctx.font = `700 34px ${DISP}`; ctx.fillText(fit(ctx, t.name, 560, 34, "700", DISP), W - P, y + 30);
  ctx.font = `500 20px ${BODY}`; ctx.fillStyle = "rgba(255,255,255,.75)";
  const dateStr = new Date(t.date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  ctx.fillText(`${dateStr} · ${slotTime(t.startTime, t.matchMinutes, 0)} – ${endTime(t)}`, W - P, y + 62);
  ctx.fillText(`${n * 2} teams · 2 groups of ${n} · 4 courts · ${t.matchMinutes}-min matches`, W - P, y + 92);
  ctx.textAlign = "left";
  y = 190 + 40;

  // Groups
  const gw = (W - 2 * P - 24) / 2, gh = 64 + n * 40;
  (["A", "B"] as const).forEach((g, k) => {
    const x = P + k * (gw + 24);
    ctx.fillStyle = C.card; rrect(ctx, x, y, gw, gh, 16); ctx.fill();
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = C[g]; rrect(ctx, x, y, gw, 48, 16); ctx.fill(); ctx.fillRect(x, y + 30, gw, 18);
    ctx.fillStyle = "#fff"; ctx.font = `700 24px ${DISP}`; ctx.fillText(`GROUP ${g}`, x + 20, y + 33);
    ctx.font = `600 13px ${BODY}`; ctx.textAlign = "right";
    ctx.fillText(g === "A" ? "COURTS 1–2" : "COURTS 3–4", x + gw - 20, y + 30); ctx.textAlign = "left";
    for (let i = 1; i <= n; i++) {
      const ty = y + 48 + 34 + (i - 1) * 40;
      ctx.fillStyle = C.muted; ctx.font = `700 20px ${DISP}`; ctx.fillText(`${g}${i}`, x + 20, ty);
      ctx.fillStyle = C.fg; ctx.fillText(fit(ctx, name(`${g}${i}`), gw - 84, 22, "500", BODY), x + 64, ty);
    }
  });
  y += gh + 44;

  // Grid
  ctx.fillStyle = C.fg; ctx.font = `800 30px ${DISP}`; ctx.fillText("MATCH SCHEDULE", P, y); y += 20;
  const tw = 118, cw = (W - 2 * P - tw) / 4;
  const cols = [0, 1, 2, 3].map((k) => P + tw + k * cw);
  ctx.fillStyle = C.navy; rrect(ctx, P, y, W - 2 * P, 46, 10); ctx.fill();
  ctx.fillStyle = C.gold; ctx.font = `700 17px ${DISP}`; ctx.fillText("TIME", P + 16, y + 30);
  cols.forEach((x, k) => { ctx.fillStyle = "#fff"; ctx.fillText(`COURT ${k + 1}`, x + 12, y + 30); });
  y += 54;

  type Cell = { a: string; b: string; color: string } | null;
  let shade = true;
  const row = (time: string, label: string, cells: Cell[], rest: string | null) => {
    const h = 92, extra = rest ? 36 : 0;
    ctx.fillStyle = shade ? C.band : C.card; rrect(ctx, P, y, W - 2 * P, h + extra, 10); ctx.fill();
    shade = !shade;
    ctx.fillStyle = C.fg; ctx.font = `800 26px ${DISP}`; ctx.fillText(time, P + 16, y + 42);
    ctx.fillStyle = C.muted; ctx.font = `600 12px ${BODY}`; ctx.fillText(label.toUpperCase(), P + 16, y + 64);
    cells.forEach((cell, k) => {
      if (!cell) return;
      const x = cols[k] + 12, mw = cw - 24;
      ctx.fillStyle = cell.color; ctx.fillRect(cols[k], y + 14, 4, h - 28);
      ctx.fillStyle = C.fg; ctx.fillText(fit(ctx, cell.a, mw, 19, "600", BODY), x, y + 36);
      ctx.fillStyle = C.muted; ctx.font = `600 12px ${BODY}`; ctx.fillText("VS", x, y + 56);
      ctx.fillStyle = C.fg; ctx.fillText(fit(ctx, cell.b, mw, 19, "600", BODY), x, y + 78);
    });
    if (rest) { ctx.fillStyle = C.muted; ctx.fillText(fit(ctx, rest, W - 2 * P - tw - 24, 16, "500", BODY), cols[0] + 12, y + h + 22); }
    y += h + extra + 8;
  };

  ROUNDS[n].forEach((rd, r) => {
    const cells: Cell[] = [1, 2, 3, 4].map((ct) => {
      const m = matches.find((m) => m.stage === "group" && m.round === r && m.court === ct);
      return m ? { a: name(m.team1), b: name(m.team2), color: C[m.group!] } : null;
    });
    const rest = rd.rest == null ? null : `Resting: ${name(`A${rd.rest + 1}`)} (A) · ${name(`B${rd.rest + 1}`)} (B)`;
    row(slotTime(t.startTime, t.matchMinutes, r, false), `Round ${r + 1}`, cells, rest);
  });

  const b = bracket(teams, matches, n);
  const R = ROUNDS[n].length;
  const ko = (court: number, a: string, bb: string): Cell[] => [1, 2, 3, 4].map((ct) => (ct === court ? { a, b: bb, color: C.gold } : null));
  const semis: Cell[] = [1, 2, 3, 4].map((ct) =>
    ct === t.knockoutCourts.sf1 ? { a: name(b.sf1[0]) || "1st Group A", b: name(b.sf1[1]) || "2nd Group B", color: C.gold }
    : ct === t.knockoutCourts.sf2 ? { a: name(b.sf2[0]) || "1st Group B", b: name(b.sf2[1]) || "2nd Group A", color: C.gold }
    : null);
  row(slotTime(t.startTime, t.matchMinutes, R, false), "Semi-finals", semis, null);
  row(slotTime(t.startTime, t.matchMinutes, R + 1, false), "Final", ko(t.knockoutCourts.final, name(b.final[0]) || "Winner SF1", name(b.final[1]) || "Winner SF2"), null);

  y += 12;
  ctx.fillStyle = C.muted; ctx.font = `500 16px ${BODY}`;
  ctx.fillText("Top 2 in each group go to the semis. Win 3 pts, draw 1. Ties: game difference, games won, head-to-head.", P, y + 10);
  y += 10 + P;

  const out = document.createElement("canvas");
  out.width = W; out.height = y;
  out.getContext("2d")!.drawImage(c, 0, 0);
  return new Promise((res, rej) => out.toBlob((bl) => (bl ? res(bl) : rej(new Error("Image failed"))), "image/png"));
}

/** Share sheet on phones (WhatsApp etc.), download elsewhere. */
export async function shareOrDownload(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: "image/png" });
  const nav = navigator as any;
  if (nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], title: filename }); return "shared"; }
    catch (e: any) { if (e?.name === "AbortError") return "cancelled"; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return "downloaded";
}
