import { addEntry, declineApplication, removeEntry, setRegistration } from "../../data/api";
import { useApplications, useWaitingAccounts } from "../../data/hooks";
import { seatOf } from "../../lib/nightPlayers";
import { nightDate } from "../../lib/schedule";
import { shareLink } from "../../lib/shareLink";
import { GENDER_NAMES, isOpen, nightToday, placesLeft, requests, SIDE_NAMES } from "../../lib/signup";
import type { Application, Entry, Gender, Match, Player, Team, Tournament } from "../../lib/types";
import { useNow } from "../../lib/useNow";
import { useSessionContext } from "../../session";
import AccountRequest from "../AccountRequest";
import Icon from "../Icon";

const places = (n: number) => `${n} ${n === 1 ? "place" : "places"} left`;

/**
 * For the night's organizers, above the list: whether players can ask to join, and everyone who did, the longest waiting
 * first. Nobody gets on the list without an organizer (Omar: "Confirm them each night for now").
 */
export default function Registration({ t, teams, matches, entries, all, genders, uid, flash }: {
  t: Tournament; teams: Team[]; matches: Match[]; entries: Entry[]; all: Player[] | null; genders: Map<string, Gender>; uid: string; flash: (m: string) => void;
}) {
  const now = useNow();
  const { confirmed } = useSessionContext();
  const applications = useApplications(t.id, confirmed);
  const accounts = useWaitingAccounts(confirmed)?.filter((a) => a.tid === t.id) ?? [];
  const over = t.finalizedAt != null || t.date < nightToday(now) || matches.some((m) => m.score1 != null || m.score2 != null);
  const { asked, declined, left } = requests(applications ?? [], entries);
  if (!all || (over && !asked.length && !accounts.length)) return null;

  const open = isOpen(t, matches, now);
  const free = placesLeft(t, entries);
  const player = (id: string) => all.find((p) => p.id === id);
  const name = (id: string) => player(id)?.name ?? "Unknown player";
  const about = (id: string) => [player(id)?.side && SIDE_NAMES[player(id)!.side!], genders.get(id) && GENDER_NAMES[genders.get(id)!]].filter(Boolean).join(" · ");
  const fail = (what: string) => (e: unknown) => { console.error(e); flash(`Couldn't ${what}. Try again.`); };
  const confirm = (id: string) => { addEntry(t, id, uid).catch(fail(`confirm ${name(id)}`)); };
  const row = (a: Application, decline: boolean) => (
    <li key={a.id} className="ask-row">
      <span className="np-who"><span className="np-name">{name(a.id)}</span>{about(a.id) && <span className="np-seat small">{about(a.id)}</span>}</span>
      <button type="button" className={free > 0 ? "btn primary" : "btn"} aria-label={`Confirm ${name(a.id)}`} onClick={() => confirm(a.id)}>Confirm</button>
      {decline && <button type="button" className="x" aria-label={`Decline ${name(a.id)}`} onClick={() => declineApplication(t, a.id, uid).catch(fail(`decline ${name(a.id)}`))}><Icon name="close" size={18} /></button>}
    </li>
  );
  // Two phones can cross: they left while someone put them on a team.
  const stranded = left.flatMap((a) => { const seat = seatOf(teams, t.teamsPerGroup, a.id); return seat ? [{ id: a.id, seat }] : []; });
  const gone = left.filter((a) => !stranded.some((x) => x.id === a.id));
  const waiting = asked.length + accounts.length;

  return (
    <section className="card registration" aria-label="Registration">
      <div className="between">
        <h2>Registration</h2>
        <span className={open ? "pill good" : "pill"}>{open ? "Open" : "Closed"}</span>
      </div>
      <p className="muted small">
        {open ? <>{free ? `${places(free)}. ` : "The list is full. "}Players with the link can ask to join, and you confirm each one.</>
          : over ? "The night has started, so nobody new can ask." : "Open it and players with the link can ask to join. You confirm each one."}
      </p>
      <div className="row">
        {!open && !over && <button type="button" className="btn primary" onClick={() => setRegistration(t, true).catch(fail("open registration"))}>Open registration</button>}
        {open && <button type="button" className="btn" onClick={() => void shareLink(`${location.origin}/t/${t.id}`, t.name, `${t.name}, ${nightDate(t.date)}. Ask for your place here:`, flash)}><Icon name="share" />Share link</button>}
        {open && <button type="button" className="btn" onClick={() => setRegistration(t, false).catch(fail("close registration"))}>Close registration</button>}
      </div>
      {accounts.map((a) => <AccountRequest key={a.id} a={a} players={all} here={t} full={!free} say={flash} />)}
      {asked.length > 0 && <>
        <h3>{free ? `${asked.length} asked to join` : `Waiting list · ${asked.length}`}</h3>
        <ul className="ask-list">{asked.map((a) => row(a, true))}</ul>
      </>}
      {open && !waiting && applications && <p className="muted small">Nobody is waiting for an answer.</p>}
      {stranded.map(({ id, seat }) => (
        <div className="confirm" key={id}><span>{name(id)} gave up their place, and is still on {seat}.</span>
          <button type="button" className="btn danger" onClick={() => removeEntry(t, id, teams).catch(fail(`take ${name(id)} off the team`))}>Take them off {seat}</button>
          <button type="button" className="btn" onClick={() => confirm(id)}>Put them back on the list</button>
        </div>
      ))}
      {gone.length > 0 && <p className="muted small">Gave up their place: {gone.map((a) => name(a.id)).join(", ")}</p>}
      {declined.length > 0 && (
        <details className="how"><summary>{declined.length} declined <Icon name="down" size={18} /></summary>
          <ul className="ask-list">{declined.map((a) => row(a, false))}</ul>
        </details>
      )}
    </section>
  );
}
