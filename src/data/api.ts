import {
  arrayRemove,
  arrayUnion,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  disableNetwork,
  enableNetwork,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
} from "firebase/firestore";
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  type User,
} from "firebase/auth";
import { auth, db } from "../firebase";
import { buildMatches, GROUPS } from "../lib/schedule";
import { buildCupMatches, CUP_KO_COURTS, CUP_SEATS } from "../lib/cup";
import { clubIdsOf } from "../lib/clubs";
import { checkName, nameKey, tidyName } from "../lib/names";
import { ServerTimeoutError, withTimeout } from "../lib/timeout";
import type { MoneyNight, MoneyRules } from "../lib/money";
import type { Match, Player, Team, TeamsPerGroup, Tournament } from "../lib/types";

/* ---------------- Auth ---------------- */

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  // Installed iPhone apps can't open popups reliably, so they use a redirect.
  if (isStandalone()) return signInWithRedirect(auth, provider);
  try {
    await signInWithPopup(auth, provider);
  } catch (e: any) {
    if (e?.code === "auth/popup-blocked" || e?.code === "auth/operation-not-supported-in-this-environment") {
      return signInWithRedirect(auth, provider);
    }
    throw e;
  }
}

export const signOut = () => fbSignOut(auth);

/* ---------------- Users, clubs, admins ---------------- */

export interface Membership {
  clubId: string;
  clubName: string;
  role: "owner" | "admin";
  /** The club keeps Finances (SH-Court). Without it there are no money screens, and the rules refuse money. */
  finances: boolean;
}

/** Every club you're an admin of, and the one the app opens on. */
export interface Memberships {
  current: Membership | null;
  all: Membership[];
}

/** Your membership of one club, or null when its admin record is gone. */
async function membershipIn(clubId: string, uid: string): Promise<Membership | null> {
  const adminSnap = await getDoc(doc(db, "clubs", clubId, "admins", uid));
  if (!adminSnap.exists()) return null;
  const club = (await getDoc(doc(db, "clubs", clubId))).data();
  return { clubId, clubName: club?.name ?? "My club", role: adminSnap.data().role, finances: club?.finances === true };
}

/**
 * Called after sign-in. Records the user, then finds their clubs:
 * 1) the clubs listed on their user record that still have their admin record, and
 * 2) a pending invite for their email, which adds that club and opens on it.
 * Clubs they were removed from drop off the record.
 */
export async function loadMemberships(user: User): Promise<Memberships> {
  const userRef = doc(db, "users", user.uid);
  const userSnap = await getDoc(userRef);
  const base = { displayName: user.displayName ?? "", email: (user.email ?? "").toLowerCase(), photoUrl: user.photoURL ?? "" };
  if (!userSnap.exists()) await setDoc(userRef, { ...base, createdAt: serverTimestamp() });
  else await updateDoc(userRef, base);

  const stored = userSnap.data() as { clubId?: string | null; clubIds?: string[] } | undefined;
  const found = await Promise.all(clubIdsOf(stored).map((id) => membershipIn(id, user.uid)));
  const all = found.filter((m): m is Membership => m !== null);
  let current = all.find((m) => m.clubId === stored?.clubId) ?? all[0] ?? null;

  const email = (user.email ?? "").toLowerCase();
  if (email) {
    const invite = await getDoc(doc(db, "invites", email));
    const inv = invite.data() as { clubId: string; role: "admin" } | undefined;
    if (inv && !all.some((m) => m.clubId === inv.clubId)) {
      const batch = writeBatch(db);
      batch.set(doc(db, "clubs", inv.clubId, "admins", user.uid), {
        role: inv.role, email, displayName: user.displayName ?? "", addedAt: serverTimestamp(),
      });
      batch.update(userRef, { clubId: inv.clubId, clubIds: [...all.map((m) => m.clubId), inv.clubId] });
      batch.delete(doc(db, "invites", email));
      await batch.commit();
      const joined = await membershipIn(inv.clubId, user.uid);
      if (joined) {
        all.push(joined);
        current = joined;
      }
      return { current, all };
    }
  }

  // Keep the record in step with what was found.
  const ids = all.map((m) => m.clubId);
  const currentId = current?.clubId ?? null;
  if (JSON.stringify(stored?.clubIds ?? null) !== JSON.stringify(ids) || (stored?.clubId ?? null) !== currentId) {
    await updateDoc(userRef, { clubId: currentId, clubIds: ids });
  }
  return { current, all };
}

/** Makes `clubId` the club the app opens on, on every device. The app doesn't wait for it, so it works offline. */
export const switchClub = (uid: string, clubId: string) => updateDoc(doc(db, "users", uid), { clubId });

