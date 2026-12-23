import { useTitle } from "../lib/useTitle";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { GoHome, useNav } from "../nav";
import { useSessionContext } from "../session";
import { createTournament } from "../data/api";
import { useClubTournaments } from "../data/hooks";
import { cairoToday, endTime } from "../lib/schedule";
import { CUP_MINUTES, cupEndTime } from "../lib/cup";
import type { TeamsPerGroup } from "../lib/types";
import MinutesInput from "../components/MinutesInput";

export default function NewTournament() {
  const s = useSessionContext();
  const nav = useNavigate();
  const { up } = useNav();
  const [name, setName] = useState("Padel Night");
  const [date, setDate] = useState(cairoToday());
  const [startTime, setStart] = useState("21:00");
  const [matchMinutes, setMinutes] = useState(20);
  const [size, setSize] = useState<8 | 10 | 12>(8);
  // Starts as the club's last night was: same size and match length, unless something was already picked.
  const last = useClubTournaments(s.membership?.clubId)?.[0];
  const picked = useRef(false);
  useTitle("New tournament");
  useEffect(() => {
    if (!last || picked.current) return;
    picked.current = true;
    setSize(last.format === "cup12" ? 12 : last.teamsPerGroup === 5 ? 10 : 8);
    setMinutes(last.matchMinutes);
  }, [last]);
  const cup = size === 12;
  const n: TeamsPerGroup = size === 8 ? 4 : size === 10 ? 5 : 3;
  // The cup's first-to-6 matches run longer: 35 minutes unless the length was already changed.
  const pickSize = (k: 8 | 10 | 12) => {
    picked.current = true;
    if (k === 12 && matchMinutes === 20) setMinutes(CUP_MINUTES);
    if (k !== 12 && cup && matchMinutes === CUP_MINUTES) setMinutes(20);
    setSize(k);
  };
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (s.loading) return <div className="center muted">Loading…</div>;
  if (!s.user || !s.membership) return <GoHome />;

  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setErr(null);
      try {
        const id = await createTournament(s.membership!.clubId, s.user!.uid, {
          name, date, startTime, matchMinutes, teamsPerGroup: n, ...(cup ? { format: "cup12" as const } : {}),
        });
        // Next: the night's players, then the teams.
        nav(`/t/${id}#teams`, { replace: true }); // the night takes the form's place
      } catch (e) { console.error(e); setErr("Couldn't create the tournament. Check your connection and try again."); setBusy(false); }
    }}>
      <h1 style={{ fontSize: 26 }}>New tournament</h1>
      <div className="card stack">
        <div className="grid2">
          <label className="field"><span>Name</span><input id="tName" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></label>
          <label className="field"><span>Date</span><input id="tDate" type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
          <label className="field"><span>Start time</span><input id="tStart" type="time" value={startTime} onChange={(e) => setStart(e.target.value)} required /></label>
          <label className="field"><span>Match length (minutes)</span>
            <MinutesInput id="tMin" value={matchMinutes} onChange={(m) => { picked.current = true; setMinutes(m); }} />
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
      <p className="muted small">Next you'll add the night's players, then make the teams from them.</p>
      {err && <div className="banner err">{err}</div>}
      <div className="row">
        <button className="btn primary" type="submit" disabled={busy}>{busy ? "Creating…" : "Create tournament"}</button>
        <button className="btn ghost" type="button" onClick={() => up("/")}>Cancel</button>
      </div>
    </form>
  );
}
