import { useContext, useEffect, useRef, useState } from "react";
import { saveScore, saveTiebreak, type NightRef } from "../../data/api";
import { isFinished } from "../../lib/night";
import { typedScore, unlikelyScore } from "../../lib/score";
import { hasResult } from "../../lib/standings";
import { labelFor } from "../../lib/teamPlayers";
import type { Match } from "../../lib/types";
import { useJustChanged } from "../../lib/useJustChanged";
import Icon from "../Icon";
import { MyTeam, teamName, Unsent, type Labels } from "./shared";

/**
 * One match: its court, two teams (full names on two lines), games per side, and for admins score boxes.
 * Once it's played, the winners are bold and the losers step back. A knockout that's level isn't ticked off until its
 * winner is picked. Typing in a box that has a score replaces it, and a number nobody reaches is asked about, unsaved.
 * `scoreError` (the cup's first-to-6 rule) refuses a pair of scores: the card shows the message
 * and keeps the typed box unsaved until the pair is valid. A typed value stays in use until the
 * saved score catches up, so a fast second box is checked against the first box's new value.
 */
export default function MatchCard({ t, m, court, label, chip, t1, t2, ph, labels, isAdmin, uid, waiting, scoreError }: {
  t: NightRef; m: Match; court: number; label: string; chip: string; t1: string | null; t2: string | null; ph?: [string, string];
  labels: Labels; isAdmin: boolean; uid: string; waiting?: string;
  scoreError?: (a: number | null, b: number | null) => string | null;
}) {
  const [draft, setDraft] = useState<Partial<Record<1 | 2, string>>>({});
  const [err, setErr] = useState<string | null>(null);
  const opened = useRef(false); // the box was just opened: the next key replaces what's in it
  const myTeam = useContext(MyTeam);
  const unsent = useContext(Unsent).has(m.id);
  const mine = Boolean(myTeam && (t1 === myTeam || t2 === myTeam));
  const ko = m.stage !== "group";
  const ready = Boolean(t1 && t2);
  const done = hasResult(m);
  const finished = isFinished(m);
  let w1 = false, w2 = false;
  if (done) {
    if (m.score1! > m.score2!) w1 = true;
    else if (m.score2! > m.score1!) w2 = true;
    else if (ko) { w1 = m.tiebreakWinner === 1; w2 = m.tiebreakWinner === 2; }
  }
  const toVal = (raw: string) => (raw === "" ? null : Math.max(0, Math.min(99, Math.floor(+raw))));
  const saved = (k: 1 | 2) => (k === 1 ? m.score1 : m.score2);
  // Offline this waits quietly and sends later. It fails only when the database refuses it, and the old score comes back.
  const refused = (e: unknown) => { console.error(e); setDraft({}); setErr("That wasn't saved. Check you're still an organizer of this club, then try again."); };
  // A box with an unlikely number: it stays there unsaved, and in question, until it's kept or typed over.
  const asking = scoreError ? undefined : ([1, 2] as const).find((k) => unlikelyScore(toVal(draft[k] ?? "")) && toVal(draft[k]!) !== saved(k));
  const save = (k: 1 | 2, v: number | null) => saveScore(t, m, k, v, uid, ko ? [t1, t2] : undefined).catch(refused);
  const tiebreak = (winner: 1 | 2) => saveTiebreak(t, m, winner, uid).catch(refused);
  // Drop a typed value once the match's saved score equals it.
  useEffect(() => {
    setDraft((d) => {
      const left = { ...d };
      ([1, 2] as const).forEach((k) => { if (left[k] !== undefined && toVal(left[k]!) === (k === 1 ? m.score1 : m.score2)) delete left[k]; });
      return Object.keys(left).length === Object.keys(d).length ? d : left;
    });
  }, [m.score1, m.score2]);
  const keep = (side: 1 | 2, v: number | null) => { setDraft(({ [side]: _, ...others }) => others); save(side, v); };
  const set = (side: 1 | 2, typed: string) => {
    const raw = typedScore(draft[side] ?? String(saved(side) ?? ""), typed, opened.current);
    opened.current = false;
    const v = toVal(raw);
    if (raw !== "" && Number.isNaN(v)) return;
    setErr(null);
    if (!scoreError) {
      if (unlikelyScore(v)) { setDraft({ ...draft, [side]: raw }); return; }
      keep(side, v);
      return;
    }
    const next = { ...draft, [side]: raw };
    const cur = (k: 1 | 2) => (next[k] !== undefined ? toVal(next[k]!) : saved(k));
    const problem = scoreError(cur(1), cur(2));
    setErr(problem);
    if (problem) { setDraft(next); return; }
    const sent: Partial<Record<1 | 2, string>> = {};
    ([1, 2] as const).forEach((k) => { if (cur(k) !== saved(k)) { save(k, cur(k)); sent[k] = next[k] ?? String(cur(k) ?? ""); } });
    setDraft(sent);
  };
  const fresh = { 1: useJustChanged(m.score1), 2: useJustChanged(m.score2) };
  const side = (k: 1 | 2, id: string | null, win: boolean, lost: boolean, placeholder?: string) => {
    const team = labelFor(labels, id);
    const name = team?.short ?? null;
    const val = k === 1 ? m.score1 : m.score2;
    return (
      <div className={`side${win ? " win" : ""}${lost ? " lost" : ""}`}>
        <span className="name">{team
          ? team.lines.map((line, i) => <span className="line" key={i}>{line}</span>)
          : <span className="tbd">{placeholder ?? "To be decided"}</span>}</span>
        {isAdmin
          ? <input className={`score${fresh[k] && val != null ? " new" : ""}`} type="number" placeholder={ready ? "–" : ""} inputMode="numeric" min={0} max={99} id={`${m.id}-${k}`}
              aria-label={`Games for ${name ?? placeholder ?? "team"}`} value={draft[k] ?? val ?? ""} disabled={!ready}
              onFocus={(e) => { opened.current = true; e.currentTarget.select(); }}
              onInput={(e) => { if (e.currentTarget.value === (draft[k] ?? String(val ?? ""))) opened.current = false; }} // the same digit again: no change follows
              onChange={(e) => set(k, e.target.value)} />
          : <span className={`score ro${val == null ? " none" : fresh[k] ? " new" : ""}`}>{val ?? "–"}</span>}
      </div>
    );
  };
  return (
    <div className={`match${finished ? " done" : ""}${mine ? " mine" : ""}`}>
      <div className="mtop">
        <span className="mcourt">Court {court}</span>
        <span className={`chip ${chip}`}>{label}</span>
        <span className="status">
          {mine && <b className="you">You</b>}
          {unsent ? <b className="unsent">Not sent yet</b> : finished ? <><Icon name="check" size={18} /><span className="sr">Played</span></>
            : done ? isAdmin && <b className="unsent">Pick the winner</b> : !ready && waiting}
        </span>
      </div>
      {side(1, t1, w1, w2, ph?.[0])}
      {side(2, t2, w2, w1, ph?.[1])}
      {asking && (
        <div className="tb ask" role="alert">
          <span>{toVal(draft[asking]!)} games? That isn't saved yet.</span>
          <button onClick={() => keep(asking, toVal(draft[asking]!))}>Keep {toVal(draft[asking]!)}</button>
        </div>
      )}
      {err && isAdmin && <div className="err-text" role="alert">{err}</div>}
      {ko && done && m.score1 === m.score2 && ready && (
        <div className={isAdmin && !m.tiebreakWinner ? "tb ask" : "tb"}>
          {isAdmin ? <><span>Level on games. Who won the tiebreak?</span>
            <button className={m.tiebreakWinner === 1 ? "on" : ""} aria-pressed={m.tiebreakWinner === 1} onClick={() => tiebreak(1)}>{teamName(labels, t1)}</button>
            <button className={m.tiebreakWinner === 2 ? "on" : ""} aria-pressed={m.tiebreakWinner === 2} onClick={() => tiebreak(2)}>{teamName(labels, t2)}</button>
          </> : m.tiebreakWinner ? <>Won on tiebreak</> : <>Level on games, tiebreak pending</>}
        </div>
      )}
    </div>
  );
}
