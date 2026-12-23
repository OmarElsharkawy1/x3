import { useContext } from "react";
import { liveSlot } from "../../lib/night";
import { ROUNDS, slotTime } from "../../lib/schedule";
import { hasTeams } from "../../lib/nightPlayers";
import type { GroupId, Match, Team, TeamsPerGroup, Tournament } from "../../lib/types";
import { useNow } from "../../lib/useNow";
import { GROUP_COLOR, MyTeam, type Labels } from "./shared";
import TeamShort from "./TeamShort";

/** Each team's group stage: court and opponent per round, or Resting, with the round on now marked. Scrolls sideways inside its box, names too (Omar's choice). */
export default function TeamSchedule({ t, teams, groups, n, matches, labels }: {
  t: Tournament; teams: Team[]; groups: GroupId[]; n: TeamsPerGroup; matches: Match[]; labels: Labels;
}) {
  const slots = (g: GroupId, slot: number) =>
    ROUNDS[n].map((rd, r) => {
      if (rd.rest === slot - 1) return null;
      const m = matches.find((m) => m.stage === "group" && m.group === g && m.round === r && (m.team1 === `${g}${slot}` || m.team2 === `${g}${slot}`));
      if (!m) return null;
      return { court: m.court, opp: m.team1 === `${g}${slot}` ? m.team2 : m.team1 };
    });
  const mine = useContext(MyTeam);
  const live = liveSlot(t, matches, useNow());
  const col = (r: number, more = "") => `${r === live ? "now" : ""}${more}` || undefined;
  if (!hasTeams(teams, n)) return null; // "Team 1" against "Team 2" tells nobody anything
  return (
    <div className="tablebox" role="region" aria-label="Team schedule" tabIndex={0}>
      <h2>Team schedule</h2>
      <p className="sched-hint">{ROUNDS[n].length} rounds. Swipe sideways to see them all.</p>
      <table className="sched">
        <thead>
          <tr><th className="team">Team</th>
            {ROUNDS[n].map((_, r) => <th key={r} className={col(r)}>{r === live ? "On now" : `Round ${r + 1}`}<span className="t">{slotTime(t.startTime, t.matchMinutes, r)}</span></th>)}
          </tr>
        </thead>
        <tbody>
          {groups.flatMap((g) => [
            <tr key={`g${g}`} className="grp"><td colSpan={ROUNDS[n].length + 1}><span className="dot" style={{ background: GROUP_COLOR[g] }} /> Group {g}</td></tr>,
            ...Array.from({ length: n }, (_, i) => i + 1).map((slot) => (
              <tr key={`${g}${slot}`} className={mine === `${g}${slot}` ? "me" : undefined}>
                <td className="team"><TeamShort labels={labels} id={`${g}${slot}`} /></td>
                {slots(g, slot).map((c, r) => c
                  ? <td key={r} className={col(r)}><span className="ct">Court {c.court}</span><TeamShort labels={labels} id={c.opp} /></td>
                  : <td key={r} className={col(r, " rest")}>Resting</td>)}
              </tr>
            )),
          ])}
        </tbody>
      </table>
    </div>
  );
}
