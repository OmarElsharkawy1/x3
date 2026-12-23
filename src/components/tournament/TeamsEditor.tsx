import { useMemo, useRef, useState, type SetStateAction } from "react";
import { addEntry, addPlayer, clearScores, ENTRY_BATCH, resetTeams, saveTeamPlayers, setFormat } from "../../data/api";
import { recentPartners, RECENT_NIGHTS, useAllPlayers, useClubNames, useOnline } from "../../data/hooks";
import { makeTeams } from "../../lib/makeTeams";
import { neededPlayers } from "../../lib/nightPlayers";
import { clubStanding, START_RATING } from "../../lib/rating";
import { getDraft, isUnsaved, putDraft, seatsKey, useTeamDraft } from "../../lib/teamDraft";
import { fromTeams, toPlayerIds, type SeatPlayers } from "../../lib/teamPlayers";
import { isTypedNight } from "../../lib/nightPlayers";
import type { Entry, GroupId, Match, Team, TeamsPerGroup, Tournament } from "../../lib/types";
import Icon from "../Icon";
import TeamPlayersFields from "../TeamPlayersFields";

/**
 * The Teams tab's admin card: edit teams (two players per seat), reset teams, and on
 * 8/10-team nights the size switch. `groups` and `n` say which seats this format has.
 * The boxes offer the night's list first; anyone else picked goes on the list (not paid).
 * An old typed-name night has no list, so its boxes search the whole shared list.
 * What's being edited is a draft (teamDraft.ts): it's still here after another tab or a reload, and Save stays in view.
 */
