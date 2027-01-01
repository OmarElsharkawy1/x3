import {
  arrayRemove,
  arrayUnion,
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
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
  waitForPendingWrites,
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
import { checkName, nameKey, nicknameFormatError, tidyName } from "../lib/names";
import { ServerTimeoutError, withTimeout } from "../lib/timeout";
import type { MoneyNight, MoneyRules } from "../lib/money";
import type { Account, Application, Entry, Gender, Match, Player, Side, Team, TeamsPerGroup, Tournament } from "../lib/types";
import { isInstalled } from "../lib/device";
import { eventId, replay, type Ratings, type StoredEvent } from "../lib/rating";

/* ---------------- Auth ---------------- */

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  // Installed iPhone apps can't open popups reliably, so they use a redirect.
  if (isInstalled()) return signInWithRedirect(auth, provider);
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
  // Asked together to save a round trip. The rules refuse the club to anyone without an admin record.
  const [adminSnap, clubSnap] = await Promise.all([
    getDoc(doc(db, "clubs", clubId, "admins", uid)),
    getDoc(doc(db, "clubs", clubId)).catch((e) => e as Error),
  ]);
  if (!adminSnap.exists()) return null;
  if (clubSnap instanceof Error) throw clubSnap;
  const club = clubSnap.data();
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
  const email = (user.email ?? "").toLowerCase();
  const [userSnap, invite] = await Promise.all([getDoc(userRef), email ? getDoc(doc(db, "invites", email)) : null]);
  const base = { displayName: user.displayName ?? "", email, photoUrl: user.photoURL ?? "" };
  const stored = userSnap.data() as ({ clubId?: string | null; clubIds?: string[] } & typeof base) | undefined;
  // Written only when something changed: a write never finishes while there's no signal.
  if (!stored) await setDoc(userRef, { ...base, createdAt: serverTimestamp() });
  else if ((Object.keys(base) as (keyof typeof base)[]).some((k) => stored[k] !== base[k])) await updateDoc(userRef, base);

  const found = await Promise.all(clubIdsOf(stored).map((id) => membershipIn(id, user.uid)));
  const all = found.filter((m): m is Membership => m !== null);
  let current = all.find((m) => m.clubId === stored?.clubId) ?? all[0] ?? null;

  if (invite) {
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

/** Two names can't become one player yet: why, and the night it's about. */
export class MergeError extends Error {
  /** played: the extra name has rated matches. teams: both are on a team that night. club: the night is another club's. */
  constructor(public reason: "played" | "teams" | "club", public night = "", public date = "") {
    super("Those names can't be merged yet.");
    this.name = "MergeError";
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
  const player: Omit<Player, "id"> = { name, nameKey: key, clubId, ratedMatches: 0, uid: null, createdBy: uid };
  const batch = writeBatch(db);
  batch.set(lock, { playerId: ref.id });
  batch.set(ref, { ...player, createdAt: serverTimestamp() });
  await commitWithLock(batch, lock);
  return { id: ref.id, ...player };
}

/**
 * Renames a player, keeping their ID, history and rating, and frees the old name. Any club's admins can: `clubId` is
 * the club you're renaming in. When `rawNickname` is given it also sets their nickname ("" removes it), and `details` the
 * side they play and male or female (null removes one), in one write. What isn't given stays as it is.
 * Uniqueness of a nickname is checked by the page (checkNickname), its format here and by the rules.
 */
export async function renamePlayer(p: Player, rawName: string, clubId: string, rawNickname?: string,
  details?: { side: Side | null; gender: Gender | null }): Promise<Player> {
  const name = validName(rawName);
  const key = nameKey(name);
  const ref = doc(db, "players", p.id);
  let nick: Record<string, unknown> = {};
  let nickname = p.nickname;
  if (rawNickname !== undefined) {
    const problem = nicknameFormatError(rawNickname);
    if (problem) throw new Error(problem);
    const next = tidyName(rawNickname);
    if (next !== (p.nickname ?? "")) {
      nick = { nickname: next || deleteField() };
      nickname = next || undefined;
    }
  }
  const after = (q: Player): Player => {
    const out = { ...q, name };
    if (nickname) out.nickname = nickname; else delete out.nickname;
    if (details?.side) out.side = details.side; else if (details) delete out.side;
    return out;
  };
  const batch = writeBatch(db);
  const more = { ...nick, ...(details && { side: details.side ?? deleteField() }) };
  if (details) {
    if (details.gender) batch.set(privateOf(p.id), { gender: details.gender });
    else batch.delete(privateOf(p.id));
  }
  if (key === p.nameKey) {
    batch.update(ref, { name, editedInClub: clubId, ...more });
    await batch.commit();
    return after(p);
  }
  const lock = nameLock(key);
  await ensureFree(lock);
  batch.delete(nameLock(p.nameKey));
  batch.set(lock, { playerId: p.id });
  batch.update(ref, { name, nameKey: key, editedInClub: clubId, ...more });
  await commitWithLock(batch, lock);
  return after({ ...p, nameKey: key });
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
  batch.delete(privateOf(p.id));
  batch.delete(doc(db, "players", p.id));
  await batch.commit();
}

/**
 * Two names that are one person become one player. `into` keeps their ID, matches and ranking, and gets the account, the
 * side and male or female that came with it, whatever else they're missing, and every place on a night (list and Paid tick,
 * team, request). Then `from` is deleted, which frees the name. Needs a connection: everything is read from the server.
 * It's several writes: what stops it is checked before the first, and `from` goes last, so after an interruption doing it
 * again finishes it. Returns the nights that changed.
 */
export async function mergePlayer(from: Pick<Player, "id">, into: Pick<Player, "id">, by: { uid: string; clubId: string; clubIds: string[] }): Promise<string[]> {
  const fresh = async (id: string) => ({ id, ...(await getDocFromServer(doc(db, "players", id))).data() }) as Player;
  const [a, b, privA, privB, nights, teams] = await fromServer(Promise.all([
    fresh(from.id), fresh(into.id), getDocFromServer(privateOf(from.id)), getDocFromServer(privateOf(into.id)),
    getDocsFromServer(collection(db, "tournaments")),
    getDocsFromServer(query(collectionGroup(db, "teams"), where("playerIds", "array-contains-any", [from.id, into.id]))),
  ]));
  if (!a.nameKey || !b.nameKey) throw new Error("One of the names isn't on the list any more.");
  if (a.ratedMatches > 0) throw new MergeError("played");
  if (a.uid && b.uid) throw new PlayerHasAccountError(b.id);

  // Every night `from` is on, and what `into` already has there.
  const rows = (await fromServer(Promise.all(nights.docs.map(async (d) => {
    const t = { id: d.id, ...d.data() } as Tournament;
    const mine = by.clubIds.includes(t.clubId);
    // Requests are only for the night's own organizers.
    const [entry, request] = await Promise.all([getDocFromServer(entryRef(t.id, a.id)), mine ? getDocFromServer(applicationRef(t.id, a.id)) : null]);
    const seats = teams.docs.filter((x) => x.ref.parent.parent!.id === t.id).map((x) => ({ ref: x.ref, ids: x.data().playerIds as string[] }));
    return { t, mine, entry, request, on: seats.filter((x) => x.ids.includes(a.id)), both: seats.some((x) => x.ids.includes(b.id)) };
  })))).filter((r) => r.entry.exists() || r.request?.exists() || r.on.length);
  for (const { t, mine, on, both } of rows) {
    if (!mine) throw new MergeError("club", t.name, t.date);
    if (on.length && both) throw new MergeError("teams", t.name, t.date);
  }

  // What they said about themselves when they signed up goes first; otherwise what the real player has stays.
  const pick = <T>(theirs: T | undefined, ours: T | undefined) => (a.uid ? theirs ?? ours : ours ?? theirs);
  const details = { side: pick(a.side, b.side), nickname: b.nickname ?? a.nickname };
  const gender = pick<Gender>(privA.data()?.gender, privB.data()?.gender);
  const first = writeBatch(db);
  first.update(doc(db, "players", b.id), { editedInClub: by.clubId, ...(details.side && { side: details.side }), ...(details.nickname && { nickname: details.nickname }) });
  if (gender) first.set(privateOf(b.id), { gender });
  await first.commit();

  if (a.uid) {
    const batch = writeBatch(db);
    batch.update(accountRef(a.uid), { playerId: b.id, decidedBy: by.uid, decidedAt: serverTimestamp() });
    batch.update(doc(db, "players", b.id), { uid: a.uid });
    batch.update(doc(db, "players", a.id), { uid: null });
    await batch.commit();
  }

  for (const { t, entry, request, on } of rows) {
    const there = await fromServer(getDocFromServer(entryRef(t.id, b.id)));
    const batch = writeBatch(db);
    if (entry.exists()) {
      const paid = entry.data().paid === true;
      if (!there.exists()) {
        batch.set(entryRef(t.id, b.id), { ...newEntry(t, by.uid), paid, addedAt: entry.data().addedAt ?? serverTimestamp() });
        batch.delete(applicationRef(t.id, b.id));
      } else if (paid && !there.data().paid) batch.update(entryRef(t.id, b.id), { paid, updatedBy: by.uid, updatedAt: serverTimestamp() });
      batch.delete(entryRef(t.id, a.id));
    }
    if (request?.exists()) {
      const d = request.data() as Application;
      if (!entry.exists() && !there.exists()) batch.set(applicationRef(t.id, b.id), { ...application(t, d.uid, d.status), askedAt: d.askedAt });
      batch.delete(applicationRef(t.id, a.id));
    }
    on.forEach((x) => batch.update(x.ref, { playerIds: x.ids.map((id) => (id === a.id ? b.id : id)) }));
    if (on.length) {
      batch.update(doc(db, "tournaments", t.id), { updatedAt: serverTimestamp() });
      markStale(batch, t);
    }
    await batch.commit();
  }
  await deletePlayer(a);
  return rows.map((r) => r.t.id);
}

/* ---------- Player accounts (accounts/{uid}) ---------- */

/** Male or female, readable only by organizers and that player. */
const privateOf = (playerId: string) => doc(db, "playerPrivate", playerId);
const accountRef = (uid: string) => doc(db, "accounts", uid);

/** Someone else's account is already that player. */
export class PlayerHasAccountError extends Error {
  constructor(public playerId: string) {
    super("That player already has an account.");
    this.name = "PlayerHasAccountError";
  }
}

/**
 * Signs up, or changes a request that hasn't been approved: who they say they are (a player on the list, or a new `name`),
 * male or female, the side they play, and the night they came from. An organizer decides.
 */
export async function askForAccount(user: Pick<User, "uid" | "displayName" | "email">,
  o: { playerId: string | null; name: string | null; gender: Gender; side: Side; tid: string | null }): Promise<void> {
  await setDoc(accountRef(user.uid), {
    displayName: (user.displayName ?? "").slice(0, 100), email: user.email ?? "", status: "waiting",
    playerId: o.playerId, name: o.playerId ? null : validName(o.name ?? ""), gender: o.gender, side: o.side, tid: o.tid, askedAt: serverTimestamp(),
  });
}

/** Takes the request back. */
export const withdrawAccount = (uid: string): Promise<void> => deleteDoc(accountRef(uid));

/**
 * Makes an account a player, in one write: the player they asked for, `o.playerId` when the organizer knows better, or a new
 * one on the shared list. With the `night` they came from: `add` puts them on its list, else they keep their place in its queue.
 * Returns the player's id. Throws NameTakenError (a new name someone has) or PlayerHasAccountError.
 */
export async function approveAccount(a: Account, by: { uid: string; clubId: string }, o: { playerId?: string; night?: NightClub; add?: boolean } = {}): Promise<string> {
  const batch = writeBatch(db);
  const known = o.playerId ?? a.playerId;
  const ref = known ? doc(db, "players", known) : doc(collection(db, "players"));
  let lock: DocumentReference | null = null;
  if (known) {
    const p = await fromServer(getDocFromServer(ref));
    if (p.data()?.uid) throw new PlayerHasAccountError(known);
    batch.update(ref, { uid: a.id, ...(a.side && { side: a.side }) });
  } else {
    const name = validName(a.name ?? "");
    const key = nameKey(name);
    lock = nameLock(key);
    await ensureFree(lock);
    const player: Omit<Player, "id"> = { name, nameKey: key, clubId: by.clubId, ratedMatches: 0, uid: a.id, createdBy: by.uid, ...(a.side && { side: a.side }) };
    batch.set(lock, { playerId: ref.id });
    batch.set(ref, { ...player, createdAt: serverTimestamp() });
  }
  batch.update(accountRef(a.id), {
    status: "approved", playerId: ref.id, name: null, gender: deleteField(), side: deleteField(), decidedBy: by.uid, decidedAt: serverTimestamp(),
  });
  if (a.gender) batch.set(privateOf(ref.id), { gender: a.gender });
  if (o.night && o.add) addEntriesTo(batch, o.night, [ref.id], by.uid);
  else if (o.night) batch.set(applicationRef(o.night.id, ref.id), { uid: a.id, clubId: o.night.clubId, tid: o.night.id, status: "applied", askedAt: a.askedAt });
  if (lock) await commitWithLock(batch, lock);
  else await batch.commit();
  return ref.id;
}

/** Says no. They can fix what's wrong and send it again. */
export const refuseAccount = (a: Pick<Account, "id">, uid: string): Promise<void> =>
  updateDoc(accountRef(a.id), { status: "refused", decidedBy: uid, decidedAt: serverTimestamp() });

/** Takes the account off a player, who stays on the list with their matches and ranking. The person can sign up again. */
export async function disconnectAccount(p: Pick<Player, "id" | "uid">): Promise<void> {
  if (!p.uid) return;
  const batch = writeBatch(db);
  batch.delete(accountRef(p.uid));
  batch.update(doc(db, "players", p.id), { uid: null });
  await batch.commit();
}

/** A player changes their own side, or male or female. */
export async function saveDetails(playerId: string, o: { side?: Side; gender?: Gender }): Promise<void> {
  const batch = writeBatch(db);
  if (o.side) batch.update(doc(db, "players", playerId), { side: o.side });
  if (o.gender) batch.set(privateOf(playerId), { gender: o.gender });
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
  teamPlayers?: Record<string, string[]>; // "A1" → player ids; seats not listed start empty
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
    const team: Omit<Team, "id"> = { group: id[0] as Team["group"], slot: Number(id.slice(1)), name: "", playerIds: input.teamPlayers?.[id] ?? [] };
    batch.set(doc(db, "tournaments", tRef.id, "teams", id), team);
  });
  freshMatches(t, t.teamsPerGroup).forEach(({ id, ...m }) => batch.set(doc(db, "tournaments", tRef.id, "matches", id), m));
  await batch.commit();
  return tRef.id;
}

/** A night as the writes below need it. A bare id means "not finalized" (nothing to mark stale). */
export type NightRef = Pick<Tournament, "id" | "date" | "finalizedAt">;
const nightOf = (t: string | NightRef): NightRef => (typeof t === "string" ? { id: t, date: "" } : t);

/** ratings/state: { stale: { [tid]: date the ratings must be replayed from } }. Public read. */
const ratingsState = () => doc(db, "ratings", "state");
/** On a finalized night, notes that the ratings need replaying from `from` (no read, so it works offline). */
function markStale(batch: ReturnType<typeof writeBatch>, t: NightRef, from = t.date) {
  if (t.finalizedAt == null) return;
  batch.set(ratingsState(), { stale: { [t.id]: from } }, { merge: true });
}

export async function updateTournament(t: string | NightRef, patch: Partial<Pick<Tournament, "name" | "date" | "startTime" | "matchMinutes">>) {
  const n = nightOf(t);
  const batch = writeBatch(db);
  batch.update(doc(db, "tournaments", n.id), { ...patch, updatedAt: serverTimestamp() });
  // The date and start time set the replay order; the earlier date is where the replay must start.
  if ((patch.date && patch.date !== n.date) || patch.startTime) markStale(batch, n, patch.date && patch.date < n.date ? patch.date : n.date);
  await batch.commit();
}

/** A list record reads its player: a batch reads at most 20 documents, so a long list is added in parts first. */
export const ENTRY_BATCH = 8;

/**
 * Sets the players of the seats given. Scores stay; an old typed name stays too (players win).
 * `addToList`: picked players who aren't on the night's list yet, added (not paid) with the teams.
 */
export async function saveTeamPlayers(t: string | NightRef, seats: Record<string, string[]>, addToList?: { clubId: string; uid: string; ids: string[] }) {
  const n = nightOf(t);
  const add = addToList?.ids ?? [];
  const night = { id: n.id, clubId: addToList?.clubId ?? "" };
  if (add.length > ENTRY_BATCH) {
    for (let i = 0; i < add.length; i += ENTRY_BATCH) {
      const part = writeBatch(db);
      addEntriesTo(part, night, add.slice(i, i + ENTRY_BATCH), addToList!.uid);
      await part.commit();
    }
  }
  const batch = writeBatch(db);
  if (add.length && add.length <= ENTRY_BATCH) addEntriesTo(batch, night, add, addToList!.uid);
  Object.entries(seats).forEach(([id, playerIds]) => batch.update(doc(db, "tournaments", n.id, "teams", id), { playerIds }));
  batch.update(doc(db, "tournaments", n.id), { updatedAt: serverTimestamp() });
  markStale(batch, n);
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
  t: string | NightRef,
  m: Match,
  side: 1 | 2,
  value: number | null,
  uid: string,
  teams?: [string | null, string | null],
) {
  const n = nightOf(t);
  const patch: Record<string, any> = { [`score${side}`]: value, updatedBy: uid };
  if (m.stage !== "group" && teams) { patch.team1 = teams[0]; patch.team2 = teams[1]; }
  const batch = writeBatch(db);
  batch.update(doc(db, "tournaments", n.id, "matches", m.id), patch);
  markStale(batch, n);
  await batch.commit();
}

export async function saveTiebreak(t: string | NightRef, m: Match, winner: 1 | 2, uid: string) {
  const n = nightOf(t);
  const batch = writeBatch(db);
  batch.update(doc(db, "tournaments", n.id, "matches", m.id), { tiebreakWinner: winner, updatedBy: uid });
  markStale(batch, n);
  await batch.commit();
}

/* ---------- The night's players (tournaments/{tid}/entries/{playerId}) ---------- */

type NightClub = Pick<Tournament, "id" | "clubId">;
const entryRef = (tid: string, playerId: string) => doc(db, "tournaments", tid, "entries", playerId);
const newEntry = (t: NightClub, uid: string): Omit<Entry, "id"> => ({
  paid: false, clubId: t.clubId, tid: t.id, addedBy: uid, addedAt: serverTimestamp(),
});

/** Puts a player on the night's list, not paid; that also answers their request. A player already on it keeps their record and Paid tick. */
export async function addEntry(t: NightClub, playerId: string, uid: string): Promise<void> {
  const ref = entryRef(t.id, playerId);
  try {
    const batch = writeBatch(db);
    addEntriesTo(batch, t, [playerId], uid);
    await batch.commit();
  } catch (e: any) {
    // The rules refuse overwriting a record; someone may have added them first.
    if (e?.code === "permission-denied" && (await getDoc(ref).catch(() => null))?.exists()) return;
    throw e;
  }
}

/** The same records, into a batch the caller commits. */
export function addEntriesTo(batch: ReturnType<typeof writeBatch>, t: NightClub, playerIds: string[], uid: string): void {
  playerIds.forEach((id) => {
    batch.set(entryRef(t.id, id), newEntry(t, uid));
    batch.delete(applicationRef(t.id, id));
  });
}

/** Ticks or unticks Paid. One write with no read, so it queues offline. */
export async function setEntryPaid(t: Pick<Tournament, "id">, playerId: string, paid: boolean, uid: string): Promise<void> {
  await updateDoc(entryRef(t.id, playerId), { paid, updatedBy: uid, updatedAt: serverTimestamp() });
}

/** Takes a player off the night's list and off any team (the team's scores stay). */
export async function removeEntry(t: Tournament, playerId: string, teams: Team[]): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(entryRef(t.id, playerId));
  const on = teams.filter((x) => x.playerIds?.includes(playerId));
  on.forEach((x) => batch.update(doc(db, "tournaments", t.id, "teams", x.id), { playerIds: x.playerIds!.filter((p) => p !== playerId) }));
  if (on.length) {
    batch.update(doc(db, "tournaments", t.id), { updatedAt: serverTimestamp() });
    markStale(batch, t);
  }
  await batch.commit();
}

