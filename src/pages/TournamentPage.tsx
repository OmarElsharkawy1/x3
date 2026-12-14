import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useSessionContext } from "../session";
import { membershipFor, useCanSeeMoney, useTeamPlayers, useTournament } from "../data/hooks";
import { endTime, restingSlot, ROUNDS, slotTime } from "../lib/schedule";
import { bracket, groupDone, standings } from "../lib/standings";
import { labelFor, teamLabels } from "../lib/teamPlayers";
import type { Match, Team, Tournament } from "../lib/types";
import Header from "../components/tournament/Header";
import MatchCard from "../components/tournament/MatchCard";
import { Slot, useCollapsed } from "../components/tournament/RoundSection";
import GroupTable from "../components/tournament/GroupTable";
import TeamSchedule from "../components/tournament/TeamSchedule";
import TeamsEditor, { ClearScores } from "../components/tournament/TeamsEditor";
import { teamName, type Labels } from "../components/tournament/shared";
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
      <Header t={t} teams={data.teams} matches={data.matches} labels={labels} isAdmin={isAdmin} flash={flash}
        subtitle={`${t.teamsPerGroup * 2} teams · 2 groups of ${t.teamsPerGroup}`} endTime={endTime(t)} />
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

/* ---------------- matches ---------------- */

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

/* ---------------- standings ---------------- */

function StandingsTab({ t, teams, matches, labels }: { t: Tournament; teams: Team[]; matches: Match[]; labels: Labels }) {
  const n = t.teamsPerGroup;
  return (
    <div className="groups">
      {(["A", "B"] as const).map((g) => (
        <GroupTable key={g} group={g} rows={standings(g, teams, matches, n)} labels={labels}
          note={groupDone(g, matches) ? "Group finished. Top 2 go to the semis."
            : `Each team plays ${n - 1} matches. Top 2 go to the semis. Win 3, draw 1. Ties: game difference, games won, head-to-head.`} />
      ))}
    </div>
  );
}

/* ---------------- teams & team schedule ---------------- */

function TeamsTab({ t, teams, matches, labels, isAdmin, uid, flash }: {
  t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; isAdmin: boolean; uid: string; flash: (m: string) => void;
}) {
  return (
    <div className="stack" style={{ gap: 18 }}>
      {isAdmin && <TeamsEditor t={t} teams={teams} matches={matches} groups={["A", "B"]} n={t.teamsPerGroup} uid={uid} flash={flash} allowFormatSwitch />}
      <TeamSchedule t={t} groups={["A", "B"]} n={t.teamsPerGroup} matches={matches} labels={labels} />
      {isAdmin && <ClearScores t={t} matches={matches} flash={flash} />}
    </div>
  );
}
