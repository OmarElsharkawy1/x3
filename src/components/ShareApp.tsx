import { useEffect, useRef, useState } from "react";
import { shareLink } from "../lib/shareLink";
import Icon from "./Icon";

/** Sends the app's own address through the phone's share sheet; a computer copies it, and the button says so. */
export default function ShareApp({ className }: { className: string }) {
  const [said, setSaid] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = (msg: string) => {
    setSaid(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(null), 2500);
  };
  return <>
    <button type="button" className={className} onClick={() => void shareLink(location.origin, "X3 Padel", "X3 Padel: live scores, courts and rankings", say)}>
      <Icon name={said === "Link copied" ? "check" : "share"} />{said ?? "Share the app"}
    </button>
    <span role="status" className="sr">{said}</span>
  </>;
}