/** Adds a new name to the shared player list, then to the night's list. Needs a connection. */
export async function addPlayerToNight(t: NightClub, uid: string, name: string): Promise<Player> {
  const p = await addPlayer(t.clubId, uid, name);
  await addEntry(t, p.id, uid);
  return p;
}

/* ---------- Asking for a place (tournaments/{tid}/applications/{playerId}) ---------- */

const applicationRef = (tid: string, playerId: string) => doc(db, "tournaments", tid, "applications", playerId);
const application = (t: NightClub, uid: string, status: Application["status"]) => ({ uid, clubId: t.clubId, tid: t.id, status, askedAt: serverTimestamp() });

/** Opens or closes registration: whether players may ask to join. */
export const setRegistration = (t: Pick<Tournament, "id">, open: boolean): Promise<void> =>
  updateDoc(doc(db, "tournaments", t.id), { registration: open ? "open" : deleteField() });

/** A player asks for a place. An organizer confirms it (addEntry). */
export const applyToNight = (t: NightClub, playerId: string, uid: string): Promise<void> =>
  setDoc(applicationRef(t.id, playerId), application(t, uid, "applied"));

/** The player takes the request back before it's answered. */
export const takeBackApplication = (t: Pick<Tournament, "id">, playerId: string): Promise<void> => deleteDoc(applicationRef(t.id, playerId));

