import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useSessionContext } from "../session";
import { addPlayer, createTournament } from "../data/api";
import { useAllPlayers, useOnline } from "../data/hooks";
import { endTime } from "../lib/schedule";
import { CUP_GROUPS, CUP_MINUTES, cupEndTime } from "../lib/cup";
import { toPlayerIds, type SeatPlayers } from "../lib/teamPlayers";
import type { TeamsPerGroup } from "../lib/types";
import TeamPlayersFields from "../components/TeamPlayersFields";

const cairoToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

export default function NewTournament() {
  const s = useSessionContext();
  const nav = useNavigate();
  const [name, setName] = useState("Padel Night");
  const [date, setDate] = useState(cairoToday());
  const [startTime, setStart] = useState("21:00");
  const [matchMinutes, setMinutes] = useState(20);
  const [size, setSize] = useState<8 | 10 | 12>(8);
  const cup = size === 12;
  const n: TeamsPerGroup = size === 8 ? 4 : size === 10 ? 5 : 3;
  // The cup's first-to-6 matches run longer: 35 minutes unless the length was already changed.
  const pickSize = (k: 8 | 10 | 12) => {
    if (k === 12 && matchMinutes === 20) setMinutes(CUP_MINUTES);
    if (k !== 12 && cup && matchMinutes === CUP_MINUTES) setMinutes(20);
    setSize(k);
  };
  const [seats, setSeats] = useState<SeatPlayers>({});
  const players = useAllPlayers();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (s.loading) return <div className="center muted">Loading…</div>;
  if (!s.user || !s.membership) return <Navigate to="/" replace />;

  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setErr(null);
      try {
        const id = await createTournament(s.membership!.clubId, s.user!.uid, {
          name, date, startTime, matchMinutes, teamsPerGroup: n, ...(cup ? { format: "cup12" as const } : {}), teamPlayers: toPlayerIds(seats, n),
        });
        nav(`/t/${id}`);
      } catch (e) { console.error(e); setErr("Couldn't create the tournament. Check your connection and try again."); setBusy(false); }
    }}>
      <h1 style={{ fontSize: 26 }}>New tournament</h1>
      <div className="card stack">
        <div className="grid2">
          <label className="field"><span>Name</span><input id="tName" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></label>
          <label className="field"><span>Date</span><input id="tDate" type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
          <label className="field"><span>Start time</span><input id="tStart" type="time" value={startTime} onChange={(e) => setStart(e.target.value)} required /></label>
          <label className="field"><span>Match length (minutes)</span>
            <input id="tMin" type="number" inputMode="numeric" min={5} max={90} value={matchMinutes} onChange={(e) => setMinutes(Math.max(5, Math.min(90, +e.target.value || 20)))} />
          </label>
        </div>
        <div className="row">
          <span className="label">Teams</span>
          <div className="seg" role="group" aria-label="Tournament size">
            <button type="button" aria-pressed={size === 8} onClick={() => pickSize(8)}>8 teams</button>
            <button type="button" aria-pressed={size === 10} onClick={() => pickSize(10)}>10 teams</button>
            <button type="button" aria-pressed={size === 12} onClick={() => pickSize(12)}>12 teams</button>
          </div>
        </div>
        {cup ? (
          <p className="muted small">
            12 teams · 4 groups of 3, each group on its own court. First to 6 games, no draws; the third team in each group
            goes out. Quarter-finals on courts 1–4, semi-finals on courts 2 and 3, final on court 2.
            Finishes around {cupEndTime({ startTime, matchMinutes })}.
          </p>
        ) : (
          <p className="muted small">
            2 groups of {n} on 4 courts. {n === 5 ? "One team per group rests each round. " : ""}
            Semi-finals on courts 2 and 3, final on court 2. Finishes around {endTime({ startTime, matchMinutes, teamsPerGroup: n })}.
          </p>
        )}
      </div>
      <div className="card stack">
        <h2>Teams</h2>
        <p className="muted small">You can leave these empty and fill them in later.</p>
        <TeamPlayersFields n={n} groups={cup ? CUP_GROUPS : ["A", "B"]} values={seats} onChange={setSeats} players={players ?? []} online={online}
          onAdd={(playerName) => addPlayer(s.membership!.clubId, s.user!.uid, playerName)} />
      </div>
      {err && <div className="banner err">{err}</div>}
      <div className="row">
        <button className="btn primary" type="submit" disabled={busy}>{busy ? "Creating…" : "Create tournament"}</button>
        <button className="btn ghost" type="button" onClick={() => nav("/")}>Cancel</button>
      </div>
    </form>
  );
}
