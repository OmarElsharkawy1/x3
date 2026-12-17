import { useEffect, useRef, useState } from "react";
import { NameTakenError } from "../data/api";
import { enterPick, pickerOptions } from "../lib/names";
import { ServerTimeoutError } from "../lib/timeout";
import type { Player } from "../lib/types";

/**
 * One player box. Type to see matching players; pick one, or add the typed
 * name as a new player. Players already in another box are shown greyed.
 */
export default function PlayerPicker({ inputId, label, value, players, taken, takenLabel = (s) => `in ${s}`, online, onChange, onAdd }: {
  inputId: string;
  label: string;
  value: string | null;
  players: Player[];
  taken: Map<string, string>; // playerId → seat it's in
  takenLabel?: (where: string) => string; // the grey note on a taken player
  online: boolean;
  onChange: (playerId: string | null) => void;
  onAdd: (name: string) => Promise<Player>;
}) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [takenName, setTakenName] = useState<{ id: string; name: string } | null>(null);
  const closeTimer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  if (value) {
    const name = players.find((p) => p.id === value)?.name ?? takenName?.name ?? "…";
    return (
      <div className="picked">
        <span>{name}</span>
        <button type="button" className="x" aria-label={`Remove ${name}`} onClick={() => onChange(null)}>✕</button>
      </div>
    );
  }

  const o = pickerOptions(players, text);
  const pick = (id: string) => {
    onChange(id);
    setText(""); setOpen(false); setErr(null); setTakenName(null);
  };
  const canAdd = Boolean(o.add && !o.add.error && online && !busy);

  const add = async () => {
    if (!o.add || !canAdd) return;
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
        <span>{p.name}</span>{seat && <span className="small">{takenLabel(seat)}</span>}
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
        <div className="opts" role="listbox" aria-label={`Players matching ${text.trim()}`}>
          {o.matches.map(option)}
          {o.similar.length > 0 && <div className="opthead label">Did you mean</div>}
          {o.similar.map(option)}
          {o.add && (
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
        <div className="confirm small">That name is taken.
          <button type="button" className="btn sm" onClick={() => pick(takenName.id)}>Use {takenName.name}</button>
        </div>
      )}
      {err && <div className="banner err small">{err}</div>}
    </div>
  );
}
