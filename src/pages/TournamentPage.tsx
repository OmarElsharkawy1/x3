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
import { Rounds, type Section } from "../components/tournament/RoundSection";
import Champions, { ChampionsNote } from "../components/tournament/Champions";
import MyMatches from "../components/tournament/MyMatches";
import GroupTable from "../components/tournament/GroupTable";
import TeamSchedule from "../components/tournament/TeamSchedule";
import TeamShort from "../components/tournament/TeamShort";
import TeamsEditor, { ClearScores } from "../components/tournament/TeamsEditor";
import NightPlayers from "../components/tournament/NightPlayers";
import type { Labels } from "../components/tournament/shared";
import Knockouts from "../components/tournament/Knockouts";
import Loading from "../components/Loading";
import CupPage from "./CupPage";

const MoneyTab = lazy(() => import("./MoneyTab"));

export default function TournamentPage() {
  const { id } = useParams();
  const s = useSessionContext();
  const data = useTournament(id);

  const teamPlayers = useTeamPlayers(data.teams);
  const labelled = useMemo(() => teamLabels(data.teams, teamPlayers.players), [data.teams, teamPlayers.players]);

  const t = data.tournament;
  // You edit a tournament if you're an admin of its club, whichever of your clubs is current.
  const tm = membershipFor(s, t?.clubId);
  const isAdmin = Boolean(t && tm);
  // Money is private: only the owner and the admins the owner allows ever get the tab, in clubs with Finances.
  const canMoney = useCanSeeMoney(tm, s.user?.uid) && isAdmin;

  // Wait for the players' names once. After that, new players on a team mustn't take the page back to Loading (that
  // would drop the toast and the tab): the teams as they were stay until the new names are here.
  const shown = useRef<{ id?: string; teams: Team[]; labels: Labels }>({ teams: [], labels: {} });
  if (!data.loading && !teamPlayers.loading) shown.current = { id, teams: data.teams, labels: labelled };
  if (data.loading || shown.current.id !== id) return <Loading what="the tournament" rows={5} head />;
  const { teams, labels } = shown.current;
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
  const common = { t, teams, matches: data.matches, entries: data.entries, unsent: data.unsent, labels, isAdmin, canMoney, uid, signedIn: Boolean(s.user) };
  if (t.format === "cup12") return <CupPage {...common} players={teamPlayers.players} />;

  return (
    <Frame {...common} endTime={endTime(t)}>
      {(tab, flash) => <>
        {tab === "matches" && <MatchesTab flash={flash} t={t} teams={teams} matches={data.matches} labels={labels} players={teamPlayers.players} isAdmin={isAdmin} uid={uid} />}
        {tab === "standings" && <StandingsTab t={t} teams={teams} matches={data.matches} labels={labels} />}
        {tab === "teams" && <TeamsTab t={t} teams={teams} matches={data.matches} entries={data.entries} labels={labels} isAdmin={isAdmin} uid={uid} flash={flash} />}
        {tab === "money" && <Suspense fallback={<Loading what="money" />}><MoneyTab t={t} teams={teams} players={teamPlayers.players} entries={data.entries} /></Suspense>}
      </>}
    </Frame>
  );
}

/* ---------------- matches ---------------- */

