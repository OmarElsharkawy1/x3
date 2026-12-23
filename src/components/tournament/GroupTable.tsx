import { useContext } from "react";
import type { GroupId, StandingRow } from "../../lib/types";
import { GROUP_COLOR, MyTeam, teamName, type Labels } from "./shared";

/** One group's table. The top 2 are highlighted; with `out`, the rest are marked Out (the cup, once a group is done). */
export default function GroupTable({ group, rows, labels, note, out = false, draws = true }: {
  group: GroupId; rows: StandingRow[]; labels: Labels; note: string; out?: boolean; draws?: boolean;
}) {
  const mine = useContext(MyTeam);
  return (
    <div className="tablebox" role="region" aria-label={`Group ${group} table`} tabIndex={0}>
      <h2><span className="dot" style={{ background: GROUP_COLOR[group] }} />Group {group}</h2>
      <table>
        <thead><tr><th className="team">Team</th><th>P</th><th>W</th>{draws && <th>D</th>}<th>L</th><th>+/-</th><th>Pts</th></tr></thead>
        <tbody>
          {rows.map((r, k) => (
            <tr key={r.teamId} className={`${k < 2 ? "q" : out ? "out" : ""}${r.teamId === mine ? " me" : ""}`}>
              <td className="team"><span className="pos">{k + 1}</span>{teamName(labels, r.teamId)}
                {out && k >= 2 && <span className="out-tag">Out</span>}</td>
              <td>{r.p}</td><td>{r.w}</td>{draws && <td>{r.d}</td>}<td>{r.l}</td>
              <td>{r.gf - r.ga > 0 ? "+" : ""}{r.gf - r.ga}</td><td className="pts">{r.pts}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="note">{note}</div>
    </div>
  );
}
