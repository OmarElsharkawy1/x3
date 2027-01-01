import { useCallback, useEffect, useRef, useState } from "react";

/** A few words a button says for a moment after it did something ("Link copied"), then null again. */
export function useSaid(): [string | null, (msg: string) => void] {
  const [said, setSaid] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = useCallback((msg: string) => {
    setSaid(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(null), 2500);
  }, []);
  return [said, say];
}
