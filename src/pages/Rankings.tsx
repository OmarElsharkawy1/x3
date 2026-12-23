import { useTitle } from "../lib/useTitle";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { UpLink } from "../nav";
import { useSessionContext } from "../session";
import { recalculate } from "../data/api";
import { useAllPlayers, useClubNames, useLastNight, useOnline, useRatingsState } from "../data/hooks";
import { NEW_BADGE_UNDER, START_RATING, clubRanking } from "../lib/rating";
import { useMe } from "../lib/me";
import { shareLink } from "../lib/shareLink";
import { nightDate } from "../lib/schedule";
import { RecalcBanner } from "../components/tournament/RatingsBar";

/** "▲ 12": points on the last night. */
function Change({ by }: { by: number }) {
  return (
    <span className={`delta small${by > 0 ? " up" : by < 0 ? " down" : ""}`} aria-label={`${by > 0 ? "up" : by < 0 ? "down" : "no change"} ${by ? Math.abs(by) : ""} on the last night`}>
      {by > 0 ? `▲ ${by}` : by < 0 ? `▼ ${-by}` : "="}
    </span>
  );
}

/** /rankings: pick a club. Each club has its own ranking. */
export function RankingsPicker() {
  const clubs = useClubNames();
  return (
    <div className="stack" style={{ maxWidth: 620 }}>
      <div className="hero">
        <div>
          <div className="label">X3 Padel</div>
          <h1>Rankings</h1>
        </div>
      </div>
      {clubs === null && <div className="muted">Loading clubs…</div>}
      {clubs?.length === 0 && <div className="card"><p className="muted">No clubs yet.</p></div>}
      {!!clubs?.length && (
        <div className="card stack">
          <p className="muted small">Each club has its own ranking. Pick one:</p>
          {clubs.map((c) => <Link key={c.id} className="btn" to={`/rankings/c/${c.id}`}>{c.name}</Link>)}
        </div>
      )}
    </div>
  );
}

/** /rankings/c/:clubId: one club's public ranking, on that club's numbers. */
export function ClubRankings() {
  const { clubId = "" } = useParams();
  const { membership } = useSessionContext();
  const clubs = useClubNames();
  const players = useAllPlayers();
  const stale = useRatingsState();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const flash = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2500); };
  const ranked = useMemo(() => clubRanking(players ?? [], clubId), [players, clubId]);
  const clubName = clubs?.find((c) => c.id === clubId)?.name;
  useTitle(clubName && `${clubName} rankings`);
  const lastNight = useLastNight(clubId, players);
  const me = useMe();

  const recalc = async () => {
    setBusy(true); setErr(null);
    try { await recalculate(); flash("Rankings updated"); } catch (e) {
      console.error(e); setErr("Couldn't update the ratings. Check your connection and try again.");
    } finally { setBusy(false); }
  };

  if (clubs === null) return <div className="center muted">Loading…</div>;
  const club = clubs.find((c) => c.id === clubId);
  if (!club) {
    return (
      <div className="stack" style={{ maxWidth: 620 }}>
        <div className="card stack">
          <h2>Unknown club</h2>
          <p className="muted">This club isn't on the list.</p>
          <div><UpLink className="btn" to="/rankings">See every club's rankings</UpLink></div>
        </div>
      </div>
    );
  }
  const others = clubs.filter((c) => c.id !== clubId);

  return (
    <div className="stack" style={{ maxWidth: 620 }}>
      <div className="hero">
        <div>
          <div className="label">{club.name}</div>
          <h1>Rankings</h1>
        </div>
        <button className="btn" onClick={() => shareLink(`${location.origin}/rankings/c/${club.id}`, `${club.name} rankings`, `${club.name} player rankings`, flash)}>Share link</button>
      </div>
      {others.length > 0 && (
        <nav className="row" aria-label="Other clubs">
          {others.map((c) => <Link key={c.id} className="btn" replace to={`/rankings/c/${c.id}`}>{c.name}</Link>)}
        </nav>
      )}
      {membership && stale && Object.keys(stale).length > 0 && <RecalcBanner busy={busy} online={online} err={err} onRun={recalc} />}
      {players === null && <div className="muted">Loading rankings…</div>}
      {players && ranked.length === 0 && (
        <div className="card"><p className="muted">No rated matches at {club.name} yet. The ranking appears once an organizer finalizes a night.</p></div>
      )}
      {ranked.length > 0 && (
        <div className="card">
          <ol className="rank-list">
            {ranked.map(({ p, s, place }) => (
              <li key={p.id} className={p.id === me ? "me" : undefined}>
                <Link className="rank-row" to={`/rankings/c/${club.id}/p/${p.id}`}>
                  <span className="rank-pos">{place}</span>
                  <span className="rank-who">
                    <span className="rank-name">{p.name}</span>
                    {p.id === me && <span className="you">You</span>}
                    {s.ratedMatches < NEW_BADGE_UNDER && <span className="pill rank-new">NEW</span>}
                    <span className="muted small">{s.ratedMatches} {s.ratedMatches === 1 ? "match" : "matches"}</span>
                  </span>
                  <span className="rank-num">
                    <span className="rank-rating">{Math.round(s.rating)}</span>
                    {lastNight?.changes[p.id] !== undefined && <Change by={Math.round(lastNight.changes[p.id])} />}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      )}
      {lastNight && <p className="muted small">▲ and ▼ show the points won and lost on the last night, {nightDate(lastNight.date)}.</p>}
      <p className="muted small">
        Everyone starts at {START_RATING} at each club, and only this club's nights count. Ratings change after an organizer finalizes a night,
        by each team's share of the games compared with what the ratings expected. NEW means fewer than {NEW_BADGE_UNDER} rated matches here.
        Tap a name to see their matches.
      </p>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
