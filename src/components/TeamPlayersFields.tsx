import type { Dispatch, SetStateAction } from "react";
import PlayerPicker from "./PlayerPicker";
import { takenBy, type SeatPlayers } from "../lib/teamPlayers";
import { sameSide } from "../lib/signup";
import type { GroupId, Player, TeamsPerGroup } from "../lib/types";
import { GROUP_COLOR } from "./tournament/shared";

/** Two player boxes per seat, one column per group (A and B, or A–D in the cup). */
export default function TeamPlayersFields({ n, groups = ["A", "B"], values, onChange, players, others, onPickOther, notPaid, loading, online, onAdd, hints }: {
  n: TeamsPerGroup;
  groups?: GroupId[];
  values: SeatPlayers;
  onChange: Dispatch<SetStateAction<SeatPlayers>>;
  players: Player[];
  others?: Player[]; // on the shared list, not on tonight's list (see PlayerPicker)
  onPickOther?: (playerId: string) => Promise<void>;
  notPaid?: Set<string>;
  loading?: boolean;
  online: boolean;
  onAdd: (name: string) => Promise<Player>;
  hints?: Record<string, string>; // seat → old typed name
}) {
  return (
    <div className="teamcols">
      {groups.map((g) => (
        <div key={g} className="stack">
          <h3>
            <span className="dot" style={{ background: GROUP_COLOR[g] }} /> Group {g}
          </h3>
          {Array.from({ length: n }, (_, i) => `${g}${i + 1}`).map((seat) => {
            const pair = values[seat] ?? [null, null];
            // Applied to the latest seats, not this render's: an Add can finish after other picks.
            const set = (box: 0 | 1, id: string | null) =>
              onChange((prev) => {
                const next: [string | null, string | null] = [...(prev[seat] ?? [null, null])];
                next[box] = id;
                return { ...prev, [seat]: next };
              });
            const [one, two] = pair.map((id) => (players.find((p) => p.id === id) ?? others?.find((p) => p.id === id))?.side);
            return (
              <div key={seat} className="seat">
                <span className="seatid">{seat}</span>
                <div className="seatboxes">
                  {([0, 1] as const).map((box) => (
                    <PlayerPicker key={box} inputId={`player-${seat}-${box + 1}`} label={`Player ${box + 1} for ${seat}`}
                      value={pair[box]} players={players} others={others} onPickOther={onPickOther} notPaid={notPaid}
                      taken={takenBy(values, n, seat, box)} loading={loading} online={online}
                      onChange={(id) => set(box, id)} onAdd={onAdd} />
                  ))}
                  {sameSide(one, two) && <span className="muted small">Both play {one}</span>}
                  {hints?.[seat] && <span className="muted small">was: {hints[seat]}</span>}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
