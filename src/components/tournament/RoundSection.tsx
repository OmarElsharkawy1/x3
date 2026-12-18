import { useEffect, useState, type ReactNode } from "react";
import { hasResult } from "../../lib/standings";
import type { Match } from "../../lib/types";

/** Which Matches-tab sections are collapsed, remembered per tournament on this device. */
export function useCollapsed(tid: string) {
  const key = `x3.collapsed.${tid}`;
  const [closed, setClosed] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(key) ?? "[]")); } catch { return new Set(); }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify([...closed])); } catch { /* private mode: just don't remember */ }
  }, [key, closed]);
  const toggle = (id: string) => setClosed((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  return [closed, toggle] as const;
}

/** A time slot on the Matches tab; its header collapses and expands it. */
export function Slot({ id, time, label, rest, ms, closed, onToggle, children }: {
  id: string; time: string; label: string; rest?: ReactNode; ms: Match[]; closed: boolean; onToggle: () => void; children: ReactNode;
}) {
  return (
    <section className="slot">
      <button type="button" className="slot-head" aria-expanded={!closed} aria-controls={`slot-${id}`} onClick={onToggle}>
        <span className="slot-text">
          <span className="time">{time}</span>
          <span className="label">{label}</span>
          {closed && <span className="progress">{ms.filter(hasResult).length} of {ms.length} played</span>}
          {rest}
        </span>
        <svg className="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {!closed && <div className="matches" id={`slot-${id}`}>{children}</div>}
    </section>
  );
}
