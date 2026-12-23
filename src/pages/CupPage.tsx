import { Fragment, lazy, Suspense, useMemo, type ReactNode } from "react";
import { CUP_GROUPS, CUP_QF, cupBracket, cupEndTime, cupScoreError, type CupBracket } from "../lib/cup";
import { ROUNDS, slotTime } from "../lib/schedule";
import { groupDone, standings } from "../lib/standings";
import { liveSlot } from "../lib/night";
import type { Entry, Match, Player, Team, Tournament } from "../lib/types";
import Frame from "../components/tournament/Frame";
import MatchCard from "../components/tournament/MatchCard";
import { finishedSections, Slot, useCollapsed } from "../components/tournament/RoundSection";
import Champions from "../components/tournament/Champions";
import MyMatches from "../components/tournament/MyMatches";
import { useNow } from "../lib/useNow";
import GroupTable from "../components/tournament/GroupTable";
import TeamSchedule from "../components/tournament/TeamSchedule";
import TeamsEditor, { ClearScores } from "../components/tournament/TeamsEditor";
import NightPlayers from "../components/tournament/NightPlayers";
import { GROUP_COLOR, teamName, type Labels } from "../components/tournament/shared";

const MoneyTab = lazy(() => import("./MoneyTab"));

type Props = { t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; isAdmin: boolean; uid: string };

/**
 * The 12-team cup: groups A–D of 3, each on its own court, first to 6 games; the top 2 of each
 * group play the quarter-finals, then semi-finals and final. Built from the shared tournament parts.
 */
export default function CupPage({ players, entries, canMoney, signedIn, ...p }: Props & { players: Map<string, Player>; entries: Entry[]; canMoney: boolean; signedIn: boolean }) {
  const b = useMemo(() => cupBracket(p.teams, p.matches), [p.teams, p.matches]);
  return (
    <Frame {...p} canMoney={canMoney} signedIn={signedIn} subtitle="12 teams · 4 groups of 3" endTime={cupEndTime(p.t)}>
      {(tab, flash) => <>
        {tab === "matches" && <Matches {...p} players={players} b={b} />}
        {tab === "standings" && <Standings {...p} b={b} />}
        {tab === "teams" && (
          <div className="stack" style={{ gap: 18 }}>
            <NightPlayers t={p.t} teams={p.teams} entries={entries} isAdmin={p.isAdmin} uid={p.uid} flash={flash} />
            {p.isAdmin && <TeamsEditor t={p.t} teams={p.teams} matches={p.matches} entries={entries} groups={CUP_GROUPS} n={3} uid={p.uid} flash={flash} allowFormatSwitch={false} />}
            <TeamSchedule t={p.t} groups={CUP_GROUPS} n={3} matches={p.matches} labels={p.labels} />
            {p.isAdmin && <ClearScores t={p.t} matches={p.matches} flash={flash} />}
          </div>
        )}
        {tab === "money" && <Suspense fallback={<div className="muted">Loading…</div>}><MoneyTab t={p.t} teams={p.teams} players={players} entries={entries} /></Suspense>}
      </>}
    </Frame>
  );
}

/** "1st A v 2nd B" for a quarter-final's label. */
const qfSides = (q: (typeof CUP_QF)[number]) => q.sides.map(([g, n]) => `${n === 1 ? "1st" : "2nd"} ${g}`).join(" v ");

