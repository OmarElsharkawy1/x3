import { useState } from "react";
import { addEntry, addPlayerToNight, NameTakenError } from "../../data/api";
import { matchName, parseNames, type PastedName } from "../../lib/pasteList";
import { ServerTimeoutError } from "../../lib/timeout";
import type { Player, Tournament } from "../../lib/types";

type Row = PastedName & { key: number; choice: string; error?: string };
const NEW = "new";
const players = (n: number) => `${n} player${n === 1 ? "" : "s"}`;

/**
 * Fills the night's list from a WhatsApp message. Names on the shared player list go straight in; anything unclear is
 * asked about, and a new player is only added when chosen. What's left unanswered stays here after the others are added.
 */
export default function PasteList({ t, uid, all, onList, online, flash, onClose }: {
  t: Tournament; uid: string; all: Player[]; onList: Set<string>; online: boolean; flash: (m: string) => void; onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const check = () => {
    const names = parseNames(text);
    if (!names.length) { setErr("There are no names in that text."); return; }
    setErr(null);
    setRows(names.map((n, key) => { const m = matchName(n, all); return { ...m, key, choice: m.pick ?? "" }; }));
  };

  const nameOf = (id: string | null) => all.find((p) => p.id === id)?.name ?? "";
  const sure = rows?.filter((r) => r.sure) ?? [];
  const ask = rows?.filter((r) => !r.sure) ?? [];
  const here = sure.filter((r) => onList.has(r.pick!));
  const adding = new Set((rows ?? []).filter((r) => r.choice && r.choice !== NEW && !onList.has(r.choice)).map((r) => r.choice));
  const fresh = ask.filter((r) => r.choice === NEW);
  const total = adding.size + fresh.length;
  const answered = (rows ?? []).some((r) => r.choice);

  const add = async () => {
    setBusy(true);
    // Not waited for: with no signal these are saved on the phone and sent later.
    adding.forEach((id) => addEntry(t, id, uid).catch((e) => { console.error(e); flash(`Couldn't add ${nameOf(id)}. Try again.`); }));
    const left: Row[] = ask.filter((r) => !r.choice);
    for (const r of fresh) {
      try {
        await addPlayerToNight(t, uid, r.newName!);
      } catch (e) {
        if (!(e instanceof NameTakenError || e instanceof ServerTimeoutError)) console.error(e);
        left.push({ ...r, error: e instanceof NameTakenError || e instanceof ServerTimeoutError ? e.message : "Couldn't add them. Try again." });
      }
    }
    setBusy(false);
    const added = total - left.filter((r) => r.error).length;
    if (added) flash(`Added ${players(added)}`);
    if (left.length) setRows(left.sort((a, b) => a.key - b.key)); else onClose();
  };

  if (!rows) {
    return (
      <div className="paste">
        <label htmlFor="paste-text">Paste the list from WhatsApp</label>
        <textarea id="paste-text" rows={7} value={text} onChange={(e) => setText(e.target.value)} autoFocus
          placeholder={"1. Omar Elsharkawy\n2. Ahmed Awad\n3. Hagar"} />
        {err && <p className="error small" role="alert">{err}</p>}
        <div className="row">
          <button type="button" className="btn primary" disabled={!text.trim()} onClick={check}>Check the names</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    );
  }
  return (
    <div className="paste">
      {sure.length > 0 && (
        <p className="small">
          <b>{sure.length} on the player list:</b> {sure.map((r) => nameOf(r.pick)).join(", ")}.
          {here.length > 0 && <span className="muted"> {here.length === sure.length ? "All" : here.length} already on tonight's list.</span>}
        </p>
      )}
      {ask.length > 0 && <p className="small"><b>{ask.length} to check:</b></p>}
      {ask.map((r) => (
        <div className="paste-row" key={r.key}>
          <span className="paste-typed">{r.typed}</span>
          {r.options.length || r.newName ? (
            <select aria-label={`Who is ${r.typed}?`} value={r.choice} disabled={busy}
              onChange={(e) => setRows(rows.map((x) => (x === r ? { ...x, choice: e.target.value, error: undefined } : x)))}>
              <option value="">Who is this?</option>
              {r.options.map((p) => <option key={p.id} value={p.id}>{p.name}{onList.has(p.id) ? " (on the list)" : ""}</option>)}
              {r.newName && <option value={NEW} disabled={!online}>New player: {r.newName}{online ? "" : " (needs a connection)"}</option>}
            </select>
          ) : <span className="small muted">Not on the player list. {r.why}</span>}
          <button type="button" className="x" aria-label={`Leave out ${r.typed}`} disabled={busy}
            onClick={() => { const next = rows.filter((x) => x !== r); if (next.length) setRows(next); else onClose(); }}>✕</button>
          {r.error && <span className="error small" role="alert">{r.error}</span>}
        </div>
      ))}
      <div className="row">
        <button type="button" className="btn primary" disabled={busy || !answered} onClick={() => void add()}>
          {busy ? "Adding…" : total ? `Add ${players(total)}` : "Done"}
        </button>
        <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}
