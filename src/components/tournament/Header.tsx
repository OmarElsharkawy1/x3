import { useState } from "react";
import { useNav } from "../../nav";
import { deleteTournament, updateTournament } from "../../data/api";
import { nightDate, slotTime, timeRange } from "../../lib/schedule";
import { teamCount } from "../../lib/cup";
import { teamsFull } from "../../lib/nightPlayers";
import { hasResult, koWinner } from "../../lib/standings";
import { shareLink } from "../../lib/shareLink";
import type { Match, Team, Tournament } from "../../lib/types";
import type { Labels } from "./shared";
import MinutesInput from "../MinutesInput";
import Icon from "../Icon";
import PageHead from "../PageHead";
import ImageViewer from "./ImageViewer";
import { useNightImage } from "./useNightImage";

/** Title, progress, and what you can do with the night: share its link, results (once there's a champion) and schedule (once every team is full), and (admins) edit it. */
export default function Header({ t, teams, matches, labels, isAdmin, flash, endTime, editing, onEdit }: {
  t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; isAdmin: boolean; flash: (m: string) => void;
  endTime: string;
  editing: boolean; onEdit: (open: boolean) => void;
}) {
  const image = useNightImage(t, teams, matches, labels, flash);
  const played = matches.filter(hasResult).length;
  const total = matches.length || 1;
  const finished = koWinner(matches.find((m) => m.id === "F"), "1", "2") !== null; // the final is decided: there are results to share
  const full = teamsFull(teams, t.teamsPerGroup); // Omar: no schedule to share until the teams are full

  const share = () => shareLink(`${location.origin}/t/${t.id}`, t.name, `${t.name} – live scores`, flash);

  return (
    <PageHead eyebrow={nightDate(t.date)} title={t.name}>
      <p className="hero-meta">
        {timeRange(slotTime(t.startTime, t.matchMinutes, 0), endTime)} · {t.matchMinutes}-min matches · {teamCount(t)} teams
      </p>
      <div className="progress">
        <div className="meter"><i style={{ width: `${(played / total) * 100}%` }} /></div>
        <span><b>{played}</b> of {total} played</span>
      </div>
      <div className={`acts n${1 + Number(finished) + Number(full) + Number(isAdmin)}`}>
        <button className="act" onClick={share}><Icon name="share" />Share link</button>
        {finished && <button className="act" onClick={(e) => void image.open("results", e.currentTarget)} disabled={image.busy !== null}><Icon name="trophy" />{image.busy === "results" ? "Making…" : "Results image"}</button>}
        {full && <button className="act" onClick={(e) => void image.open("schedule", e.currentTarget)} disabled={image.busy !== null}><Icon name="image" />{image.busy === "schedule" ? "Making…" : "Schedule image"}</button>}
        {isAdmin && <button className="act" aria-expanded={editing} onClick={() => onEdit(!editing)}><Icon name="edit" />Edit details</button>}
      </div>
      {image.made && <ImageViewer file={image.made.file} title={image.made.kind === "results" ? "Results" : "Schedule"} night={t.name} onClose={image.close} />}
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
