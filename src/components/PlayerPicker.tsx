import { useEffect, useRef, useState } from "react";
import { NameTakenError } from "../data/api";
import Icon from "./Icon";
import { enterPick, nightPickerOptions, pickerOptions } from "../lib/names";
import { ServerTimeoutError } from "../lib/timeout";
import { SIDE_NAMES } from "../lib/signup";
import type { Player } from "../lib/types";

/**
 * One player box. Type to see matching players; pick one, or add the typed
 * name as a new player. Players already in another box are shown greyed.
 * With `others` (a night with a list), `players` are tonight's players and `others` everyone
 * else on the shared list, offered under "Add to tonight's list" (picking one calls `onPickOther`).
 */
export default function PlayerPicker({ inputId, label, value, players, others, onPickOther, notPaid, taken, takenLabel = (s) => `in ${s}`, loading = false, online, onChange, onAdd }: {
  inputId: string;
  label: string;
  value: string | null;
  players: Player[];
  others?: Player[];
  onPickOther?: (playerId: string) => Promise<void>;
  notPaid?: Set<string>; // tonight's players who haven't paid
  taken: Map<string, string>; // playerId → seat it's in
  takenLabel?: (where: string) => string; // the grey note on a taken player
  loading?: boolean; // the player list hasn't arrived: nobody can be "new" yet
  online: boolean;
  onChange: (playerId: string | null) => void;
  onAdd?: (name: string) => Promise<Player>; // missing = only someone on the list can be picked
}) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [takenName, setTakenName] = useState<{ id: string; name: string } | null>(null);
  const closeTimer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  if (value) {
    const picked = players.find((p) => p.id === value) ?? others?.find((p) => p.id === value);
    const name = picked?.name ?? takenName?.name ?? "…";
    const notes = [picked?.side && SIDE_NAMES[picked.side], notPaid?.has(value) && "not paid"].filter(Boolean);
    return (
      <div className="picked">
        <span>{name}{notes.length > 0 && <> <span className="small why">{notes.join(" · ")}</span></>}</span>
        <button type="button" className="x" aria-label={`Remove ${name}`} onClick={() => onChange(null)}><Icon name="close" size={18} /></button>
      </div>
    );
  }

  const o = others ? nightPickerOptions(players, [...players, ...others], text) : { ...pickerOptions(players, text), others: [] };
  const pick = (id: string) => {
    // Someone not on tonight's list goes on it now (queued offline); Save teams adds them again if this fails.
    if (others && onPickOther && !players.some((p) => p.id === id)) onPickOther(id).catch(console.error);
    onChange(id);
    setText(""); setOpen(false); setErr(null); setTakenName(null);
  };
  const canAdd = Boolean(onAdd && o.add && !o.add.error && online && !busy && !loading);

  const add = async () => {
    if (!onAdd || !o.add || !canAdd) return;
    const name = o.add.name;
    setBusy(true); setErr(null); setTakenName(null);
    try {
      pick((await onAdd(name)).id);
    } catch (e) {
      if (e instanceof NameTakenError) setTakenName({ id: e.playerId, name });
      else { console.error(e); setErr(e instanceof ServerTimeoutError ? "Couldn't reach the server. Check your connection and try again." : "Couldn't add the player. Check your connection and try again."); }
    } finally {
      setBusy(false);
    }
  };

  // Taps land even when the keyboard closes: keep focus on pointer down, and
  // close the list a moment after blur rather than at once.
  const keep = (e: React.PointerEvent | React.MouseEvent) => e.preventDefault();
  const option = (p: Player) => {
    const seat = taken.get(p.id);
    return (
      <button key={p.id} type="button" className="opt" aria-disabled={seat ? true : undefined}
        onPointerDown={keep} onMouseDown={keep} onClick={() => { if (!seat) pick(p.id); }}>
        <span>{p.name}{p.side && <> <span className="small why">{SIDE_NAMES[p.side]}</span></>}</span>
        {seat ? <span className="small">{takenLabel(seat)}</span> : notPaid?.has(p.id) && <span className="small why">not paid</span>}
      </button>
    );
  };
  const showList = open && text.trim() !== "";

  return (
    <div className="picker">
      <input id={inputId} type="text" aria-label={label} placeholder={label.replace(/ for .*/, "")}
        value={text} maxLength={60} autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false}
        enterKeyHint="done"
        onChange={(e) => { setText(e.target.value); setOpen(true); setErr(null); setTakenName(null); }}
        onFocus={() => { window.clearTimeout(closeTimer.current); setOpen(true); }}
        onBlur={() => { closeTimer.current = window.setTimeout(() => setOpen(false), 250); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault(); // never submit the surrounding form from here
            const id = enterPick(o, taken);
            if (id) pick(id);
          } else if (e.key === "Escape") setOpen(false);
        }} />
      {showList && (
        <div className="opts" role="group" aria-label={`Players matching ${text.trim()}`}>
          {o.matches.map(option)}
          {o.others.length > 0 && <div className="opthead label">Add to tonight's list</div>}
          {o.others.map(option)}
          {o.similar.length > 0 && <div className="opthead label">Did you mean</div>}
          {o.similar.map(option)}
          {loading && <div className="opthead label">Loading the player list…</div>}
          {!onAdd && !loading && !o.matches.length && !o.similar.length && <div className="opthead label">No player by that name</div>}
          {onAdd && o.add && !loading && (
            <button type="button" className="opt add" disabled={!canAdd} onPointerDown={keep} onMouseDown={keep} onClick={add}>
              <span>{busy ? "Adding…" : <>+ Add “{o.add.name}” as a new player</>}</span>
              {!busy && (o.add.error || !online) && (
                <span className="small why">{o.add.error ?? "Adding a player needs a connection."}</span>
              )}
            </button>
          )}
        </div>
      )}
      {takenName && (
        <div className="confirm"><span>That name is taken.</span>
          <button type="button" className="btn" onClick={() => pick(takenName.id)}>Use {takenName.name}</button>
        </div>
      )}
      {err && <div className="banner err small">{err}</div>}
    </div>
  );
}
