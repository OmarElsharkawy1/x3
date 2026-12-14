import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useSessionContext } from "../session";
import { membershipFor, useCanSeeMoney, useClubPlayers, useOnline, useTeamPlayers, useTournament } from "../data/hooks";
import {
  addPlayer, clearScores, deleteTournament, resetTeams, saveScore, saveTeamPlayers, saveTiebreak, setFormat, updateTournament,
} from "../data/api";
import { endTime, restingSlot, ROUNDS, slotTime } from "../lib/schedule";
import { bracket, groupDone, hasResult, standings } from "../lib/standings";
import { renderScheduleImage, shareOrDownload } from "../lib/exportImage";
import { fromTeams, labelFor, teamLabels, toPlayerIds, type SeatPlayers, type TeamLabel } from "../lib/teamPlayers";
import type { Match, Team, TeamsPerGroup, Tournament } from "../lib/types";
import TeamPlayersFields from "../components/TeamPlayersFields";
import MoneyTab from "./MoneyTab";

type Tab = "matches" | "standings" | "teams" | "money";
const TABS: Tab[] = ["matches", "standings", "teams", "money"];
const TAB_NAMES: Record<Tab, string> = { matches: "Matches", standings: "Standings", teams: "Teams", money: "Money" };

export default function TournamentPage() {
  const { id } = useParams();
  const s = useSessionContext();
  const data = useTournament(id);
  const [tab, setTab] = useState<Tab>(() => (TABS.includes(location.hash.slice(1) as Tab) ? location.hash.slice(1) as Tab : "matches"));
  const [toast, setToast] = useState<string | null>(null);

  const teamPlayers = useTeamPlayers(data.teams);
  const labels = useMemo(() => teamLabels(data.teams, teamPlayers.players), [data.teams, teamPlayers.players]);

  const t = data.tournament;
  // You edit a tournament if you're an admin of its club, whichever of your clubs is current.
  const tm = membershipFor(s, t?.clubId);
  const isAdmin = Boolean(t && tm);
  // Money is private: only the owner and the admins the owner allows ever get the tab, in clubs with Finances.
  const canMoney = useCanSeeMoney(tm, s.user?.uid) && isAdmin;

  if (data.loading || teamPlayers.loading) return <div className="center muted">Loading tournament…</div>;
  if (data.notFound || !t) {
    return (
      <div className="center"><div className="welcome">
        <h2>Tournament not found</h2>
        <p className="muted">The link may be wrong, or the tournament was deleted.</p>
        <Link className="btn" to="/">Go home</Link>
      </div></div>
    );
  }

  const go = (x: Tab) => { setTab(x); history.replaceState(null, "", `#${x}`); };
  const tabs = canMoney ? TABS : TABS.filter((x) => x !== "money");
  const shown: Tab = tabs.includes(tab) ? tab : "matches";
  const flash = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2500); };

  return (
    <>
      <Header t={t} teams={data.teams} matches={data.matches} labels={labels} isAdmin={isAdmin} flash={flash} />
      <div className="tabs" role="tablist">
        {tabs.map((x) => (
          <button key={x} role="tab" aria-selected={shown === x} onClick={() => go(x)}>{TAB_NAMES[x]}</button>
        ))}
      </div>
      {shown === "matches" && <MatchesTab t={t} teams={data.teams} matches={data.matches} labels={labels} isAdmin={isAdmin} uid={s.user?.uid ?? ""} />}
      {shown === "standings" && <StandingsTab t={t} teams={data.teams} matches={data.matches} labels={labels} />}
      {shown === "teams" && <TeamsTab t={t} teams={data.teams} matches={data.matches} labels={labels} isAdmin={isAdmin} uid={s.user?.uid ?? ""} flash={flash} />}
      {shown === "money" && <MoneyTab t={t} teams={data.teams} players={teamPlayers.players} />}
      {!isAdmin && (
        <p className="muted small">
          Scores update live. {s.user ? "Only this club's admins can edit." : <>Organizer? <Link to="/">Sign in</Link> to edit.</>}
        </p>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

/* ---------------- helpers ---------------- */

type Labels = Record<string, TeamLabel>;
/** Short form ("Omar E. & Mohamed H."); full names only on match cards. */
const teamName = (labels: Labels, id: string | null) => labelFor(labels, id)?.short ?? null;

/* ---------------- header ---------------- */

function Header({ t, teams, matches, labels, isAdmin, flash }: { t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; isAdmin: boolean; flash: (m: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [busyImg, setBusyImg] = useState(false);
  const played = matches.filter(hasResult).length;
  const total = matches.length || 1;
  const dateStr = new Date(t.date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  const share = async () => {
    const url = `${location.origin}/t/${t.id}`;
    const nav = navigator as any;
    if (nav.share) { try { await nav.share({ title: t.name, text: `${t.name} – live scores`, url }); return; } catch { /* fall through */ } }
    try { await navigator.clipboard.writeText(url); flash("Link copied"); } catch { prompt("Copy this link", url); }
  };

  const exportImg = async () => {
    setBusyImg(true);
    try {
      const blob = await renderScheduleImage(t, teams, matches, labels);
      const r = await shareOrDownload(blob, `${t.name.replace(/[^\w-]+/g, "-")}-schedule.png`);
      if (r === "downloaded") flash("Image saved");
    } catch (e) { console.error(e); flash("Couldn't make the image. Try again."); }
    finally { setBusyImg(false); }
  };

  return (
    <div className="stack">
      <div className="hero">
        <div>
          <div className="label">{dateStr}</div>
          <h1>{t.name}</h1>
          <div className="muted small">
            {t.teamsPerGroup * 2} teams · 2 groups of {t.teamsPerGroup} · 4 courts · {t.matchMinutes}-min matches ·{" "}
            {slotTime(t.startTime, t.matchMinutes, 0)} – {endTime(t)}
          </div>
        </div>
        <div className="progress">
          <div className="label">Matches played</div>
          <b>{played} / {total}</b>
          <div className="bar"><i style={{ width: `${(played / total) * 100}%` }} /></div>
        </div>
      </div>
      <div className="row">
        <button className="btn" onClick={share}>Share link</button>
        <button className="btn" onClick={exportImg} disabled={busyImg}>{busyImg ? "Making image…" : "Schedule image"}</button>
        {isAdmin && <button className="btn ghost" onClick={() => setEditing((v) => !v)}>{editing ? "Close details" : "Edit details"}</button>}
      </div>
      {editing && isAdmin && <DetailsForm t={t} onDone={() => { setEditing(false); flash("Details saved"); }} />}
    </div>
  );
}

function DetailsForm({ t, onDone }: { t: Tournament; onDone: () => void }) {
  const nav = useNavigate();
  const [v, setV] = useState({ name: t.name, date: t.date, startTime: t.startTime, matchMinutes: t.matchMinutes });
  const [confirmDel, setConfirmDel] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form className="card stack" onSubmit={async (e) => {
      e.preventDefault();
      try { await updateTournament(t.id, v); onDone(); } catch { setErr("Couldn't save. Check your connection and try again."); }
    }}>
      <div className="grid2">
        <label className="field"><span>Name</span><input id="dName" type="text" value={v.name} maxLength={60} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
        <label className="field"><span>Date</span><input id="dDate" type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} /></label>
        <label className="field"><span>Start time</span><input id="dStart" type="time" value={v.startTime} onChange={(e) => setV({ ...v, startTime: e.target.value })} /></label>
        <label className="field"><span>Match length (minutes)</span><input id="dMin" type="number" min={5} max={90} value={v.matchMinutes} onChange={(e) => setV({ ...v, matchMinutes: Math.max(5, Math.min(90, +e.target.value || 20)) })} /></label>
      </div>
      {err && <div className="banner err">{err}</div>}
      <div className="row">
        <button className="btn primary" type="submit">Save details</button>
        {!confirmDel
          ? <button className="btn danger" type="button" onClick={() => setConfirmDel(true)} style={{ marginLeft: "auto" }}>Delete tournament</button>
          : <span className="confirm" style={{ marginLeft: "auto" }}>Delete this tournament and all its scores?
              <button className="btn danger sm" type="button" onClick={async () => { await deleteTournament(t.id); nav("/"); }}>Delete</button>
              <button className="btn sm" type="button" onClick={() => setConfirmDel(false)}>Keep</button>
            </span>}
      </div>
    </form>
  );
}

/* ---------------- matches ---------------- */

/** Which Matches-tab sections are collapsed, remembered per tournament on this device. */
function useCollapsed(tid: string) {
  const key = `x3.collapsed.${tid}`;
  const [closed, setClosed] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(key) ?? "[]")); } catch { return new Set(); }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify([...closed])); } catch { /* private mode: just don't remember */ }
  }, [key, closed]);
  const toggle = (id: string) => setClosed((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  return [closed, toggle] as const;
}

/** A time slot on the Matches tab; its header collapses and expands it. */
function Slot({ id, time, label, rest, ms, closed, onToggle, children }: {
  id: string; time: string; label: string; rest?: ReactNode; ms: Match[]; closed: boolean; onToggle: () => void; children: ReactNode;
}) {
  return (
    <section className="slot">
      <button type="button" className="slot-head" aria-expanded={!closed} aria-controls={`slot-${id}`} onClick={onToggle}>
        <span className="slot-text">
          <span className="time">{time}</span>
          <span className="label">{label}</span>
          {closed && <span className="progress">{ms.filter(hasResult).length} of {ms.length} played</span>}
          {rest}
        </span>
        <svg className="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {!closed && <div className="matches" id={`slot-${id}`}>{children}</div>}
    </section>
  );
}

function MatchesTab({ t, teams, matches, labels, isAdmin, uid }: { t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; isAdmin: boolean; uid: string }) {
  const n = t.teamsPerGroup;
  const b = useMemo(() => bracket(teams, matches, n), [teams, matches, n]);
  const [closed, toggle] = useCollapsed(t.id);
  const R = ROUNDS[n].length;
  const by = (id: string) => matches.find((m) => m.id === id);
  const kos = (...ids: string[]) => ids.map(by).filter((m): m is Match => Boolean(m));
  return (
    <div className="stack" style={{ gap: 22 }}>
      {ROUNDS[n].map((_, r) => {
        const rest = restingSlot(n, r);
        const ms = matches.filter((m) => m.stage === "group" && m.round === r).sort((x, y) => x.court - y.court);
        return (
          <Slot key={r} id={`r${r}`} time={slotTime(t.startTime, t.matchMinutes, r)} label={`Round ${r + 1}`} ms={ms}
            closed={closed.has(`r${r}`)} onToggle={() => toggle(`r${r}`)}
            rest={rest ? <span className="rest">Resting: <b style={{ color: "var(--ga)" }}>{teamName(labels, `A${rest}`)}</b> · <b style={{ color: "var(--gb)" }}>{teamName(labels, `B${rest}`)}</b></span> : undefined}>
            {ms.map((m) => (
              <MatchCard key={m.id} tid={t.id} m={m} label={`Group ${m.group} · Court ${m.court}`} chip={m.group!}
                t1={m.team1} t2={m.team2} labels={labels} isAdmin={isAdmin} uid={uid} />
            ))}
          </Slot>
        );
      })}
      <Slot id="sf" time={slotTime(t.startTime, t.matchMinutes, R)} label="Semi-finals" ms={kos("SF1", "SF2")}
        closed={closed.has("sf")} onToggle={() => toggle("sf")}>
          {by("SF1") && <MatchCard tid={t.id} m={by("SF1")!} label={`SF1 · 1st A v 2nd B · Court ${t.knockoutCourts.sf1}`} chip="ko" t1={b.sf1[0]} t2={b.sf1[1]} ph={["1st Group A", "2nd Group B"]} labels={labels} isAdmin={isAdmin} uid={uid} waiting="Waiting for groups" />}
          {by("SF2") && <MatchCard tid={t.id} m={by("SF2")!} label={`SF2 · 1st B v 2nd A · Court ${t.knockoutCourts.sf2}`} chip="ko" t1={b.sf2[0]} t2={b.sf2[1]} ph={["1st Group B", "2nd Group A"]} labels={labels} isAdmin={isAdmin} uid={uid} waiting="Waiting for groups" />}
      </Slot>
      <Slot id="f" time={slotTime(t.startTime, t.matchMinutes, R + 1)} label="Final" ms={kos("F")}
        closed={closed.has("f")} onToggle={() => toggle("f")}>
          {by("F") && <MatchCard tid={t.id} m={by("F")!} label={`Final · Court ${t.knockoutCourts.final}`} chip="ko" t1={b.final[0]} t2={b.final[1]} ph={["Winner SF1", "Winner SF2"]} labels={labels} isAdmin={isAdmin} uid={uid} waiting="Waiting for semis" />}
      </Slot>
      {b.champion && (
        <div className="champ"><span className="trophy">1</span><div><small>Champions</small><b>{labelFor(labels, b.champion)?.lines.join(" & ")}</b></div></div>
      )}
    </div>
  );
}

function MatchCard({ tid, m, label, chip, t1, t2, ph, labels, isAdmin, uid, waiting }: {
  tid: string; m: Match; label: string; chip: string; t1: string | null; t2: string | null; ph?: [string, string];
  labels: Labels; isAdmin: boolean; uid: string; waiting?: string;
}) {
  const ko = m.stage !== "group";
  const ready = Boolean(t1 && t2);
  const done = hasResult(m);
  let w1 = false, w2 = false;
  if (done) {
    if (m.score1! > m.score2!) w1 = true;
    else if (m.score2! > m.score1!) w2 = true;
    else if (ko) { w1 = m.tiebreakWinner === 1; w2 = m.tiebreakWinner === 2; }
  }
  const status = done ? "Final score" : ready ? (isAdmin ? "Enter games" : "Not played yet") : waiting ?? "";
  const set = (side: 1 | 2, raw: string) => {
    const v = raw === "" ? null : Math.max(0, Math.min(99, Math.floor(+raw)));
    if (raw !== "" && Number.isNaN(v)) return;
    saveScore(tid, m, side, v, uid, ko ? [t1, t2] : undefined).catch(console.error);
  };
  const side = (k: 1 | 2, id: string | null, win: boolean, placeholder?: string) => {
    const team = labelFor(labels, id);
    const name = team?.short ?? null;
    const val = k === 1 ? m.score1 : m.score2;
    return (
      <div className={`side ${win ? "win" : ""}`}>
        <span className="name">{team
          ? team.lines.map((line, i) => <span className="line" key={i}>{line}</span>)
          : <span className="tbd">{placeholder ?? "To be decided"}</span>}</span>
        {isAdmin
          ? <input className="score" type="number" inputMode="numeric" min={0} max={99} id={`${m.id}-${k}`}
              aria-label={`Games for ${name ?? placeholder ?? "team"}`} value={val ?? ""} disabled={!ready}
              onChange={(e) => set(k, e.target.value)} />
          : <span className="score ro">{val ?? "–"}</span>}
      </div>
    );
  };
  return (
    <div className={`match ${done ? "done" : ""}`}>
      <div className="mtop"><span className={`chip ${chip}`}>{label}</span><span className="status">{status}</span></div>
      {side(1, t1, w1, ph?.[0])}
      {side(2, t2, w2, ph?.[1])}
      {ko && done && m.score1 === m.score2 && ready && (
        <div className="tb">
          {isAdmin ? <>Level on games. Who won the tiebreak?
            <button className={m.tiebreakWinner === 1 ? "on" : ""} onClick={() => saveTiebreak(tid, m, 1, uid)}>{teamName(labels, t1)}</button>
            <button className={m.tiebreakWinner === 2 ? "on" : ""} onClick={() => saveTiebreak(tid, m, 2, uid)}>{teamName(labels, t2)}</button>
          </> : m.tiebreakWinner ? <>Won on tiebreak</> : <>Level on games, tiebreak pending</>}
        </div>
      )}
    </div>
  );
}

/* ---------------- standings ---------------- */

function StandingsTab({ t, teams, matches, labels }: { t: Tournament; teams: Team[]; matches: Match[]; labels: Labels }) {
  const n = t.teamsPerGroup;
  return (
    <div className="groups">
      {(["A", "B"] as const).map((g) => {
        const rows = standings(g, teams, matches, n);
        return (
          <div key={g} className="tablebox">
            <h3><span className="dot" style={{ background: g === "A" ? "var(--ga)" : "var(--gb)" }} />Group {g}</h3>
            <table>
              <thead><tr><th className="team">Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>+/-</th><th>Pts</th></tr></thead>
              <tbody>
                {rows.map((r, k) => (
                  <tr key={r.teamId} className={k < 2 ? "q" : ""}>
                    <td className="team"><span className="pos">{k + 1}</span>{teamName(labels, r.teamId)}</td>
                    <td>{r.p}</td><td>{r.w}</td><td>{r.d}</td><td>{r.l}</td>
                    <td>{r.gf - r.ga > 0 ? "+" : ""}{r.gf - r.ga}</td><td className="pts">{r.pts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="note">
              {groupDone(g, matches) ? "Group finished. Top 2 go to the semis."
                : `Each team plays ${n - 1} matches. Top 2 go to the semis. Win 3, draw 1. Ties: game difference, games won, head-to-head.`}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- teams & team schedule ---------------- */

function TeamsTab({ t, teams, matches, labels, isAdmin, uid, flash }: {
  t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; isAdmin: boolean; uid: string; flash: (m: string) => void;
}) {
  const n = t.teamsPerGroup;
  const [editing, setEditing] = useState(false);
  const [seats, setSeats] = useState<SeatPlayers>({});
  const [hints, setHints] = useState<Record<string, string>>({});
  const clubPlayers = useClubPlayers(isAdmin ? t.clubId : undefined);
  const online = useOnline();
  const [confirm, setConfirm] = useState<null | "format" | "clear" | "reset">(null);
  const [wantN, setWantN] = useState<TeamsPerGroup>(n);
  const anyScores = matches.some((m) => m.score1 != null || m.score2 != null);
  const seat5Players = teams.some((x) => x.slot === 5 && (x.playerIds?.length ?? 0) > 0);
  const losesPlayers = (k: TeamsPerGroup) => k === 4 && seat5Players;

  const openEdit = () => {
    setSeats(fromTeams(teams));
    setHints(Object.fromEntries(teams.filter((x) => x.name && !x.playerIds?.length).map((x) => [x.id, x.name])));
    setEditing(true);
  };
  const switchFormat = async (k: TeamsPerGroup) => {
    await setFormat(t, k);
    if (k === 4) setSeats((prev) => ({ ...prev, A5: [null, null], B5: [null, null] }));
    setConfirm(null);
    flash(`Switched to ${k * 2} teams`);
  };
  const pickFormat = (k: TeamsPerGroup) => {
    if (k === n) return;
    setWantN(k);
    if (anyScores || losesPlayers(k)) setConfirm("format");
    else switchFormat(k);
  };

  const slots = (g: "A" | "B", slot: number) =>
    ROUNDS[n].map((rd, r) => {
      if (rd.rest === slot - 1) return null;
      const m = matches.find((m) => m.stage === "group" && m.group === g && m.round === r && (m.team1 === `${g}${slot}` || m.team2 === `${g}${slot}`));
      if (!m) return null;
      return { court: m.court, opp: m.team1 === `${g}${slot}` ? m.team2 : m.team1 };
    });

  return (
    <div className="stack" style={{ gap: 18 }}>
      {isAdmin && (
        <div className="card stack">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2>Teams</h2>
            <div className="row">
              <div className="seg" role="group" aria-label="Tournament size">
                <button type="button" aria-pressed={n === 4} onClick={() => pickFormat(4)}>8 teams</button>
                <button type="button" aria-pressed={n === 5} onClick={() => pickFormat(5)}>10 teams</button>
              </div>
              {!editing && <button className="btn" onClick={openEdit}>Edit teams</button>}
            </div>
          </div>
          {confirm === "format" && (
            <div className="confirm">Switch to {wantN * 2} teams? This {[
                anyScores && "clears all scores",
                losesPlayers(wantN) && "takes the players off A5 and B5",
              ].filter(Boolean).join(" and ")}{losesPlayers(wantN) ? "" : ". Players stay"}.
              <button className="btn danger sm" onClick={() => switchFormat(wantN)}>Switch to {wantN * 2} teams</button>
              <button className="btn sm" onClick={() => setConfirm(null)}>Cancel</button>
            </div>
          )}
          {editing && (
            <>
              <TeamPlayersFields n={n} values={seats} onChange={setSeats} players={clubPlayers ?? []} online={online}
                hints={hints} onAdd={(name) => addPlayer(t.clubId, uid, name)} />
              <div className="row">
                <button className="btn primary" onClick={async () => { await saveTeamPlayers(t.id, toPlayerIds(seats, n)); setEditing(false); flash("Teams saved"); }}>Save teams</button>
                <button className="btn" onClick={() => setEditing(false)}>Cancel</button>
                {confirm !== "reset"
                  ? <button className="btn danger" style={{ marginLeft: "auto" }} onClick={() => setConfirm("reset")}>Reset teams</button>
                  : <span className="confirm" style={{ marginLeft: "auto" }}>Remove all players and scores?
                      <button className="btn danger sm" onClick={async () => { await resetTeams(t); setConfirm(null); setSeats({}); setHints({}); flash("Teams reset"); }}>Yes, reset</button>
                      <button className="btn sm" onClick={() => setConfirm(null)}>Keep</button>
                    </span>}
              </div>
              <p className="muted small">Changing a team's players keeps its scores.</p>
            </>
          )}
        </div>
      )}

      <div className="tablebox">
        <h3>Team schedule</h3>
        <table className="sched">
          <thead>
            <tr><th className="team">Team</th>
              {ROUNDS[n].map((_, r) => <th key={r}>Round {r + 1}<span className="t">{slotTime(t.startTime, t.matchMinutes, r)}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {(["A", "B"] as const).flatMap((g) => [
              <tr key={`g${g}`} className="grp"><td colSpan={ROUNDS[n].length + 1}><span className="dot" style={{ background: g === "A" ? "var(--ga)" : "var(--gb)" }} /> Group {g}</td></tr>,
              ...Array.from({ length: n }, (_, i) => i + 1).map((slot) => (
                <tr key={`${g}${slot}`}>
                  <td className="team">{teamName(labels, `${g}${slot}`)}</td>
                  {slots(g, slot).map((c, r) => c
                    ? <td key={r}><span className="ct">Court {c.court}</span>vs {teamName(labels, c.opp)}</td>
                    : <td key={r} className="rest">Resting</td>)}
                </tr>
              )),
            ])}
          </tbody>
        </table>
      </div>

      {isAdmin && (
        <div className="row">
          {confirm !== "clear"
            ? <button className="btn ghost" onClick={() => setConfirm("clear")} disabled={!anyScores}>Clear all scores</button>
            : <span className="confirm">Clear every score in this tournament?
                <button className="btn danger sm" onClick={async () => { await clearScores(t); setConfirm(null); flash("Scores cleared"); }}>Yes, clear</button>
                <button className="btn sm" onClick={() => setConfirm(null)}>Cancel</button>
              </span>}
        </div>
      )}
    </div>
  );
}