function MatchesTab({ t, teams, matches, labels, players, isAdmin, uid, flash }: {
  flash: (m: string) => void;
  t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; players: Map<string, Player>; isAdmin: boolean; uid: string;
}) {
  const n = t.teamsPerGroup;
  const b = useMemo(() => bracket(teams, matches, n), [teams, matches, n]);
  const R = ROUNDS[n].length;
  const live = liveSlot(t, matches, useNow());
  const by = (id: string) => matches.find((m) => m.id === id);
  const kos = (...ids: string[]) => ids.map(by).filter((m): m is Match => Boolean(m));
  const inRound = (r: number) => matches.filter((m) => m.stage === "group" && m.round === r).sort((x, y) => x.court - y.court);
  const time = (slot: number) => slotTime(t.startTime, t.matchMinutes, slot);
  const card = (m: Match | undefined, court: number, label: string, chip: string, t1: string | null, t2: string | null, ko?: { ph: [string, string]; waiting: string }) => m && (
    <MatchCard key={m.id} t={t} m={m} court={court} label={label} chip={chip} t1={t1} t2={t2} labels={labels} isAdmin={isAdmin} uid={uid} {...ko} />
  );
  const sections: Section[] = [
    ...ROUNDS[n].map((_, r): Section => {
      const rest = restingSlot(n, r);
      const ms = inRound(r);
      return {
        id: `r${r}`, slot: r, time: time(r), label: `Round ${r + 1}`, ms,
        rest: rest ? <span className="rest">Resting: <b><TeamShort labels={labels} id={`A${rest}`} /></b> · <b><TeamShort labels={labels} id={`B${rest}`} /></b></span> : undefined,
        body: ms.map((m) => card(m, m.court, `Group ${m.group}`, m.group!, m.team1, m.team2)),
      };
    }),
    { id: "sf", slot: R, time: time(R), label: "Semi-finals", ms: kos("SF1", "SF2"), body: <>
      {card(by("SF1"), t.knockoutCourts.sf1, "SF1", "ko", b.sf1[0], b.sf1[1], { ph: ["1st Group A", "2nd Group B"], waiting: "Waiting for groups" })}
      {card(by("SF2"), t.knockoutCourts.sf2, "SF2", "ko", b.sf2[0], b.sf2[1], { ph: ["1st Group B", "2nd Group A"], waiting: "Waiting for groups" })}
    </> },
    { id: "f", slot: R + 1, time: time(R + 1), label: "Final", ms: kos("F"),
      body: <>
        {card(by("F"), t.knockoutCourts.final, "Final", "ko", b.final[0], b.final[1], { ph: ["Winner SF1", "Winner SF2"], waiting: "Waiting for semis" })}
        {isAdmin && <ChampionsNote t={t} teams={teams} matches={matches} labels={labels} champion={b.champion} flash={flash} />}
      </> },
  ];
  return (
    <div className="stack wide">
      <Champions champion={b.champion} sides={b.final} final={by("F")} labels={labels} />
      <MyMatches t={t} teams={teams} matches={matches} labels={labels} players={players} />
      <Rounds tid={t.id} live={live} decided={b.champion !== null} sections={sections} />
    </div>
  );
}

/* ---------------- standings ---------------- */

function StandingsTab({ t, teams, matches, labels }: { t: Tournament; teams: Team[]; matches: Match[]; labels: Labels }) {
  const n = t.teamsPerGroup;
  const b = bracket(teams, matches, n);
  return (
    <div className="stack wide">
      <div className="groups">
        {(["A", "B"] as const).map((g) => (
          <GroupTable key={g} group={g} rows={standings(g, teams, matches, n)} labels={labels} out={groupDone(g, matches)} note={groupDone(g, matches) ? "Group finished" : undefined} />
        ))}
      </div>
      <p className="muted small">The top 2 of each group go to the semi-finals. A win is 3 points, a draw 1. Level on points: game difference, then games won, then the match between them.</p>
      <Knockouts matches={matches} labels={labels} rows={[["SF1", b.sf1], ["SF2", b.sf2], ["F", b.final]]} />
    </div>
  );
}

/* ---------------- teams & team schedule ---------------- */

function TeamsTab({ t, teams, matches, entries, labels, isAdmin, uid, flash }: {
  t: Tournament; teams: Team[]; matches: Match[]; entries: Entry[]; labels: Labels; isAdmin: boolean; uid: string; flash: (m: string) => void;
}) {
  return (
    <div className="stack wide">
      <NightPlayers t={t} teams={teams} matches={matches} entries={entries} isAdmin={isAdmin} uid={uid} flash={flash} />
      {isAdmin && <TeamsEditor t={t} teams={teams} matches={matches} entries={entries} groups={["A", "B"]} n={t.teamsPerGroup} uid={uid} flash={flash} allowFormatSwitch />}
      <TeamSchedule t={t} teams={teams} groups={["A", "B"]} n={t.teamsPerGroup} matches={matches} labels={labels} />
      {isAdmin && <ClearScores t={t} matches={matches} flash={flash} />}
    </div>
  );
}