export default function TeamsEditor({ t, teams, matches, entries, groups, n, uid, flash, allowFormatSwitch }: {
  t: Tournament; teams: Team[]; matches: Match[]; entries: Entry[]; groups: GroupId[]; n: TeamsPerGroup; uid: string;
  flash: (m: string) => void; allowFormatSwitch: boolean;
}) {
  const draft = useTeamDraft(t.id);
  const editing = draft !== null;
  const { seats, hints, made } = draft ?? { seats: {}, hints: {}, made: null };
  const base = seatsKey(fromTeams(teams), n);
  const unsaved = isUnsaved(draft, n);
  const [saving, setSaving] = useState(false);
  /** Applied to the latest draft: adding a new player can finish after other picks. */
  const setSeats = (next: SetStateAction<SeatPlayers>) => {
    const d = getDraft(t.id);
    if (d) putDraft(t.id, { ...d, seats: typeof next === "function" ? next(d.seats) : next });
  };
  const clubPlayers = useAllPlayers();
  const online = useOnline();
  const typed = isTypedNight(teams, n, entries);
  const lists = useMemo(() => {
    const on = new Set(entries.map((e) => e.id));
    const all = clubPlayers ?? [];
    return {
      on,
      night: all.filter((p) => on.has(p.id)),
      others: all.filter((p) => !on.has(p.id)),
      notPaid: new Set(entries.filter((e) => !e.paid).map((e) => e.id)),
    };
  }, [clubPlayers, entries]);
  const card = useRef<HTMLDivElement>(null);
  /** The boxes are taller than the phone: opening them starts at the top of the card, and closing goes back there. */
  const toTop = () => requestAnimationFrame(() => card.current?.scrollIntoView({ block: "start" }));
  const closeEdit = () => {
    putDraft(t.id, null);
    setConfirm(null);
    toTop();
  };
  const save = async () => {
    const ids = toPlayerIds(seats, n);
    // Everyone on a team is on the night's list: add anyone picked who isn't (Ruling 3).
    const missing = [...new Set(Object.values(ids).flat())].filter((id) => !lists.on.has(id));
    const kept = getDraft(t.id);
    setSaving(true);
    try {
      const sent = saveTeamPlayers(t, ids, missing.length ? { clubId: t.clubId, uid, ids: missing } : undefined);
      // One write is on the phone at once and sends itself later, so with no signal there's nothing to wait for.
      // A long list of new people goes in several, which have to be waited for.
      const waiting = missing.length <= ENTRY_BATCH && new Promise<"waiting">((ok) => setTimeout(() => ok("waiting"), online ? 4000 : 0));
      const result = await (waiting ? Promise.race([sent, waiting]) : sent);
      // Refused after all, with the boxes closed: open them again as they were, unless they're being edited anew.
      if (result === "waiting") sent.catch((e) => { failed(e); if (!getDraft(t.id)) putDraft(t.id, kept); });
      closeEdit();
      flash(result === "waiting" ? "Saved on this phone. It's sent when you're back online." : "Teams saved");
    } catch (e) { failed(e); } finally { setSaving(false); }
  };
  const failed = (e: unknown) => { console.error(e); flash("Couldn't save the teams. Try again."); };
  const [confirm, setConfirm] = useState<null | "format" | "reset" | "discard">(null);
  const [wantN, setWantN] = useState<TeamsPerGroup>(n);
  const anyScores = matches.some((m) => m.score1 != null || m.score2 != null);
  // A finalized night counts for the ratings: no reset or size switch until it's taken back out.
  const locked = t.finalizedAt != null;
  const seat5Players = teams.some((x) => x.slot === 5 && (x.playerIds?.length ?? 0) > 0);
  const losesPlayers = (k: TeamsPerGroup) => k === 4 && seat5Players;

  const [making, setMaking] = useState(false);
  const places = neededPlayers(t);
  const tooMany = lists.night.length - places;
  // Not once scores are in: they'd stay with teams of other people.
  const canMake = !typed && !locked && !anyScores && lists.night.length >= 4;
  const make = async () => {
    setMaking(true);
    const recent = await recentPartners(t);
    const rated = lists.night.map((p) => ({ id: p.id, rating: clubStanding(p, t.clubId)?.rating ?? START_RATING, side: p.side }));
    const r = makeTeams(rated, groups, n, recent ?? new Set());
    const d = getDraft(t.id);
    putDraft(t.id, {
      seats: { ...d?.seats, ...r.seats }, hints: {}, base: d?.base ?? base,
      made: { ...r, left: places - rated.length, checked: recent !== null, unrated: lists.night.filter((p) => !clubStanding(p, t.clubId)).map((p) => p.id), of: rated.length },
    });
    setMaking(false);
  };
  const club = useClubNames()?.find((c) => c.id === t.clubId)?.name ?? "the club";
  const nameOf = (id: string) => clubPlayers?.find((p) => p.id === id)?.name ?? "";

  const openEdit = () => {
    putDraft(t.id, {
      seats: fromTeams(teams), made: null, base,
      hints: Object.fromEntries(teams.filter((x) => x.name && !x.playerIds?.length).map((x) => [x.id, x.name])),
    });
    toTop();
  };
  const switchFormat = async (k: TeamsPerGroup) => {
    await setFormat(t, k);
    const d = getDraft(t.id);
    // The saved teams changed with the size, by our own hand: compare with those from here on.
    if (d) putDraft(t.id, { ...d, base: seatsKey(fromTeams(teams), k), ...(k === 4 && { seats: { ...d.seats, A5: [null, null], B5: [null, null] } }) });
    setConfirm(null);
    flash(`Switched to ${k * 2} teams`);
  };
  const pickFormat = (k: TeamsPerGroup) => {
    if (k === n) return;
    setWantN(k);
    if (anyScores || losesPlayers(k)) setConfirm("format");
    else switchFormat(k);
  };

  return (
    <div className="card stack teams-card" ref={card}>
      <div className="between">
        <h2>Teams</h2>
        {!editing && <button className="btn" onClick={openEdit}><Icon name="edit" />Edit teams</button>}
      </div>
      {allowFormatSwitch && !locked && (
        <div className="seg wide" role="group" aria-label="Tournament size">
          <button type="button" aria-pressed={n === 4} onClick={() => pickFormat(4)}>8 teams</button>
          <button type="button" aria-pressed={n === 5} onClick={() => pickFormat(5)}>10 teams</button>
        </div>
      )}
      {canMake && (
        <div className="make">
          <button type="button" className={(made && editing) || teams.some((x) => x.playerIds?.length) ? "btn" : "btn primary"} disabled={making || tooMany > 0 || !clubPlayers} onClick={() => void make()}>
            <Icon name="shuffle" />{making ? "Making teams…" : made && editing ? "Make different teams" : "Make balanced teams"}
          </button>
          <p className="muted small" role="status">
            {tooMany > 0
              ? `${lists.night.length} players on the list and ${places} places. Take ${tooMany} off the list first.`
              : made && editing
                ? <>
                    {made.unrated.length === made.of
                      ? `Nobody on the list has a rating at ${club} yet, so these teams are random.`
                      : `Balanced by ${club}'s rankings: every team averages ${Math.round(made.low)} to ${Math.round(made.high)}.${!made.unrated.length ? ""
                        : made.unrated.length === 1 ? ` ${nameOf(made.unrated[0])} has no rating here yet, so counts as ${START_RATING}.`
                        : ` ${made.unrated.length} players have no rating here yet, so count as ${START_RATING}.`}`}{" "}
                    {!made.checked ? "Couldn't check who were partners recently: that needs a connection." : made.repeats.length
                      ? `${made.repeats.map(([a, b]) => `${nameOf(a)} and ${nameOf(b)}`).join("; ")} were partners recently.`
                      : `Nobody has a partner from the last ${RECENT_NIGHTS} nights.`}{" "}
                    {Boolean(made.sameSide?.length) && `${made.sameSide.map(([a, b]) => `${nameOf(a)} and ${nameOf(b)}`).join("; ")} play the same side. `}
                    {made.left > 0 && `${made.left} place${made.left === 1 ? " is" : "s are"} still empty. `}
                    Change anyone you like, then save.
                  </>
                : "Pairs strong players with weaker ones and a right with a left, evens out the groups and splits up recent partners. You check them before saving."}
          </p>
        </div>
      )}
      {confirm === "format" && (
        <div className="confirm"><span>Switch to {wantN * 2} teams? This {[
            anyScores && "clears all scores",
            losesPlayers(wantN) && "takes the players off A5 and B5",
          ].filter(Boolean).join(" and ")}{losesPlayers(wantN) ? "" : ". Players stay"}.</span>
          <button className="btn danger" onClick={() => switchFormat(wantN)}>Switch to {wantN * 2} teams</button>
          <button className="btn" onClick={() => setConfirm(null)}>Cancel</button>
        </div>
      )}
      {editing && (
        <>
          <TeamPlayersFields n={n} groups={groups} values={seats} onChange={setSeats} loading={clubPlayers === null} online={online} hints={hints}
            players={typed ? clubPlayers ?? [] : lists.night}
            {...(typed ? {} : { others: lists.others, notPaid: lists.notPaid, onPickOther: (id: string) => addEntry(t, id, uid) })}
            onAdd={(name) => addPlayer(t.clubId, uid, name)} />
          {!locked && confirm !== "reset" && <div className="row"><button className="btn ghost danger" onClick={() => setConfirm("reset")}>Reset teams</button></div>}
          {!locked && confirm === "reset" && (
            <div className="confirm"><span>Remove all players and scores?</span>
              <button className="btn danger" onClick={async () => { await resetTeams(t); setConfirm(null); putDraft(t.id, { seats: {}, hints: {}, made: null, base: seatsKey({}, n) }); flash("Teams reset"); }}>Yes, reset</button>
              <button className="btn" onClick={() => setConfirm(null)}>Keep</button>
            </div>
          )}
          <p className="muted small">Changing a team's players keeps its scores.{locked && " The night is finalized, so the rankings will ask to be recalculated."}</p>
          <div className="savebar">
            {confirm === "discard" ? <>
              <span key="ask" className="ask">Throw these changes away?</span>
              <button key="throw" className="btn danger" onClick={closeEdit}>Throw away</button>
              <button key="keep" className="btn" onClick={() => setConfirm(null)}>Keep editing</button>
            </> : <>
              <span role="status">{draft.base !== base && !saving ? "Someone else changed the teams while you were editing. Saving replaces theirs." : unsaved ? "Not saved yet" : ""}</span>
              <button className="btn" onClick={() => (unsaved ? setConfirm("discard") : closeEdit())}>Cancel</button>
              <button className="btn primary" disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save teams"}</button>
            </>}
          </div>
        </>
      )}
    </div>
  );
}

/** "Clear all scores", with its in-page confirmation. */
export function ClearScores({ t, matches, flash }: { t: Tournament; matches: Match[]; flash: (m: string) => void }) {
  const [confirm, setConfirm] = useState(false);
  const anyScores = matches.some((m) => m.score1 != null || m.score2 != null);
  if (t.finalizedAt != null) return null; // a finalized night keeps its scores
  return (
    <div className="row">
      {!confirm
        ? <button className="btn ghost danger" onClick={() => setConfirm(true)} disabled={!anyScores}><Icon name="trash" />Clear all scores</button>
        : <span className="confirm"><span>Clear every score in this tournament?</span>
            <button className="btn danger" onClick={async () => { await clearScores(t); setConfirm(false); flash("Scores cleared"); }}>Yes, clear</button>
            <button className="btn" onClick={() => setConfirm(false)}>Cancel</button>
          </span>}
    </div>
  );
}