function Matches({ t, teams, matches, labels, players, isAdmin, uid, b }: Props & { players: Map<string, Player>; b: CupBracket }) {
  const live = liveSlot(t, matches, useNow());
  const by = (id: string) => matches.find((m) => m.id === id);
  const kos = (...ids: string[]) => ids.map(by).filter((m): m is Match => Boolean(m));
  const card = (m: Match | undefined, label: string, chip: string, t1: string | null, t2: string | null, waiting?: string) => m && (
    <MatchCard key={m.id} t={t} m={m} label={label} chip={chip} t1={t1} t2={t2} labels={labels} isAdmin={isAdmin} uid={uid}
      ph={m.stage === "group" ? undefined : [m.placeholder1 ?? "", m.placeholder2 ?? ""]} waiting={waiting} scoreError={cupScoreError} />
  );
  const time = (slot: number) => slotTime(t.startTime, t.matchMinutes, slot);
  const inRound = (r: number) => matches.filter((m) => m.stage === "group" && m.round === r).sort((x, y) => x.court - y.court);
  const [isClosed, toggle] = useCollapsed(t.id, finishedSections(live, [
    ...ROUNDS[3].map((_, r) => ({ id: `r${r}`, slot: r, ms: inRound(r) })),
    { id: "qf", slot: 3, ms: kos(...CUP_QF.map((q) => q.id)) }, { id: "sf", slot: 4, ms: kos("SF1", "SF2") },
  ]));
  const section = (id: string, slot: number, label: string, ms: Match[], body: ReactNode, rest?: ReactNode) => (
    <Slot id={id} time={time(slot)} label={label} ms={ms} live={live === slot} closed={isClosed(id)} onToggle={() => toggle(id)} rest={rest}>{body}</Slot>
  );
  return (
    <div className="stack" style={{ gap: 22 }}>
      <Champions champion={b.champion} sides={b.final} final={by("F")} labels={labels} />
      <MyMatches t={t} teams={teams} matches={matches} labels={labels} players={players} />
      {ROUNDS[3].map((rd, r) => {
        const ms = inRound(r);
        const rest = (
          <span className="rest">Resting: {CUP_GROUPS.map((g, i) => (
            <Fragment key={g}>{i > 0 && " · "}<b style={{ color: GROUP_COLOR[g] }}>{teamName(labels, `${g}${(rd.rest ?? 0) + 1}`)}</b></Fragment>
          ))}</span>
        );
        return <Fragment key={r}>{section(`r${r}`, r, `Round ${r + 1}`, ms,
          ms.map((m) => card(m, `Group ${m.group} · Court ${m.court}`, m.group!, m.team1, m.team2)), rest)}</Fragment>;
      })}
      {section("qf", 3, "Quarter-finals", kos(...CUP_QF.map((q) => q.id)),
        CUP_QF.map((q, i) => card(by(q.id), `${q.id} · ${qfSides(q)} · Court ${q.court}`, "ko", b.qf[i][0], b.qf[i][1], "Waiting for groups")))}
      {section("sf", 4, "Semi-finals", kos("SF1", "SF2"), <>
        {card(by("SF1"), `SF1 · Winners QF1 v QF2 · Court ${t.knockoutCourts.sf1}`, "ko", b.sf1[0], b.sf1[1], "Waiting for quarter-finals")}
        {card(by("SF2"), `SF2 · Winners QF3 v QF4 · Court ${t.knockoutCourts.sf2}`, "ko", b.sf2[0], b.sf2[1], "Waiting for quarter-finals")}
      </>)}
      {section("f", 5, "Final", kos("F"),
        card(by("F"), `Final · Court ${t.knockoutCourts.final}`, "ko", b.final[0], b.final[1], "Waiting for semis"))}
    </div>
  );
}

function Standings({ teams, matches, labels, b }: Props & { b: CupBracket }) {
  const by = (id: string) => matches.find((m) => m.id === id);
  const rows: { id: string; sides: [string | null, string | null] }[] = [
    ...CUP_QF.map((q, i) => ({ id: q.id, sides: b.qf[i] })),
    { id: "SF1", sides: b.sf1 }, { id: "SF2", sides: b.sf2 }, { id: "F", sides: b.final },
  ];
  const won = (id: string, sides: [string | null, string | null]) => {
    const m = by(id);
    if (!m || m.score1 == null || m.score2 == null || !sides[0] || !sides[1]) return null;
    return m.score1 > m.score2 ? sides[0] : m.score2 > m.score1 ? sides[1] : null;
  };
  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="groups">
        {CUP_GROUPS.map((g) => {
          const done = groupDone(g, matches);
          return (
            <GroupTable key={g} group={g} rows={standings(g, teams, matches, 3)} labels={labels} out={done} draws={false}
              note={done ? "Group finished. Top 2 go to the quarter-finals."
                : "Each team plays 2 matches, first to 6 games. Top 2 go to the quarter-finals. Win 3. Ties: game difference, games won, head-to-head."} />
          );
        })}
      </div>
      <div className="tablebox">
        <h3>Knockouts</h3>
        <ul className="ko-list">
          {rows.map(({ id, sides }) => {
            const m = by(id), w = won(id, sides);
            const side = (k: 0 | 1) => {
              const tid = sides[k];
              const text = tid ? teamName(labels, tid) : (k === 0 ? m?.placeholder1 : m?.placeholder2) ?? "";
              return <span className={tid ? (w === tid ? "win" : "") : "tbd"}>{text}</span>;
            };
            return (
              <li key={id}>
                <span className="ko-id">{id === "F" ? "Final" : id}</span>
                <span className="ko-teams">{side(0)} <span className="muted">v</span> {side(1)}</span>
                {m?.score1 != null && m?.score2 != null && <span className="ko-score">{m.score1}–{m.score2}</span>}
              </li>
            );
          })}
        </ul>
        {b.champion && <div className="note">Champions: {teamName(labels, b.champion)}</div>}
      </div>
    </div>
  );
}
