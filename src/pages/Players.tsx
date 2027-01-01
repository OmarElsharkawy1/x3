import { useTitle } from "../lib/useTitle";
import { useEffect, useRef, useState } from "react";
import { GoHome } from "../nav";
import { useSessionContext } from "../session";
import { membershipFor, useAllPlayers, useGenders, useOnline, useWaitingAccounts } from "../data/hooks";
import { addPlayer, deletePlayer, disconnectAccount, NameTakenError, PlayerOnTeamError, renamePlayer } from "../data/api";
import { checkName, checkNickname, nameKey, pickerOptions, searchPlayers, shortName, tidyName } from "../lib/names";
import { clubStanding } from "../lib/rating";
import { ServerTimeoutError } from "../lib/timeout";
import { GENDER_NAMES, SIDE_NAMES } from "../lib/signup";
import type { Gender, Player, Side } from "../lib/types";
import AccountRequest from "../components/AccountRequest";
import { GenderChoice, SideChoice } from "../components/Choice";
import Icon from "../components/Icon";
import Loading from "../components/Loading";
import PageHead from "../components/PageHead";
import PlayerSearch from "../components/PlayerSearch";
import SamePerson from "../components/SamePerson";

const shortDate = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** The one player list every club shares (admins only): approve new accounts, add, edit (name, nickname, side, male or female), merge two names that are one person, and delete players your clubs added. */
export default function Players() {
  useTitle("Players");
  const s = useSessionContext();
  const players = useAllPlayers();
  const waiting = useWaitingAccounts(s.confirmed);
  const genders = useGenders(s.confirmed);
  const [said, setSaid] = useState<string | null>(null); // what happened to the last account, or the last two names merged
  const saidRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (said) saidRef.current?.scrollIntoView({ block: "nearest" }); }, [said]); // the row it's about may be gone
  const online = useOnline();
  const [newName, setNewName] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addMsg, setAddMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; text: string; nick: string; side: Side | null; gender: Gender | null } | null>(null); // the Edit details form
  const [unlinking, setUnlinking] = useState<string | null>(null); // asking before disconnecting their account
  const [merging, setMerging] = useState<string | null>(null); // picking the other name of the same person
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null); // the row whose Rename and Delete are showing
  const [rowMsg, setRowMsg] = useState<{ id: string; text: string } | null>(null);

  if (s.loading) return <Loading what="players" rows={8} head />;
  if (!s.user || !s.membership) return <GoHome />;
  const clubId = s.membership.clubId;
  const list = players ?? [];
  const nameOf = (id: string, fallback: string) => list.find((p) => p.id === id)?.name ?? fallback;
  // This club's numbers: each club rates on its own nights.
  const rated = (p: Player) => {
    const here = clubStanding(p, clubId);
    return here ? `${Math.round(here.rating)} · ${here.ratedMatches} ${here.ratedMatches === 1 ? "match" : "matches"}` : "Not rated here yet";
  };
  const plays = (p: Player) => {
    const gender = genders.get(p.id);
    return [p.side && SIDE_NAMES[p.side], gender && GENDER_NAMES[gender]].filter(Boolean).join(" · ");
  };
  const unlink = async (p: Player) => {
    setUnlinking(null);
    try { await disconnectAccount(p); } catch (e) { console.error(e); setRowMsg({ id: p.id, text: "Couldn't disconnect. Check your connection and try again." }); }
  };

  // Live feedback on the name being added.
  const typed = newName.trim();
  const o = pickerOptions(list, newName);
  const existing = typed && !o.add ? list.find((p) => p.nameKey === nameKey(newName)) : undefined;
  const hint = !typed ? null : existing ? `${existing.name} is already a player.` : o.add?.error ?? null;
  const canAdd = Boolean(o.add && !o.add.error && online && !adding);

  const add = async () => {
    if (!canAdd) return;
    setAdding(true); setAddMsg(null);
    try {
      const p = await addPlayer(clubId, s.user!.uid, newName);
      setNewName("");
      setAddMsg({ kind: "ok", text: `Added ${p.name}` });
    } catch (e) {
      if (e instanceof NameTakenError) setAddMsg({ kind: "err", text: `${nameOf(e.playerId, tidyName(newName))} is already a player.` });
      else { console.error(e); setAddMsg({ kind: "err", text: e instanceof ServerTimeoutError ? "Couldn't reach the server. Check your connection and try again." : "Couldn't add the player. Check your connection and try again." }); }
    } finally {
      setAdding(false);
    }
  };

  const saveRename = async (p: Player) => {
    if (!renaming) return;
    const problem = checkName(renaming.text) ?? checkNickname(renaming.nick, list, p.id);
    if (problem) { setRowMsg({ id: p.id, text: problem }); return; }
    try {
      await renamePlayer(p, renaming.text, clubId, renaming.nick, { side: renaming.side, gender: renaming.gender });
      setRenaming(null); setRowMsg(null); setOpenId(null);
    } catch (e) {
      if (e instanceof NameTakenError) setRowMsg({ id: p.id, text: `${nameOf(e.playerId, tidyName(renaming.text))} already has that name.` });
      else { console.error(e); setRowMsg({ id: p.id, text: e instanceof ServerTimeoutError ? "Couldn't reach the server. Check your connection and try again." : "Couldn't save. Check your connection and try again." }); }
    }
  };

  const remove = async (p: Player) => {
    setConfirmDel(null);
    try {
      await deletePlayer(p);
      setRowMsg(null);
    } catch (e) {
      if (e instanceof PlayerOnTeamError) {
        const when = e.date ? ` (${shortDate(e.date)})` : "";
        setRowMsg({ id: p.id, text: `${p.name} is on a team in ${e.tournamentName}${when}. Take them off that team first.` });
      } else { console.error(e); setRowMsg({ id: p.id, text: e instanceof ServerTimeoutError ? "Couldn't reach the server. Check your connection and try again." : "Couldn't delete. Check your connection and try again." }); }
    }
  };

  const addOpen = formOpen || players?.length === 0;
  const shown = searchPlayers(list, q);
  const searching = q.trim() !== "";

  return (
    <>
      <PageHead eyebrow="Shared by every club" title="Players" side={!addOpen && (
        <button className="btn primary" type="button" onClick={() => setFormOpen(true)}><Icon name="plus" />Add player</button>
      )} />

      {addOpen && <form className="card stack" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <h2>Add a player</h2>
        <p className="muted small">English letters, first and family name. Each name can be used once.</p>
        <label className="field"><span>Full name</span>
          <input id="newPlayer" type="text" autoFocus={formOpen} value={newName} maxLength={60} placeholder="Omar Elsharkawy"
            autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false}
            onChange={(e) => { setNewName(e.target.value); setAddMsg(null); }} />
        </label>
        {hint && <div className="muted small">{hint}</div>}
        {o.similar.length > 0 && (
          <div className="muted small">Did you mean {o.similar.map((p) => p.name).join(", ")}?</div>
        )}
        {!online && <div className="muted small">Adding a player needs a connection.</div>}
        {addMsg && <div className={addMsg.kind === "err" ? "banner err" : "banner ok"} role="status">{addMsg.kind === "ok" && <Icon name="check" />}{addMsg.text}</div>}
        <div className="row">
          <button className="btn primary" type="submit" disabled={!canAdd}>{adding ? "Adding…" : "Add player"}</button>
          {formOpen && <button className="btn ghost" type="button" onClick={() => { setFormOpen(false); setNewName(""); setAddMsg(null); }}>Close</button>}
        </div>
      </form>}

      {(players === null || list.length > 0) && <PlayerSearch value={q} onChange={setQ} found={shown.length} none="No player by that name." />}

      {players && !searching && Boolean(waiting?.length) && (
        <section className="card registration" aria-label="New accounts">
          <h2>{waiting!.length} {waiting!.length === 1 ? "account" : "accounts"} waiting</h2>
          <p className="muted small">They signed up to play. Check that they're who they say, once: their matches and ranking go with the name. It doesn't make them an organizer.</p>
          {waiting!.map((a) => <AccountRequest key={a.id} a={a} players={list} say={setSaid} />)}
        </section>
      )}
      {said && <div className="banner ok said" role="status" ref={saidRef}><Icon name="check" />{said}</div>}

      {!(searching && !shown.length) && <div className="card stack">
        {players !== null && <h2>{searching && `${shown.length} of `}{list.length} {list.length === 1 ? "player" : "players"}</h2>}
        {players === null && <Loading what="players" rows={8} bare />}
        {players !== null && list.length === 0 && <div className="muted small">No players yet. Add the first one above.</div>}
        <div className="list rows">
          {shown.map((p) => (
            <div key={p.id} className="prow">
              {renaming?.id === p.id ? (
                <form className="stack" onSubmit={(e) => { e.preventDefault(); saveRename(p); }}>
                  <label className="field"><span>Name</span>
                    <input type="text" value={renaming.text} maxLength={60} autoFocus
                      autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false}
                      onChange={(e) => { setRenaming({ ...renaming, text: e.target.value }); setRowMsg(null); }} />
                  </label>
                  <label className="field"><span>Nickname (optional)</span>
                    <input type="text" value={renaming.nick} maxLength={30}
                      autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false}
                      onChange={(e) => { setRenaming({ ...renaming, nick: e.target.value }); setRowMsg(null); }} />
                  </label>
                  <div className="muted small">Shows on the schedule in place of “{shortName(p.name)}”</div>
                  <SideChoice label="Side they play" value={renaming.side} clear onChange={(side) => setRenaming({ ...renaming, side })} />
                  <GenderChoice value={renaming.gender} clear onChange={(gender) => setRenaming({ ...renaming, gender })} />
                  <div className="muted small">Only organizers and the player see male or female.</div>
                  <div className="row">
                    <button className="btn primary" type="submit">Save</button>
                    <button className="btn ghost" type="button" onClick={() => { setRenaming(null); setRowMsg(null); }}>Cancel</button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="prow-head">
                    <div style={{ minWidth: 0 }}>
                      <b style={{ overflowWrap: "anywhere" }}>{p.name}</b>{p.nickname && <span className="muted"> · {p.nickname}</span>}
                      <div className="muted small">{rated(p)}</div>
                      {plays(p) && <div className="muted small">{plays(p)}</div>}
                    </div>
                    <button className="x" type="button" aria-label={`Edit ${p.name}`} aria-expanded={openId === p.id}
                      onClick={() => { setOpenId(openId === p.id ? null : p.id); setConfirmDel(null); setUnlinking(null); setMerging(null); setRowMsg(null); }}>
                      <Icon name="edit" />
                    </button>
                  </div>
                  {openId === p.id && merging === p.id && (
                    <SamePerson p={p} players={list} waiting={waiting ?? []} onClose={() => setMerging(null)}
                      onDone={(text) => { setMerging(null); setOpenId(null); setSaid(text); }} />
                  )}
                  {openId === p.id && merging !== p.id && (
                    <div className="row">
                      <button className="btn" type="button" onClick={() => { setRenaming({ id: p.id, text: p.name, nick: p.nickname ?? "", side: p.side ?? null, gender: genders.get(p.id) ?? null }); setConfirmDel(null); setRowMsg(null); }}>Edit details</button>
                      {list.length > 1 && <button className="btn" type="button" onClick={() => { setMerging(p.id); setSaid(null); setUnlinking(null); setConfirmDel(null); setRowMsg(null); }}>Same person as…</button>}
                      {p.uid && unlinking !== p.id && <button className="btn" type="button" onClick={() => { setUnlinking(p.id); setRowMsg(null); }}>Disconnect account</button>}
                      {!p.uid && p.ratedMatches === 0 && membershipFor(s, p.clubId) && confirmDel !== p.id && (
                        <button className="btn danger icon" type="button" aria-label={`Delete ${p.name}`} onClick={() => { setConfirmDel(p.id); setRowMsg(null); }}>
                          <Icon name="trash" />
                        </button>
                      )}
                      {unlinking === p.id && (
                        <div className="confirm"><span>Disconnect {p.name}'s account? They stay on the list with their matches, and can sign up again.</span>
                          <button className="btn danger" type="button" onClick={() => void unlink(p)}>Disconnect</button>
                          <button className="btn" type="button" onClick={() => setUnlinking(null)}>Keep</button>
                        </div>
                      )}
                      {confirmDel === p.id && (
                        <div className="confirm"><span>Delete {p.name}?</span>
                          <button className="btn danger" type="button" onClick={() => remove(p)}>Delete</button>
                          <button className="btn" type="button" onClick={() => setConfirmDel(null)}>Keep</button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
              {rowMsg?.id === p.id && <div className="banner err" role="alert">{rowMsg.text}</div>}
            </div>
          ))}
        </div>
      </div>}
    </>
  );
}
