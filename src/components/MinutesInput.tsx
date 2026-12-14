import { useEffect, useState } from "react";
import { MAX_MINUTES, MIN_MINUTES, minutesFromText, settleMinutes } from "../lib/minutes";

/**
 * The match-length box. It keeps what you type (so "3" can become "35") and only passes on a
 * valid length; leaving the box settles anything else (below 5 → 5, above 90 → 90, empty → unchanged).
 */
export default function MinutesInput({ id, value, onChange }: { id: string; value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  // Follow changes made elsewhere (picking 12 teams sets 35).
  useEffect(() => { setText((cur) => (minutesFromText(cur) === value ? cur : String(value))); }, [value]);
  return (
    <input id={id} type="number" inputMode="numeric" min={MIN_MINUTES} max={MAX_MINUTES} value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = minutesFromText(e.target.value);
        if (n !== null && n !== value) onChange(n);
      }}
      onBlur={() => {
        const n = settleMinutes(text, value);
        setText(String(n));
        if (n !== value) onChange(n);
      }} />
  );
}
