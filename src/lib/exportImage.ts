import { CUP_GROUPS, CUP_QF, cupBracket, cupEndTime } from "./cup";
import { endTime, ROUNDS, slotTime } from "./schedule";
import { bracket, koWinner, standings } from "./standings";
import { labelFor, type TeamLabel } from "./teamPlayers";
import type { GroupId, Match, Team, Tournament } from "./types";

// Fixed print palette (brand colors), independent of the app theme.
const C = {
  bg: "#F5F5F2", card: "#FFFFFF", line: "#E2E0D8", fg: "#0B1426", muted: "#5E6675",
  navy: "#0B1426", gold: "#D4AF5A", A: "#2F6FB5", B: "#7A4FB5", C: "#0B7A6E", D: "#A9561E", band: "#EEEDE6",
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

/** A club's venue shield (public/brand), drawn next to the X3 Padel mark on that club's nights only. */
const VENUES: Record<string, { logo: string; name: string }> = {
  shkgdbs7k3kKYWL8k2Ak: { logo: "/brand/sh-courts.png", name: "SH COURTS" }, // SH-Padel
};

/** Resolves to null when the image can't load, so the schedule still draws without it. */
function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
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

const W = 1080, P = 56;

/** The app's padel court (--court in styles.css), faint behind the header. Drawn inside the given box only. */
function court(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.translate(x + w - 620, y + 210); ctx.rotate((-27 * Math.PI) / 180);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(255,255,255,.08)"; ctx.stroke(new Path2D("M0 0h800v400H0zM122 0v400M678 0v400M122 200h556"));
  ctx.strokeStyle = "rgba(212,175,90,.3)"; ctx.stroke(new Path2D("M400-18v436"));
  ctx.restore();
}

const isCup = (t: Tournament) => t.format === "cup12";

/** A tall canvas with the header band drawn: the X3 Padel mark, the club's venue and the night's details. Drawing goes on from y = 230. */
async function startImage(t: Tournament): Promise<{ c: HTMLCanvasElement; ctx: CanvasRenderingContext2D }> {
  const venue = VENUES[t.clubId];
  const logo = venue ? loadImage(venue.logo) : Promise.resolve(null);
  try {
    await Promise.all([
      document.fonts.load(`800 64px Montserrat`),
      document.fonts.load(`700 28px Montserrat`),
      document.fonts.load(`600 20px Inter`),
      document.fonts.load(`500 17px Inter`),
    ]);
  } catch { /* fall back to system fonts */ }

  const n = t.teamsPerGroup, cup = isCup(t);
  const c = document.createElement("canvas");
  c.width = W; c.height = 4000;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, c.height);

  // Header band
  ctx.fillStyle = C.navy; ctx.fillRect(0, 0, W, 190);
  court(ctx, 0, 0, W, 190);
  const y = P;
  ctx.fillStyle = "#fff"; ctx.font = `800 64px ${DISP}`; ctx.fillText("X3", P, y + 56);
  const markW = ctx.measureText("X3").width, x3w = ctx.measureText("X3 ").width;
  ctx.strokeStyle = C.gold; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(P + markW / 2, y + 62, markW * 0.62, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke();
  ctx.fillStyle = C.gold; ctx.font = `700 22px ${DISP}`;
  ctx.fillText("P A D E L", P + x3w + 6, y + 54);
  const markEnd = P + x3w + 6 + ctx.measureText("P A D E L").width;
  let infoLeft = markEnd + 32;
  // The club's venue, if it has one: a thin gold divider, then its shield with the venue's name under it.
  if (venue) {
    const divX = markEnd + 28;
    ctx.fillStyle = "rgba(212,175,90,.45)"; ctx.fillRect(divX, 40, 2, 110);
    const shield = await logo;
    ctx.font = `800 18px ${DISP}`;
    const venueW = ctx.measureText(venue.name).width;
    const shieldH = 96, shieldW = shield ? (shieldH * shield.width) / shield.height : 0;
    const blockX = divX + 28, blockW = Math.max(venueW, shieldW), mid = blockX + blockW / 2;
    if (shield) ctx.drawImage(shield, mid - shieldW / 2, 24, shieldW, shieldH);
    ctx.fillStyle = "#fff"; ctx.textAlign = "center";
    ctx.fillText(venue.name, mid, shield ? 150 : 102);
    infoLeft = blockX + blockW + 32;
  }
  // The tournament's details, right-aligned in the space the branding leaves.
  ctx.fillStyle = "#fff";
  const infoW = W - P - infoLeft;
  ctx.textAlign = "right";
  ctx.fillText(fit(ctx, t.name, infoW, 34, "700", DISP), W - P, y + 30);
  ctx.fillStyle = "rgba(255,255,255,.75)";
  const dateStr = new Date(t.date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  ctx.fillText(fit(ctx, `${dateStr} · ${slotTime(t.startTime, t.matchMinutes, 0)} – ${cup ? cupEndTime(t) : endTime(t)}`, infoW, 20, "500", BODY), W - P, y + 62);
  ctx.fillText(fit(ctx, `${cup ? "12 teams · 4 groups of 3" : `${n * 2} teams · 2 groups of ${n}`} · 4 courts · ${t.matchMinutes}-min matches`, infoW, 20, "500", BODY), W - P, y + 92);
  ctx.textAlign = "left";
  return { c, ctx };
}

/** The canvas cut at `height`, as a PNG. */
function finishImage(c: HTMLCanvasElement, height: number): Promise<Blob> {
  const out = document.createElement("canvas");
  out.width = W; out.height = height;
  out.getContext("2d")!.drawImage(c, 0, 0);
  return new Promise((res, rej) => out.toBlob((bl) => (bl ? res(bl) : rej(new Error("Image failed"))), "image/png"));
}

export async function renderScheduleImage(t: Tournament, teams: Team[], matches: Match[], labels: Record<string, TeamLabel>): Promise<Blob> {
  const { c, ctx } = await startImage(t);
  const n = t.teamsPerGroup;
  const name = (id: string | null) => labelFor(labels, id)?.short ?? "";
  // The 12-team cup has 4 groups, one per court, and quarter-finals; 8/10-team nights have 2 groups on 2 courts each.
  const cup = isCup(t);
  const groups: GroupId[] = cup ? CUP_GROUPS : ["A", "B"];
  const courtsOf = (g: GroupId) => (cup ? `COURT ${groups.indexOf(g) + 1}` : g === "A" ? "COURTS 1–2" : "COURTS 3–4");
  let y = 190 + 40;

  // Groups
  const gw = (W - 2 * P - 24) / 2, gh = 64 + n * 40;
  const top = y;
  groups.forEach((g, k) => {
    const x = P + (k % 2) * (gw + 24);
    y = top + Math.floor(k / 2) * (gh + 24);
    ctx.fillStyle = C.card; rrect(ctx, x, y, gw, gh, 16); ctx.fill();
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = C[g]; rrect(ctx, x, y, gw, 48, 16); ctx.fill(); ctx.fillRect(x, y + 30, gw, 18);
    ctx.fillStyle = "#fff"; ctx.font = `700 24px ${DISP}`; ctx.fillText(`GROUP ${g}`, x + 20, y + 33);
    ctx.font = `600 13px ${BODY}`; ctx.textAlign = "right";
    ctx.fillText(courtsOf(g), x + gw - 20, y + 30); ctx.textAlign = "left";
    for (let i = 1; i <= n; i++) {
      const ty = y + 48 + 34 + (i - 1) * 40;
      ctx.fillStyle = C.muted; ctx.font = `700 20px ${DISP}`; ctx.fillText(`${g}${i}`, x + 20, ty);
      ctx.fillStyle = C.fg; ctx.fillText(fit(ctx, name(`${g}${i}`), gw - 84, 22, "500", BODY), x + 64, ty);
    }
  });
  y = top + Math.ceil(groups.length / 2) * (gh + 24) - 24 + 44;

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
    ctx.fillStyle = C.muted; ctx.font = `600 12px ${BODY}`;
    if (ctx.measureText(label.toUpperCase()).width > tw - 24) ctx.font = `600 10px ${BODY}`; // "QUARTER-FINALS" fits the time column
    ctx.fillText(label.toUpperCase(), P + 16, y + 64);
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
    const rest = rd.rest == null ? null : `Resting: ${groups.map((g) => `${name(`${g}${rd.rest! + 1}`)} (${g})`).join(" · ")}`;
    row(slotTime(t.startTime, t.matchMinutes, r, false), `Round ${r + 1}`, cells, rest);
  });

  // Knockout rows: each maps a court to its two sides (names once known, else the placeholder).
  const R = ROUNDS[n].length;
  const by = (id: string) => matches.find((m) => m.id === id);
  let koRows: { label: string; cells: Record<number, [string, string]> }[];
  if (cup) {
    const cb = cupBracket(teams, matches);
    koRows = [
      { label: "Quarter-finals", cells: Object.fromEntries(CUP_QF.map((q, i) =>
        [q.court, [name(cb.qf[i][0]) || by(q.id)?.placeholder1 || "", name(cb.qf[i][1]) || by(q.id)?.placeholder2 || ""]])) },
      { label: "Semi-finals", cells: {
        [t.knockoutCourts.sf1]: [name(cb.sf1[0]) || "Winner QF1", name(cb.sf1[1]) || "Winner QF2"],
        [t.knockoutCourts.sf2]: [name(cb.sf2[0]) || "Winner QF3", name(cb.sf2[1]) || "Winner QF4"] } },
      { label: "Final", cells: { [t.knockoutCourts.final]: [name(cb.final[0]) || "Winner SF1", name(cb.final[1]) || "Winner SF2"] } },
    ];
  } else {
    const b = bracket(teams, matches, n);
    koRows = [
      { label: "Semi-finals", cells: {
        [t.knockoutCourts.sf1]: [name(b.sf1[0]) || "1st Group A", name(b.sf1[1]) || "2nd Group B"],
        [t.knockoutCourts.sf2]: [name(b.sf2[0]) || "1st Group B", name(b.sf2[1]) || "2nd Group A"] } },
      { label: "Final", cells: { [t.knockoutCourts.final]: [name(b.final[0]) || "Winner SF1", name(b.final[1]) || "Winner SF2"] } },
    ];
  }
  koRows.forEach((k, i) => row(slotTime(t.startTime, t.matchMinutes, R + i, false), k.label,
    [1, 2, 3, 4].map((ct) => (k.cells[ct] ? { a: k.cells[ct][0], b: k.cells[ct][1], color: C.gold } : null)), null));

  y += 12;
  ctx.fillStyle = C.muted; ctx.font = `500 16px ${BODY}`;
  ctx.fillText(cup
    ? "First to 6 games. Top 2 in each group go to the quarter-finals. Win 3 pts. Ties: game difference, games won, head-to-head."
    : "Top 2 in each group go to the semis. Win 3 pts, draw 1. Ties: game difference, games won, head-to-head.", P, y + 10);
  y += 10 + P;

  return finishImage(c, y);
}