/** Not offered in the app: firestore.rules refuse new clubs (invite-only). Kept for a future second club. */
export async function createClub(user: User, name: string): Promise<Membership> {
  const clubRef = doc(collection(db, "clubs"));
  const batch = writeBatch(db);
  batch.set(clubRef, { name, ownerUid: user.uid, createdAt: serverTimestamp() });
  batch.set(doc(db, "clubs", clubRef.id, "admins", user.uid), {
    role: "owner", email: (user.email ?? "").toLowerCase(), displayName: user.displayName ?? "", addedAt: serverTimestamp(),
  });
  batch.update(doc(db, "users", user.uid), { clubId: clubRef.id, clubIds: arrayUnion(clubRef.id) });
  await batch.commit();
  return { clubId: clubRef.id, clubName: name, role: "owner", finances: false };
}

export async function inviteAdmin(clubId: string, email: string, invitedBy: string) {
  const key = email.trim().toLowerCase();
  await setDoc(doc(db, "invites", key), { clubId, role: "admin", email: key, invitedBy, createdAt: serverTimestamp() });
}

export const cancelInvite = (email: string) => deleteDoc(doc(db, "invites", email));
/** Removes an admin, and their money access with it. */
export async function removeAdmin(clubId: string, uid: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, "clubs", clubId, "admins", uid));
  batch.delete(doc(db, "clubs", clubId, "moneyAccess", uid));
  await batch.commit();
}

/* ---------------- Money (private to the owner and the admins they allow) ---------------- */

/** The owner's "Can see money" switch for one admin. */
export async function grantMoney(clubId: string, admin: { uid: string; displayName: string; email: string }): Promise<void> {
  await setDoc(doc(db, "clubs", clubId, "moneyAccess", admin.uid), {
    displayName: admin.displayName, email: admin.email, grantedAt: serverTimestamp(),
  });
}

export const revokeMoney = (clubId: string, uid: string): Promise<void> =>
  deleteDoc(doc(db, "clubs", clubId, "moneyAccess", uid));

/** The owner always sees money; an admin only once the owner switches it on. */
export async function canSeeMoney(clubId: string, uid: string, role: "owner" | "admin"): Promise<boolean> {
  if (role === "owner") return true;
  try {
    return (await getDoc(doc(db, "clubs", clubId, "moneyAccess", uid))).exists();
  } catch {
    return false;
  }
}

type MoneyNightKey = Pick<Tournament, "id" | "name" | "date">;
export type MoneyNightPatch = Partial<Pick<MoneyNight, "fee" | "courts" | "snacks" | "other" | "split">>;
/** The defaults written with a night's first change: fee, nobody paid, no expenses, the weekday's split. */
export type MoneyNightCreate = Omit<MoneyNight, "id" | "tournamentName" | "date">;

const moneyRef = (clubId: string, tid: string) => doc(db, "clubs", clubId, "money", tid);
// A first write stores only the night's defaults (fee and split). Missing paid and expense fields
// read as empty and 0, so two people starting the same night at once can't wipe each other's ticks.
const defaults = (c?: MoneyNightCreate) => (c ? { fee: c.fee, split: c.split } : {});
// The night's name and date are copied in, so Finances still shows a night whose tournament was deleted.
const stamp = (t: MoneyNightKey, uid: string) =>
  ({ tournamentName: t.name, date: t.date, updatedBy: uid, updatedAt: serverTimestamp() });

export async function saveMoneyNight(
  clubId: string, t: MoneyNightKey, patch: MoneyNightPatch, uid: string, create?: MoneyNightCreate,
): Promise<void> {
  await setDoc(moneyRef(clubId, t.id), { ...defaults(create), ...patch, ...stamp(t, uid) }, { merge: true });
}

/** Ticks or unticks one player. Each tick only adds or removes its own key, so two people ticking at once both count. */
export async function setPaid(
  clubId: string, t: MoneyNightKey, key: string, paid: boolean, uid: string, create?: MoneyNightCreate,
): Promise<void> {
  await setDoc(moneyRef(clubId, t.id), {
    ...defaults(create), paid: paid ? arrayUnion(key) : arrayRemove(key), ...stamp(t, uid),
  }, { merge: true });
}

export const saveMoneyRules = (clubId: string, rules: MoneyRules): Promise<void> =>
  setDoc(doc(db, "clubs", clubId, "moneySettings", "rules"), rules);

/* ---------------- Players ---------------- */

/** The name belongs to another player in the club. */
export class NameTakenError extends Error {
  constructor(public playerId: string) {
    super("That name is taken.");
    this.name = "NameTakenError";
  }
}

/** The player is still on a team, so deleting them would leave a hole in it. */
export class PlayerOnTeamError extends Error {
  constructor(public tournamentName: string, public date: string) {
    super("That player is on a team.");
    this.name = "PlayerOnTeamError";
  }
}

/** One list for every club: a name is unique across all clubs. */
const nameLock = (key: string) => doc(db, "playerNames", key);

