import { useMemo, useState } from "react";
import { setMe, useMe } from "../../lib/me";
import { currentSlot, myNight, type MyMatch } from "../../lib/night";
import { slotTime } from "../../lib/schedule";
import type { Match, Player, Team, Tournament } from "../../lib/types";
import { teamName, type Labels } from "./shared";

const RESULT = { won: "Won", lost: "Lost", drew: "Drew" };

/**
 * "Your matches", at the top of the Matches tab: pick your name once (kept on this phone, for every night) to see when,
 * where and against whom you play. Folded to the next match; "Show all" opens the rest.
 */
export default function MyMatches({ t, teams, matches, labels, players }: {
  t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; players: Map<string, Player>;
}) {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const mine = useMemo(() => myNight(t, teams, matches, me), [t, teams, matches, me]);
  const tonight = useMemo(() => teams.filter((x) => x.slot <= t.teamsPerGroup).flatMap((x) => x.playerIds ?? [])
    .flatMap((id) => players.get(id) ?? []).sort((a, b) => a.name.localeCompare(b.name)), [teams, players, t.teamsPerGroup]);
  if (!tonight.length) return null;

  if (!mine) {
    return (
      <label className="card me-pick">
        <span>Playing? Find your matches</span>
        <select aria-label="Pick your name" value="" onChange={(e) => setMe(e.target.value || null)}>
          <option value="">Pick your name</option>
          {tonight.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
    );
  }

  const time = (slot: number) => slotTime(t.startTime, t.matchMinutes, slot);
  const stage = (r: MyMatch) => (r.stage === "group" ? `Round ${r.round + 1}` : r.stage === "final" ? "Final" : r.stage === "semi" ? "Semi-final" : "Quarter-final");
  const count = (x: MyMatch["result"]) => mine.rows.filter((r) => r.result === x).length;
  const tally = [["won", count("won")], ["drawn", count("drew")], ["lost", count("lost")]].filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(" · ");
  const partner = mine.partner ? players.get(mine.partner)?.name : null;
  const row = (r: MyMatch, next: boolean) => next ? (
    <li key={r.id} className="next">
      <span className="me-court"><small>Court</small> <b>{r.court}</b></span>
      <span className="me-who"><span className="small"><b>{time(r.slot)}</b> · {stage(r)}</span>v {teamName(labels, r.opponent)}</span>
    </li>
  ) : (
    <li key={r.id}>
      <span className="me-when"><b>{time(r.slot)}</b><span>Court {r.court}</span></span>
      <span className="me-who"><span className="small">{stage(r)}</span>v {teamName(labels, r.opponent)}</span>
      {r.score && <span className={`me-res ${r.result ?? ""}`}>{r.result ? `${RESULT[r.result]} ` : ""}{r.score[0]}–{r.score[1]}</span>}
    </li>
  );
  const rows = open ? mine.rows : mine.next ? [mine.next] : [];
  const items: { slot: number; el: React.ReactNode }[] = rows.map((r) => ({ slot: r.slot, el: row(r, r === mine.next) }));
  if (open && mine.restSlot !== null) {
    items.push({ slot: mine.restSlot, el: (
      <li key="rest"><span className="me-when"><b>{time(mine.restSlot)}</b></span>
        <span className="me-who"><span className="small">Round {mine.restSlot + 1}</span>Resting</span></li>
    ) });
  }
  items.sort((a, b) => a.slot - b.slot);

  return (
    <section className="card me-card" aria-label="Your matches">
      <div className="me-head">
        <div>
          <b>{players.get(me!)?.name}</b>{" "}
          <span className="muted small">{mine.team}{partner && ` with ${partner}`}{tally && ` · ${tally}`}</span>
        </div>
        <button type="button" className="btn ghost" onClick={() => { setMe(null); setOpen(false); }}>Not you?</button>
      </div>
      {items.length > 0 && <ul className="me-list">{items.map((x) => x.el)}</ul>}
      {!open && !mine.next && currentSlot(matches) !== null && <p className="muted small">{mine.out ? "No more matches for you tonight." : "No match waiting for you right now."}</p>}
      <button type="button" className="me-more" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Show less" : `Show all ${mine.rows.length} matches`}
      </button>
    </section>
  );
}
