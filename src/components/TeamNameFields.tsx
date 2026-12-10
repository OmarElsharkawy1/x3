import type { TeamsPerGroup } from "../lib/types";

export default function TeamNameFields({ n, values, onChange }: {
  n: TeamsPerGroup; values: Record<string, string>; onChange: (v: Record<string, string>) => void;
}) {
  return (
    <div className="teamcols">
      {(["A", "B"] as const).map((g) => (
        <div key={g} className="stack">
          <h3 style={{ fontSize: 15, display: "flex", gap: 8, alignItems: "center" }}>
            <span className="dot" style={{ background: g === "A" ? "var(--ga)" : "var(--gb)" }} /> Group {g}
          </h3>
          {Array.from({ length: n }, (_, i) => `${g}${i + 1}`).map((id) => (
            <label key={id} htmlFor={`team-${id}`}>{id}
              <input id={`team-${id}`} type="text" maxLength={40} placeholder="Player & Player"
                value={values[id] ?? ""} onChange={(e) => onChange({ ...values, [id]: e.target.value })} />
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}
