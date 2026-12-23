import { createContext } from "react";
import { labelFor, type TeamLabel } from "../../lib/teamPlayers";
import type { GroupId } from "../../lib/types";

/** The team of the person using this phone (picked in "Your matches"), highlighted everywhere on the page. */
export const MyTeam = createContext<string | null>(null);

/** Matches whose score is still waiting on this phone: nobody else sees it yet. */
export const Unsent = createContext<Set<string>>(new Set());

export type Labels = Record<string, TeamLabel>;
/** Short form ("Omar E. & Mohamed H."); full names only on match cards. */
export const teamName = (labels: Labels, id: string | null) => labelFor(labels, id)?.short ?? null;
export const GROUP_COLOR: Record<GroupId, string> = { A: "var(--ga)", B: "var(--gb)", C: "var(--gc)", D: "var(--gd)" };
