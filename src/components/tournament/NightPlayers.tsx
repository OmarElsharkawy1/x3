import { useMemo, useState } from "react";
import { addEntry, addPlayerToNight, removeEntry, setEntryPaid } from "../../data/api";
import { useAllPlayers, useOnline } from "../../data/hooks";
import { isTypedNight, neededPlayers, nightRows, type NightRow } from "../../lib/nightPlayers";
import type { Entry, Team, Tournament } from "../../lib/types";
import { listText } from "../../lib/pasteList";
import { shareText } from "../../lib/shareLink";
import PlayerPicker from "../PlayerPicker";
import PasteList from "./PasteList";

/**
 * The night's players, at the top of the Teams tab: everyone sees the names, who has
 * paid and their team; admins add players, tick Paid and remove. None on typed-name nights.
 */
export default function NightPlayers({ t, teams, entries, isAdmin, uid, flash }: {
  t: Tournament; teams: Team[]; entries: Entry[]; isAdmin: boolean; uid: string; flash: (m: string) => void;
}) {
  const all = useAllPlayers();
  const online = useOnline();
  const [asking, setAsking] = useState<string | null>(null); // the row whose ✕ was tapped
  const [pasting, setPasting] = useState(false);
  const names = useMemo(() => new Map((all ?? []).map((p) => [p.id, p.name])), [all]);
  const rows = useMemo(() => nightRows(entries, names, teams, t.teamsPerGroup), [entries, names, teams, t.teamsPerGroup]);
  const onList = useMemo(() => new Map(entries.map((e) => [e.id, "on the list"])), [entries]);
  const ids = useMemo(() => new Set(entries.map((e) => e.id)), [entries]);
  if (isTypedNight(teams, t.teamsPerGroup, entries)) return null;

  const need = neededPlayers(t);
  const paid = rows.filter((r) => r.paid).length;
  const fail = (what: string) => (e: unknown) => { console.error(e); flash(`Couldn't ${what}. Try again.`); };
  const add = (id: string | null) => {
    if (id && !onList.has(id)) addEntry(t, id, uid).catch(fail("add the player"));
  };
  const remove = (r: NightRow) => {
    setAsking(null);
    removeEntry(t, r.id, teams).catch(fail(`remove ${r.name}`));
  };

  return (
    <section className="card night-players" aria-label="The night's players">
      <h2>Players · {rows.length} · {paid} paid</h2>
      {isAdmin && <p className="muted small">{need} needed for {need / 2} teams</p>}
      {isAdmin && (
        <PlayerPicker inputId="night-add" label="Add a player" value={null} players={all ?? []} taken={onList}
          takenLabel={(s) => s} online={online} onChange={add} onAdd={(name) => addPlayerToNight(t, uid, name)} />
      )}
      {isAdmin && !pasting && (
        <div className="row">
          <button type="button" className="btn sm" disabled={!all} onClick={() => setPasting(true)}>Paste a list</button>
          {rows.length > 0 && <button type="button" className="btn sm" disabled={!all}
            onClick={() => void shareText(listText(t, rows, `${location.origin}/t/${t.id}`), flash)}>Share list</button>}
        </div>
      )}
      {isAdmin && pasting && all && <PasteList t={t} uid={uid} all={all} onList={ids} online={online} flash={flash} onClose={() => setPasting(false)} />}
      {all && rows.length === 0 && <p className="muted">No players yet.</p>}
      {all && rows.length > 0 && (
        <ul className="np-list">
          {rows.map((r) => (
            <li key={r.id}>
              <div className="np-row">
                <span className="np-who">
                  <span className="np-name">{r.name}</span>
                  <span className="np-seat small">{r.seat ?? "No team yet"}</span>
                </span>
                {isAdmin
                  ? <button type="button" className={`np-paid${r.paid ? " on" : ""}`} aria-label={`${r.paid ? "✓ Paid" : "Not paid"}: ${r.name}`}
                      onClick={() => setEntryPaid(t, r.id, !r.paid, uid).catch(fail("save the tick"))}>{r.paid ? "✓ Paid" : "Not paid"}</button>
                  : <span className={`np-paid${r.paid ? " on" : ""}`}>{r.paid ? "✓ Paid" : "Not paid"}</span>}
                {isAdmin && <button type="button" className="x" aria-label={`Take ${r.name} off the list`} onClick={() => setAsking(r.id)}>✕</button>}
              </div>
              {asking === r.id && (
                <div className="confirm small">
                  <span>
                    {r.seat ? `${r.name} is on ${r.seat}. Take them off the list and the team?` : `Take ${r.name} off the list?`}
                    {r.paid && " They've paid."}
                  </span>
                  <button type="button" className="btn sm danger" onClick={() => remove(r)}>Remove</button>
                  <button type="button" className="btn sm" onClick={() => setAsking(null)}>Keep</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