/** Valid, tidied name, or throws the message to show. */
function validName(raw: string): string {
  const problem = checkName(raw);
  if (problem) throw new Error(problem);
  return tidyName(raw);
}

/** Throws NameTakenError if the lock exists on the server. */
/**
 * A read that must come from the server, with a time limit. If the server doesn't
 * answer, the connection has probably stalled for good (Firestore keeps waiting on
 * it), so restart it: the next try then opens a fresh one.
 */
async function fromServer<T>(read: Promise<T>): Promise<T> {
  try {
    return await withTimeout(read);
  } catch (e) {
    if (e instanceof ServerTimeoutError) {
      await withTimeout(disableNetwork(db).then(() => enableNetwork(db)), 5_000).catch(() => {});
    }
    throw e;
  }
}

async function ensureFree(lock: DocumentReference) {
  const s = await fromServer(getDocFromServer(lock));
  if (s.exists()) throw new NameTakenError(s.data().playerId);
}

/**
 * Commits a batch that creates a name lock. If someone took the name since
 * ensureFree() looked, the rules refuse the batch: report that as NameTakenError.
 */
async function commitWithLock(batch: ReturnType<typeof writeBatch>, lock: DocumentReference) {
  try {
    await batch.commit();
  } catch (e: any) {
    if (e?.code === "permission-denied") await ensureFree(lock);
    throw e;
  }
}

/** Adds a player to the one list, as added by `clubId`. Needs a connection: it checks the name on the server. */
export async function addPlayer(clubId: string, uid: string, rawName: string): Promise<Player> {
  const name = validName(rawName);
  const key = nameKey(name);
  const lock = nameLock(key);
  await ensureFree(lock);
  const ref = doc(collection(db, "players"));
  const player: Omit<Player, "id"> = { name, nameKey: key, clubId, rating: 1000, ratedMatches: 0, uid: null, createdBy: uid };
  const batch = writeBatch(db);
  batch.set(lock, { playerId: ref.id });
  batch.set(ref, { ...player, createdAt: serverTimestamp() });
  await commitWithLock(batch, lock);
  return { id: ref.id, ...player };
}

/**
 * Renames a player, keeping their ID, history and rating. Frees the old name.
 * Any club's admins can rename: `clubId` is the club you're renaming in.
 */
export async function renamePlayer(p: Player, rawName: string, clubId: string): Promise<Player> {
  const name = validName(rawName);
  const key = nameKey(name);
  const ref = doc(db, "players", p.id);
  if (key === p.nameKey) {
    await updateDoc(ref, { name, editedInClub: clubId });
    return { ...p, name };
  }
  const lock = nameLock(key);
  await ensureFree(lock);
  const batch = writeBatch(db);
  batch.delete(nameLock(p.nameKey));
  batch.set(lock, { playerId: p.id });
  batch.update(ref, { name, nameKey: key, editedInClub: clubId });
  await commitWithLock(batch, lock);
  return { ...p, name, nameKey: key };
}

/** Deletes a player who isn't on any team. Only the club that added them; the rules also require 0 rated matches. */
export async function deletePlayer(p: Player): Promise<void> {
  const onTeam = await fromServer(getDocsFromServer(
    query(collectionGroup(db, "teams"), where("playerIds", "array-contains", p.id), limit(1)),
  ));
  if (!onTeam.empty) {
    const t = await getDoc(onTeam.docs[0].ref.parent.parent!);
    throw new PlayerOnTeamError(t.data()?.name ?? "a tournament", t.data()?.date ?? "");
  }
  const batch = writeBatch(db);
  batch.delete(nameLock(p.nameKey));
  batch.delete(doc(db, "players", p.id));
  await batch.commit();
}

/* ---------------- Tournaments ---------------- */

export interface NewTournament {
  name: string;
  date: string;
  startTime: string;
  matchMinutes: number;
  teamsPerGroup: TeamsPerGroup;
  /** "cup12": the 12-team cup (teamsPerGroup is then 3). */
  format?: "cup12";
  teamPlayers: Record<string, string[]>; // "A1" → player ids; seats not listed start empty
}

const isCup = (t: Pick<Tournament, "format">) => t.format === "cup12";
/** Every seat a tournament stores: A1–A5 and B1–B5 (8/10 teams), or A1–D3 (cup). */
const seatIds = (t: Pick<Tournament, "format">) => (isCup(t) ? CUP_SEATS : GROUPS.flatMap((g) => [1, 2, 3, 4, 5].map((s) => `${g}${s}`)));
/** A fresh schedule with no scores. */
const freshMatches = (t: Pick<Tournament, "format" | "knockoutCourts">, n: TeamsPerGroup) =>
  (isCup(t) ? buildCupMatches() : buildMatches({ teamsPerGroup: n, knockoutCourts: t.knockoutCourts }));

