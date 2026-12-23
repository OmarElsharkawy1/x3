import { useContext } from "react";
import type { GroupId, StandingRow } from "../../lib/types";
import { GROUP_COLOR, MyTeam, teamName, type Labels } from "./shared";

/**
 * One group's table, with the same column widths for every group. A gold line marks the cut after the top 2; with `out`,
 * the rest are marked Out (the cup, once a group is done).
 */
export default function GroupTable({ group, rows, labels, note, out = false, draws = true }: {
  group: GroupId; rows: StandingRow[]; labels: Labels; note?: string; out?: boolean; draws?: boolean;
}) {
  const mine = useContext(MyTeam);
  return (
    <div className="tablebox" role="region" aria-label={`Group ${group} table`} tabIndex={0}>
      <h2><span className="dot" style={{ background: GROUP_COLOR[group] }} />Group {group}{note && <span className="pill" style={{ marginLeft: "auto" }}>{note}</span>}</h2>
      <table className="standing">
        <thead><tr>
          <th className="team">Team</th><th title="Played">P</th><th title="Won">W</th>{draws && <th title="Drawn">D</th>}<th title="Lost">L</th>
          <th className="diff" title="Game difference">+/−</th><th className="pts-h">Pts</th>
        </tr></thead>
        <tbody>
          {rows.map((r, k) => (
            <tr key={r.teamId} className={`${k < 2 ? "q" : out ? "out" : ""}${k === 2 ? " cut" : ""}${r.teamId === mine ? " me" : ""}`}>
              <td className="team"><span className="teamcell"><span className="pos">{k + 1}</span><span>{teamName(labels, r.teamId)}
                {out && k >= 2 && <span className="out-tag">Out</span>}</span></span></td>
              <td>{r.p}</td><td>{r.w}</td>{draws && <td>{r.d}</td>}<td>{r.l}</td>
              <td>{r.gf - r.ga > 0 ? "+" : r.gf < r.ga ? "−" : ""}{Math.abs(r.gf - r.ga)}</td><td className="pts">{r.pts}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
