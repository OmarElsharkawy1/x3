import { useContext, useEffect, useRef, useState, type CSSProperties } from "react";
import { labelFor } from "../../lib/teamPlayers";
import type { Match } from "../../lib/types";
import Icon from "../Icon";
import { teamName, Unsent, type Labels } from "./shared";

/** Paper scraps: where each starts, when it falls, how far it drifts and turns. */
const SCRAPS = Array.from({ length: 16 }, (_, i) => ({ left: `${4 + i * 6}%`, "--d": `${(i * 7 % 9) * 0.09}s`, "--x": `${(i * 29 % 60) - 30}px`, "--r": `${220 + (i * 97 % 400)}deg` } as CSSProperties));

/** True once the final is decided while this page is open: whoever is watching gets the moment, and nobody gets it twice. */
function useJustCrowned(champion: string | null): boolean {
  const had = useRef(champion);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (champion && !had.current) setFresh(true);
    if (!champion) setFresh(false);
    had.current = champion;
  }, [champion]);
  return fresh;
}

/** The winners, at the top of the Matches tab once the final is decided. `sides` are the final's two teams. */
export default function Champions({ champion, sides, final: f, labels }: {
  champion: string | null; sides: [string | null, string | null]; final: Match | undefined; labels: Labels;
}) {
  const unsent = useContext(Unsent).size > 0;
  const fresh = useJustCrowned(champion);
  if (!champion || !f) return null;
  const first = sides[0] === champion;
  const score = first ? [f.score1, f.score2] : [f.score2, f.score1];
  return (
    <div className={fresh ? "champ fresh" : "champ"} role={fresh ? "status" : undefined}>
      {fresh && <span className="confetti" aria-hidden="true">{SCRAPS.map((style, i) => <i key={i} style={style} />)}</span>}
      <span className="trophy"><Icon name="trophy" size={28} /></span>
      <div>
        <small>Champions</small>
        <b>{labelFor(labels, champion)?.lines.join(" & ")}</b>
        <span className="champ-final">Beat {teamName(labels, first ? sides[1] : sides[0])} {score[0]}–{score[1]}{score[0] === score[1] ? " on a tiebreak" : ""} in the final</span>
        {unsent && <span className="champ-final">Not sent yet: the others can't see this until your phone has signal.</span>}
      </div>
    </div>
  );
}
