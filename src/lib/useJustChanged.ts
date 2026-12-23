import { useEffect, useRef, useState } from "react";

/** True for a moment after `value` changes while you're looking, so a score that just came in is seen. Never when it first shows. */
export function useJustChanged(value: unknown, ms = 1600): boolean {
  const before = useRef(value);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Object.is(before.current, value)) return;
    before.current = value;
    setOn(true);
    const id = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return on;
}
