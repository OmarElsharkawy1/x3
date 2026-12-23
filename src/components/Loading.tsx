/**
 * The shape of what's coming, while it loads. It appears after a moment, so a screen the phone already has never
 * flashes it. `rows` is about how long the list usually is; `head` adds the page's header, `bare` goes inside a card.
 */
export default function Loading({ what, rows = 4, head = false, bare = false }: { what: string; rows?: number; head?: boolean; bare?: boolean }) {
  return (
    <div className={head ? "loading with-head" : "loading"} role="status">
      <span className="sr">Loading {what}…</span>
      {head && <div className="hero" aria-hidden="true"><span className="sk sk-line" style={{ width: "32%" }} /><span className="sk sk-title" /></div>}
      <div className={bare ? "sk-list" : "card sk-list"} aria-hidden="true">
        {Array.from({ length: rows }, (_, i) => (
          <div className="sk-row" key={i}><span className="sk sk-dot" /><span className="sk sk-line" style={{ width: `${62 - (i * 13) % 30}%` }} /></div>
        ))}
      </div>
    </div>
  );
}
