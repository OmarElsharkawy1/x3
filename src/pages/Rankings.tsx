import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useSessionContext } from "../session";
import { recalculate } from "../data/api";
import { useAllPlayers, useOnline, useRatingsState } from "../data/hooks";
import { NEW_BADGE_UNDER, START_RATING } from "../lib/rating";
import { shareLink } from "../lib/shareLink";
import { RecalcBanner } from "../components/tournament/RatingsBar";

/** /rankings: one public ranking of every player with a rated match, across all clubs. */
export default function Rankings() {
  const { membership } = useSessionContext();
  const players = useAllPlayers();
  const stale = useRatingsState();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2500); };

  // Highest first, ties by name; equal ratings share a place (1, 2, 2, 4).
  const ranked = useMemo(() => {
    const list = (players ?? []).filter((p) => (p.ratedMatches ?? 0) > 0)
      .sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
    return list.map((p) => ({ p, place: list.findIndex((q) => q.rating === p.rating) + 1 }));
  }, [players]);

  const recalc = async () => {
    setBusy(true); setErr(null);
    try { await recalculate(); flash("Rankings updated"); } catch (e) {
      console.error(e); setErr("Couldn't update the ratings. Check your connection and try again.");
    } finally { setBusy(false); }
  };

  return (
    <div className="stack" style={{ maxWidth: 620 }}>
      <div className="hero">
        <div>
          <div className="label">All clubs</div>
          <h1>Rankings</h1>
        </div>
        <button className="btn" onClick={() => shareLink(`${location.origin}/rankings`, "X3 Padel rankings", "X3 Padel player rankings", flash)}>Share link</button>
      </div>
      {membership && stale && Object.keys(stale).length > 0 && <RecalcBanner busy={busy} online={online} err={err} onRun={recalc} />}
      {players === null && <div className="muted">Loading rankings…</div>}
      {players && ranked.length === 0 && (
        <div className="card"><p className="muted">No rated matches yet. The rankings appear once an organizer finalizes a night.</p></div>
      )}
      {ranked.length > 0 && (
        <div className="card">
          <ol className="rank-list">
            {ranked.map(({ p, place }) => (
              <li key={p.id}>
                <Link className="rank-row" to={`/rankings/p/${p.id}`}>
                  <span className="rank-pos">{place}</span>
                  <span className="rank-who">
                    <span className="rank-name">{p.name}</span>
                    {p.ratedMatches < NEW_BADGE_UNDER && <span className="pill rank-new">NEW</span>}
                    <span className="muted small">{p.ratedMatches} {p.ratedMatches === 1 ? "match" : "matches"}</span>
                  </span>
                  <span className="rank-rating">{Math.round(p.rating)}</span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="muted small">
        Everyone starts at {START_RATING}. Ratings change after an organizer finalizes a night, by each team's share of the games
        compared with what the ratings expected. NEW means fewer than {NEW_BADGE_UNDER} rated matches. Tap a name to see their matches.
      </p>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