export async function createTournament(clubId: string, uid: string, input: NewTournament): Promise<string> {
  const tRef = doc(collection(db, "tournaments"));
  const cup = input.format === "cup12";
  const t: Omit<Tournament, "id"> = {
    clubId,
    name: input.name.trim() || "Padel Night",
    date: input.date,
    startTime: input.startTime,
    matchMinutes: input.matchMinutes,
    courts: 4,
    teamsPerGroup: cup ? 3 : input.teamsPerGroup,
    ...(cup ? { format: "cup12" as const } : {}),
    knockoutCourts: cup ? CUP_KO_COURTS : { sf1: 2, sf2: 3, final: 2 },
    status: "active",
    createdBy: uid,
  };
  const batch = writeBatch(db);
  batch.set(tRef, { ...t, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  seatIds(t).forEach((id) => {
    const team: Omit<Team, "id"> = { group: id[0] as Team["group"], slot: Number(id.slice(1)), name: "", playerIds: input.teamPlayers[id] ?? [] };
    batch.set(doc(db, "tournaments", tRef.id, "teams", id), team);
  });
  freshMatches(t, t.teamsPerGroup).forEach(({ id, ...m }) => batch.set(doc(db, "tournaments", tRef.id, "matches", id), m));
  await batch.commit();
  return tRef.id;
}

export async function updateTournament(id: string, patch: Partial<Pick<Tournament, "name" | "date" | "startTime" | "matchMinutes">>) {
  await updateDoc(doc(db, "tournaments", id), { ...patch, updatedAt: serverTimestamp() });
}

/** Sets the players of the seats given. Scores stay; an old typed name stays too (players win). */
export async function saveTeamPlayers(tid: string, seats: Record<string, string[]>) {
  const batch = writeBatch(db);
  Object.entries(seats).forEach(([id, playerIds]) => batch.update(doc(db, "tournaments", tid, "teams", id), { playerIds }));
  batch.update(doc(db, "tournaments", tid), { updatedAt: serverTimestamp() });
  await batch.commit();
}

/** Clears every player, name and score. */
export async function resetTeams(t: Tournament) {
  const batch = writeBatch(db);
  seatIds(t).forEach((id) => batch.update(doc(db, "tournaments", t.id, "teams", id), { name: "", playerIds: [] }));
  await replaceMatches(t, t.teamsPerGroup, batch);
}

/** Switching 8 ↔ 10 teams rebuilds the schedule; scores are cleared, names kept. */
/** Rebuilds the schedule for 8 or 10 teams and clears scores. Going to 8 takes the players off A5 and B5. */
export async function setFormat(t: Tournament, n: TeamsPerGroup) {
  if (isCup(t)) throw new Error("A 12-team cup keeps its size.");
  const batch = writeBatch(db);
  batch.update(doc(db, "tournaments", t.id), { teamsPerGroup: n });
  if (n === 4) for (const id of ["A5", "B5"]) batch.update(doc(db, "tournaments", t.id, "teams", id), { playerIds: [] });
  await replaceMatches(t, n, batch);
}

export async function clearScores(t: Tournament) {
  await replaceMatches(t, t.teamsPerGroup, writeBatch(db));
}

async function replaceMatches(t: Tournament, n: TeamsPerGroup, batch: ReturnType<typeof writeBatch>) {
  const existing = await getDocs(collection(db, "tournaments", t.id, "matches"));
  existing.forEach((d) => batch.delete(d.ref));
  freshMatches(t, n).forEach(({ id, ...m }) => batch.set(doc(db, "tournaments", t.id, "matches", id), m));
  batch.update(doc(db, "tournaments", t.id), { updatedAt: serverTimestamp() });
  await batch.commit();
}

/** Saves one side's games. Knockouts also record which teams played. */
export async function saveScore(
  tid: string,
  m: Match,
  side: 1 | 2,
  value: number | null,
  uid: string,
  teams?: [string | null, string | null],
) {
  const patch: Record<string, any> = { [`score${side}`]: value, updatedBy: uid };
  if (m.stage !== "group" && teams) { patch.team1 = teams[0]; patch.team2 = teams[1]; }
  await updateDoc(doc(db, "tournaments", tid, "matches", m.id), patch);
}

export async function saveTiebreak(tid: string, m: Match, winner: 1 | 2, uid: string) {
  await updateDoc(doc(db, "tournaments", tid, "matches", m.id), { tiebreakWinner: winner, updatedBy: uid });
}

export async function deleteTournament(tid: string) {
  const batch = writeBatch(db);
  const [teams, matches] = await Promise.all([
    getDocs(collection(db, "tournaments", tid, "teams")),
    getDocs(collection(db, "tournaments", tid, "matches")),
  ]);
  teams.forEach((d) => batch.delete(d.ref));
  matches.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, "tournaments", tid));
  await batch.commit();
}
