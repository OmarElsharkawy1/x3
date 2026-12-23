import { useContext } from "react";
import { ROUNDS, slotTime } from "../../lib/schedule";
import type { GroupId, Match, TeamsPerGroup, Tournament } from "../../lib/types";
import { GROUP_COLOR, MyTeam, teamName, type Labels } from "./shared";

/** Each team's group stage: court and opponent per round, or Resting. Scrolls sideways inside its box. */
export default function TeamSchedule({ t, groups, n, matches, labels }: {
  t: Tournament; groups: GroupId[]; n: TeamsPerGroup; matches: Match[]; labels: Labels;
}) {
  const slots = (g: GroupId, slot: number) =>
    ROUNDS[n].map((rd, r) => {
      if (rd.rest === slot - 1) return null;
      const m = matches.find((m) => m.stage === "group" && m.group === g && m.round === r && (m.team1 === `${g}${slot}` || m.team2 === `${g}${slot}`));
      if (!m) return null;
      return { court: m.court, opp: m.team1 === `${g}${slot}` ? m.team2 : m.team1 };
    });
  const mine = useContext(MyTeam);
  return (
    <div className="tablebox" role="region" aria-label="Team schedule" tabIndex={0}>
      <h2>Team schedule</h2>
      <table className="sched">
        <thead>
          <tr><th className="team">Team</th>
            {ROUNDS[n].map((_, r) => <th key={r}>Round {r + 1}<span className="t">{slotTime(t.startTime, t.matchMinutes, r)}</span></th>)}
          </tr>
        </thead>
        <tbody>
          {groups.flatMap((g) => [
            <tr key={`g${g}`} className="grp"><td colSpan={ROUNDS[n].length + 1}><span className="dot" style={{ background: GROUP_COLOR[g] }} /> Group {g}</td></tr>,
            ...Array.from({ length: n }, (_, i) => i + 1).map((slot) => (
              <tr key={`${g}${slot}`} className={mine === `${g}${slot}` ? "me" : undefined}>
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
  );
}
