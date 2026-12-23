import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { UpLink } from "../../nav";
import { hasTeams } from "../../lib/nightPlayers";
import type { Entry, Match, Team, Tournament } from "../../lib/types";
import Header, { DetailsForm } from "./Header";
import Icon from "../Icon";
import JoinCard from "./JoinCard";
import NoTeams from "./NoTeams";
import RatingsBar, { StaleBanner } from "./RatingsBar";
import { useTitle } from "../../lib/useTitle";
import { useMe } from "../../lib/me";
import { isUnsaved, useTeamDraft } from "../../lib/teamDraft";
import { MyTeam, Unsent, type Labels } from "./shared";

export type Tab = "matches" | "standings" | "teams" | "money";
/** Between the tab bar and what's under it (.page's gap). */
const GAP = 24;
const TABS: Tab[] = ["matches", "standings", "teams", "money"];
const TAB_NAMES: Record<Tab, string> = { matches: "Matches", standings: "Standings", teams: "Teams", money: "Money" };

/**
 * What every tournament page shares, whatever its format: the header, the tab bar (Money only
 * for those allowed), the toast, and the guests' "scores update live" note. `children` draws the tab.
 * Before the teams are made, Matches and Standings say so instead (admins still get the score boxes).
 */
export default function Frame({ t, teams, matches, entries, unsent, labels, isAdmin, canMoney, signedIn, endTime, children }: {
  t: Tournament; teams: Team[]; matches: Match[]; entries: Entry[]; unsent: Set<string>; labels: Labels; isAdmin: boolean; canMoney: boolean; signedIn: boolean;
  endTime: string; children: (tab: Tab, flash: (msg: string) => void) => ReactNode;
}) {
  const [tab, setTab] = useState<Tab>(() => (TABS.includes(location.hash.slice(1) as Tab) ? location.hash.slice(1) as Tab : "matches"));
  const [toast, setToast] = useState<string | null>(null);
  const [editing, setEditing] = useState(false); // the Edit details form is open
  const [rating, setRating] = useState(false); // a finalize or undo is running on this device
  const me = useMe();
  const myTeam = (me && teams.find((x) => x.slot <= t.teamsPerGroup && x.playerIds?.includes(me))?.id) || null;
  const bar = useRef<HTMLDivElement>(null);
  const startAt = useRef<number | null>(null);
  const go = (x: Tab) => {
    // Scrolled into this tab, the next one opens at its own start, just under the tab bar: not that far down it.
    const next = bar.current?.nextElementSibling;
    const past = next ? bar.current!.getBoundingClientRect().bottom + GAP - next.getBoundingClientRect().top : 0;
    startAt.current = past > 0 ? window.scrollY - past : null;
    setTab(x);
    history.replaceState(history.state, "", `#${x}`);
  };
  useLayoutEffect(() => {
    if (startAt.current !== null) window.scrollTo(0, startAt.current);
    startAt.current = null;
  }, [tab]);
  const unsavedTeams = isUnsaved(useTeamDraft(t.id), t.teamsPerGroup) && isAdmin;
  const tabs = canMoney ? TABS : TABS.filter((x) => x !== "money");
  const shown: Tab = tabs.includes(tab) ? tab : "matches";
  /** To the teams being edited, not the list of players above them. That list fills in a moment later and pushes them down: hold on until then, or a touch. */
  const toTeams = () => {
    go("teams");
    requestAnimationFrame(() => {
      const card = document.querySelector(".teams-card");
      if (!card?.parentElement) return;
      const hold = new ResizeObserver(() => card.scrollIntoView({ block: "start" }));
      hold.observe(card.parentElement);
      const letGo = () => hold.disconnect();
      setTimeout(letGo, 1500);
      window.addEventListener("pointerdown", letGo, { once: true });
      window.addEventListener("wheel", letGo, { once: true, passive: true });
    });
  };
  const early = (shown === "matches" || shown === "standings") && !hasTeams(teams, t.teamsPerGroup) && !matches.some((m) => m.score1 != null || m.score2 != null);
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
      <Header t={t} teams={teams} matches={matches} labels={labels} isAdmin={isAdmin} flash={flash} endTime={endTime} editing={editing} onEdit={setEditing} />
      <div className="tabs" ref={bar} role="tablist" aria-label="Tournament" onKeyDown={arrows}>
        {tabs.map((x) => (
          <button key={x} id={`tab-${x}`} role="tab" aria-selected={shown === x} aria-controls="tabpanel" tabIndex={shown === x ? 0 : -1}
            onClick={() => go(x)}>{TAB_NAMES[x]}</button>
        ))}
      </div>
      {isAdmin && <StaleBanner t={t} flash={flash} hidden={rating} />}
      {editing && isAdmin && <DetailsForm t={t} onCancel={() => setEditing(false)} onDone={() => { setEditing(false); flash("Details saved"); }} />}
      <div className="tabpanel" id="tabpanel" role="tabpanel" aria-labelledby={`tab-${shown}`}><Unsent.Provider value={unsent}>
        {!isAdmin && shown !== "money" && <JoinCard t={t} teams={teams} matches={matches} entries={entries} flash={flash} />}
        {early && <NoTeams t={t} entries={entries} isAdmin={isAdmin} onTeams={() => go("teams")} />}
        {(!early || (isAdmin && shown === "matches")) && children(shown, flash)}
      </Unsent.Provider></div>
      {isAdmin && shown === "matches" && <RatingsBar t={t} teams={teams} matches={matches} flash={flash} onBusy={setRating} />}
      <Link className="card golink" to={`/rankings/c/${t.clubId}`}><Icon name="ranking" /><span>Player rankings</span><Icon name="next" /></Link>
      {!isAdmin && (
        <p className="muted small">
          Scores update live. {signedIn ? "Only this club's admins can edit." : <>Organizer? <UpLink to="/">Sign in</UpLink> to edit.</>}
        </p>
      )}
      {unsavedTeams && shown !== "teams" && (
        <div className="savebar" role="status"><span>The teams aren't saved yet.</span><button className="btn primary" onClick={toTeams}>Go to teams</button></div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </MyTeam.Provider>
  );
}
