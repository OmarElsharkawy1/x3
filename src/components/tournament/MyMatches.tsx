import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useNightChange } from "../../data/hooks";
import { setMe, useMe } from "../../lib/me";
import { currentSlot, myNight, whenNext, type MyMatch } from "../../lib/night";
import { clubStanding } from "../../lib/rating";
import { slotTime } from "../../lib/schedule";
import type { Match, Player, Team, Tournament } from "../../lib/types";
import { useNow } from "../../lib/useNow";
import { useSessionContext } from "../../session";
import Icon from "../Icon";
import type { Labels } from "./shared";
import TeamShort from "./TeamShort";

const RESULT = { won: "Won", lost: "Lost", drew: "Drew" };

/**
 * "Your matches", at the top of the Matches tab: pick your name once (kept on this phone, for every night) to see when,
 * where and against whom you play. The next match stays on top; "Show all" opens the whole night under it. After the
 * night is finalized it shows your rating, what the night did to it, and leads to your page in the ranking.
 */
export default function MyMatches({ t, teams, matches, labels, players }: {
  t: Tournament; teams: Team[]; matches: Match[]; labels: Labels; players: Map<string, Player>;
}) {
  const me = useMe();
  const { account } = useSessionContext();
  const clock = useNow();
  const change = useNightChange(t, me);
  const [open, setOpen] = useState(false);
  const mine = useMemo(() => myNight(t, teams, matches, me), [t, teams, matches, me]);
  const tonight = useMemo(() => teams.filter((x) => x.slot <= t.teamsPerGroup).flatMap((x) => x.playerIds ?? [])
    .flatMap((id) => players.get(id) ?? []).sort((a, b) => a.name.localeCompare(b.name)), [teams, players, t.teamsPerGroup]);
  if (!tonight.length) return null;

  if (!mine) {
    if (account?.status === "approved") return null; // we know who they are, and they aren't on a team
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
  const next = mine.next;
  const when = next && whenNext(t, matches, next.slot, clock);
  const standing = t.finalizedAt != null ? clubStanding(players.get(me!) ?? {}, t.clubId) : null;
  const moved = change === null ? null : Math.round(change);
  const row = (r: MyMatch) => (
    <li key={r.id} className={r === next ? "next" : undefined}>
      <span className="me-when"><b>{time(r.slot)}</b><span>Court {r.court}</span></span>
      <span className="me-who"><span className="small">{stage(r)}{r === next && <b> · {when!.now ? "On now" : "Next"}</b>}</span><span>v <TeamShort labels={labels} id={r.opponent} /></span></span>
      {r.score && <span className={`me-res ${r.result ?? ""}`}>{r.result ? `${RESULT[r.result]} ` : ""}{r.score[0]}–{r.score[1]}</span>}
    </li>
  );
  const items: { slot: number; el: React.ReactNode }[] = open ? mine.rows.map((r) => ({ slot: r.slot, el: row(r) })) : [];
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
      {next && when && (
        <div className="me-next">
          <span className="me-court"><small>Court</small> <b>{next.court}</b></span>
          <span className="me-who">
            <span className="me-state">{when.now ? <span className="now-pill">On now</span> : when.after ? `Next, after ${when.after}` : mine.rows.some((r) => r.score) ? "Next" : "Your first match"}</span>
            <span className="me-v">v <TeamShort labels={labels} id={next.opponent} /></span>
            <span className="small">{stage(next)}{!when.late && !when.now && <> · <b>{time(next.slot)}</b></>}</span>
          </span>
        </div>
      )}
      {items.length > 0 && <ul className="me-list">{items.map((x) => x.el)}</ul>}
      {!open && !mine.next && currentSlot(matches) !== null && <p className="muted small">{mine.out ? "No more matches for you tonight." : "No match waiting for you right now."}</p>}
      {standing && (
        <Link className="me-rating" to={`/rankings/c/${t.clubId}/p/${me}`}>
          <span>Your rating <b>{Math.round(standing.rating)}</b>{moved !== null && <>
            {" "}<span className={`delta${moved > 0 ? " up" : moved < 0 ? " down" : ""}`}>{moved > 0 ? `▲ ${moved}` : moved < 0 ? `▼ ${-moved}` : "="} from this night</span></>}</span>
          <Icon name="next" size={18} />
        </Link>
      )}
      <button type="button" className="me-more" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Show less" : `Show all ${mine.rows.length} matches`}
      </button>
    </section>
  );
}