interface KoBox { label: string; m: Match | undefined; sides: [string | null, string | null] }

/** The night's results for the group chat: champions, knockout scores and the group tables. Drawn once the final is decided. */
export async function renderResultsImage(t: Tournament, teams: Team[], matches: Match[], labels: Record<string, TeamLabel>): Promise<Blob> {
  const { c, ctx } = await startImage(t);
  const cup = isCup(t);
  const name = (id: string | null) => labelFor(labels, id)?.short ?? "";
  const by = (id: string) => matches.find((m) => m.id === id);
  const cb = cup ? cupBracket(teams, matches) : null;
  const b = cb ?? bracket(teams, matches, t.teamsPerGroup);
  const inner = W - 2 * P;
  let y = 230;

  // Champions
  const final = by("F");
  if (b.champion && final) {
    const h = 196, first = b.final[0] === b.champion;
    // The app's gold card.
    const gold = ctx.createLinearGradient(P, y, P + inner, y + h);
    gold.addColorStop(0, "#EBD08E"); gold.addColorStop(0.55, C.gold); gold.addColorStop(1, "#C79F45");
    ctx.fillStyle = gold; rrect(ctx, P, y, inner, h, 20); ctx.fill();
    ctx.fillStyle = C.navy; ctx.beginPath(); ctx.arc(P + 92, y + h / 2, 52, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(P + 92 - 30, y + h / 2 - 30); ctx.scale(2.5, 2.5);
    ctx.strokeStyle = C.gold; ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.stroke(new Path2D("M7 4h10v5a5 5 0 0 1-10 0V4Z M7 5H4v2a3 3 0 0 0 3 3 M17 5h3v2a3 3 0 0 1-3 3 M12 14v4 M8.5 20h7")); // the app's trophy
    ctx.restore();
    const x = P + 176, w = inner - 176 - 32;
    ctx.fillStyle = C.navy; ctx.font = `700 20px ${DISP}`; ctx.fillText("CHAMPIONS", x, y + 58);
    ctx.fillText(fit(ctx, labelFor(labels, b.champion)?.lines.join(" & ") ?? "", w, 46, "800", DISP), x, y + 112);
    const [won, lost] = first ? [final.score1, final.score2] : [final.score2, final.score1];
    ctx.fillText(fit(ctx, `Beat ${name(b.final[first ? 1 : 0])} ${won}–${lost}${won === lost ? " on a tiebreak" : ""} in the final`, w, 24, "500", BODY), x, y + 152);
    y += h + 62;
  }

  const title = (s: string) => { ctx.fillStyle = C.fg; ctx.font = `800 30px ${DISP}`; ctx.fillText(s, P, y); y += 20; };
  const gw = (inner - 24) / 2;

  // Knockouts, the final first
  title("KNOCKOUTS");
  const box = (k: KoBox, x: number, w: number) => {
    const h = 132, m = k.m, winner = m ? koWinner(m, ...k.sides) : null;
    ctx.fillStyle = C.card; rrect(ctx, x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = C.gold; ctx.fillRect(x + 1, y + 18, 5, h - 36);
    ctx.fillStyle = C.muted; ctx.font = `700 14px ${DISP}`; ctx.fillText(k.label.toUpperCase(), x + 24, y + 30);
    k.sides.forEach((id, i) => {
      const won = winner !== null && winner === id, ty = y + 66 + i * 40;
      ctx.fillStyle = won ? C.fg : C.muted;
      const score = (i ? m?.score2 : m?.score1) ?? "–", tb = won && m?.score1 === m?.score2;
      ctx.textAlign = "right"; ctx.font = `800 28px ${DISP}`; ctx.fillText(String(score), x + w - 24, ty + 2);
      if (tb) { ctx.font = `700 14px ${DISP}`; ctx.fillText("TB", x + w - 60, ty); }
      ctx.textAlign = "left";
      ctx.fillText(fit(ctx, name(id), w - 24 - (tb ? 110 : 80), 23, won ? "700" : "500", BODY), x + 24, ty);
    });
    return h;
  };
  const rows: KoBox[][] = [
    [{ label: "Final", m: final, sides: b.final }],
    [{ label: "Semi-final 1", m: by("SF1"), sides: b.sf1 }, { label: "Semi-final 2", m: by("SF2"), sides: b.sf2 }],
  ];
  if (cb) {
    const qf = CUP_QF.map((q, i): KoBox => ({ label: `Quarter-final ${i + 1}`, m: by(q.id), sides: cb.qf[i] }));
    rows.push(qf.slice(0, 2), qf.slice(2));
  }
  rows.forEach((r) => {
    const h = Math.max(...r.map((k, i) => box(k, P + i * (gw + 24), r.length === 1 ? inner : gw)));
    y += h + 20;
  });
  y += 36;

  // Group tables
  title("GROUPS");
  const groups: GroupId[] = cup ? CUP_GROUPS : ["A", "B"];
  const n = t.teamsPerGroup, gh = 92 + n * 44, top = y;
  groups.forEach((g, k) => {
    const x = P + (k % 2) * (gw + 24), gy = top + Math.floor(k / 2) * (gh + 24);
    ctx.fillStyle = C.card; rrect(ctx, x, gy, gw, gh, 16); ctx.fill();
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = C[g]; rrect(ctx, x, gy, gw, 48, 16); ctx.fill(); ctx.fillRect(x, gy + 30, gw, 18);
    ctx.fillStyle = "#fff"; ctx.font = `700 24px ${DISP}`; ctx.fillText(`GROUP ${g}`, x + 20, gy + 33);
    const cols: [string, number][] = cup ? [["W", 160], ["L", 122], ["+/−", 70], ["PTS", 20]] : [["W", 184], ["D", 150], ["L", 116], ["+/−", 68], ["PTS", 20]]; // no draws in the cup
    const at = (right: number) => x + gw - right;
    ctx.fillStyle = C.muted; ctx.font = `700 13px ${DISP}`; ctx.textAlign = "right";
    cols.forEach(([h, right]) => ctx.fillText(h, at(right), gy + 74));
    ctx.textAlign = "left";
    standings(g, teams, matches, n).forEach((r, i) => {
      const ty = gy + 92 + 24 + i * 44, through = i < 2;
      if (through) { ctx.fillStyle = C.band; ctx.fillRect(x + 2, ty - 30, gw - 4, 44); }
      ctx.fillStyle = through ? C.fg : C.muted; ctx.font = `700 18px ${DISP}`;
      ctx.fillText(String(i + 1), x + 20, ty);
      ctx.fillText(fit(ctx, name(r.teamId), gw - 44 - cols[0][1] - 24, 20, through ? "600" : "500", BODY), x + 44, ty);
      ctx.textAlign = "right"; ctx.font = `600 18px ${BODY}`;
      const gd = r.gf - r.ga;
      [r.w, ...(cup ? [] : [r.d]), r.l, gd > 0 ? `+${gd}` : gd < 0 ? `−${-gd}` : 0].forEach((v, j) => ctx.fillText(String(v), at(cols[j][1]), ty));
      ctx.font = `800 20px ${DISP}`; ctx.fillText(String(r.pts), at(20), ty);
      ctx.textAlign = "left";
    });
  });
  y = top + Math.ceil(groups.length / 2) * (gh + 24) + 24;
  ctx.fillStyle = C.muted; ctx.font = `500 18px ${BODY}`;
  ctx.fillText(`Every score and the player rankings: ${location.host}`, P, y);
  return finishImage(c, y + P);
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
