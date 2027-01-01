import { useState } from "react";
import { MergeError, mergePlayer, PlayerHasAccountError, PlayerOnTeamError } from "../data/api";
import { membershipFor, useOnline } from "../data/hooks";
import { mightBe } from "../lib/names";
import { keepAndDrop } from "../lib/samePerson";
import { nightDate } from "../lib/schedule";
import { swapInDraft } from "../lib/teamDraft";
import { ServerTimeoutError } from "../lib/timeout";
import type { Account, Player } from "../lib/types";
import { useSessionContext } from "../session";
import PlayerPicker from "./PlayerPicker";

const played = (p: Player) => (p.ratedMatches ? `${p.ratedMatches} ${p.ratedMatches === 1 ? "match" : "matches"}` : "no rated matches");

/**
 * Someone is on the list under two names: pick the other one, see what will happen, and make them one player.
 * `waiting`: accounts nobody has approved yet (one may be asking to be the name that would go).
 */
export default function SamePerson({ p, players, waiting, onDone, onClose }: {
  p: Player; players: Player[]; waiting: Account[]; onDone: (message: string) => void; onClose: () => void;
}) {
  const s = useSessionContext();
  const online = useOnline();
  const [otherId, setOtherId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const rest = players.filter((x) => x.id !== p.id);
  const other = rest.find((x) => x.id === otherId);
  const plan = other && keepAndDrop(p, other, (x) => membershipFor(s, x.clubId) !== null);
  const ok = plan && "keep" in plan ? plan : null;
  const claimed = ok && waiting.some((a) => a.status === "waiting" && a.playerId === ok.drop.id);
  const problem = plan && "error" in plan ? plan.error : claimed ? `Someone waiting to be approved says they're ${ok!.drop.name}. Answer them first.` : null;

  const merge = async () => {
    const { keep, drop } = ok!;
    setBusy(true); setErr(null);
    try {
      const nights = await mergePlayer(drop, keep, { uid: s.user!.uid, clubId: s.membership!.clubId, clubIds: s.memberships.map((m) => m.clubId) });
      nights.forEach((tid) => swapInDraft(tid, drop.id, keep.id));
      onDone(`${drop.name} is now ${keep.name}.`);
    } catch (e) {
      setBusy(false);
      const night = e instanceof MergeError && e.night ? `${e.night} (${nightDate(e.date)})` : "";
      if (e instanceof MergeError && e.reason === "teams") setErr(`Both names are on a team in ${night}. Take one off its team first. Nothing has changed.`);
      else if (e instanceof MergeError && e.reason === "club") setErr(`${drop.name} is on ${night}, another club's night. Ask one of its organizers to do this. Nothing has changed.`);
      else if (e instanceof MergeError) setErr(`${drop.name} has rated matches now, so the names can't be merged.`);
      else if (e instanceof PlayerHasAccountError) setErr(`${keep.name} has an account too. Disconnect the one they don't use first.`);
      else if (e instanceof PlayerOnTeamError) setErr(`Someone just put ${drop.name} on a team. Merge them again to finish.`);
      else {
        console.error(e);
        setErr(e instanceof ServerTimeoutError ? "Couldn't reach the server. Check your connection and merge them again." : "Couldn't finish. Check your connection and merge them again.");
      }
    }
  };

  if (ok && !problem) {
    const { keep, drop } = ok;
    return (
      <div className="confirm same">
        <span><b>Are {drop.name} and {keep.name} the same person?</b></span>
        <ul>
          <li>{keep.name} stays{keep.ratedMatches > 0 && <>, with their {played(keep)} and ranking</>}.</li>
          <li>{drop.uid ? "The account and every place on a night move" : "Every place on a night moves"} to {keep.name}.</li>
          <li>The name {drop.name} is removed. This can't be undone.</li>
        </ul>
        {err && <div className="banner err small" role="alert">{err}</div>}
        {!online && <p className="muted small">Merging needs a connection.</p>}
        <button type="button" className="btn danger" disabled={busy || !online} onClick={() => void merge()}>{busy ? "Merging…" : "Merge them"}</button>
        <button type="button" className="btn" disabled={busy} onClick={() => { setOtherId(null); setErr(null); }}>Cancel</button>
      </div>
    );
  }
  const near = mightBe(rest, p.name);
  return (
    <div className="stack">
      <div className="field">
        <span>Their other name</span>
        <PlayerPicker inputId={`same-${p.id}`} label="Their other name" value={null} players={rest} taken={new Map()} online={online} onChange={setOtherId} />
      </div>
      {near.length > 0 && <div className="row">
        {near.map((x) => <button key={x.id} type="button" className="btn" onClick={() => setOtherId(x.id)}>{x.name} · {played(x)}</button>)}
      </div>}
      {problem && <div className="banner err small" role="alert">{problem}</div>}
      <div><button type="button" className="btn ghost" onClick={onClose}>Cancel</button></div>
    </div>
  );
}
