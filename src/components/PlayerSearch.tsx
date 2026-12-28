import { useRef } from "react";
import { nameKey } from "../lib/names";
import Icon from "./Icon";

/** The search box above a list of players. `found` is how many it left (see searchPlayers); `none` is what to say when that's nobody. */
export default function PlayerSearch({ value, onChange, found, none }: { value: string; onChange: (typed: string) => void; found: number; none: string }) {
  const input = useRef<HTMLInputElement>(null);
  const typed = value.trim() !== "";
  return (
    <div className="search">
      <div className="searchbox">
        <Icon name="search" />
        <input ref={input} id="searchPlayers" type="text" inputMode="search" enterKeyHint="search" aria-label="Search players" placeholder="Search players" value={value}
          autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); /* puts the keyboard away */ }} />
        {value && <button type="button" className="x" aria-label="Clear the search" onClick={() => { onChange(""); input.current?.focus(); }}><Icon name="close" size={18} /></button>}
      </div>
      <p role="status" className={typed && !found ? "muted small" : "sr"}>
        {!typed ? "" : found ? `${found} found` : nameKey(value) ? none : "Names are in English letters."}
      </p>
    </div>
  );
}
