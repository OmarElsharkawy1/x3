import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useSessionContext } from "../session";
import { useAllPlayers, useMoneyNights, useMoneyPeople, useMoneyRules } from "../data/hooks";
import { saveMoneyNight, setPaid, type MoneyNightCreate, type MoneyNightPatch } from "../data/api";
import { defaultFee, FUND, hasCut, isCut, listPayers, paidKeys, payers, shares, splitFor, totals, type MoneyNight } from "../lib/money";
import type { Entry, Player, Team, Tournament } from "../lib/types";
import Loading from "../components/Loading";
import SplitEditor from "../components/SplitEditor";

/** Whole pounds with thousands separators; a loss shows a real minus sign. */
export const egp = (n: number) => (n < 0 ? "−" : "") + Math.abs(n).toLocaleString("en-US");

/**
 * One night's money: fee and who paid, expenses, profit and who gets it. Only for people who can see money.
 * A night with a list takes Paid from it (ticked on the Teams tab); older nights tick here.
 */
export default function MoneyTab({ t, teams, players, entries }: { t: Tournament; teams: Team[]; players: Map<string, Player>; entries: Entry[] }) {
  const s = useSessionContext();
  const uid = s.user?.uid ?? "";
  const nights = useMoneyNights(t.clubId);
  const rules = useMoneyRules(t.clubId);
  const people = useMoneyPeople(t.clubId);
  const clubPlayers = useAllPlayers();
  const [editingSplit, setEditingSplit] = useState(false);
  const [failed, setFailed] = useState(false);
  const started = useRef<string | null>(null); // the night whose first change went from this phone

  const record = nights?.find((n) => n.id === t.id) ?? null;
  // What the night would be if nobody had touched it yet; written with its first change.
  const fresh: MoneyNightCreate | null = useMemo(() => (nights && rules ? {
    fee: defaultFee(nights, t.date) ?? 0, paid: [], courts: 0, snacks: 0, other: 0, split: splitFor(rules, t.date),
  } : null), [nights, rules, t.date]);

  // Names for payers: the night's players, plus the club's list for anyone ticked and since taken off a team.
  const names = useMemo(() => {
    const m = new Map<string, string>();
    (clubPlayers ?? []).forEach((p) => m.set(p.id, p.name));
    players.forEach((p, id) => m.set(id, p.name));
    return m;
  }, [clubPlayers, players]);

  if (!fresh) return <Loading what="money" />;
  const night: MoneyNight = record ?? { id: t.id, tournamentName: t.name, date: t.date, ...fresh };
  // The first change also writes what the night starts from, and only the first: a second one can come before the
  // listener has heard of it, and would put the fee just typed back to its starting value.
  const create = () => {
    if (record || started.current === t.id) return undefined;
    started.current = t.id;
    return fresh;
  };
  const key = { id: t.id, name: t.name, date: t.date };
  // Writes land in the local cache at once and reach the server when there's a connection.
  const report = () => { started.current = null; setFailed(true); };
  const save = (patch: MoneyNightPatch) => { setFailed(false); saveMoneyNight(t.clubId, key, patch, uid, create()).catch(report); };
  const tick = (k: string, on: boolean) => { setFailed(false); setPaid(t.clubId, key, k, on, uid, create()).catch(report); };

  const hasList = entries.length > 0;
  const paid = paidKeys(night, entries);
  const list = hasList ? listPayers(entries, names) : payers(teams, t.teamsPerGroup, names, night.paid);
  const paidSet = new Set(paid);
  const { collected, expenses, profit, feesMinusCourts } = totals({ ...night, paid });
  const unpaid = list.filter((p) => !paidSet.has(p.key));
  const owed = night.fee * unpaid.length;
  const amounts = shares(profit, night.split, feesMinusCourts);
  const hasFund = night.split.some((r) => r.to === FUND);
  // With a cut from fees minus courts, the other rows take what's left, a minus included.
  const cut = hasCut(night.split);
  const covers = amounts.filter((r) => r.amount < 0);

  return (
    <div className="money stack">
      {failed && <div className="banner err" role="alert">Couldn't save a change. Check your connection and try again.</div>}

      <section className="card stack">
        <h2>Player fees</h2>
        <PoundsField label="Fee per player (EGP)" value={night.fee} onSave={(fee) => save({ fee })} />
        {list.length > 0 && <div className="meter" aria-hidden="true"><i className="good" style={{ width: `${(paid.length / list.length) * 100}%` }} /></div>}
        <div className="money-sum">
          Paid {paid.length} of {list.length} · Collected {egp(collected)} · Owed {egp(owed)}
        </div>
        {hasList
          ? <>
              <p className="small">{unpaid.length ? <>Not paid yet: {unpaid.map((p) => p.name).join(", ")}</> : "Everyone has paid."}</p>
              <p className="muted small">Tick who paid on the Teams tab.</p>
            </>
          : list.length === 0
          ? <p className="muted small">Add the night's players on the Teams tab, then tick who paid there.</p>
          : <div className="paidlist">
              {list.map((p) => (
                <label key={p.key} className="paidrow">
                  <input type="checkbox" checked={paidSet.has(p.key)} onChange={(e) => tick(p.key, e.target.checked)} aria-label={p.name} />
                  <span className="who">{p.name}{!p.onTeam && <span className="muted small"> · not on a team anymore</span>}</span>
                  <span className="muted">{egp(night.fee)}</span>
                </label>
              ))}
            </div>}
      </section>

      <section className="card stack">
        <h2>Expenses</h2>
        <div className="money-grid">
          <PoundsField label="Courts" value={night.courts} onSave={(courts) => save({ courts })} />
          <PoundsField label="Snacks" value={night.snacks} onSave={(snacks) => save({ snacks })} />
          <PoundsField label="Other" value={night.other} onSave={(other) => save({ other })} />
        </div>
        <div className="muted small">Total expenses {egp(expenses)} EGP</div>
      </section>

      <section className="card stack">
        <div className={`money-profit ${profit < 0 ? "loss" : ""}`}>
          <span>{profit < 0 ? "Loss" : "Profit"}</span> <b>{egp(Math.abs(profit))}</b> <span className="muted small">EGP</span>
        </div>
        {editingSplit
          ? <SplitEditor split={night.split} people={people}
              onSave={async (split) => { save({ split }); setEditingSplit(false); }}
              onCancel={() => setEditingSplit(false)} />
          : <>
              <div className="split-list">
                {amounts.map((r) => (
                  <div key={r.to} className="split-row">
                    <span className="who">{r.name}</span>
                    <span className="muted">{r.pct}%{cut && isCut(r) ? " of fees − courts" : ""}</span>
                    <b>{egp(r.amount)}</b>
                  </div>
                ))}
              </div>
              {cut
                ? covers.length > 0 && <p className="muted small">{covers.map((r) => `${r.name} covers ${egp(-r.amount)}.`).join(" ")}</p>
                : profit < 0 && <p className="muted small">{hasFund ? "The fund covers the loss." : "Nothing is paid out on a loss."}</p>}
              <div><button className="btn" onClick={() => setEditingSplit(true)}>Change for this night</button></div>
            </>}
      </section>
    </div>
  );
}

/** A whole-pounds box: keeps what you type, saves on blur or Enter, and reverts anything that isn't a whole number. */
function PoundsField({ label, value, onSave }: { label: string; value: number; onSave: (n: number) => void }) {
  const shown = value ? String(value) : "";
  const [text, setText] = useState(shown);
  const [focused, setFocused] = useState(false);
  const [bad, setBad] = useState(false);
  // Someone else's change shows up, unless you're typing in this box.
  useEffect(() => { if (!focused) setText(shown); }, [shown, focused]);

  const commit = () => {
    const v = text.trim();
    if (v !== "" && !/^\d{1,7}$/.test(v)) { setText(shown); setBad(true); return; }
    setBad(false);
    const n = v === "" ? 0 : Number(v);
    setText(n ? String(n) : "");
    if (n !== value) onSave(n);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); };

  return (
    <label className="field">
      <span>{label}</span>
      <input type="text" inputMode="numeric" placeholder="0" value={text} onKeyDown={onKey}
        onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); commit(); }}
        onChange={(e) => { setText(e.target.value); setBad(false); }} />
      {bad && <span className="err-text" role="alert">Enter a whole number of pounds</span>}
    </label>
  );
}
