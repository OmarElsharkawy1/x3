import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { deleteTournament, updateTournament } from "../../data/api";
import { slotTime } from "../../lib/schedule";
import { hasResult } from "../../lib/standings";
import { renderScheduleImage, shareOrDownload } from "../../lib/exportImage";
import type { Match, Team, Tournament } from "../../lib/types";
import type { Labels } from "./shared";
import MinutesInput from "../MinutesInput";

/** Title, progress, Share link, Schedule image and (admins) Edit details with Delete. */
export default function Header({ t, teams, matches, labels, isAdmin, flash, subtitle, endTime }: {
  t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; isAdmin: boolean; flash: (m: string) => void;
  /** The format, e.g. "8 teams · 2 groups of 4". */
  subtitle: string;
  endTime: string;
}) {
  const [editing, setEditing] = useState(false);
  const [busyImg, setBusyImg] = useState(false);
  const played = matches.filter(hasResult).length;
  const total = matches.length || 1;
  const dateStr = new Date(t.date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  const share = async () => {
    const url = `${location.origin}/t/${t.id}`;
    const nav = navigator as any;
    if (nav.share) { try { await nav.share({ title: t.name, text: `${t.name} – live scores`, url }); return; } catch { /* fall through */ } }
    try { await navigator.clipboard.writeText(url); flash("Link copied"); } catch { prompt("Copy this link", url); }
  };

  const exportImg = async () => {
    setBusyImg(true);
    try {
      const blob = await renderScheduleImage(t, teams, matches, labels);
      const r = await shareOrDownload(blob, `${t.name.replace(/[^\w-]+/g, "-")}-schedule.png`);
      if (r === "downloaded") flash("Image saved");
    } catch (e) { console.error(e); flash("Couldn't make the image. Try again."); }
    finally { setBusyImg(false); }
  };

  return (
    <div className="stack">
      <div className="hero">
        <div>
          <div className="label">{dateStr}</div>
          <h1>{t.name}</h1>
          <div className="muted small">
            {subtitle} · 4 courts · {t.matchMinutes}-min matches ·{" "}
            {slotTime(t.startTime, t.matchMinutes, 0)} – {endTime}
          </div>
        </div>
        <div className="progress">
          <div className="label">Matches played</div>
          <b>{played} / {total}</b>
          <div className="bar"><i style={{ width: `${(played / total) * 100}%` }} /></div>
        </div>
      </div>
      <div className="row">
        <button className="btn" onClick={share}>Share link</button>
        <button className="btn" onClick={exportImg} disabled={busyImg}>{busyImg ? "Making image…" : "Schedule image"}</button>
        {isAdmin && <button className="btn ghost" onClick={() => setEditing((v) => !v)}>{editing ? "Close details" : "Edit details"}</button>}
      </div>
      {editing && isAdmin && <DetailsForm t={t} onDone={() => { setEditing(false); flash("Details saved"); }} />}
    </div>
  );
}

function DetailsForm({ t, onDone }: { t: Tournament; onDone: () => void }) {
  const nav = useNavigate();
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
              <button className="btn danger sm" type="button" onClick={async () => { await deleteTournament(t.id); nav("/"); }}>Delete</button>
              <button className="btn sm" type="button" onClick={() => setConfirmDel(false)}>Keep</button>
            </span>}
      </div>
    </form>
  );
}
