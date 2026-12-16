import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { useAllPlayers, usePlayerEvents } from "../data/hooks";

const NOTE = "Points depend on your share of the games compared with what the ratings expected, so a narrow win over a weaker team can lose points.";

/** "A-r0-1" → "Group A", "F" → "Final", "SF1" / "QF2" as they are. */
const matchName = (id: string) => (/^[A-D]-r/.test(id) ? `Group ${id[0]}` : id === "F" ? "Final" : id);
const day = (date: string) =>
  new Date(date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
/** +8.0, −6.1, 0.0 */
const signed = (d: number) => `${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d).toFixed(1)}`;

/** /rankings/p/:playerId: a player's rated matches, newest first, with the points each one moved. */
export default function PlayerHistory() {
  const { playerId = "" } = useParams();
  const players = useAllPlayers();
  const { events, more } = usePlayerEvents(playerId);
  const byId = useMemo(() => new Map((players ?? []).map((p) => [p.id, p])), [players]);
  const name = (id: string) => byId.get(id)?.name ?? "Unknown player";
  const back = <div><Link to="/rankings">← All rankings</Link></div>;

  if (players === null) return <div className="center muted">Loading…</div>;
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

  return (
    <div className="stack" style={{ maxWidth: 620 }}>
      {back}
      <div className="hero">
        <div>
          <div className="label">Rating history</div>
          <h1>{p.name}</h1>
        </div>
        <div className="hist-now">
          <b>{Math.round(p.rating)}</b>
          <span className="muted small">{p.ratedMatches} rated {p.ratedMatches === 1 ? "match" : "matches"}</span>
        </div>
      </div>
      <p className="muted small">{NOTE}</p>
      {events === null && <div className="muted">Loading matches…</div>}
      {events?.length === 0 && <div className="card"><p className="muted">No rated matches yet.</p></div>}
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
