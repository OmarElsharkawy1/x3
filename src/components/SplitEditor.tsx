import { useState } from "react";
import { FUND, FUND_NAME, splitError, type Split } from "../lib/money";

type Person = { to: string; name: string };
interface Row { to: string; pct: string }

/** Edits who gets a night's profit (or a weekday's rule): recipients and whole percentages adding up to 100. */
export default function SplitEditor({ split, people, onSave, onCancel, saveLabel = "Save split" }: {
  split: Split;
  people: Person[];
  onSave: (s: Split) => Promise<void>;
  onCancel: () => void;
  saveLabel?: string;
}) {
  // Everyone who can be picked: the fund, the money people, and anyone already in the split
  // (someone whose access was switched off still shows by name).
  const options: Person[] = [{ to: FUND, name: FUND_NAME }, ...people];
  split.forEach((r) => { if (!options.some((o) => o.to === r.to)) options.push({ to: r.to, name: r.name }); });
  const nameOf = (to: string) => options.find((o) => o.to === to)?.name ?? "Removed person";

  const [rows, setRows] = useState<Row[]>(() =>
    split.length ? split.map((r) => ({ to: r.to, pct: String(r.pct) })) : [{ to: FUND, pct: "100" }]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const result: Split = rows.map((r) => ({ to: r.to, name: nameOf(r.to), pct: /^\d+$/.test(r.pct.trim()) ? Number(r.pct) : NaN }));
  const error = splitError(result);
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  const add = () => {
    const used = new Set(rows.map((r) => r.to));
    const next = options.find((o) => !used.has(o.to)) ?? options[0];
    const left = 100 - rows.reduce((sum, r) => sum + (Number(r.pct) || 0), 0);
    setRows((rs) => [...rs, { to: next.to, pct: left > 0 ? String(left) : "" }]);
  };

  const save = async () => {
    if (error) return;
    setSaving(true); setFailed(false);
    try { await onSave(result); }
    catch { setFailed(true); setSaving(false); }
  };

  return (
    <div className="split-editor stack">
      {rows.map((r, i) => (
        <div key={i} className="split-edit-row">
          <select aria-label={`Recipient ${i + 1}`} value={r.to} onChange={(e) => set(i, { to: e.target.value })}>
            {options.map((o) => <option key={o.to} value={o.to}>{o.name}</option>)}
          </select>
          <label className="pct">
            <input type="text" inputMode="numeric" aria-label={`${nameOf(r.to)} percent`} value={r.pct}
              onChange={(e) => set(i, { pct: e.target.value })} />
            <span aria-hidden>%</span>
          </label>
          <button type="button" className="btn ghost" aria-label={`Remove ${nameOf(r.to)}`} disabled={rows.length === 1}
            onClick={() => setRows((rs) => rs.filter((_, k) => k !== i))}>Remove</button>
        </div>
      ))}
      <div><button type="button" className="btn ghost" onClick={add} disabled={rows.length >= options.length}>+ Add</button></div>
      {error && <div className="banner err" role="alert">{error}</div>}
      {failed && <div className="banner err" role="alert">Couldn't save. Check your connection and try again.</div>}
      <div className="row">
        <button type="button" className="btn primary" onClick={save} disabled={Boolean(error) || saving}>{saving ? "Saving…" : saveLabel}</button>
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
