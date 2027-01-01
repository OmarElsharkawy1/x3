import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { teamCount } from "../lib/cup";
import { slotTime, yearToShow } from "../lib/schedule";
import type { Tournament } from "../lib/types";
import Icon from "./Icon";

const part = (date: string, o: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", o);

/** A night in a list: its date, name and start. `note` says where you stand with it. */
export default function NightRow({ t, note }: { t: Tournament; note?: ReactNode }) {
  const year = yearToShow(t.date);
  return (
    <Link to={`/t/${t.id}`} className="titem">
      <span className="date"><b>{part(t.date, { day: "numeric" })}</b><small>{part(t.date, { month: "short" })}</small></span>
      <div className="titem-main">
        <h3>{t.name}</h3>
        <div className="muted small">
          {part(t.date, { weekday: "short" })}{year && `, ${year} ·`} {slotTime(t.startTime, t.matchMinutes, 0)} · {teamCount(t)} teams
          {t.finalizedAt != null && <> · <span className="ranked">Ranked</span></>}
        </div>
        {note}
      </div>
      <Icon name="next" />
    </Link>
  );
}
