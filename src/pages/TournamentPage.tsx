import { lazy, Suspense, useMemo, useRef } from "react";
import { useParams } from "react-router-dom";
import { UpLink } from "../nav";
import { useSessionContext } from "../session";
import { membershipFor, useCanSeeMoney, useTeamPlayers, useTournament } from "../data/hooks";
import { endTime, restingSlot, ROUNDS, slotTime } from "../lib/schedule";
import { bracket, groupDone, standings } from "../lib/standings";
import { liveSlot } from "../lib/night";
import { teamLabels } from "../lib/teamPlayers";
import type { Entry, Match, Player, Team, Tournament } from "../lib/types";
import { useNow } from "../lib/useNow";
import Frame from "../components/tournament/Frame";
import MatchCard from "../components/tournament/MatchCard";
import { finishedSections, Slot, useCollapsed } from "../components/tournament/RoundSection";
import Champions from "../components/tournament/Champions";
import MyMatches from "../components/tournament/MyMatches";
import GroupTable from "../components/tournament/GroupTable";
import TeamSchedule from "../components/tournament/TeamSchedule";
import TeamsEditor, { ClearScores } from "../components/tournament/TeamsEditor";
import NightPlayers from "../components/tournament/NightPlayers";
import { teamName, type Labels } from "../components/tournament/shared";
import CupPage from "./CupPage";

const MoneyTab = lazy(() => import("./MoneyTab"));

export default function TournamentPage() {
  const { id } = useParams();
  const s = useSessionContext();
  const data = useTournament(id);

  const teamPlayers = useTeamPlayers(data.teams);
  const labels = useMemo(() => teamLabels(data.teams, teamPlayers.players), [data.teams, teamPlayers.players]);

  const t = data.tournament;
  // You edit a tournament if you're an admin of its club, whichever of your clubs is current.
  const tm = membershipFor(s, t?.clubId);
  const isAdmin = Boolean(t && tm);
  // Money is private: only the owner and the admins the owner allows ever get the tab, in clubs with Finances.
  const canMoney = useCanSeeMoney(tm, s.user?.uid) && isAdmin;

  // Wait for the players' names once. After that, a night's first players (an empty night's
  // first Save teams) mustn't take the page back to Loading: that would drop the toast and the tab.
  const shown = useRef<string | undefined>(undefined);
  if (!data.loading && !teamPlayers.loading) shown.current = id;
  if (data.loading || (teamPlayers.loading && shown.current !== id)) return <div className="center muted">Loading tournament…</div>;
  if (data.notFound || !t) {
    return (
      <div className="center"><div className="welcome">
        <h2>Tournament not found</h2>
        <p className="muted">The link may be wrong, or the tournament was deleted.</p>
        <UpLink className="btn" to="/">Go home</UpLink>
      </div></div>
    );
  }

  const uid = s.user?.uid ?? "";
  const common = { t, teams: data.teams, matches: data.matches, labels, isAdmin, canMoney, uid, signedIn: Boolean(s.user) };
  if (t.format === "cup12") return <CupPage {...common} entries={data.entries} players={teamPlayers.players} />;

  return (
    <Frame {...common} subtitle={`${t.teamsPerGroup * 2} teams · 2 groups of ${t.teamsPerGroup}`} endTime={endTime(t)}>
      {(tab, flash) => <>
        {tab === "matches" && <MatchesTab t={t} teams={data.teams} matches={data.matches} labels={labels} players={teamPlayers.players} isAdmin={isAdmin} uid={uid} />}
        {tab === "standings" && <StandingsTab t={t} teams={data.teams} matches={data.matches} labels={labels} />}
        {tab === "teams" && <TeamsTab t={t} teams={data.teams} matches={data.matches} entries={data.entries} labels={labels} isAdmin={isAdmin} uid={uid} flash={flash} />}
        {tab === "money" && <Suspense fallback={<div className="muted">Loading…</div>}><MoneyTab t={t} teams={data.teams} players={teamPlayers.players} entries={data.entries} /></Suspense>}
      </>}
    </Frame>
  );
}

/* ---------------- matches ---------------- */

