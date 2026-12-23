import { useState, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { UpLink } from "../../nav";
import type { Match, Team, Tournament } from "../../lib/types";
import Header from "./Header";
import RatingsBar, { StaleBanner } from "./RatingsBar";
import { useTitle } from "../../lib/useTitle";
import { useMe } from "../../lib/me";
import { MyTeam, Unsent, type Labels } from "./shared";

export type Tab = "matches" | "standings" | "teams" | "money";
const TABS: Tab[] = ["matches", "standings", "teams", "money"];
const TAB_NAMES: Record<Tab, string> = { matches: "Matches", standings: "Standings", teams: "Teams", money: "Money" };

/**
 * What every tournament page shares, whatever its format: the header, the tab bar (Money only
 * for those allowed), the toast, and the guests' "scores update live" note. `children` draws the tab.
 */
export default function Frame({ t, teams, matches, unsent, labels, isAdmin, canMoney, signedIn, subtitle, endTime, children }: {
  t: Tournament; teams: Team[]; matches: Match[]; unsent: Set<string>; labels: Labels; isAdmin: boolean; canMoney: boolean; signedIn: boolean;
  subtitle: string; endTime: string; children: (tab: Tab, flash: (msg: string) => void) => ReactNode;
}) {
  const [tab, setTab] = useState<Tab>(() => (TABS.includes(location.hash.slice(1) as Tab) ? location.hash.slice(1) as Tab : "matches"));
  const [toast, setToast] = useState<string | null>(null);
  const [rating, setRating] = useState(false); // a finalize or undo is running on this device
  const me = useMe();
  const myTeam = (me && teams.find((x) => x.slot <= t.teamsPerGroup && x.playerIds?.includes(me))?.id) || null;
  const go = (x: Tab) => { setTab(x); history.replaceState(history.state, "", `#${x}`); };
  const tabs = canMoney ? TABS : TABS.filter((x) => x !== "money");
  const shown: Tab = tabs.includes(tab) ? tab : "matches";
  // Left and right move between the tabs, as people using a keyboard or screen reader expect.
  const arrows = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const to = tabs[(tabs.indexOf(shown) + step + tabs.length) % tabs.length];
    go(to);
    document.getElementById(`tab-${to}`)?.focus();
  };
  useTitle(t.name);
  const flash = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2500); };

  return (
    <MyTeam.Provider value={myTeam}>
      <Header t={t} teams={teams} matches={matches} labels={labels} isAdmin={isAdmin} flash={flash} subtitle={subtitle} endTime={endTime} />
      {isAdmin && <StaleBanner t={t} flash={flash} hidden={rating} />}
      <div className="tabs" role="tablist" aria-label="Tournament" onKeyDown={arrows}>
        {tabs.map((x) => (
          <button key={x} id={`tab-${x}`} role="tab" aria-selected={shown === x} aria-controls="tabpanel" tabIndex={shown === x ? 0 : -1}
            onClick={() => go(x)}>{TAB_NAMES[x]}</button>
        ))}
      </div>
      <div className="tabpanel" id="tabpanel" role="tabpanel" aria-labelledby={`tab-${shown}`}><Unsent.Provider value={unsent}>{children(shown, flash)}</Unsent.Provider></div>
      {isAdmin && shown === "matches" && <RatingsBar t={t} teams={teams} matches={matches} flash={flash} onBusy={setRating} />}
      <div><Link className="btn" to={`/rankings/c/${t.clubId}`}>Player rankings</Link></div>
      {!isAdmin && (
        <p className="muted small">
          Scores update live. {signedIn ? "Only this club's admins can edit." : <>Organizer? <UpLink to="/">Sign in</UpLink> to edit.</>}
        </p>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </MyTeam.Provider>
  );
}
