import { useTitle } from "../lib/useTitle";
import { useMemo } from "react";
import RatingChart from "../components/RatingChart";
import { playerStats, ratingLine } from "../lib/playerStats";
import { Navigate, useParams } from "react-router-dom";
import { UpLink } from "../nav";
import { useAllPlayers, useClubNames, usePlayerEvents } from "../data/hooks";
import { clubStanding, mainClub } from "../lib/rating";

const NOTE = "Points depend on your share of the games compared with what the ratings expected, so a narrow win over a weaker team can lose points.";

/** "A-r0-1" → "Group A", "F" → "Final", "SF1" / "QF2" as they are. */
const matchName = (id: string) => (/^[A-D]-r/.test(id) ? `Group ${id[0]}` : id === "F" ? "Final" : id);
const day = (date: string) =>
  new Date(date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
/** +8.0, −6.1, 0.0 */
const signed = (d: number) => `${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d).toFixed(1)}`;

/** /rankings/p/:playerId, from links shared before rankings were per club: their club with the most matches. */
export function OldPlayerLink() {
  const { playerId = "" } = useParams();
  const players = useAllPlayers();
  if (players === null) return <div className="center muted">Loading…</div>;
  const p = players.find((x) => x.id === playerId);
  const club = p && mainClub(p);
  return <Navigate replace to={club ? `/rankings/c/${club}/p/${playerId}` : "/rankings"} />;
}

/** /rankings/c/:clubId/p/:playerId: a player's rated matches at one club, newest first, with the points each one moved. */
export default function PlayerHistory() {
  const { clubId = "", playerId = "" } = useParams();
  const players = useAllPlayers();
  const clubs = useClubNames();
  const { events, more, whole } = usePlayerEvents(playerId, clubId);
  const byId = useMemo(() => new Map((players ?? []).map((p) => [p.id, p])), [players]);
  const name = (id: string) => byId.get(id)?.name ?? "Unknown player";
  const club = clubs?.find((c) => c.id === clubId)?.name ?? "this club";
  useTitle(byId.get(playerId)?.name);
  const back = <div><UpLink to={`/rankings/c/${clubId}`}>← {club} rankings</UpLink></div>;

  if (players === null || clubs === null) return <div className="center muted">Loading…</div>;
  const p = byId.get(playerId);
  if (!p) {
    return (
      <div className="stack" style={{ maxWidth: 620 }}>
        {back}
        <div className="card stack">
          <h2>Unknown player</h2>
          <p className="muted">This player isn't on the list.</p>
        </div>
      </div>
    );
  }

  const here = clubStanding(p, clubId);
  const stats = playerStats(events ?? []);
  const line = ratingLine(events ?? []);
  const span = more || !whole ? `Last ${events!.length} matches` : `All ${events?.length ?? 0} matches`;
  return (
    <div className="stack" style={{ maxWidth: 620 }}>
      {back}
      <div className="hero">
        <div>
          <div className="label">Rating history</div>
          <h1>{p.name}</h1>
        </div>
        {here && (
          <div className="hist-now">
            <b>{Math.round(here.rating)}</b>
            <span className="muted small">{here.ratedMatches} rated {here.ratedMatches === 1 ? "match" : "matches"}</span>
          </div>
        )}
      </div>
      {!!events?.length && (
        <div className="card stack">
          <dl className="stats">
            <div><dt>Won</dt><dd>{stats.won}</dd></div>
            <div><dt>Drawn</dt><dd>{stats.drawn}</dd></div>
            <div><dt>Lost</dt><dd>{stats.lost}</dd></div>
            <div><dt>Games won</dt><dd>{Math.round((stats.gamesWon / (stats.games || 1)) * 100)}%</dd></div>
          </dl>
          {line.length > 3 && <RatingChart points={line} title={`Rating · ${span.toLowerCase()}`} name={name} />}
          {stats.best && (
            <p className="small">Best partner: <b>{name(stats.best.id)}</b>{" "}
              <span className="muted">{signed(stats.best.delta)} points in {stats.best.matches} matches together</span></p>
          )}
        </div>
      )}
      <p className="muted small">{NOTE}</p>
      {events === null && <div className="muted">Loading matches…</div>}
      {!whole && events !== null && <p className="muted small">These are the matches saved on this phone. Connect to see them all.</p>}
      {whole && events?.length === 0 && <div className="card"><p className="muted">No rated matches at {club} yet.</p></div>}
      {!!events?.length && (
        <div className="card stack">
          <ol className="hist-list">
            {events.map((e) => (
              <li key={`${e.tid}_${e.matchId}`} className="hist-row">
                <div className="hist-main">
                  <div className="muted small">{day(e.date)} · {matchName(e.matchId)}</div>
                  <div>with {name(e.teammateId)}</div>
                  <div className="muted">v {name(e.opponentIds[0])} &amp; {name(e.opponentIds[1])}</div>
                </div>
                <div className="hist-side">
                  <span className="hist-score">
                    {e.gamesFor}–{e.gamesAgainst}
                    {e.tiebreak && <> <span className="pill">TB {e.tiebreak}</span></>}
                  </span>
                  <span className={`delta${e.delta > 0 ? " up" : e.delta < 0 ? " down" : ""}`}>{signed(e.delta)}</span>
                </div>
              </li>
            ))}
          </ol>
          {more && <div><button className="btn" onClick={more}>Show more</button></div>}
        </div>
      )}
    </div>
  );
}
