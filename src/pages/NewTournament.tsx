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
import Loading from "../components/Loading";
import PageHead from "../components/PageHead";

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

  if (s.loading) return <Loading what="the form" head />;
  if (!s.user || !s.membership) return <GoHome />;

  return (
    <form className="stack wide" onSubmit={async (e) => {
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
      <PageHead title="New tournament"><p className="hero-meta">Next you'll add the night's players, then make the teams from them.</p></PageHead>
      <div className="card stack wide">
        <div className="grid2">
          <label className="field full"><span>Name</span><input id="tName" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></label>
          <label className="field full"><span>Date</span><input id="tDate" type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
          <label className="field"><span>Start time</span><input id="tStart" type="time" value={startTime} onChange={(e) => setStart(e.target.value)} required /></label>
          <label className="field"><span>Minutes a match</span>
            <MinutesInput id="tMin" value={matchMinutes} onChange={(m) => { picked.current = true; setMinutes(m); }} />
          </label>
        </div>
        <div className="field">
          <span>How many teams</span>
          <div className="choices" role="group" aria-label="Tournament size">
            <button type="button" className="choice" aria-pressed={size === 8} onClick={() => pickSize(8)}><span><b>8</b> teams</span>2 groups of 4</button>
            <button type="button" className="choice" aria-pressed={size === 10} onClick={() => pickSize(10)}><span><b>10</b> teams</span>2 groups of 5</button>
            <button type="button" className="choice" aria-pressed={size === 12} onClick={() => pickSize(12)}><span><b>12</b> teams</span>4 groups of 3</button>
          </div>
        </div>
        {cup ? (
          <p className="muted small">
            Finishes around <b>{cupEndTime({ startTime, matchMinutes })}</b>. Each group has its own court. First to 6 games, no draws; the third team
            in each group goes out. Quarter-finals on courts 1–4, semi-finals on 2 and 3, final on court 2.
          </p>
        ) : (
          <p className="muted small">
            Finishes around <b>{endTime({ startTime, matchMinutes, teamsPerGroup: n })}</b>. Everyone in a group plays each other, on 4 courts.
            {n === 5 ? " One team per group rests each round." : ""} Semi-finals on courts 2 and 3, final on court 2.
          </p>
        )}
      </div>
      {err && <div className="banner err">{err}</div>}
      <div className="row">
        <button className="btn primary" type="submit" disabled={busy}>{busy ? "Creating…" : "Create tournament"}</button>
        <button className="btn ghost" type="button" onClick={() => up("/")}>Cancel</button>
      </div>
    </form>
  );
}
