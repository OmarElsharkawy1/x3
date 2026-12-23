import { useMe } from "../../lib/me";
import { neededPlayers } from "../../lib/nightPlayers";
import type { Entry, Tournament } from "../../lib/types";
import Icon from "../Icon";

/** In place of matches and tables full of "Team 1" before the teams are made: how many are coming, and whether you're one. */
export default function NoTeams({ t, entries, isAdmin, onTeams }: { t: Tournament; entries: Entry[]; isAdmin: boolean; onTeams: () => void }) {
  const me = useMe();
  const listed = Boolean(me && entries.some((e) => e.id === me));
  return (
    <div className="card empty">
      <Icon name="racket" />
      <h2>Teams aren't made yet</h2>
      <p className="muted">{entries.length
        ? `${entries.length} of ${neededPlayers(t)} players are on the list so far.`
        : "Nobody is on the list yet."}{!isAdmin && " Your matches show here once the teams are made."}</p>
      {listed && <p className="on-list"><Icon name="check" size={18} />You're on the list</p>}
      {(isAdmin || entries.length > 0) && <button type="button" className={isAdmin ? "btn primary" : "btn"} onClick={onTeams}>{isAdmin ? "Add players and make teams" : "See the players"}</button>}
    </div>
  );
}
