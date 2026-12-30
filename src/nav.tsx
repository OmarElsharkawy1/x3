import { useCallback, useEffect, useRef, type MouseEvent } from "react";
import { Link, useLocation, useNavigate, type LinkProps } from "react-router-dom";
import Icon from "./components/Icon";
import { backPlan, recordTrail, upPlan, type Plan } from "./lib/trail";

/**
 * Back navigation (src/lib/trail.ts decides; this runs it). The trail, the pathname at each history index, is kept per
 * tab in sessionStorage so it survives a reload, like the history itself.
 */
const KEY = "x3.trail";
let memory: string[] = []; // when sessionStorage isn't available
let pending: string | null = null; // after going back to the first entry, swap it for this
let moving = false; // a go is under way: a second tap before it lands would go back twice and could leave the app
let movingTimer: ReturnType<typeof setTimeout> | undefined;

function readTrail(): string[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    if (Array.isArray(v)) return v.map(String);
  } catch { /* use the copy in memory */ }
  return memory;
}
function saveTrail(t: string[]) {
  memory = t;
  try { sessionStorage.setItem(KEY, JSON.stringify(t)); } catch { /* memory only */ }
}
/** React Router's number for this history entry: 0 for the first app entry, +1 on each push, the same on a replace. */
function index(): number {
  const i = (history.state as { idx?: unknown } | null)?.idx;
  return typeof i === "number" ? i : 0;
}

/** Mounted once, in App: records where each history entry is. */
export function useTrail(): void {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    moving = false;
    clearTimeout(movingTimer);
    const i = index();
    saveTrail(recordTrail(readTrail(), i, location.pathname));
    if (pending !== null) {
      const to = pending;
      pending = null;
      if (i === 0 && location.pathname !== to) navigate(to, { replace: true });
    }
  }, [location.key, location.pathname, navigate]);
}

export function useNav(): { back: () => void; up: (target: string) => void } {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const run = useCallback((plan: Plan | null) => {
    if (!plan || moving) return;
    if ("replace" in plan) { navigate(plan.replace, { replace: true }); return; }
    moving = true;
    movingTimer = setTimeout(() => { moving = false; }, 1000); // in case the browser never moves
    pending = plan.then ?? null;
    navigate(plan.go);
  }, [navigate]);
  return {
    back: () => run(backPlan(index(), pathname)),
    up: (target: string) => run(upPlan(readTrail(), index(), target)),
  };
}

const plainClick = (e: MouseEvent) => !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/**
 * A link between neighbours (Players ↔ Admins): from one of `among` it swaps the screen instead of adding one. It asks
 * the address bar at the tap, because while a screen's code loads the app still thinks it's on the one before.
 */
export function SideLink({ to, among, ...rest }: Omit<LinkProps, "to" | "onClick"> & { to: string; among: string[] }) {
  const navigate = useNavigate();
  return (
    <Link to={to} {...rest} onClick={(e) => {
      if (!plainClick(e)) return;
      e.preventDefault();
      navigate(to, { replace: among.includes(window.location.pathname) });
    }} />
  );
}

/** A link up the path ("← X3 rankings", the logo, "Go home"): returns to that screen instead of adding it again. */
export function UpLink({ to, onClick, ...rest }: Omit<LinkProps, "to"> & { to: string }) {
  const { up } = useNav();
  return (
    <Link to={to} {...rest} onClick={(e) => {
      onClick?.(e);
      if (!plainClick(e)) return;
      e.preventDefault();
      up(to);
    }} />
  );
}

/** To the sign-in screen, and back to this one once signed in. */
export function SignInLink({ className }: { className?: string }) {
  const { pathname } = useLocation();
  return <Link className={className} to={`/signin?from=${encodeURIComponent(pathname)}`}>Sign in</Link>;
}

/** A redirect up the path: returns to that screen, like an UpLink, instead of swapping in place. */
export function GoUp({ to }: { to: string }) {
  const { up } = useNav();
  const done = useRef(false);
  useEffect(() => { if (!done.current) { done.current = true; up(to); } }, [up, to]);
  return null;
}

/** Signed out, or no access. */
export const GoHome = () => <GoUp to="/" />;

/** The ‹ in the top bar, on every screen but Home. */
export function BackButton() {
  const { pathname } = useLocation();
  const { back } = useNav();
  if (pathname === "/") return null;
  return (
    <button type="button" className="iconbtn back" aria-label="Back" onClick={back}>
      <Icon name="back" size={24} />
    </button>
  );
}
