import { useState } from "react";
import { approveAccount, NameTakenError, PlayerHasAccountError, refuseAccount } from "../data/api";
import { membershipFor, useOne, useOnline } from "../data/hooks";
import { nameKey, pickerOptions } from "../lib/names";
import { isNew, newPlayer } from "../lib/newPlayer";
import { clubStanding } from "../lib/rating";
import { GENDER_NAMES, nightToday, SIDE_NAMES } from "../lib/signup";
import { ServerTimeoutError } from "../lib/timeout";
import type { Account, Player, Tournament } from "../lib/types";
import { nightDate } from "../lib/schedule";
import { useSessionContext } from "../session";
import Icon from "./Icon";
import PlayerPicker from "./PlayerPicker";

/**
 * Someone who signed up, for an organizer to check once: who they say they are, whether that adds up, and yes or no.
 * `here` is the night whose page this is on; anywhere else the night they came from is looked up.
 */
export default function AccountRequest({ a, players, here, full = false, say }: {
  a: Account; players: Player[]; here?: Tournament; full?: boolean; say: (message: string) => void;
}) {
  const s = useSessionContext();
  const online = useOnline();
  const from = useOne<Tournament>(here ? null : a.tid && `tournaments/${a.tid}`);
  const [who, setWho] = useState<{ id: string | null; name: string | null }>({ id: a.playerId, name: a.name });
  const [picking, setPicking] = useState(false);
  const [refusing, setRefusing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const clubId = s.membership!.clubId;

  const player = players.find((p) => p.id === who.id);
  // A new name that's already on the list, or close to one that is.
  const twin = who.name ? players.find((p) => p.nameKey === nameKey(who.name!)) : undefined;
  const near = who.name && !twin ? pickerOptions(players, who.name).similar : [];
  const claimed = Boolean(player?.uid);
  const found = here ?? from;
  const night = found && membershipFor(s, found.clubId) && !found.finalizedAt && found.date >= nightToday(new Date()) ? found : null;
  const standing = player && clubStanding(player, clubId);
  const called = who.name ?? player?.name ?? "";

  const run = async (task: () => Promise<string>) => {
    setBusy(true); setErr(null);
    try { say(await task()); } catch (e) {
      setBusy(false);
      if (e instanceof NameTakenError) setErr(`${called} is already a player. Tap Change and pick them.`);
      else if (e instanceof PlayerHasAccountError) setErr(`${called} already has an account. Tap Change to pick someone else.`);
      else { console.error(e); setErr(e instanceof ServerTimeoutError ? "Couldn't reach the server. Check your connection and try again." : "Couldn't save. Check your connection and try again."); }
    }
  };
  const approve = (add: boolean) => run(async () => {
    await approveAccount({ ...a, playerId: who.id, name: who.name }, { uid: s.user!.uid, clubId }, { night: night ?? undefined, add });
    return add ? `${called} is approved and on the list` : `${called} is approved`;
  });
  const cant = busy || !online || claimed || Boolean(twin) || picking;

  return (
    <div className="ask" role="group" aria-label={a.displayName || a.email}>
      <div className="ask-who">
        <b>{a.displayName || a.email}</b>
        <span className="muted small">{a.email}</span>
      </div>
      {picking ? (
        <div className="field">
          <span>Who is this?</span>
          <PlayerPicker inputId={`who-${a.id}`} label="Who is this?" value={null} players={players} online={online}
            taken={new Map(players.filter((p) => p.uid).map((p) => [p.id, "has an account"]))} takenLabel={(x) => x}
            onChange={(id) => { if (id && !isNew(id)) { setWho({ id, name: null }); setPicking(false); } }}
            onAdd={async (name) => { const p = await newPlayer(name); setWho({ id: null, name: p.name }); setPicking(false); return p; }} />
          <div><button type="button" className="btn ghost" onClick={() => setPicking(false)}>Cancel</button></div>
        </div>
      ) : (
        <div className="ask-is">
          <div>
            <div className="ask-name">{called || "Unknown player"}</div>
            <div className="muted small">
              {who.name ? "New to the player list" : standing ? `On the list: ${standing.ratedMatches} ${standing.ratedMatches === 1 ? "match" : "matches"}, rated ${Math.round(standing.rating)}` : "On the player list, not rated here yet"}
            </div>
            <div className="muted small">{[a.gender && GENDER_NAMES[a.gender], a.side && SIDE_NAMES[a.side]].filter(Boolean).join(" · ")}</div>
          </div>
          <button type="button" className="btn" onClick={() => { setPicking(true); setErr(null); }}>Change</button>
        </div>
      )}
      {claimed && !picking && <p className="ask-note">{called} already has an account. Tap Change to pick someone else.</p>}
      {(twin ? [twin] : near).map((p) => !picking && (
        <div className="confirm" key={p.id}><span>{twin ? `${p.name} is already a player.` : `Is this ${p.name}?`}</span>
          <button type="button" className="btn" onClick={() => setWho({ id: p.id, name: null })}>It's them</button>
        </div>
      ))}
      {night && <p className="muted small">{here ? "Wants to play this night." : <>Wants to play <b>{night.name}</b>, {nightDate(night.date)}.</>}
        {" "}{full ? "The list is full: approve only, and they wait their turn." : "Approve only, and they wait with the others who asked."}</p>}
      {err && <div className="banner err small" role="alert">{err}</div>}
      {!online && <p className="muted small">Approving needs a connection.</p>}
      {refusing ? (
        <div className="confirm"><span>Don't approve {a.displayName || a.email}? They can fix what they sent and ask again.</span>
          <button type="button" className="btn danger" disabled={busy} onClick={() => void run(async () => { await refuseAccount(a, s.user!.uid); return `${a.displayName || a.email} wasn't approved`; })}>Don't approve</button>
          <button type="button" className="btn" onClick={() => setRefusing(false)}>Cancel</button>
        </div>
      ) : (
        <div className="row">
          {night && !full && <button type="button" className="btn primary" disabled={cant} onClick={() => void approve(true)}><Icon name="check" />Approve and add to {here ? "this night" : night.name}</button>}
          <button type="button" className={night && !full ? "btn" : "btn primary"} disabled={cant} onClick={() => void approve(false)}>{night ? "Approve only" : "Approve"}</button>
          <button type="button" className="btn ghost danger" disabled={busy} onClick={() => setRefusing(true)}>Don't approve</button>
        </div>
      )}
    </div>
  );
}
