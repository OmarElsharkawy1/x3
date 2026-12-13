import PlayerPicker from "./PlayerPicker";
import { takenBy, type SeatPlayers } from "../lib/teamPlayers";
import type { Player, TeamsPerGroup } from "../lib/types";

/** Two player boxes per seat, one column per group. */
export default function TeamPlayersFields({ n, values, onChange, players, online, onAdd, hints }: {
  n: TeamsPerGroup;
  values: SeatPlayers;
  onChange: (v: SeatPlayers) => void;
  players: Player[];
  online: boolean;
  onAdd: (name: string) => Promise<Player>;
  hints?: Record<string, string>; // seat → old typed name
}) {
  return (
    <div className="teamcols">
      {(["A", "B"] as const).map((g) => (
        <div key={g} className="stack">
          <h3 style={{ fontSize: 15, display: "flex", gap: 8, alignItems: "center" }}>
            <span className="dot" style={{ background: g === "A" ? "var(--ga)" : "var(--gb)" }} /> Group {g}
          </h3>
          {Array.from({ length: n }, (_, i) => `${g}${i + 1}`).map((seat) => {
            const pair = values[seat] ?? [null, null];
            const set = (box: 0 | 1, id: string | null) => {
              const next: [string | null, string | null] = [...pair];
              next[box] = id;
              onChange({ ...values, [seat]: next });
            };
            return (
              <div key={seat} className="seat">
                <span className="seatid">{seat}</span>
                <div className="seatboxes">
                  {([0, 1] as const).map((box) => (
                    <PlayerPicker key={box} inputId={`player-${seat}-${box + 1}`} label={`Player ${box + 1} for ${seat}`}
                      value={pair[box]} players={players} taken={takenBy(values, n, seat, box)} online={online}
                      onChange={(id) => set(box, id)} onAdd={onAdd} />
                  ))}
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
