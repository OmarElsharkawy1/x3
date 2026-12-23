import { hasResult, koWinner } from "../../lib/standings";
import type { Match } from "../../lib/types";
import type { Labels } from "./shared";
import TeamShort from "./TeamShort";

/** The knockouts under the group tables, in either format: who plays whom, the scores, and who went through. */
export default function Knockouts({ matches, labels, rows }: { matches: Match[]; labels: Labels; rows: [string, [string | null, string | null]][] }) {
  return (
    <div className="tablebox">
      <h2>Knockouts</h2>
      <ul className="ko-list">
        {rows.map(([id, sides]) => {
          const m = matches.find((x) => x.id === id);
          const done = Boolean(m && hasResult(m) && sides[0] && sides[1]);
          const won = done ? koWinner(m, "1", "2") : null;
          return (
            <li key={id}>
              <span className="ko-id">{id === "F" ? "Final" : id}</span>
              <span className="ko-teams">
                {([0, 1] as const).map((k) => {
                  const team = sides[k];
                  return (
                    <span key={k} className={`ko-side ${!team ? "tbd" : won === String(k + 1) ? "win" : won ? "lost" : ""}`}>
                      <span>{team ? <TeamShort labels={labels} id={team} /> : k ? m?.placeholder2 : m?.placeholder1}{won === String(k + 1) && m!.score1 === m!.score2 && " (tiebreak)"}</span>
                      {done && <b>{k ? m!.score2 : m!.score1}</b>}
                    </span>
                  );
                })}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
