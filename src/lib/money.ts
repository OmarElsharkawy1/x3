// Finances: each night's fee, paid players and expenses, and where the profit goes.
// Stored privately under the club (clubs/{clubId}/money/{tournamentId}); see docs/DATA_MODEL.md.
import type { Entry, Team, TeamsPerGroup } from "./types";

export const FUND = "fund";
export const FUND_NAME = "Tournament fund";

/**
 * One recipient of a night's profit: an admin's uid or FUND, with a whole percentage.
 * fromFeesMinusCourts (stored only when true): the row takes its percentage of fees collected minus courts,
 * paid first, instead of a share of the profit; the other rows share what's left (see shares()).
 */
export interface SplitRow { to: string; name: string; pct: number; fromFeesMinusCourts?: boolean }
export type Split = SplitRow[];

export interface MoneyNight {
  id: string; // the tournament id
  tournamentName: string; // snapshots, kept for nights whose tournament is deleted
  date: string;
  fee: number; // EGP per player, the same for everyone
  paid: string[]; // payer keys: a playerId, or "A1#1" / "A1#2" on old typed-name teams
  courts: number;
  snacks: number;
  other: number;
  split: Split; // copied from the weekday rule when the night is first recorded
}

/** Profit rules by weekday ("0" Sunday … "6" Saturday). Days without a rule go to the fund. */
export interface MoneyRules { rules: Record<string, Split> }

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function splitFor(rules: MoneyRules | null, date: string): Split {
  return rules?.rules[String(weekdayOf(date))] ?? [{ to: FUND, name: FUND_NAME, pct: 100 }];
}

export function splitError(split: Split): string | null {
  if (split.length === 0) return "Add at least one person or the fund.";
  if (split.some((r) => !Number.isInteger(r.pct) || r.pct < 1 || r.pct > 100)) return "Percentages must be whole numbers from 1 to 100.";
  if (new Set(split.map((r) => r.to)).size !== split.length) return "Each person can appear only once.";
  const sum = split.reduce((s, r) => s + r.pct, 0);
  if (sum !== 100) return `Percentages add up to ${sum}%, not 100%.`;
  if (split.some(isCut) && split.every(isCut)) return 'Someone has to cover snacks and other: untick "From fees minus courts" on at least one row.';
  return null;
}

/** A row paid from fees minus courts (the fund never is). */
export function isCut(r: SplitRow): boolean {
  return r.fromFeesMinusCourts === true && r.to !== FUND;
}

/** Whether a split pays a cut from fees minus courts: a ticked row, and someone left to share the rest. */
export function hasCut(split: Split): boolean {
  return split.some(isCut) && !split.every(isCut);
}

export interface Payer { key: string; name: string; onTeam: boolean }

/** Everyone who owes the night's fee, in seat order, then anyone who paid but is no longer on a team. */
export function payers(teams: Team[], n: TeamsPerGroup, names: Map<string, string>, paid: string[]): Payer[] {
  const order = (t: Team) => "ABCD".indexOf(t.group) * 10 + t.slot;
  const list: Payer[] = [];
  [...teams].filter((t) => t.slot <= n).sort((a, b) => order(a) - order(b)).forEach((t) => {
    const ids = t.playerIds ?? [];
    if (ids.length > 0) ids.forEach((id) => list.push({ key: id, name: names.get(id) ?? "Unknown player", onTeam: true }));
    else if (t.name) [1, 2].forEach((k) => list.push({ key: `${t.id}#${k}`, name: `${t.name} · player ${k}`, onTeam: true }));
  });
  const onTeams = new Set(list.map((p) => p.key));
  paid.filter((k) => !onTeams.has(k)).forEach((k) => list.push({ key: k, name: names.get(k) ?? "Removed player", onTeam: false }));
  return list;
}

/** On a night with a list: everyone on it owes the fee, by name. */
export function listPayers(entries: Entry[], names: Map<string, string>): Payer[] {
  const known = entries.filter((e) => names.has(e.id)).map((e) => ({ key: e.id, name: names.get(e.id)!, onTeam: true }));
  const unknown = entries.filter((e) => !names.has(e.id)).map((e) => ({ key: e.id, name: "Unknown player", onTeam: true }));
  return [...known.sort((a, b) => a.name.localeCompare(b.name)), ...unknown];
}

/** Who paid: the list's ticks when the night has a list, else the money record's own (older nights). */
export function paidKeys(night: Pick<MoneyNight, "paid">, entries: Entry[]): string[] {
  return entries.length ? entries.filter((e) => e.paid === true).map((e) => e.id) : night.paid;
}

export function totals(night: Pick<MoneyNight, "fee" | "paid" | "courts" | "snacks" | "other">) {
  const collected = night.fee * night.paid.length;
  const expenses = night.courts + night.snacks + night.other;
  return { collected, expenses, profit: collected - expenses, feesMinusCourts: collected - night.courts };
}

/**
 * Each row's share in whole pounds. A profit is rounded down per row and the leftover pounds go to the
 * first row. A loss is taken only from the fund rows (its share of it); people never go below zero.
 *
 * With a cut (hasCut): each ticked row gets its percentage of fees minus courts (0 if the fees don't cover
 * the courts), rounded down and always paid. The other rows share what's left of the profit by their
 * percentages, a minus included, rounded toward zero with the leftover pounds on the first of them.
 */
export function shares(profit: number, split: Split, feesMinusCourts = profit): (SplitRow & { amount: number })[] {
  if (hasCut(split)) {
    const base = Math.max(feesMinusCourts, 0);
    const rows = split.map((r) => ({ ...r, amount: isCut(r) ? Math.floor((base * r.pct) / 100) : 0 }));
    const rest = profit - rows.reduce((s, r) => s + r.amount, 0);
    const others = rows.filter((r) => !isCut(r));
    const weight = others.reduce((s, r) => s + r.pct, 0);
    others.forEach((r) => { r.amount = Math.sign(rest) * Math.floor((Math.abs(rest) * r.pct) / weight); });
    others[0].amount += rest - others.reduce((s, r) => s + r.amount, 0);
    return rows;
  }
  if (profit < 0) {
    return split.map((r) => ({ ...r, amount: r.to === FUND ? -Math.floor((-profit * r.pct) / 100) : 0 }));
  }
  const rows = split.map((r) => ({ ...r, amount: Math.floor((profit * r.pct) / 100) }));
  if (rows.length > 0) rows[0].amount += profit - rows.reduce((s, r) => s + r.amount, 0);
  return rows;
}

export function summarize(nights: MoneyNight[]) {
  let collected = 0, expenses = 0, fund = 0;
  const people = new Map<string, { to: string; name: string; total: number }>();
  for (const night of [...nights].sort((a, b) => a.date.localeCompare(b.date))) {
    const t = totals(night);
    collected += t.collected;
    expenses += t.expenses;
    for (const s of shares(t.profit, night.split, t.feesMinusCourts)) {
      if (s.to === FUND) { fund += s.amount; continue; }
      const p = people.get(s.to) ?? { to: s.to, name: s.name, total: 0 };
      people.set(s.to, { ...p, name: s.name, total: p.total + s.amount });
    }
  }
  return { collected, expenses, profit: collected - expenses, fund, people: [...people.values()] };
}

/** The fee of the most recent earlier night on the same weekday (fees are fixed per tournament). */
export function defaultFee(nights: MoneyNight[], date: string): number | null {
  const day = weekdayOf(date);
  const earlier = nights.filter((x) => x.date < date && weekdayOf(x.date) === day).sort((a, b) => b.date.localeCompare(a.date));
  return earlier[0]?.fee ?? null;
}
