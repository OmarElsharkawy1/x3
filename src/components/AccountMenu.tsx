import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import type { User } from "firebase/auth";
import { signOut, type Membership } from "../data/api";
import { readChoice, saveChoice, type ThemeChoice } from "../lib/theme";
import { formatBuildTime } from "../lib/buildInfo";

/** What a check for a new version of the app found. "unavailable": no service worker (dev server, old browser). */
export type UpdateCheck = "found" | "none" | "unavailable";

const CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const CHECK_NOTE: Partial<Record<string, string>> = {
  none: "Up to date",
  found: "Getting the new version…",
  unavailable: "Updates aren't available here",
  error: "Couldn't check. Check your connection and try again.",
};

/** The avatar in the top bar and the account menu it opens. */
export default function AccountMenu({ user, membership, needRefresh, onUpdate, checkForUpdate }: {
  user: User;
  membership: Membership | null;
  needRefresh: boolean;
  onUpdate: () => void;
  checkForUpdate: () => Promise<UpdateCheck>;
}) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<ThemeChoice>(readChoice);
  const [check, setCheck] = useState<"idle" | "checking" | UpdateCheck | "error">("idle");
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const { key: locationKey } = useLocation();

  useEffect(() => setOpen(false), [locationKey]);

  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = () => {
    if (!open) setCheck("idle");
    setOpen(!open);
  };

  const pick = (c: ThemeChoice) => {
    saveChoice(c);
    setChoice(c);
  };

  const runCheck = async () => {
    setCheck("checking");
    try {
      setCheck(await checkForUpdate());
    } catch {
      setCheck("error");
    }
  };

  const photo = user.photoURL
    ? <img className="avatar" src={user.photoURL} alt="" referrerPolicy="no-referrer" />
    : <span className="avatar" />;

  return (
    <div className="acct" ref={wrap}>
      <button ref={button} className="iconbtn" onClick={toggle} aria-label="Account menu" aria-haspopup="dialog"
        aria-expanded={open} title={`Signed in as ${user.email ?? ""}`}>
        {photo}
      </button>
      {open && (
        <div ref={panel} className="acct-panel" role="dialog" aria-label="Account" tabIndex={-1}>
          <div className="acct-sec acct-who">
            {photo}
            <div>
              {user.displayName && <div className="name">{user.displayName}</div>}
              {membership && <div className="sub">{membership.clubName} · {membership.role === "owner" ? "Owner" : "Admin"}</div>}
              <div className="sub">{user.email}</div>
            </div>
          </div>
          <div className="acct-sec">
            <div className="acct-label" id="acct-appearance">Appearance</div>
            <div className="seg" role="group" aria-labelledby="acct-appearance">
              {CHOICES.map((c) => (
                <button key={c.value} type="button" aria-pressed={choice === c.value} onClick={() => pick(c.value)}>{c.label}</button>
              ))}
            </div>
          </div>
          <div className="acct-sec">
            <div className="muted">Version {formatBuildTime(__BUILD_TIME__)}</div>
            {needRefresh
              ? <button type="button" className="btn primary" onClick={onUpdate}>Update now</button>
              : check !== "found" && (
                <button type="button" className="btn" onClick={runCheck} disabled={check === "checking"}>
                  {check === "checking" ? "Checking…" : "Check for updates"}
                </button>
              )}
            {!needRefresh && CHECK_NOTE[check] && <div className="muted" role="status">{CHECK_NOTE[check]}</div>}
          </div>
          <button type="button" className="acct-signout" onClick={() => { setOpen(false); signOut(); }}>Sign out</button>
        </div>
      )}
    </div>
  );
}
