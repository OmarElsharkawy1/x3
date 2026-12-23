import { useState } from "react";
import { finalizeNight, recalculate, undoFinalize } from "../../data/api";
import { useOnline, useRatingsState } from "../../data/hooks";
import { finalizeCheck } from "../../lib/rating";
import { slotTime } from "../../lib/schedule";
import type { Match, Team, Tournament } from "../../lib/types";
import Icon from "../Icon";

const OFFLINE = "Needs a connection";
const FAILED = "Couldn't update the ratings. Check your connection and try again.";

/** How a match is named in the Finalize confirmation: "Group B · 9:20 PM", "SF1", "Final". */
function matchName(t: Tournament, m: Match) {
  if (m.stage === "group") return `Group ${m.group} · ${slotTime(t.startTime, t.matchMinutes, m.slot)}`;
  return m.id === "F" ? "Final" : m.id;
}
const matches = (n: number) => `${n} ${n === 1 ? "match" : "matches"}`;

/**
 * Admins, under the Matches tab: Finalize night (counts the night for the ratings, then locks it),
 * or, once finalized, Undo finalize. Both confirm in the page and need a connection.
 */
export default function RatingsBar({ t, teams, matches: ms, flash, onBusy }: {
  t: Tournament; teams: Team[]; matches: Match[]; flash: (m: string) => void;
  /** Tells the page a rating update is running here, so the stale banner doesn't flash meanwhile. */
  onBusy: (busy: boolean) => void;
}) {
  const online = useOnline();
  const stale = useRatingsState();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const finalized = t.finalizedAt != null;
  const check = finalizeCheck(teams, ms);
  if (!finalized && !check.counted.length && !check.incomplete.length) return null;

  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true); onBusy(true); setErr(null);
    try { await work(); setOpen(false); flash(done); } catch (e) { console.error(e); setErr(FAILED); } finally { setBusy(false); onBusy(false); }
  };

  if (finalized) {
    return (
      <div className="card stack">
        <div className="between">
          <strong>{busy ? "Finalized · updating ratings…" : stale && t.id in stale ? "Finalized · the ratings need recalculating" : "Finalized · ratings updated"}</strong>
          {!open && <button className="btn ghost" onClick={() => setOpen(true)}>Undo finalize</button>}
        </div>
        {open && (
          <div className="confirm"><span>Take this night out of the ratings? Its rating changes are undone, and you can edit, reset or delete it again.</span>
            <button className="btn danger" disabled={busy || !online} onClick={() => run(() => undoFinalize(t), "Taken out of the ratings")}>{busy ? "Updating…" : "Yes, undo"}</button>
            <button className="btn" onClick={() => setOpen(false)}>Keep</button>
            {!online && <span className="muted small">{OFFLINE}</span>}
          </div>
        )}
        {err && <div className="banner err">{err}</div>}
      </div>
    );
  }

  return (
    <div className="card stack">
      <h2>Night over?</h2>
      <p className="muted small">Finalize it to update the players' ratings. A finalized night can't be reset or deleted.</p>
      {!open && <div><button className="btn primary" onClick={() => setOpen(true)}><Icon name="ranking" />Finalize night</button></div>}
      {open && (check.incomplete.length
        ? <div className="confirm"><span>Can't finalize yet: {check.incomplete.map((m) => matchName(t, m)).join(", ")} {check.incomplete.length === 1 ? "has a team" : "have teams"} without two players, and each team needs two players. Fix them in Teams → Edit teams.</span>
            <button className="btn" onClick={() => setOpen(false)}>Close</button>
          </div>
        : <div className="confirm"><span>Finalize this night? {matches(check.counted.length)} count for the ratings.
            {check.unscored.length > 0 && <> {check.unscored.length === 1 ? "1 match has" : `${check.unscored.length} matches have`} no score and won't count.</>}</span>
            <button className="btn primary" disabled={busy || !online} onClick={() => run(() => finalizeNight(t), "Ratings updated")}>{busy ? "Updating ratings…" : "Finalize and update ratings"}</button>
            <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
            {!online && <span className="muted small">{OFFLINE}</span>}
          </div>)}
      {err && <div className="banner err">{err}</div>}
    </div>
  );
}

/** Admins: shown when a finalized night changed after its ratings were worked out. */
export function StaleBanner({ t, flash, hidden }: { t: Pick<Tournament, "id">; flash: (m: string) => void; hidden: boolean }) {
  const stale = useRatingsState();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (hidden || !stale || !(t.id in stale)) return null;
  return <RecalcBanner busy={busy} online={online} err={err} onRun={async () => {
    setBusy(true); setErr(null);
    try { await recalculate(); flash("Rankings updated"); } catch (e) { console.error(e); setErr(FAILED); } finally { setBusy(false); }
  }} />;
}

/** "Scores changed after finalizing." with Recalculate rankings (also used on the Rankings page). */
export function RecalcBanner({ busy, online, err, onRun }: { busy: boolean; online: boolean; err: string | null; onRun: () => void }) {
  return (
    <div className="banner warn stack">
      <div className="row">
        <span>Scores changed after finalizing.</span>
        <button className="btn" disabled={busy || !online} onClick={onRun}>{busy ? "Recalculating…" : "Recalculate rankings"}</button>
        {!online && <span className="muted small">{OFFLINE}</span>}
      </div>
      {err && <span className="err-text">{err}</span>}
    </div>
  );
}