function MatchesTab({ t, teams, matches, labels, players, isAdmin, uid }: {
  t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; players: Map<string, Player>; isAdmin: boolean; uid: string;
}) {
  const n = t.teamsPerGroup;
  const b = useMemo(() => bracket(teams, matches, n), [teams, matches, n]);
  const R = ROUNDS[n].length;
  const live = liveSlot(t, matches, useNow());
  const by = (id: string) => matches.find((m) => m.id === id);
  const kos = (...ids: string[]) => ids.map(by).filter((m): m is Match => Boolean(m));
  const inRound = (r: number) => matches.filter((m) => m.stage === "group" && m.round === r).sort((x, y) => x.court - y.court);
  const [isClosed, toggle] = useCollapsed(t.id, finishedSections(live, [
    ...ROUNDS[n].map((_, r) => ({ id: `r${r}`, slot: r, ms: inRound(r) })), { id: "sf", slot: R, ms: kos("SF1", "SF2") },
  ]));
  return (
    <div className="stack" style={{ gap: 22 }}>
      <Champions champion={b.champion} sides={b.final} final={by("F")} labels={labels} />
      <MyMatches t={t} teams={teams} matches={matches} labels={labels} players={players} />
      {ROUNDS[n].map((_, r) => {
        const rest = restingSlot(n, r);
        const ms = inRound(r);
        return (
          <Slot key={r} id={`r${r}`} time={slotTime(t.startTime, t.matchMinutes, r)} label={`Round ${r + 1}`} ms={ms} live={live === r}
            closed={isClosed(`r${r}`)} onToggle={() => toggle(`r${r}`)}
            rest={rest ? <span className="rest">Resting: <b style={{ color: "var(--ga)" }}>{teamName(labels, `A${rest}`)}</b> · <b style={{ color: "var(--gb)" }}>{teamName(labels, `B${rest}`)}</b></span> : undefined}>
            {ms.map((m) => (
              <MatchCard key={m.id} t={t} m={m} label={`Group ${m.group} · Court ${m.court}`} chip={m.group!}
                t1={m.team1} t2={m.team2} labels={labels} isAdmin={isAdmin} uid={uid} />
            ))}
          </Slot>
        );
      })}
      <Slot id="sf" time={slotTime(t.startTime, t.matchMinutes, R)} label="Semi-finals" ms={kos("SF1", "SF2")} live={live === R}
        closed={isClosed("sf")} onToggle={() => toggle("sf")}>
          {by("SF1") && <MatchCard t={t} m={by("SF1")!} label={`SF1 · 1st A v 2nd B · Court ${t.knockoutCourts.sf1}`} chip="ko" t1={b.sf1[0]} t2={b.sf1[1]} ph={["1st Group A", "2nd Group B"]} labels={labels} isAdmin={isAdmin} uid={uid} waiting="Waiting for groups" />}
          {by("SF2") && <MatchCard t={t} m={by("SF2")!} label={`SF2 · 1st B v 2nd A · Court ${t.knockoutCourts.sf2}`} chip="ko" t1={b.sf2[0]} t2={b.sf2[1]} ph={["1st Group B", "2nd Group A"]} labels={labels} isAdmin={isAdmin} uid={uid} waiting="Waiting for groups" />}
      </Slot>
      <Slot id="f" time={slotTime(t.startTime, t.matchMinutes, R + 1)} label="Final" ms={kos("F")} live={live === R + 1}
        closed={isClosed("f")} onToggle={() => toggle("f")}>
          {by("F") && <MatchCard t={t} m={by("F")!} label={`Final · Court ${t.knockoutCourts.final}`} chip="ko" t1={b.final[0]} t2={b.final[1]} ph={["Winner SF1", "Winner SF2"]} labels={labels} isAdmin={isAdmin} uid={uid} waiting="Waiting for semis" />}
      </Slot>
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

function TeamsTab({ t, teams, matches, entries, labels, isAdmin, uid, flash }: {
  t: Tournament; teams: Team[]; matches: Match[]; entries: Entry[]; labels: Labels; isAdmin: boolean; uid: string; flash: (m: string) => void;
}) {
  return (
    <div className="stack" style={{ gap: 18 }}>
      <NightPlayers t={t} teams={teams} entries={entries} isAdmin={isAdmin} uid={uid} flash={flash} />
      {isAdmin && <TeamsEditor t={t} teams={teams} matches={matches} entries={entries} groups={["A", "B"]} n={t.teamsPerGroup} uid={uid} flash={flash} allowFormatSwitch />}
      <TeamSchedule t={t} groups={["A", "B"]} n={t.teamsPerGroup} matches={matches} labels={labels} />
      {isAdmin && <ClearScores t={t} matches={matches} flash={flash} />}
    </div>
  );
}
