import { useId } from "react";
import { GENDER_NAMES, SIDE_NAMES } from "../lib/signup";
import type { Gender, Side } from "../lib/types";

/** One of a few, side by side. With `clear`, tapping the picked one again leaves it unset. */
export default function Choice<T extends string>({ label, options, value, onChange, clear = false }: {
  label: string; options: Record<T, string>; value: T | null; onChange: (v: T | null) => void; clear?: boolean;
}) {
  const id = useId();
  return (
    <div className="field">
      <span id={id}>{label}</span>
      <div className="seg wide" role="group" aria-labelledby={id}>
        {(Object.entries(options) as [T, string][]).map(([v, name]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(clear && value === v ? null : v)}>{name}</button>
        ))}
      </div>
    </div>
  );
}

export const GenderChoice = (p: { value: Gender | null; onChange: (v: Gender | null) => void; clear?: boolean }) => <Choice label="Male or female" options={GENDER_NAMES} {...p} />;
export const SideChoice = (p: { value: Side | null; onChange: (v: Side | null) => void; clear?: boolean; label?: string }) => <Choice label="Side you play" options={SIDE_NAMES} {...p} />;