/** Not this time. The player can't ask again for this night; an organizer can still confirm them. */
export const declineApplication = (t: Pick<Tournament, "id">, playerId: string, uid: string): Promise<void> =>
  updateDoc(applicationRef(t.id, playerId), { status: "declined", decidedBy: uid, decidedAt: serverTimestamp() });

/** A confirmed player who hasn't paid gives up their place. It leaves a note, so organizers see who dropped out. */
export async function leaveNight(t: NightClub, playerId: string, uid: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(entryRef(t.id, playerId));
  batch.set(applicationRef(t.id, playerId), application(t, uid, "left"));
  await batch.commit();
}

/** Deletes the night's teams, matches, requests and the tournament. Its list (entries) stays, for the money records. */
export async function deleteTournament(tid: string) {
  const batch = writeBatch(db);
  const [teams, matches, asked] = await Promise.all([
    getDocs(collection(db, "tournaments", tid, "teams")),
    getDocs(collection(db, "tournaments", tid, "matches")),
    getDocs(collection(db, "tournaments", tid, "applications")),
  ]);
  asked.forEach((d) => batch.delete(d.ref));
  teams.forEach((d) => batch.delete(d.ref));
  matches.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, "tournaments", tid));
  await batch.commit();
}

/* ---------- Ratings ---------- */

