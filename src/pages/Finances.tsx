import { useTitle } from "../lib/useTitle";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { GoHome } from "../nav";
import { useSessionContext } from "../session";
import {
  useAllPlayers, useClubEntries, useClubTournaments, useMoneyAccess, useMoneyNights, useMoneyPeople, useMoneyRules, useTeamsOnce,
} from "../data/hooks";
import { saveMoneyRules } from "../data/api";
import { FUND, FUND_NAME, hasCut, isCut, listPayers, paidKeys, payers, shares, summarize, totals, WEEKDAYS, type MoneyNight, type Split } from "../lib/money";
import type { Entry } from "../lib/types";
import Icon from "../components/Icon";
import Loading from "../components/Loading";
import PageHead from "../components/PageHead";
import SplitEditor from "../components/SplitEditor";
import { egp } from "./MoneyTab";

const OWED_SHOWN = 6;

const shortDate = (date: string) =>
  new Date(date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const splitText = (split: Split) =>
  split.map((r) => `${r.name} ${r.pct}%${hasCut(split) && isCut(r) ? " of fees − courts" : ""}`).join(" · ");

/** Money across all nights: totals, the fund, each person's share, who still owes, and the weekday profit rules. */
export default function Finances() {
  useTitle("Finances");
  const s = useSessionContext();
  const access = useMoneyAccess(s.membership, s.user?.uid);
  if (s.loading || (s.membership && access === null)) return <Loading what="finances" head />;
  if (!s.user || !s.membership || !access) return <GoHome />;
  return <FinancesPage clubId={s.membership.clubId} clubName={s.membership.clubName} />;
}

function FinancesPage({ clubId, clubName }: { clubId: string; clubName: string }) {
  const [allOwed, setAllOwed] = useState(false);
  const records = useMoneyNights(clubId);
  const tournaments = useClubTournaments(clubId);
  const players = useAllPlayers();
  const allEntries = useClubEntries(clubId);
  // Each night's list; a night with one counts Paid from it (Ruling 1).
  const lists = useMemo(() => {
    const m = new Map<string, Entry[]>();
    (allEntries ?? []).forEach((e) => m.set(e.tid, [...(m.get(e.tid) ?? []), e]));
    return m;
  }, [allEntries]);
  const nights = useMemo(() => (records && allEntries
    ? records.map((n) => ({ ...n, paid: paidKeys(n, lists.get(n.id) ?? []) }))
    : null), [records, allEntries, lists]);

  // Nights whose tournament still exists; a deleted one keeps its totals but has no owed list or link.
  const live = useMemo(() => (tournaments ? new Map(tournaments.map((t) => [t.id, t])) : null), [tournaments]);
  const liveIds = useMemo(() => (nights && live ? nights.filter((n) => live.has(n.id) && !lists.has(n.id)).map((n) => n.id) : []), [nights, live, lists]);
  const teamsBy = useTeamsOnce(liveIds);

  const owed = useMemo(() => {
    if (!nights || !live) return null;
    // Until every night's teams are in, "Everyone has paid" would be wrong: keep showing Loading.
    if (nights.some((n) => live.has(n.id) && n.fee > 0 && !lists.has(n.id) && !teamsBy[n.id])) return null;
    const names = new Map((players ?? []).map((p) => [p.id, p.name]));
    const by = new Map<string, { name: string; total: number; nights: string[] }>();
    for (const n of nights) {
      const t = live.get(n.id), teams = teamsBy[n.id], list = lists.get(n.id);
      if (!t || (!list && !teams) || n.fee <= 0) continue;
      const paid = new Set(n.paid);
      for (const p of list ? listPayers(list, names) : payers(teams!, t.teamsPerGroup, names, n.paid)) {
        if (paid.has(p.key)) continue;
        const k = p.key.includes("#") ? `name:${p.name}` : p.key; // typed teams have no player id
        const row = by.get(k) ?? { name: p.name, total: 0, nights: [] };
        by.set(k, { name: row.name, total: row.total + n.fee, nights: [...row.nights, shortDate(n.date)] });
      }
    }
    return [...by.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }, [nights, live, lists, teamsBy, players]);

  if (!nights) return <Loading what="finances" head />;
  const sum = summarize(nights);
  const people = [...sum.people].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const owedTotal = (owed ?? []).reduce((x, r) => x + r.total, 0);

  return (
    <>
      <PageHead eyebrow={clubName} title="Finances" side={(
        <div className="hero-side"><b>{egp(Math.abs(sum.profit))}</b><span>EGP {sum.profit < 0 ? "lost" : "profit"} so far</span></div>
      )} />

      <section className="card stack fin-totals">
        <div className="fin-stats">
          <div><span>Collected</span> <b>{egp(sum.collected)}</b></div>
          <div><span>Expenses</span> <b>{egp(sum.expenses)}</b></div>
        </div>
        <div className="fin-lines">
          <div className="fin-line"><span>{FUND_NAME}</span> <b>{egp(sum.fund)}</b></div>
          {people.map((p) => <div key={p.to} className="fin-line"><span>{p.name}</span> <b>{egp(p.total)}</b></div>)}
        </div>
        <p className="muted small">All amounts in EGP. The fund grows with the profit it's given and pays for nights that lose money.</p>
      </section>

      <section className="card stack">
        <h2>Nights</h2>
        {nights.length === 0
          ? <p className="muted small">No money recorded yet. Open a tournament's Money tab to start.</p>
          : <div className="list rows">{nights.map((n) => <NightRow key={n.id} n={n} deleted={live ? !live.has(n.id) : false} />)}</div>}
      </section>

      <section className="card stack fin-owed">
        <h2>Still owed{owed && owed.length > 0 && <span className="muted small"> · {egp(owedTotal)} EGP</span>}</h2>
        {owed === null ? <Loading what="who still owes" rows={3} bare />
          : owed.length === 0 ? <p className="muted small">Everyone has paid.</p>
          : <div className="rows">
              {(allOwed ? owed : owed.slice(0, OWED_SHOWN)).map((r) => (
                <div key={r.name} className="owed-row">
                  <div className="who"><b>{r.name}</b><div className="muted small">{r.nights.join(", ")}</div></div>
                  <b>{egp(r.total)}</b>
                </div>
              ))}
              {owed.length > OWED_SHOWN && !allOwed && <button type="button" className="more" onClick={() => setAllOwed(true)}>Show all {owed.length}</button>}
            </div>}
      </section>

      <Rules clubId={clubId} />
    </>
  );
}

function NightRow({ n, deleted }: { n: MoneyNight; deleted: boolean }) {
  const { collected, expenses, profit, feesMinusCourts } = totals(n);
  // A split with a cut shows every row (someone may cover a minus); otherwise a loss shows only the fund.
  const rows = shares(profit, n.split, feesMinusCourts).filter((r) => hasCut(n.split) || profit >= 0 || r.to === FUND);
  const body = (
    <>
      <div className="fin-night-head"><b>{n.tournamentName || "Untitled night"}</b><span className="muted small">{shortDate(n.date)}</span></div>
      <div className="small">Collected {egp(collected)} · Expenses {egp(expenses)} · {profit < 0 ? <b className="loss-text">Loss {egp(-profit)}</b> : <b>Profit {egp(profit)}</b>}</div>
      <div className="muted small">{rows.length ? rows.map((r) => `${r.name} ${egp(r.amount)}`).join(" · ") : "Nothing paid out on a loss"}</div>
      {deleted && <div className="muted small">(tournament deleted)</div>}
    </>
  );
  return deleted ? <div className="fin-night">{body}</div> : <Link className="fin-night" to={`/t/${n.id}#money`}>{body}</Link>;
}

function Rules({ clubId }: { clubId: string }) {
  const rules = useMoneyRules(clubId);
  const people = useMoneyPeople(clubId);
  const [editing, setEditing] = useState<string | null>(null); // a weekday key, or "new"
  const [newDay, setNewDay] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  if (!rules) return <Loading what="the profit rules" rows={2} />;

  const days = Object.keys(rules.rules).filter((d) => rules.rules[d]?.length).sort();
  const free = WEEKDAYS.map((_, i) => String(i)).filter((d) => !days.includes(d));
  // Saved to the local cache at once; it reaches the server when there's a connection.
  const write = (next: Record<string, Split>) => { setFailed(false); saveMoneyRules(clubId, { rules: next }).catch(() => setFailed(true)); };
  const put = (d: string, split: Split) => { write({ ...rules.rules, [d]: split }); setEditing(null); };
  const drop = (d: string) => { const next = { ...rules.rules }; delete next[d]; write(next); setConfirm(null); };

  return (
    <section className="card stack fin-rules">
      <h2>Profit rules</h2>
      <p className="muted small">A night takes its weekday's rule the first time you enter its money. Changing a rule doesn't change nights already recorded.</p>
      {failed && <div className="banner err" role="alert">Couldn't save the rule. Check your connection and try again.</div>}
      {days.map((d) => (
        <div key={d} className="rule-row stack">
          {editing === d
            ? <><b>{WEEKDAYS[Number(d)]}</b>
                <SplitEditor split={rules.rules[d]} people={people} saveLabel="Save rule" onSave={async (sp) => put(d, sp)} onCancel={() => setEditing(null)} /></>
            : <>
                <div className="rule-head">
                  <div className="who"><b>{WEEKDAYS[Number(d)]}</b><div className="muted small">{splitText(rules.rules[d])}</div></div>
                  <div className="row">
                    <button className="btn" aria-label={`Edit ${WEEKDAYS[Number(d)]} rule`} onClick={() => { setEditing(d); setConfirm(null); }}>Edit</button>
                    <button className="btn ghost" aria-label={`Remove ${WEEKDAYS[Number(d)]} rule`} onClick={() => setConfirm(d)}>Remove</button>
                  </div>
                </div>
                {confirm === d && (
                  <div className="confirm"><span>Remove the {WEEKDAYS[Number(d)]} rule?</span>
                    <button className="btn danger" onClick={() => drop(d)}>Remove</button>
                    <button className="btn" onClick={() => setConfirm(null)}>Keep</button>
                  </div>
                )}
              </>}
        </div>
      ))}
      <div className="fin-line"><span>All other nights: {FUND_NAME}</span></div>
      {editing === "new"
        ? <div className="stack">
            <label className="field"><span>Day</span>
              <select value={newDay} onChange={(e) => setNewDay(e.target.value)}>
                {free.map((d) => <option key={d} value={d}>{WEEKDAYS[Number(d)]}</option>)}
              </select>
            </label>
            <SplitEditor split={[]} people={people} saveLabel="Save rule" onSave={async (sp) => put(newDay, sp)} onCancel={() => setEditing(null)} />
          </div>
        : free.length > 0 && <div><button className="btn" onClick={() => { setNewDay(free[0]); setEditing("new"); setConfirm(null); }}><Icon name="plus" />Add a rule for a day</button></div>}
    </section>
  );
}
