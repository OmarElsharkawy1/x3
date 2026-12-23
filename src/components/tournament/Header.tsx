import { useEffect, useState } from "react";
import { useNav } from "../../nav";
import { deleteTournament, updateTournament } from "../../data/api";
import { nightDate, slotTime, timeRange } from "../../lib/schedule";
import { teamCount } from "../../lib/cup";
import { hasResult, koWinner } from "../../lib/standings";
import { shareLink } from "../../lib/shareLink";
import type { Match, Team, Tournament } from "../../lib/types";
import type { Labels } from "./shared";
import MinutesInput from "../MinutesInput";
import Icon from "../Icon";
import PageHead from "../PageHead";

/** Title, progress, and what you can do with the night: Share, Results (once there's a champion), Schedule and (admins) Edit. */
export default function Header({ t, teams, matches, labels, isAdmin, flash, endTime, editing, onEdit }: {
  t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; isAdmin: boolean; flash: (m: string) => void;
  endTime: string;
  editing: boolean; onEdit: (open: boolean) => void;
}) {
  const [busyImg, setBusyImg] = useState<null | "schedule" | "results">(null);
  // The drawing code loads just after the page, so the share sheet opens within the tap (iPhones refuse it later).
  useEffect(() => { const id = setTimeout(() => void import("../../lib/exportImage").catch(() => {}), 1500); return () => clearTimeout(id); }, []);
  const played = matches.filter(hasResult).length;
  const total = matches.length || 1;
  const finished = koWinner(matches.find((m) => m.id === "F"), "1", "2") !== null; // the final is decided: there are results to share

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
    <PageHead eyebrow={nightDate(t.date)} title={t.name}>
      <p className="hero-meta">
        {timeRange(slotTime(t.startTime, t.matchMinutes, 0), endTime)} · {t.matchMinutes}-min matches · {teamCount(t)} teams
      </p>
      <div className="progress">
        <div className="meter"><i style={{ width: `${(played / total) * 100}%` }} /></div>
        <span><b>{played}</b> of {total} played</span>
      </div>
      <div className={finished && isAdmin ? "acts four" : "acts"}>
        <button className="act" aria-label="Share link" onClick={share}><Icon name="share" />Share</button>
        {finished && <button className="act" aria-label="Results image" onClick={() => void exportImg("results")} disabled={busyImg !== null}><Icon name="trophy" />{busyImg === "results" ? "Making…" : "Results"}</button>}
        <button className="act" aria-label="Schedule image" onClick={() => void exportImg("schedule")} disabled={busyImg !== null}><Icon name="image" />{busyImg === "schedule" ? "Making…" : "Schedule"}</button>
        {isAdmin && <button className="act" aria-label="Edit details" aria-expanded={editing} onClick={() => onEdit(!editing)}><Icon name="edit" />Edit</button>}
      </div>
    </PageHead>
  );
}

/** The name, date and times, and Delete. It opens under the tabs. */
export function DetailsForm({ t, onDone, onCancel }: { t: Tournament; onDone: () => void; onCancel: () => void }) {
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
        <label className="field full"><span>Name</span><input id="dName" type="text" value={v.name} maxLength={60} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
        <label className="field full"><span>Date</span><input id="dDate" type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} /></label>
        <label className="field"><span>Start time</span><input id="dStart" type="time" value={v.startTime} onChange={(e) => setV({ ...v, startTime: e.target.value })} /></label>
        <label className="field"><span>Minutes a match</span><MinutesInput id="dMin" value={v.matchMinutes} onChange={(n) => setV((cur) => ({ ...cur, matchMinutes: n }))} /></label>
      </div>
      {err && <div className="banner err">{err}</div>}
      <div className="row">
        <button className="btn primary" type="submit">Save details</button>
        <button className="btn ghost" type="button" onClick={onCancel}>Cancel</button>
        {t.finalizedAt == null && !confirmDel &&
          <button className="btn ghost danger" type="button" onClick={() => setConfirmDel(true)} style={{ marginLeft: "auto" }}><Icon name="trash" />Delete tournament</button>}
      </div>
      {t.finalizedAt != null && <p className="muted small">A finalized night can't be deleted. Undo finalize first.</p>}
      {confirmDel && t.finalizedAt == null && (
        <div className="confirm"><span>Delete this tournament and all its scores?</span>
          <button className="btn danger" type="button" onClick={async () => { await deleteTournament(t.id); up("/"); }}>Delete</button>
          <button className="btn" type="button" onClick={() => setConfirmDel(false)}>Keep</button>
        </div>
      )}
    </form>
  );
}
