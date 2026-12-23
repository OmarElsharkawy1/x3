import { Fragment, lazy, Suspense, useMemo, type ReactNode } from "react";
import Loading from "../components/Loading";
import Knockouts from "../components/tournament/Knockouts";
import { CUP_GROUPS, CUP_QF, cupBracket, cupEndTime, cupScoreError, type CupBracket } from "../lib/cup";
import { ROUNDS, slotTime } from "../lib/schedule";
import { groupDone, standings } from "../lib/standings";
import { liveSlot } from "../lib/night";
import type { Entry, Match, Player, Team, Tournament } from "../lib/types";
import Frame from "../components/tournament/Frame";
import MatchCard from "../components/tournament/MatchCard";
import { Rounds, type Section } from "../components/tournament/RoundSection";
import Champions, { ChampionsNote } from "../components/tournament/Champions";
import MyMatches from "../components/tournament/MyMatches";
import { useNow } from "../lib/useNow";
import GroupTable from "../components/tournament/GroupTable";
import TeamSchedule from "../components/tournament/TeamSchedule";
import TeamShort from "../components/tournament/TeamShort";
import TeamsEditor, { ClearScores } from "../components/tournament/TeamsEditor";
import NightPlayers from "../components/tournament/NightPlayers";
import type { Labels } from "../components/tournament/shared";

const MoneyTab = lazy(() => import("./MoneyTab"));

type Props = { t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; isAdmin: boolean; uid: string };

/**
 * The 12-team cup: groups A–D of 3, each on its own court, first to 6 games; the top 2 of each
 * group play the quarter-finals, then semi-finals and final. Built from the shared tournament parts.
 */
export default function CupPage({ players, entries, unsent, canMoney, signedIn, ...p }: Props & { players: Map<string, Player>; entries: Entry[]; unsent: Set<string>; canMoney: boolean; signedIn: boolean }) {
  const b = useMemo(() => cupBracket(p.teams, p.matches), [p.teams, p.matches]);
  return (
    <Frame {...p} entries={entries} unsent={unsent} canMoney={canMoney} signedIn={signedIn} endTime={cupEndTime(p.t)}>
      {(tab, flash) => <>
        {tab === "matches" && <Matches {...p} players={players} b={b} flash={flash} />}
        {tab === "standings" && <Standings {...p} b={b} />}
        {tab === "teams" && (
          <div className="stack wide">
            <NightPlayers t={p.t} teams={p.teams} matches={p.matches} entries={entries} isAdmin={p.isAdmin} uid={p.uid} flash={flash} />
            {p.isAdmin && <TeamsEditor t={p.t} teams={p.teams} matches={p.matches} entries={entries} groups={CUP_GROUPS} n={3} uid={p.uid} flash={flash} allowFormatSwitch={false} />}
            <TeamSchedule t={p.t} teams={p.teams} groups={CUP_GROUPS} n={3} matches={p.matches} labels={p.labels} />
            {p.isAdmin && <ClearScores t={p.t} matches={p.matches} flash={flash} />}
          </div>
        )}
        {tab === "money" && <Suspense fallback={<Loading what="money" />}><MoneyTab t={p.t} teams={p.teams} players={players} entries={entries} /></Suspense>}
      </>}
    </Frame>
  );
}

function Matches({ t, teams, matches, labels, players, isAdmin, uid, b, flash }: Props & { players: Map<string, Player>; b: CupBracket; flash: (m: string) => void }) {
  const live = liveSlot(t, matches, useNow());
  const by = (id: string) => matches.find((m) => m.id === id);
  const kos = (...ids: string[]) => ids.map(by).filter((m): m is Match => Boolean(m));
  const card = (m: Match | undefined, court: number, label: string, chip: string, t1: string | null, t2: string | null, waiting?: string) => m && (
    <MatchCard key={m.id} t={t} m={m} court={court} label={label} chip={chip} t1={t1} t2={t2} labels={labels} isAdmin={isAdmin} uid={uid}
      ph={m.stage === "group" ? undefined : [m.placeholder1 ?? "", m.placeholder2 ?? ""]} waiting={waiting} scoreError={cupScoreError} />
  );
  const time = (slot: number) => slotTime(t.startTime, t.matchMinutes, slot);
  const inRound = (r: number) => matches.filter((m) => m.stage === "group" && m.round === r).sort((x, y) => x.court - y.court);
  const section = (id: string, slot: number, label: string, ms: Match[], body: ReactNode, rest?: ReactNode): Section =>
    ({ id, slot, time: time(slot), label, ms, body, rest });
  const sections: Section[] = [
    ...ROUNDS[3].map((rd, r) => {
      const ms = inRound(r);
      const rest = (
        <span className="rest">Resting: {CUP_GROUPS.map((g, i) => (
          <Fragment key={g}>{i > 0 && " · "}<b><TeamShort labels={labels} id={`${g}${(rd.rest ?? 0) + 1}`} /></b></Fragment>
        ))}</span>
      );
      return section(`r${r}`, r, `Round ${r + 1}`, ms, ms.map((m) => card(m, m.court, `Group ${m.group}`, m.group!, m.team1, m.team2)), rest);
    }),
    section("qf", 3, "Quarter-finals", kos(...CUP_QF.map((q) => q.id)),
      CUP_QF.map((q, i) => card(by(q.id), q.court, q.id, "ko", b.qf[i][0], b.qf[i][1], "Waiting for groups"))),
    section("sf", 4, "Semi-finals", kos("SF1", "SF2"), <>
      {card(by("SF1"), t.knockoutCourts.sf1, "SF1", "ko", b.sf1[0], b.sf1[1], "Waiting for quarter-finals")}
      {card(by("SF2"), t.knockoutCourts.sf2, "SF2", "ko", b.sf2[0], b.sf2[1], "Waiting for quarter-finals")}
    </>),
    section("f", 5, "Final", kos("F"), <>
      {card(by("F"), t.knockoutCourts.final, "Final", "ko", b.final[0], b.final[1], "Waiting for semis")}
      {isAdmin && <ChampionsNote t={t} teams={teams} matches={matches} labels={labels} champion={b.champion} flash={flash} />}
    </>),
  ];
  return (
    <div className="stack wide">
      <Champions champion={b.champion} sides={b.final} final={by("F")} labels={labels} />
      <MyMatches t={t} teams={teams} matches={matches} labels={labels} players={players} />
      <Rounds tid={t.id} live={live} decided={b.champion !== null} sections={sections} />
    </div>
  );
}

function Standings({ teams, matches, labels, b }: Props & { b: CupBracket }) {
  return (
    <div className="stack wide">
      <div className="groups">
        {CUP_GROUPS.map((g) => {
          const done = groupDone(g, matches);
          return <GroupTable key={g} group={g} rows={standings(g, teams, matches, 3)} labels={labels} out={done} draws={false} note={done ? "Group finished" : undefined} />;
        })}
      </div>
      <p className="muted small">The top 2 of each group go to the quarter-finals. Matches are first to 6 games, and a win is 3 points. Level on points: game difference, then games won, then the match between them.</p>
      <Knockouts matches={matches} labels={labels}
        rows={[...CUP_QF.map((q, i): [string, [string | null, string | null]] => [q.id, b.qf[i]]), ["SF1", b.sf1], ["SF2", b.sf2], ["F", b.final]]} />
    </div>
  );
}
