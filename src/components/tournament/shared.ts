import { labelFor, type TeamLabel } from "../../lib/teamPlayers";
import type { GroupId } from "../../lib/types";

export type Labels = Record<string, TeamLabel>;
/** Short form ("Omar E. & Mohamed H."); full names only on match cards. */
export const teamName = (labels: Labels, id: string | null) => labelFor(labels, id)?.short ?? null;
export const GROUP_COLOR: Record<GroupId, string> = { A: "var(--ga)", B: "var(--gb)", C: "var(--gc)", D: "var(--gd)" };
