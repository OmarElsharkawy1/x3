import { useTitle } from "../lib/useTitle";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { UpLink } from "../nav";
import { useSessionContext } from "../session";
import { recalculate } from "../data/api";
import { useAllPlayers, useClubNames, useLastNight, useOnline, useRatingsState } from "../data/hooks";
import { NEW_BADGE_UNDER, START_RATING, clubRanking } from "../lib/rating";
import { useMe } from "../lib/me";
import { searchPlayers } from "../lib/names";
import { shareLink } from "../lib/shareLink";
import { nightDate } from "../lib/schedule";
import Icon from "../components/Icon";
import Loading from "../components/Loading";
import PageHead from "../components/PageHead";
import PlayerSearch from "../components/PlayerSearch";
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
    <>
      <PageHead title="Rankings"><p className="hero-meta">Each club ranks its own nights. Pick one:</p></PageHead>
      {clubs === null && <Loading what="clubs" rows={2} />}
      {clubs?.length === 0 && <div className="card"><p className="muted">No clubs yet.</p></div>}
      {!!clubs?.length && (
        <div className="stack">
          {clubs.map((c) => <Link key={c.id} className="card golink" to={`/rankings/c/${c.id}`}><Icon name="ranking" /><span>{c.name}</span><Icon name="next" /></Link>)}
        </div>
      )}
    </>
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
  // Filtered, never re-ordered or re-numbered: 12th stays 12th.
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const found = new Set(searchPlayers(ranked.map((r) => r.p), q));
    return ranked.filter((r) => found.has(r.p));
  }, [ranked, q]);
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

  if (clubs === null) return <Loading what="the ranking" rows={8} head />;
  const club = clubs.find((c) => c.id === clubId);
  if (!club) {
    return (
      <>
        <PageHead title="Unknown club" />
        <div className="card stack">
          <p>This club isn't on the list. The link may be wrong.</p>
          <div><UpLink className="btn" to="/rankings">See every club's rankings</UpLink></div>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHead eyebrow={club.name} title="Rankings"
        side={<button className="btn" onClick={() => shareLink(`${location.origin}/rankings/c/${club.id}`, `${club.name} rankings`, `${club.name} player rankings`, flash)}><Icon name="share" />Share link</button>}>
        {clubs.length > 1 && (
          <nav className="clubs" aria-label="Clubs">
            {clubs.map((c) => c.id === clubId ? <span key={c.id} aria-current="true">{c.name}</span> : <Link key={c.id} replace to={`/rankings/c/${c.id}`}>{c.name}</Link>)}
          </nav>
        )}
      </PageHead>
      {membership && stale && Object.keys(stale).length > 0 && <RecalcBanner busy={busy} online={online} err={err} onRun={recalc} />}
      {players === null && <Loading what="the ranking" rows={8} />}
      {players && ranked.length === 0 && (
        <div className="card empty"><Icon name="ranking" size={28} /><p className="muted">No rated matches at {club.name} yet. The ranking appears once an organizer finalizes a night.</p></div>
      )}
      {ranked.length > 0 && <PlayerSearch value={q} onChange={setQ} found={shown.length} none={`Nobody by that name is ranked at ${club.name} yet.`} />}
      {shown.length > 0 && (
        <div className="card rank-card">
          <ol className="rank-list">
            {shown.map(({ p, s, place }) => (
              <li key={p.id} className={p.id === me ? "me" : undefined}>
                <Link className="rank-row" to={`/rankings/c/${club.id}/p/${p.id}`}>
                  <span className={`rank-pos p${place}`}>{place}</span>
                  <span className="rank-who">
                    <span className="rank-name">{p.name}{p.id === me && <span className="you">You</span>}</span>
                    <span className="muted small">{s.ratedMatches} {s.ratedMatches === 1 ? "match" : "matches"}{s.ratedMatches < NEW_BADGE_UNDER && " · New"}</span>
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
      {shown.length > 0 && (
        <div>
          {lastNight && <p className="muted small">▲ and ▼ show the points won and lost on the last night, {nightDate(lastNight.date)}.</p>}
          <details className="how">
            <summary>How the ranking works<Icon name="down" size={18} /></summary>
            <p>Everyone starts at {START_RATING} at each club, and only this club's nights count. After a night, an organizer finalizes it and the ratings move
              by each team's share of the games, compared with what the ratings expected.</p>
            <p>New means fewer than {NEW_BADGE_UNDER} rated matches here.</p>
          </details>
        </div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
