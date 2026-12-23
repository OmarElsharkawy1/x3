import { useTitle } from "../lib/useTitle";
import { useState } from "react";
import { GoHome } from "../nav";
import { useSessionContext } from "../session";
import { membershipFor, useAllPlayers, useOnline } from "../data/hooks";
import { addPlayer, deletePlayer, NameTakenError, PlayerOnTeamError, renamePlayer } from "../data/api";
import { checkName, checkNickname, nameKey, pickerOptions, shortName, tidyName } from "../lib/names";
import { clubStanding } from "../lib/rating";
import { ServerTimeoutError } from "../lib/timeout";
import type { Player } from "../lib/types";

const svg = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2,
  strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const PencilIcon = () => <svg {...svg}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>;
const TrashIcon = () => (
  <svg {...svg}><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /></svg>
);

const shortDate = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** The one player list every club shares (admins only): add, rename or give a nickname, and delete players your clubs added. */
export default function Players() {
  useTitle("Players");
  const s = useSessionContext();
  const players = useAllPlayers();
  const online = useOnline();
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const [addMsg, setAddMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; text: string; nick: string } | null>(null); // the Name & nickname form
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null); // the row whose Rename and Delete are showing
  const [rowMsg, setRowMsg] = useState<{ id: string; text: string } | null>(null);

  if (s.loading) return <div className="center muted">Loading…</div>;
  if (!s.user || !s.membership) return <GoHome />;
  const clubId = s.membership.clubId;
  const list = players ?? [];
  const nameOf = (id: string, fallback: string) => list.find((p) => p.id === id)?.name ?? fallback;
  // This club's numbers: each club rates on its own nights.
  const rated = (p: Player) => {
    const here = clubStanding(p, clubId);
    return here ? `${Math.round(here.rating)} · ${here.ratedMatches} ${here.ratedMatches === 1 ? "match" : "matches"}` : "Not rated here yet";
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
      await renamePlayer(p, renaming.text, clubId, renaming.nick);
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

  const shown = nameKey(q) ? pickerOptions(list, q, Infinity).matches : list;

  return (
    <div className="stack" style={{ maxWidth: 620 }}>
      <div>
        <div className="label">All clubs</div>
        <h1 style={{ fontSize: 26 }}>Players</h1>
      </div>

      <form className="card stack" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <h2>Add a player</h2>
        <p className="muted small">English letters, first and family name. Every club shares one list, so each name can be used once.</p>
        <label className="field"><span>Full name</span>
          <input id="newPlayer" type="text" value={newName} maxLength={60} placeholder="Omar Elsharkawy"
            autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false}
            onChange={(e) => { setNewName(e.target.value); setAddMsg(null); }} />
        </label>
        {hint && <div className="muted small">{hint}</div>}
        {o.similar.length > 0 && (
          <div className="muted small">Did you mean {o.similar.map((p) => p.name).join(", ")}?</div>
        )}
        {!online && <div className="muted small">Adding a player needs a connection.</div>}
        {addMsg && <div className={`banner ${addMsg.kind === "err" ? "err" : ""}`}>{addMsg.text}</div>}
        <div><button className="btn primary" type="submit" disabled={!canAdd}>{adding ? "Adding…" : "Add player"}</button></div>
      </form>

      <div className="card stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2>{list.length} {list.length === 1 ? "player" : "players"}</h2>
        </div>
        <input id="searchPlayers" type="text" aria-label="Search players" placeholder="Search players" value={q}
          autoComplete="off" autoCorrect="off" spellCheck={false} onChange={(e) => setQ(e.target.value)} />
        {players === null && <div className="muted small">Loading players…</div>}
        {players !== null && shown.length === 0 && (
          <div className="muted small">{list.length ? "No player matches that search." : "No players yet. Add the first one above."}</div>
        )}
        <div className="list">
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
                  <div className="row">
                    <button className="btn primary" type="submit">Save</button>
                    <button className="btn" type="button" onClick={() => { setRenaming(null); setRowMsg(null); }}>Cancel</button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="prow-head">
                    <div style={{ minWidth: 0 }}>
                      <b style={{ overflowWrap: "anywhere" }}>{p.name}</b>{p.nickname && <span className="muted"> · {p.nickname}</span>}
                      <div className="muted small">{rated(p)}</div>
                    </div>
                    <button className="btn ghost icon" type="button" aria-label={`Edit ${p.name}`} aria-expanded={openId === p.id}
                      onClick={() => { setOpenId(openId === p.id ? null : p.id); setConfirmDel(null); setRowMsg(null); }}>
                      <PencilIcon />
                    </button>
                  </div>
                  {openId === p.id && (
                    <div className="row">
                      <button className="btn" type="button" onClick={() => { setRenaming({ id: p.id, text: p.name, nick: p.nickname ?? "" }); setConfirmDel(null); setRowMsg(null); }}>Name &amp; nickname</button>
                      {p.ratedMatches === 0 && membershipFor(s, p.clubId) && (confirmDel !== p.id
                        ? <button className="btn danger icon" type="button" aria-label={`Delete ${p.name}`} onClick={() => { setConfirmDel(p.id); setRowMsg(null); }}>
                            <TrashIcon />
                          </button>
                        : <span className="confirm">Delete {p.name}?
                            <button className="btn danger" type="button" onClick={() => remove(p)}>Delete</button>
                            <button className="btn" type="button" onClick={() => setConfirmDel(null)}>Keep</button>
                          </span>)}
                    </div>
                  )}
                </>
              )}
              {rowMsg?.id === p.id && <div className="banner err small">{rowMsg.text}</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
