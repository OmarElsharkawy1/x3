import { lazy, Suspense, useMemo, useState } from "react";
import { addEntry, addPlayerToNight, removeEntry, setEntryPaid } from "../../data/api";
import { useAllPlayers, useGenders, useOnline } from "../../data/hooks";
import { isTypedNight, neededPlayers, nightRows, type NightRow } from "../../lib/nightPlayers";
import { GENDER_NAMES, SIDE_NAMES, sideCounts } from "../../lib/signup";
import type { Entry, Match, Team, Tournament } from "../../lib/types";
import { listText } from "../../lib/pasteList";
import { shareText } from "../../lib/shareLink";
import { dropFromDraft } from "../../lib/teamDraft";
import Icon from "../Icon";
import PlayerPicker from "../PlayerPicker";
import { useSessionContext } from "../../session";
import PasteList from "./PasteList";

const Registration = lazy(() => import("./Registration"));

const badge = (paid: boolean) => <span>{paid && <Icon name="check" />}{paid ? "Paid" : "Not paid"}</span>;

/**
 * The night's players, at the top of the Teams tab: everyone sees the names, who has paid, their team and their side;
 * admins add players, tick Paid and remove, and above it open registration and confirm who asked. None on typed-name nights.
 */
export default function NightPlayers({ t, teams, matches, entries, isAdmin, uid, flash }: {
  t: Tournament; teams: Team[]; matches: Match[]; entries: Entry[]; isAdmin: boolean; uid: string; flash: (m: string) => void;
}) {
  const all = useAllPlayers();
  const { confirmed } = useSessionContext();
  const genders = useGenders(isAdmin && confirmed); // organizers only
  const online = useOnline();
  const [asking, setAsking] = useState<string | null>(null); // the row whose ✕ was tapped
  const [pasting, setPasting] = useState(false);
  const names = useMemo(() => new Map((all ?? []).map((p) => [p.id, p.name])), [all]);
  const rows = useMemo(() => nightRows(entries, names, teams, t.teamsPerGroup), [entries, names, teams, t.teamsPerGroup]);
  const sides = useMemo(() => new Map((all ?? []).map((p) => [p.id, p.side])), [all]);
  const onList = useMemo(() => new Map(entries.map((e) => [e.id, "on the list"])), [entries]);
  if (isTypedNight(teams, t.teamsPerGroup, entries)) return null;

  const need = neededPlayers(t);
  const paid = rows.filter((r) => r.paid).length;
  const share = (n: number) => `${(n / Math.max(need, rows.length)) * 100}%`;
  const fail = (what: string) => (e: unknown) => { console.error(e); flash(`Couldn't ${what}. Try again.`); };
  const add = (id: string | null) => {
    if (id && !onList.has(id)) addEntry(t, id, uid).catch(fail("add the player"));
  };
  const remove = (r: NightRow) => {
    setAsking(null);
    dropFromDraft(t.id, r.id);
    removeEntry(t, r.id, teams).catch(fail(`remove ${r.name}`));
  };

  const about = (r: NightRow) => {
    const side = sides.get(r.id), gender = genders.get(r.id);
    return [r.seat ?? "No team yet", side && SIDE_NAMES[side], gender && GENDER_NAMES[gender]].filter(Boolean).join(" · ");
  };
  // What there is to pair up, before the teams are made.
  const count = (g: "m" | "f") => rows.filter((r) => genders.get(r.id) === g).length;
  const mix = [sideCounts(rows.map((r) => sides.get(r.id))), isAdmin && count("f") > 0 && `${count("m")} male · ${count("f")} female`].filter(Boolean);

  return <>
    {isAdmin && <Suspense><Registration t={t} teams={teams} matches={matches} entries={entries} all={all} genders={genders} uid={uid} flash={flash} /></Suspense>}
    <section className="card night-players" aria-label="The night's players">
      <div className="np-top">
        <h2>Players · {rows.length} · {paid} paid</h2>
        {/* The night filling up: paid, on the list, places left. The heading says it in words. */}
        <div className="meter" aria-hidden="true"><i className="good" style={{ width: share(paid) }} /><i className="soft" style={{ width: share(rows.length - paid) }} /></div>
        {isAdmin && <p className="muted small">{need} needed for {need / 2} teams</p>}
        {all && mix.map((x) => <p key={String(x)} className="muted small">{x}</p>)}
      </div>
      {isAdmin && (
        <PlayerPicker inputId="night-add" label="Add a player" value={null} players={all ?? []} loading={all === null} taken={onList}
          takenLabel={(s) => s} online={online} onChange={add} onAdd={(name) => addPlayerToNight(t, uid, name)} />
      )}
      {isAdmin && !pasting && (
        <div className="row">
          <button type="button" className="btn" disabled={!all} onClick={() => setPasting(true)}><Icon name="paste" />Paste a list</button>
          {rows.length > 0 && <button type="button" className="btn" disabled={!all}
            onClick={() => void shareText(listText(t, rows, `${location.origin}/t/${t.id}`), flash)}><Icon name="share" />Share list</button>}
        </div>
      )}
      {isAdmin && pasting && all && <PasteList t={t} uid={uid} all={all} night={rows} teams={teams} need={need} online={online} flash={flash} onClose={() => setPasting(false)} />}
      {all && rows.length === 0 && !pasting && (
        <div className="empty"><Icon name="racket" size={28} /><p className="muted">{isAdmin ? "No players yet. Paste the list from WhatsApp, or add people one by one." : "No players yet."}</p></div>
      )}
      {all && rows.length > 0 && (
        <ul className="np-list">
          {rows.map((r) => (
            <li key={r.id} className={isAdmin ? undefined : "guest"}>
              <div className="np-row">
                <span className="np-who">
                  <span className="np-name">{r.name}</span>
                  <span className="np-seat small">{about(r)}</span>
                </span>
                {isAdmin
                  ? <button type="button" className={`np-paid${r.paid ? " on" : ""}`} aria-label={`${r.paid ? "✓ Paid" : "Not paid"}: ${r.name}`}
                      onClick={() => setEntryPaid(t, r.id, !r.paid, uid).catch(fail("save the tick"))}>{badge(r.paid)}</button>
                  : <span className={`np-paid${r.paid ? " on" : ""}`}>{badge(r.paid)}</span>}
                {isAdmin && <button type="button" className="x" aria-label={`Take ${r.name} off the list`} onClick={() => setAsking(r.id)}><Icon name="close" size={18} /></button>}
              </div>
              {asking === r.id && (
                <div className="confirm">
                  <span>
                    {r.seat ? `${r.name} is on ${r.seat}. Take them off the list and the team?` : `Take ${r.name} off the list?`}
                    {r.paid && " They've paid."}
                  </span>
                  <button type="button" className="btn danger" onClick={() => remove(r)}>Remove</button>
                  <button type="button" className="btn" onClick={() => setAsking(null)}>Keep</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  </>;
}
