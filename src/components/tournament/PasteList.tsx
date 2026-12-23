import { useEffect, useState, type ReactNode } from "react";
import { addEntry, addPlayerToNight, NameTakenError, removeEntry, setEntryPaid } from "../../data/api";
import type { NightRow } from "../../lib/nightPlayers";
import { readList, type PastedList, type PastedRow } from "../../lib/pasteList";
import { dropFromDraft } from "../../lib/teamDraft";
import { ServerTimeoutError } from "../../lib/timeout";
import type { Player, Team, Tournament } from "../../lib/types";
import Icon from "../Icon";
import PlayerPicker from "../PlayerPicker";

/** `choice`: the player, NEW, SEARCH (looking them up), or "" (nobody yet). `on`: ticked. */
type Row = PastedRow & { key: number; choice: string; on: boolean; error?: string };
const NEW = "new", SEARCH = "search";
const players = (n: number) => `${n} player${n === 1 ? "" : "s"}`;

/**
 * Fills the night's list from a WhatsApp message. Everyone it read is shown and can be unticked: people playing start
 * ticked; reserves and cancelled people don't. Unclear names are asked about, and a new player is only added when
 * chosen. People on tonight's list who aren't in the message are named, and come off only when ticked.
 */
export default function PasteList({ t, uid, all, night, teams, need, online, flash, onClose }: {
  t: Tournament; uid: string; all: Player[]; night: NightRow[]; teams: Team[]; need: number; online: boolean;
  flash: (m: string) => void; onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [read, setRead] = useState<PastedList | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [off, setOff] = useState<Set<string>>(new Set()); // people to take off tonight's list
  const [paidToo, setPaidToo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [touched, setTouched] = useState(false);

  const show = (list: PastedList) => {
    setRead(list);
    setRows(list.rows.map((r, key) => ({ ...r, key, choice: r.pick ?? "", on: r.standing === "playing" })));
  };
  const check = () => {
    const list = readList(text, all);
    if (!list.rows.length) { setErr("There are no names in that text."); return; }
    setErr(null);
    setTouched(false);
    show(list);
  };
  // The phone can start with only some of the players: read the message again when the rest arrive.
  useEffect(() => {
    if (read && !touched && !busy) show(readList(text, all));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all]);
  const set = (key: number, change: Partial<Row>) => {
    setTouched(true);
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, error: undefined, ...change } : r)));
  };

  if (!read) {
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

  const nameOf = (id: string) => all.find((p) => p.id === id)?.name ?? "";
  const onList = new Map(night.map((r) => [r.id, r]));
  const isPlayer = (c: string) => Boolean(c) && c !== NEW && c !== SEARCH;
  const listed = (r: Row) => isPlayer(r.choice) && onList.has(r.choice);
  const label = (r: Row) => (isPlayer(r.choice) ? nameOf(r.choice) : r.typed);

  const here = rows.filter((r) => r.sure && r.standing === "playing" && listed(r));
  const playing = rows.filter((r) => r.sure && r.standing === "playing" && !listed(r));
  const reserves = rows.filter((r) => r.standing === "reserve" && !(r.sure && listed(r)));
  const cancelled = rows.filter((r) => r.standing === "out" && !(r.sure && listed(r)));
  const ask = rows.filter((r) => !r.sure && r.standing === "playing");

  // Tonight's people the message doesn't have playing.
  const inMessage = new Map(rows.filter((r) => isPlayer(r.choice)).map((r) => [r.choice, r.sure || r.on ? r.standing : "playing"]));
  const gone = night.filter((n) => inMessage.get(n.id) !== "playing");
  const why = (id: string) => ({ out: "Cancelled", reserve: "Reserve", playing: "" }[inMessage.get(id) ?? "playing"] || "Not in it");
  const leaving = gone.filter((n) => off.has(n.id));

  const chosen = rows.filter((r) => r.on && isPlayer(r.choice));
  const adding = [...new Set(chosen.map((r) => r.choice))].filter((id) => !onList.has(id));
  const fresh = rows.filter((r) => r.on && r.choice === NEW);
  const total = adding.length + fresh.length;
  // ✅ in a message can mean paid or just "I'm in", so it's asked.
  const toPay = rows.filter((r) => r.paid && r.on && (r.choice === NEW || (isPlayer(r.choice) && !onList.get(r.choice)?.paid)));
  const makes = night.length + total - leaving.length;

  const apply = async () => {
    setBusy(true); setTouched(true);
    const failed = (what: string) => (e: unknown) => { console.error(e); flash(`Couldn't ${what}. Try again.`); };
    // Not waited for: with no signal these are saved on the phone and sent later, in this order.
    adding.forEach((id) => addEntry(t, id, uid).catch(failed(`add ${nameOf(id)}`)));
    if (paidToo) toPay.filter((r) => r.choice !== NEW).forEach((r) => setEntryPaid(t, r.choice, true, uid).catch(failed(`save ${nameOf(r.choice)}'s Paid tick`)));
    // One write per team, so two people leaving the same team don't put each other back.
    let left: Team[] = teams;
    leaving.forEach((n) => {
      dropFromDraft(t.id, n.id);
      removeEntry(t, n.id, left).catch(failed(`take ${n.name} off`));
      left = left.map((x) => (x.playerIds?.includes(n.id) ? { ...x, playerIds: x.playerIds.filter((p) => p !== n.id) } : x));
    });
    const stay: Row[] = ask.filter((r) => r.on && !isPlayer(r.choice) && r.choice !== NEW);
    let added = adding.length;
    for (const r of fresh) {
      try {
        const p = await addPlayerToNight(t, uid, r.newName!);
        added++;
        if (paidToo && r.paid) setEntryPaid(t, p.id, true, uid).catch(failed(`save ${p.name}'s Paid tick`));
      } catch (e) {
        const known = e instanceof NameTakenError || e instanceof ServerTimeoutError;
        if (!known) console.error(e);
        stay.push({ ...r, standing: "playing", error: known ? (e as Error).message : "Couldn't add them. Try again." });
      }
    }
    setBusy(false);
    if (added || leaving.length) flash([added && `Added ${players(added)}`, leaving.length && `${added ? "took" : "Took"} off ${leaving.length}`].filter(Boolean).join(", "));
    setOff(new Set());
    if (!stay.length) { onClose(); return; }
    setRows(stay.sort((a, b) => a.key - b.key));
    setRead({ rows: [], skipped: [], twice: [] });
  };

  /** Who an unclear name is: the likely players, a new one, or a search through everyone. */
  const question = (r: Row) => {
    const search = r.choice === SEARCH || (!r.options.length && !r.newName);
    if (search && !isPlayer(r.choice)) {
      const taken = new Map(rows.filter((x) => x !== r && isPlayer(x.choice)).map((x) => [x.choice, "in this message"]));
      return <PlayerPicker inputId={`paste-${r.key}`} label={`Who is ${r.typed}?`} value={null} players={all} taken={taken} takenLabel={(s) => s} online={online}
        onChange={(id) => set(r.key, { choice: id ?? "" })} onAdd={(name) => addPlayerToNight(t, uid, name)} />;
    }
    const options = isPlayer(r.choice) && !r.options.some((p) => p.id === r.choice) ? [...r.options, ...all.filter((p) => p.id === r.choice)] : r.options;
    return (
      <select aria-label={`Who is ${r.typed}?`} value={r.choice} disabled={busy} onChange={(e) => set(r.key, { choice: e.target.value })}>
        <option value="">Who is this?</option>
        {options.map((p) => <option key={p.id} value={p.id}>{p.name}{onList.has(p.id) ? " (on the list)" : ""}</option>)}
        {r.newName && <option value={NEW} disabled={!online}>New player: {r.newName}{online ? "" : " (needs a connection)"}</option>}
        <option value={SEARCH}>Someone else…</option>
      </select>
    );
  };
  const group = (title: string, list: Row[]) => list.length > 0 && (
    <fieldset className="paste-group">
      <legend>{title} <span className="muted" aria-hidden="true">· {list.length}</span></legend>
      {list.map((r) => (
        <div key={r.key}>
          <Tick checked={r.on} disabled={busy} onChange={(on) => set(r.key, { on })}>{label(r)}</Tick>
          {r.on && !r.sure && <div className="paste-ask">{question(r)}</div>}
        </div>
      ))}
    </fieldset>
  );
  const quote = (s: string) => `“${s}”`;
  const button = !total && !leaving.length ? "Done" : !leaving.length ? `Add ${players(total)}` : !total ? `Take off ${leaving.length}` : `Add ${total}, take off ${leaving.length}`;

  return (
    <div className="paste">
      {read.rows.length > 0 && (
        <p><b>{read.rows.length} name{read.rows.length === 1 ? "" : "s"} in the message.</b> {total ? `Adding ${total}, so the` : "The"} list will have {makes} of {need}.</p>
      )}
      {ask.length > 0 && <p className="paste-head"><b>{ask.length} to check</b></p>}
      {ask.map((r) => (
        <div className="paste-row" key={r.key}>
          <span className="paste-typed">{r.typed}</span>
          <button type="button" className="x" aria-label={`Leave out ${r.typed}`} disabled={busy}
            onClick={() => { setTouched(true); const next = rows.filter((x) => x.key !== r.key); if (next.length) setRows(next); else onClose(); }}><Icon name="close" size={18} /></button>
          <div className="paste-who">{question(r)}</div>
          {r.error && <span className="error small" role="alert">{r.error}</span>}
        </div>
      ))}
      {group("Playing", playing)}
      {group("Reserves or not sure", reserves)}
      {group("Cancelled in the message", cancelled)}
      {read.rows.length > 0 && gone.length > 0 && (
        <fieldset className="paste-group">
          <legend>On tonight's list, but not playing in this message</legend>
          <p className="small muted">Tick anyone to take them off.{leaving.some((n) => n.seat) && " They also come off their teams. Scores stay."}</p>
          {gone.map((n) => (
            <Tick key={n.id} checked={off.has(n.id)} disabled={busy} note={`${why(n.id)}${n.seat ? ` · on ${n.seat}` : ""}${n.paid ? " · paid" : ""}`}
              onChange={(on) => setOff((s) => { const x = new Set(s); if (on) x.add(n.id); else x.delete(n.id); return x; })}>{n.name}</Tick>
          ))}
        </fieldset>
      )}
      {here.length > 0 && <p className="small muted">{here.length} already on tonight's list: {here.map(label).join(", ")}.</p>}
      {read.twice.length > 0 && <p className="small">Named twice, counted once: {read.twice.join(", ")}.</p>}
      {read.skipped.length > 0 && <p className="small muted">Not read as names: {read.skipped.map(quote).join(", ")}.</p>}
      {toPay.length > 0 && <Tick checked={paidToo} disabled={busy} onChange={setPaidToo}>✅ means paid: tick {toPay.length} as paid</Tick>}
      <div className="row">
        <button type="button" className="btn primary" disabled={busy || (button === "Done" && ask.length > 0)} onClick={() => void apply()}>{busy ? "Adding…" : button}</button>
        <button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

function Tick({ checked, disabled, note, onChange, children }: { checked: boolean; disabled?: boolean; note?: string; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="paste-tick">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}{note && <small className="muted">{note}</small>}</span>
    </label>
  );
}
