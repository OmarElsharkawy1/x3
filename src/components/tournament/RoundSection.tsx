import { useEffect, useRef, useState, type ReactNode } from "react";
import { isFinished } from "../../lib/night";
import { hasResult } from "../../lib/standings";
import type { Match } from "../../lib/types";

export interface Section { id: string; slot: number; time: string; label: string; ms: Match[]; rest?: ReactNode; body: ReactNode }

/** Until someone touches the page, for this long after it opens or the phone wakes, finished rounds fold as scores arrive. */
const SETTLING = 30_000;
/** Away for less than this, the page stays exactly as it was left. */
const AWAY = 2 * 60_000;

/**
 * The finished rounds to fold away, so the round being played is in view. A phone that opened the link before starts
 * from its old copy of the scores, so this keeps up until the first touch; after that nothing folds under a thumb
 * until the phone has been away for a while.
 */
function useFolded(finished: string[]): Set<string> {
  const [folded, setFolded] = useState(() => new Set(finished));
  const until = useRef(Date.now() + SETTLING);
  const key = finished.join();
  const latest = useRef(finished);
  latest.current = finished;
  const fold = useRef(() => {
    const typing = document.activeElement?.matches("input, select, textarea");
    if (typing || Date.now() > until.current) return;
    setFolded((old) => {
      if (old.size === latest.current.length && latest.current.every((id) => old.has(id))) return old;
      // Further down the page, what folds above would leave them somewhere else: show the round on now.
      if (window.scrollY > 0) requestAnimationFrame(() => document.querySelector(".slot.live")?.scrollIntoView());
      return new Set(latest.current);
    });
  });
  useEffect(() => fold.current(), [key]);
  useEffect(() => {
    let left = 0;
    const touched = () => { until.current = 0; };
    const seen = () => {
      if (document.visibilityState === "hidden") { left = Date.now(); return; }
      if (!left || Date.now() - left < AWAY) return;
      until.current = Date.now() + SETTLING;
      fold.current();
    };
    window.addEventListener("pointerdown", touched);
    window.addEventListener("keydown", touched);
    document.addEventListener("visibilitychange", seen);
    return () => {
      window.removeEventListener("pointerdown", touched);
      window.removeEventListener("keydown", touched);
      document.removeEventListener("visibilitychange", seen);
    };
  }, []);
  return folded;
}

/**
 * The Matches tab's rounds, whatever the format. Each header opens and closes its round, remembered per tournament on
 * this device; while a round is on (`live`), the finished ones before it fold, and two or more become one row.
 */
export function Rounds({ tid, live, sections }: { tid: string; live: number | null; sections: Section[] }) {
  const key = `x3.collapsed.${tid}`;
  const folded = useFolded(live === null ? [] : sections.filter((s) => s.slot < live && s.ms.every(isFinished)).map((s) => s.id));
  const [chosen, setChosen] = useState<Record<string, boolean>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
      return Array.isArray(saved) ? Object.fromEntries(saved.map((id) => [id, true])) : saved; // a list, before 23 Dec 2026
    } catch { return {}; }
  });
  const [all, setAll] = useState(false);
  const isClosed = (id: string) => chosen[id] ?? folded.has(id);
  const toggle = (id: string) => {
    const next = { ...chosen, [id]: !isClosed(id) };
    setChosen(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* private mode: just don't remember */ }
  };
  const together = folded.size > 1;
  return (
    <>
      {together && (
        <button type="button" className="slot-done" aria-expanded={all} onClick={() => setAll(!all)}>
          <span>{folded.size} rounds finished</span><Chevron />
        </button>
      )}
      {sections.filter((s) => all || !together || !folded.has(s.id)).map((s) => (
        <Slot key={s.id} {...s} live={live === s.slot} closed={isClosed(s.id)} onToggle={() => toggle(s.id)} />
      ))}
    </>
  );
}

const Chevron = () => (
  <svg className="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
);

/** A time slot on the Matches tab; its header collapses and expands it. */
function Slot({ id, time, label, rest, ms, live, closed, onToggle, body }: Section & { live: boolean; closed: boolean; onToggle: () => void }) {
  return (
    <section className={live ? "slot live" : "slot"}>
      <button type="button" className="slot-head" aria-expanded={!closed} aria-controls={closed ? undefined : `slot-${id}`} onClick={onToggle}>
        <span className="slot-text">
          <span className="time">{time}</span>
          <span className="label">{label}</span>
          {live && <span className="now-pill">On now</span>}
          {closed && <span className="progress">{ms.filter(hasResult).length} of {ms.length} played</span>}
          {!closed && rest}
        </span>
        <Chevron />
      </button>
      {!closed && <div className="matches" id={`slot-${id}`}>{body}</div>}
    </section>
  );
}
