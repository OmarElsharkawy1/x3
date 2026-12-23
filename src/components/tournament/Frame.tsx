import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { UpLink } from "../../nav";
import type { Match, Team, Tournament } from "../../lib/types";
import Header from "./Header";
import RatingsBar, { StaleBanner } from "./RatingsBar";
import { useMe } from "../../lib/me";
import { MyTeam, type Labels } from "./shared";

export type Tab = "matches" | "standings" | "teams" | "money";
const TABS: Tab[] = ["matches", "standings", "teams", "money"];
const TAB_NAMES: Record<Tab, string> = { matches: "Matches", standings: "Standings", teams: "Teams", money: "Money" };

/**
 * What every tournament page shares, whatever its format: the header, the tab bar (Money only
 * for those allowed), the toast, and the guests' "scores update live" note. `children` draws the tab.
 */
export default function Frame({ t, teams, matches, labels, isAdmin, canMoney, signedIn, subtitle, endTime, children }: {
  t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; isAdmin: boolean; canMoney: boolean; signedIn: boolean;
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
  const flash = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2500); };

  return (
    <MyTeam.Provider value={myTeam}>
      <Header t={t} teams={teams} matches={matches} labels={labels} isAdmin={isAdmin} flash={flash} subtitle={subtitle} endTime={endTime} />
      {isAdmin && <StaleBanner t={t} flash={flash} hidden={rating} />}
      <div className="tabs" role="tablist">
        {tabs.map((x) => (
          <button key={x} role="tab" aria-selected={shown === x} onClick={() => go(x)}>{TAB_NAMES[x]}</button>
        ))}
      </div>
      {children(shown, flash)}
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
