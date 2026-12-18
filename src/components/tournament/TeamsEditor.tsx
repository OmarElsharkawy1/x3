import { useMemo, useState } from "react";
import { addEntry, addPlayer, clearScores, resetTeams, saveTeamPlayers, setFormat } from "../../data/api";
import { useAllPlayers, useOnline } from "../../data/hooks";
import { fromTeams, toPlayerIds, type SeatPlayers } from "../../lib/teamPlayers";
import { isTypedNight } from "../../lib/nightPlayers";
import type { Entry, GroupId, Match, Team, TeamsPerGroup, Tournament } from "../../lib/types";
import TeamPlayersFields from "../TeamPlayersFields";

/**
 * The Teams tab's admin card: edit teams (two players per seat), reset teams, and on
 * 8/10-team nights the size switch. `groups` and `n` say which seats this format has.
 * The boxes offer the night's list first; anyone else picked goes on the list (not paid).
 * An old typed-name night has no list, so its boxes search the whole shared list.
 */
export default function TeamsEditor({ t, teams, matches, entries, groups, n, uid, flash, allowFormatSwitch }: {
  t: Tournament; teams: Team[]; matches: Match[]; entries: Entry[]; groups: GroupId[]; n: TeamsPerGroup; uid: string;
  flash: (m: string) => void; allowFormatSwitch: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [seats, setSeats] = useState<SeatPlayers>({});
  const [hints, setHints] = useState<Record<string, string>>({});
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
  const save = async () => {
    const ids = toPlayerIds(seats, n);
    // Everyone on a team is on the night's list: add anyone picked who isn't (Ruling 3).
    const missing = [...new Set(Object.values(ids).flat())].filter((id) => !lists.on.has(id));
    await saveTeamPlayers(t, ids, missing.length ? { clubId: t.clubId, uid, ids: missing } : undefined);
    setEditing(false);
    flash("Teams saved");
  };
  const [confirm, setConfirm] = useState<null | "format" | "reset">(null);
  const [wantN, setWantN] = useState<TeamsPerGroup>(n);
  const anyScores = matches.some((m) => m.score1 != null || m.score2 != null);
  // A finalized night counts for the ratings: no reset or size switch until it's taken back out.
  const locked = t.finalizedAt != null;
  const seat5Players = teams.some((x) => x.slot === 5 && (x.playerIds?.length ?? 0) > 0);
  const losesPlayers = (k: TeamsPerGroup) => k === 4 && seat5Players;

  const openEdit = () => {
    setSeats(fromTeams(teams));
    setHints(Object.fromEntries(teams.filter((x) => x.name && !x.playerIds?.length).map((x) => [x.id, x.name])));
    setEditing(true);
  };
  const switchFormat = async (k: TeamsPerGroup) => {
    await setFormat(t, k);
    if (k === 4) setSeats((prev) => ({ ...prev, A5: [null, null], B5: [null, null] }));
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
    <div className="card stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>Teams</h2>
        <div className="row">
          {allowFormatSwitch && !locked && (
            <div className="seg" role="group" aria-label="Tournament size">
              <button type="button" aria-pressed={n === 4} onClick={() => pickFormat(4)}>8 teams</button>
              <button type="button" aria-pressed={n === 5} onClick={() => pickFormat(5)}>10 teams</button>
            </div>
          )}
          {!editing && <button className="btn" onClick={openEdit}>Edit teams</button>}
        </div>
      </div>
      {confirm === "format" && (
        <div className="confirm">Switch to {wantN * 2} teams? This {[
            anyScores && "clears all scores",
            losesPlayers(wantN) && "takes the players off A5 and B5",
          ].filter(Boolean).join(" and ")}{losesPlayers(wantN) ? "" : ". Players stay"}.
          <button className="btn danger sm" onClick={() => switchFormat(wantN)}>Switch to {wantN * 2} teams</button>
          <button className="btn sm" onClick={() => setConfirm(null)}>Cancel</button>
        </div>
      )}
      {editing && (
        <>
          <TeamPlayersFields n={n} groups={groups} values={seats} onChange={setSeats} online={online} hints={hints}
            players={typed ? clubPlayers ?? [] : lists.night}
            {...(typed ? {} : { others: lists.others, notPaid: lists.notPaid, onPickOther: (id: string) => addEntry(t, id, uid) })}
            onAdd={(name) => addPlayer(t.clubId, uid, name)} />
          <div className="row">
            <button className="btn primary" onClick={() => { save().catch((e) => { console.error(e); flash("Couldn't save the teams. Try again."); }); }}>Save teams</button>
            <button className="btn" onClick={() => setEditing(false)}>Cancel</button>
            {locked ? null : confirm !== "reset"
              ? <button className="btn danger" style={{ marginLeft: "auto" }} onClick={() => setConfirm("reset")}>Reset teams</button>
              : <span className="confirm" style={{ marginLeft: "auto" }}>Remove all players and scores?
                  <button className="btn danger sm" onClick={async () => { await resetTeams(t); setConfirm(null); setSeats({}); setHints({}); flash("Teams reset"); }}>Yes, reset</button>
                  <button className="btn sm" onClick={() => setConfirm(null)}>Keep</button>
                </span>}
          </div>
          <p className="muted small">Changing a team's players keeps its scores.{locked && " The night is finalized, so the rankings will ask to be recalculated."}</p>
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
        ? <button className="btn ghost" onClick={() => setConfirm(true)} disabled={!anyScores}>Clear all scores</button>
        : <span className="confirm">Clear every score in this tournament?
            <button className="btn danger sm" onClick={async () => { await clearScores(t); setConfirm(false); flash("Scores cleared"); }}>Yes, clear</button>
            <button className="btn sm" onClick={() => setConfirm(false)}>Cancel</button>
          </span>}
    </div>
  );
}
