// Firestore document shapes (see docs/DATA_MODEL.md).

export type GroupId = "A" | "B";
export type TeamsPerGroup = 4 | 5;

export interface Tournament {
  id: string;
  clubId: string;
  name: string;
  date: string; // YYYY-MM-DD
  startTime: string; // "21:00" (24h, Africa/Cairo)
  matchMinutes: number; // 20
  courts: number; // 4
  teamsPerGroup: TeamsPerGroup;
  knockoutCourts: { sf1: number; sf2: number; final: number };
  status: "active" | "completed";
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

/** Team ids are the seat: "A1".."A5", "B1".."B5". Slot 5 is ignored in 8-team format. */
export interface Team {
  id: string;
  group: GroupId;
  slot: number; // 1..5
  name: string;
  playerIds?: string[]; // players/{id}; empty or absent on old tournaments with a typed name
}

/** players/{playerId}: one global list. The name is unique in its club (clubs/{clubId}/playerNames/{nameKey}). */
export interface Player {
  id: string;
  name: string; // "Omar Elsharkawy", tidied
  nameKey: string; // "omarelsharkawy"
  clubId: string; // home club, whose lock holds the name
  rating: number; // starts at 1000
  ratedMatches: number;
  uid: string | null; // future: linked account
  createdBy: string;
  createdAt?: unknown;
}

export type Stage = "group" | "semi" | "final";

export interface Match {
  id: string; // "A-r0-0", "SF1", "SF2", "F"
  stage: Stage;
  group: GroupId | null;
  round: number; // group round index, or slot index for knockouts
  slot: number; // time slot index from start
  court: number;
  team1: string | null; // team id; knockouts fill when scored
  team2: string | null;
  placeholder1?: string; // "1st Group A"
  placeholder2?: string;
  score1: number | null;
  score2: number | null;
  tiebreakWinner: 1 | 2 | null; // knockouts level on games
  updatedBy?: string;
}

export interface StandingRow {
  teamId: string;
  name: string;
  p: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  pts: number;
}
