// Firestore document shapes (see docs/DATA_MODEL.md).

export type GroupId = "A" | "B" | "C" | "D";
/** 4 or 5: two groups (8 or 10 teams). 3: the 12-team cup, four groups of 3. */
export type TeamsPerGroup = 3 | 4 | 5;

/** The side of the court a player plays. */
export type Side = "right" | "left" | "both";
export type Gender = "m" | "f";

export interface Tournament {
  id: string;
  clubId: string;
  name: string;
  date: string; // YYYY-MM-DD
  startTime: string; // "21:00" (24h, Africa/Cairo)
  matchMinutes: number; // 20
  courts: number; // 4
  teamsPerGroup: TeamsPerGroup;
  /** "cup12": 12 teams in groups A–D of 3, quarter-finals, first to 6 games. Absent on 8/10-team nights. */
  format?: "cup12";
  knockoutCourts: { sf1: number; sf2: number; final: number };
  status: "active" | "completed";
  /** Players may ask to join. Absent = closed. */
  registration?: "open";
  /** Set when an admin finalizes the night: its matches count for the ratings, and it can't be reset or deleted. */
  finalizedAt?: unknown;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

/** Team ids are the seat: "A1".."A5", "B1".."B5" (slot 5 ignored with 8 teams), or "A1".."D3" in the cup. */
export interface Team {
  id: string;
  group: GroupId;
  slot: number; // 1..5
  name: string;
  playerIds?: string[]; // players/{id}; empty or absent on old tournaments with a typed name
}

/** players/{playerId}: one list for every club. The name is unique across clubs (playerNames/{nameKey}). */
export interface Player {
  id: string;
  name: string; // "Omar Elsharkawy", tidied
  nameKey: string; // "omarelsharkawy"
  clubId: string; // the club that added the player (only its admins delete them)
  editedInClub?: string; // the club the last rename was made in
  nickname?: string; // shown in place of the short form ("Awad" for Ahmed Awad); missing = none
  /** Numbers per club: each club starts everyone at 1000 and counts only its own nights. */
  ratings?: Record<string, { rating: number; ratedMatches: number }>;
  ratedMatches: number; // total across clubs (a player with any rated match can't be deleted)
  uid: string | null; // the account that is this player (accounts/{uid}), linked by an organizer
  side?: Side; // missing = nobody has said. Male or female is private: playerPrivate/{id}
  createdBy: string;
  createdAt?: unknown;
}

/** accounts/{uid}: someone who signed up, and the player they are once an organizer approves. Only they and organizers read it. */
export interface Account {
  id: string; // the auth uid
  displayName: string;
  email: string;
  status: "waiting" | "approved" | "refused";
  playerId: string | null; // who they say they are; null = someone new, called `name`
  name: string | null;
  gender?: Gender; // both move to the player when approved
  side?: Side;
  tid: string | null; // the night whose link they signed up from
  askedAt?: unknown;
  decidedBy?: string;
  decidedAt?: unknown;
}

/** tournaments/{tid}/applications/{playerId}: a player asking for a place. Confirming one makes an Entry and deletes it. */
export interface Application {
  id: string; // the player's id
  uid: string;
  clubId: string;
  tid: string;
  status: "applied" | "declined" | "left";
  askedAt?: unknown; // the server's time, so it's the order of the queue
  decidedBy?: string;
  decidedAt?: unknown;
}

/** tournaments/{tid}/entries/{playerId}: one player on a night's list, with their Paid tick. Public. */
export interface Entry {
  id: string; // the player's id
  paid: boolean;
  clubId: string; // the tournament's club (for one query across a club's nights)
  tid: string;
  addedBy: string;
  addedAt?: unknown;
  updatedBy?: string;
  updatedAt?: unknown;
}

export type Stage = "group" | "quarter" | "semi" | "final";

export interface Match {
  id: string; // "A-r0-0", "QF1".."QF4" (cup), "SF1", "SF2", "F"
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
