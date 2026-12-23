import { useState, type ReactNode } from "react";
import { hasResult } from "../../lib/standings";
import type { Match } from "../../lib/types";

/**
 * Which Matches-tab sections are collapsed. What someone opened or closed is remembered per tournament on this device;
 * the rest follow `finished`: the sections already played when the tab opened on a live night, folded so the round being
 * played is in view. Decided once, so a round doesn't fold under the thumb entering its last score.
 */
export function useCollapsed(tid: string, finished: string[] = []) {
  const key = `x3.collapsed.${tid}`;
  const [atOpen] = useState(() => new Set(finished));
  const [chosen, setChosen] = useState<Record<string, boolean>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
      return Array.isArray(saved) ? Object.fromEntries(saved.map((id) => [id, true])) : saved; // a list, before 23 Dec 2026
    } catch { return {}; }
  });
  const isClosed = (id: string) => chosen[id] ?? atOpen.has(id);
  const toggle = (id: string) => {
    const next = { ...chosen, [id]: !isClosed(id) };
    setChosen(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* private mode: just don't remember */ }
  };
  return [isClosed, toggle] as const;
}

/** The ids of the sections before the one on now that have every score. None when no round is on. */
export const finishedSections = (live: number | null, sections: { id: string; slot: number; ms: Match[] }[]) =>
  (live === null ? [] : sections.filter((s) => s.slot < live && s.ms.every(hasResult)).map((s) => s.id));

/** A time slot on the Matches tab; its header collapses and expands it. */
export function Slot({ id, time, label, rest, ms, live = false, closed, onToggle, children }: {
  id: string; time: string; label: string; rest?: ReactNode; ms: Match[]; live?: boolean; closed: boolean; onToggle: () => void; children: ReactNode;
}) {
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
        <svg className="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {!closed && <div className="matches" id={`slot-${id}`}>{children}</div>}
    </section>
  );
}