/** Counts the night's scored matches for the ratings, then replays from its date (see recalculate). */
export async function finalizeNight(t: Tournament): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, "tournaments", t.id), { finalizedAt: serverTimestamp() });
  batch.set(ratingsState(), { stale: { [t.id]: t.date } }, { merge: true });
  await batch.commit();
  await recalculate();
}

/** Takes the night back out of the ratings: it can then be edited, reset or deleted again. */
export async function undoFinalize(t: Tournament): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, "tournaments", t.id), { finalizedAt: deleteField() });
  batch.set(ratingsState(), { stale: { [t.id]: t.date } }, { merge: true });
  await batch.commit();
  await recalculate();
}

/** One write of a recalculation, in the order they must be committed. */
export type Op = { kind: "set" | "update" | "delete"; path: string[]; data?: Record<string, unknown> };

/**
 * Reads, from the server, everything a replay from the earliest stale date needs (every club's
 * finalized nights from that date, the events stored from it, every player's rating) and returns the
 * writes in a safe order: events, then players, then obsolete events, then the stale marks it read.
 * Event ids are fixed, so running the same writes again (after an interruption) gives the same result.
 */
export async function planRecalculation(): Promise<Op[]> {
  // This device's own edits (a score just typed) must be on the server before it's read,
  // or the replay would use the old score and still clear the night's stale mark.
  await fromServer(waitForPendingWrites(db));
  const state = await fromServer(getDocFromServer(ratingsState()));
  const stale: Record<string, string> = (state.exists() && state.data().stale) || {};
  const dates = Object.values(stale).filter((d) => typeof d === "string" && d).sort();
  if (!dates.length) return [];
  const from = dates[0];

  const [tours, stored, people] = await Promise.all([
    fromServer(getDocsFromServer(query(collection(db, "tournaments"), where("date", ">=", from)))),
    fromServer(getDocsFromServer(query(collectionGroup(db, "ratingEvents"), where("date", ">=", from)))),
    fromServer(getDocsFromServer(collection(db, "players"))),
  ]);
  const finalized = tours.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament).filter((t) => t.finalizedAt != null);
  const nights = await Promise.all(finalized.map(async (t) => {
    const [teams, matches] = await Promise.all([
      fromServer(getDocsFromServer(collection(db, "tournaments", t.id, "teams"))),
      fromServer(getDocsFromServer(collection(db, "tournaments", t.id, "matches"))),
    ]);
    return {
      t,
      teams: teams.docs.map((d) => ({ id: d.id, ...d.data() }) as Team),
      matches: matches.docs.map((d) => ({ id: d.id, ...d.data() }) as Match),
    };
  }));
  const existing = stored.docs.map((d) => ({ ...d.data(), playerId: d.ref.parent.parent!.id }) as StoredEvent);
  const players: Ratings = {};
  const totals: Record<string, number> = {};
  people.forEach((d) => { players[d.id] = d.data().ratings ?? {}; totals[d.id] = d.data().ratedMatches ?? 0; });

  const out = replay({ from, nights, existing, players });
  const ops: Op[] = out.events.map(({ playerId, ...e }) => ({ kind: "set" as const, path: ["players", playerId, "ratingEvents", eventId(e.tid, e.matchId)], data: e as unknown as Record<string, unknown> }));
  for (const [id, clubs] of Object.entries(out.players)) {
    const now = players[id];
    if (!now) continue; // a player deleted since their matches were rated
    const data: Record<string, unknown> = {};
    for (const [club, s] of Object.entries(clubs)) {
      if (now[club]?.rating !== s.rating || now[club]?.ratedMatches !== s.ratedMatches) data[`ratings.${club}`] = s;
    }
    // The total across clubs (only for the delete guard).
    const total = Object.values({ ...now, ...clubs }).reduce((n, s) => n + s.ratedMatches, 0);
    if (Object.keys(data).length || total !== totals[id]) ops.push({ kind: "update", path: ["players", id], data: { ...data, ratedMatches: total } });
  }
  for (const o of out.obsolete) ops.push({ kind: "delete", path: ["players", o.playerId, "ratingEvents", o.id] });
  ops.push({ kind: "update", path: ["ratings", "state"], data: Object.fromEntries(Object.keys(stale).map((tid) => [`stale.${tid}`, deleteField()])) });
  return ops;
}

/** Commits the writes in order, `chunk` at a time (Firestore allows 500 per batch). */
export async function commitOps(ops: Op[], chunk = 450): Promise<void> {
  for (let i = 0; i < ops.length; i += chunk) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + chunk)) {
      const ref = doc(db, op.path.join("/"));
      if (op.kind === "set") batch.set(ref, op.data!);
      else if (op.kind === "update") batch.update(ref, op.data as Record<string, any>);
      else batch.delete(ref);
    }
    await batch.commit();
  }
}

/** Brings every rating up to date with the finalized nights. Returns how many events it wrote. */
export async function recalculate(chunk = 450): Promise<number> {
  const ops = await planRecalculation();
  await commitOps(ops, chunk);
  return ops.filter((o) => o.kind === "set").length;
}
