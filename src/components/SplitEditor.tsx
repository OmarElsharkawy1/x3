import { useState } from "react";
import Icon from "./Icon";
import { FUND, FUND_NAME, splitError, type Split } from "../lib/money";

type Person = { to: string; name: string };
interface Row { to: string; pct: string; cut: boolean }

/**
 * Edits who gets a night's profit (or a weekday's rule): recipients and whole percentages adding up to 100,
 * and for each person whether their percentage is taken from fees minus courts (never the fund).
 */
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
    split.length ? split.map((r) => ({ to: r.to, pct: String(r.pct), cut: r.fromFeesMinusCourts === true && r.to !== FUND }))
      : [{ to: FUND, pct: "100", cut: false }]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  // The tick is stored only when set (Firestore refuses undefined fields).
  const result: Split = rows.map((r) => ({
    to: r.to, name: nameOf(r.to), pct: /^\d+$/.test(r.pct.trim()) ? Number(r.pct) : NaN,
    ...(r.cut && r.to !== FUND ? { fromFeesMinusCourts: true } : {}),
  }));
  const error = splitError(result);
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  const add = () => {
    const used = new Set(rows.map((r) => r.to));
    const next = options.find((o) => !used.has(o.to)) ?? options[0];
    const left = 100 - rows.reduce((sum, r) => sum + (Number(r.pct) || 0), 0);
    setRows((rs) => [...rs, { to: next.to, pct: left > 0 ? String(left) : "", cut: false }]);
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
          <select aria-label={`Recipient ${i + 1}`} value={r.to}
            onChange={(e) => set(i, { to: e.target.value, cut: e.target.value === FUND ? false : r.cut })}>
            {options.map((o) => <option key={o.to} value={o.to}>{o.name}</option>)}
          </select>
          <label className="pct">
            <input type="text" inputMode="numeric" aria-label={`${nameOf(r.to)} percent`} value={r.pct}
              onChange={(e) => set(i, { pct: e.target.value })} />
            <span aria-hidden>%</span>
          </label>
          <button type="button" className="x" aria-label={`Remove ${nameOf(r.to)}`} disabled={rows.length === 1}
            onClick={() => setRows((rs) => rs.filter((_, k) => k !== i))}><Icon name="close" size={18} /></button>
          {r.to !== FUND && (
            <label className="split-cut">
              <input type="checkbox" checked={r.cut} aria-label={`${nameOf(r.to)} from fees minus courts`}
                onChange={(e) => set(i, { cut: e.target.checked })} />
              <span>From fees minus courts</span>
            </label>
          )}
        </div>
      ))}
      <div><button type="button" className="btn ghost" onClick={add} disabled={rows.length >= options.length}><Icon name="plus" />Add someone</button></div>
      {error && <div className="banner err" role="alert">{error}</div>}
      {failed && <div className="banner err" role="alert">Couldn't save. Check your connection and try again.</div>}
      <div className="row">
        <button type="button" className="btn primary" onClick={save} disabled={Boolean(error) || saving}>{saving ? "Saving…" : saveLabel}</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
