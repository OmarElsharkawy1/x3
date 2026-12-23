import { useEffect, useState } from "react";
import { useNav } from "../../nav";
import { deleteTournament, updateTournament } from "../../data/api";
import { nightDate, slotTime } from "../../lib/schedule";
import { hasResult, koWinner } from "../../lib/standings";
import { shareLink } from "../../lib/shareLink";
import type { Match, Team, Tournament } from "../../lib/types";
import type { Labels } from "./shared";
import MinutesInput from "../MinutesInput";

/** Title, progress, Share link, Schedule image, Results image (once there's a champion) and (admins) Edit details with Delete. */
export default function Header({ t, teams, matches, labels, isAdmin, flash, subtitle, endTime }: {
  t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; isAdmin: boolean; flash: (m: string) => void;
  /** The format, e.g. "8 teams · 2 groups of 4". */
  subtitle: string;
  endTime: string;
}) {
  const [editing, setEditing] = useState(false);
  const [busyImg, setBusyImg] = useState<null | "schedule" | "results">(null);
  // The drawing code loads just after the page, so the share sheet opens within the tap (iPhones refuse it later).
  useEffect(() => { const id = setTimeout(() => void import("../../lib/exportImage").catch(() => {}), 1500); return () => clearTimeout(id); }, []);
  const played = matches.filter(hasResult).length;
  const total = matches.length || 1;
  const finished = koWinner(matches.find((m) => m.id === "F"), "1", "2") !== null; // the final is decided: there are results to share
  const dateStr = nightDate(t.date);

  const share = () => shareLink(`${location.origin}/t/${t.id}`, t.name, `${t.name} – live scores`, flash);

  const exportImg = async (kind: "schedule" | "results") => {
    setBusyImg(kind);
    try {
      const { renderResultsImage, renderScheduleImage, shareOrDownload } = await import("../../lib/exportImage");
      const blob = await (kind === "results" ? renderResultsImage : renderScheduleImage)(t, teams, matches, labels);
      const r = await shareOrDownload(blob, `${t.name.replace(/[^\w-]+/g, "-")}-${kind}.png`);
      if (r === "downloaded") flash("Image saved");
    } catch (e) { console.error(e); flash("Couldn't make the image. Try again."); }
    finally { setBusyImg(null); }
  };

  return (
    <div className="stack">
      <div className="hero">
        <div>
          <div className="label">{dateStr}</div>
          <h1>{t.name}</h1>
          <div className="muted small">{slotTime(t.startTime, t.matchMinutes, 0)} – {endTime} · {t.matchMinutes}-min matches</div>
          <div className="muted small">{subtitle} · 4 courts</div>
        </div>
        <div className="progress">
          <div className="bar"><i style={{ width: `${(played / total) * 100}%` }} /></div>
          <span className="small"><b>{played}</b> of {total} played</span>
        </div>
      </div>
      <div className="row">
        <button className="btn" onClick={share}>Share link</button>
        {finished && <button className="btn" onClick={() => void exportImg("results")} disabled={busyImg !== null}>{busyImg === "results" ? "Making image…" : "Results image"}</button>}
        <button className="btn" onClick={() => void exportImg("schedule")} disabled={busyImg !== null}>{busyImg === "schedule" ? "Making image…" : "Schedule image"}</button>
        {isAdmin && <button className="btn ghost" onClick={() => setEditing((v) => !v)}>{editing ? "Close details" : "Edit details"}</button>}
      </div>
      {editing && isAdmin && <DetailsForm t={t} onDone={() => { setEditing(false); flash("Details saved"); }} />}
    </div>
  );
}

function DetailsForm({ t, onDone }: { t: Tournament; onDone: () => void }) {
  const { up } = useNav();
  const [v, setV] = useState({ name: t.name, date: t.date, startTime: t.startTime, matchMinutes: t.matchMinutes });
  const [confirmDel, setConfirmDel] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form className="card stack" onSubmit={async (e) => {
      e.preventDefault();
      try { await updateTournament(t, v); onDone(); } catch { setErr("Couldn't save. Check your connection and try again."); }
    }}>
      <div className="grid2">
        <label className="field"><span>Name</span><input id="dName" type="text" value={v.name} maxLength={60} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
        <label className="field"><span>Date</span><input id="dDate" type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} /></label>
        <label className="field"><span>Start time</span><input id="dStart" type="time" value={v.startTime} onChange={(e) => setV({ ...v, startTime: e.target.value })} /></label>
        <label className="field"><span>Match length (minutes)</span><MinutesInput id="dMin" value={v.matchMinutes} onChange={(n) => setV((cur) => ({ ...cur, matchMinutes: n }))} /></label>
      </div>
      {err && <div className="banner err">{err}</div>}
      <div className="row">
        <button className="btn primary" type="submit">Save details</button>
        {t.finalizedAt != null
          ? <span className="muted small" style={{ marginLeft: "auto" }}>A finalized night can't be deleted. Undo finalize first.</span>
          : !confirmDel
          ? <button className="btn danger" type="button" onClick={() => setConfirmDel(true)} style={{ marginLeft: "auto" }}>Delete tournament</button>
          : <span className="confirm" style={{ marginLeft: "auto" }}>Delete this tournament and all its scores?
              <button className="btn danger sm" type="button" onClick={async () => { await deleteTournament(t.id); up("/"); }}>Delete</button>
              <button className="btn sm" type="button" onClick={() => setConfirmDel(false)}>Keep</button>
            </span>}
      </div>
    </form>
  );
}
