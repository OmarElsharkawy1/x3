import { useContext } from "react";
import { labelFor } from "../../lib/teamPlayers";
import type { Match } from "../../lib/types";
import { teamName, Unsent, type Labels } from "./shared";

/** The winners, at the top of the Matches tab once the final is decided. `sides` are the final's two teams. */
export default function Champions({ champion, sides, final: f, labels }: {
  champion: string | null; sides: [string | null, string | null]; final: Match | undefined; labels: Labels;
}) {
  const unsent = useContext(Unsent).size > 0;
  if (!champion || !f) return null;
  const first = sides[0] === champion;
  const score = first ? [f.score1, f.score2] : [f.score2, f.score1];
  return (
    <div className="champ">
      <span className="trophy" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" /><path d="M7 5H4v2a3 3 0 0 0 3 3M17 5h3v2a3 3 0 0 1-3 3" /><path d="M12 14v4M8.5 20h7" />
        </svg>
      </span>
      <div>
        <small>Champions</small>
        <b>{labelFor(labels, champion)?.lines.join(" & ")}</b>
        <span className="champ-final">Beat {teamName(labels, first ? sides[1] : sides[0])} {score[0]}–{score[1]}{score[0] === score[1] ? " on a tiebreak" : ""} in the final</span>
        {unsent && <span className="champ-final">Not sent yet: the others can't see this until your phone has signal.</span>}
      </div>
    </div>
  );
}
