import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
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
import type { Match, Team, TeamsPerGroup, Tournament } from "../lib/types";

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
}

/**
 * Called after sign-in. Records the user, then finds their club:
 * 1) the club saved on their user record, or
 * 2) a pending invite for their email, which makes them an admin.
 */
export async function loadMembership(user: User): Promise<Membership | null> {
  const userRef = doc(db, "users", user.uid);
  const userSnap = await getDoc(userRef);
  const base = { displayName: user.displayName ?? "", email: (user.email ?? "").toLowerCase(), photoUrl: user.photoURL ?? "" };
  if (!userSnap.exists()) await setDoc(userRef, { ...base, createdAt: serverTimestamp() });
  else await updateDoc(userRef, base);

  const clubId = userSnap.data()?.clubId as string | undefined;
  if (clubId) {
    const adminSnap = await getDoc(doc(db, "clubs", clubId, "admins", user.uid));
    if (adminSnap.exists()) {
      const club = await getDoc(doc(db, "clubs", clubId));
      return { clubId, clubName: club.data()?.name ?? "My club", role: adminSnap.data().role };
    }
  }
  const email = (user.email ?? "").toLowerCase();
  if (email) {
    const invite = await getDoc(doc(db, "invites", email));
    if (invite.exists()) {
      const { clubId: inviteClub, role } = invite.data() as { clubId: string; role: "admin" };
      const batch = writeBatch(db);
      batch.set(doc(db, "clubs", inviteClub, "admins", user.uid), {
        role, email, displayName: user.displayName ?? "", addedAt: serverTimestamp(),
      });
      batch.update(userRef, { clubId: inviteClub });
      batch.delete(doc(db, "invites", email));
      await batch.commit();
      const club = await getDoc(doc(db, "clubs", inviteClub));
      return { clubId: inviteClub, clubName: club.data()?.name ?? "My club", role };
    }
  }
  return null;
}

/** Not offered in the app: firestore.rules refuse new clubs (invite-only). Kept for a future second club. */
export async function createClub(user: User, name: string): Promise<Membership> {
  const clubRef = doc(collection(db, "clubs"));
  const batch = writeBatch(db);
  batch.set(clubRef, { name, ownerUid: user.uid, createdAt: serverTimestamp() });
  batch.set(doc(db, "clubs", clubRef.id, "admins", user.uid), {
    role: "owner", email: (user.email ?? "").toLowerCase(), displayName: user.displayName ?? "", addedAt: serverTimestamp(),
  });
  batch.update(doc(db, "users", user.uid), { clubId: clubRef.id });
  await batch.commit();
  return { clubId: clubRef.id, clubName: name, role: "owner" };
}

export async function inviteAdmin(clubId: string, email: string, invitedBy: string) {
  const key = email.trim().toLowerCase();
  await setDoc(doc(db, "invites", key), { clubId, role: "admin", email: key, invitedBy, createdAt: serverTimestamp() });
}

export const cancelInvite = (email: string) => deleteDoc(doc(db, "invites", email));
export const removeAdmin = (clubId: string, uid: string) => deleteDoc(doc(db, "clubs", clubId, "admins", uid));

/* ---------------- Tournaments ---------------- */

export interface NewTournament {
  name: string;
  date: string;
  startTime: string;
  matchMinutes: number;
  teamsPerGroup: TeamsPerGroup;
  teamNames: Record<string, string>; // "A1" → name
}

export async function createTournament(clubId: string, uid: string, input: NewTournament): Promise<string> {
  const tRef = doc(collection(db, "tournaments"));
  const t: Omit<Tournament, "id"> = {
    clubId,
    name: input.name.trim() || "Padel Night",
    date: input.date,
    startTime: input.startTime,
    matchMinutes: input.matchMinutes,
    courts: 4,
    teamsPerGroup: input.teamsPerGroup,
    knockoutCourts: { sf1: 2, sf2: 3, final: 2 },
    status: "active",
    createdBy: uid,
  };
  const batch = writeBatch(db);
  batch.set(tRef, { ...t, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  GROUPS.forEach((g) =>
    [1, 2, 3, 4, 5].forEach((slot) => {
      const id = `${g}${slot}`;
      const team: Omit<Team, "id"> = { group: g, slot, name: (input.teamNames[id] ?? "").trim() };
      batch.set(doc(db, "tournaments", tRef.id, "teams", id), team);
    }),
  );
  buildMatches(t).forEach(({ id, ...m }) => batch.set(doc(db, "tournaments", tRef.id, "matches", id), m));
  await batch.commit();
  return tRef.id;
}

export async function updateTournament(id: string, patch: Partial<Pick<Tournament, "name" | "date" | "startTime" | "matchMinutes">>) {
  await updateDoc(doc(db, "tournaments", id), { ...patch, updatedAt: serverTimestamp() });
}

export async function saveTeamNames(tid: string, names: Record<string, string>) {
  const batch = writeBatch(db);
  Object.entries(names).forEach(([id, name]) => batch.update(doc(db, "tournaments", tid, "teams", id), { name: name.trim() }));
  batch.update(doc(db, "tournaments", tid), { updatedAt: serverTimestamp() });
  await batch.commit();
}

/** Clears every name and score (a new tournament on the same page). */
export async function resetTeams(t: Tournament) {
  const batch = writeBatch(db);
  GROUPS.forEach((g) => [1, 2, 3, 4, 5].forEach((s) => batch.update(doc(db, "tournaments", t.id, "teams", `${g}${s}`), { name: "" })));
  await replaceMatches(t, t.teamsPerGroup, batch);
}

/** Switching 8 ↔ 10 teams rebuilds the schedule; scores are cleared, names kept. */
export async function setFormat(t: Tournament, n: TeamsPerGroup) {
  const batch = writeBatch(db);
  batch.update(doc(db, "tournaments", t.id), { teamsPerGroup: n });
  await replaceMatches(t, n, batch);
}

export async function clearScores(t: Tournament) {
  await replaceMatches(t, t.teamsPerGroup, writeBatch(db));
}

async function replaceMatches(t: Tournament, n: TeamsPerGroup, batch: ReturnType<typeof writeBatch>) {
  const existing = await getDocs(collection(db, "tournaments", t.id, "matches"));
  existing.forEach((d) => batch.delete(d.ref));
  buildMatches({ teamsPerGroup: n, knockoutCourts: t.knockoutCourts }).forEach(({ id, ...m }) =>
    batch.set(doc(db, "tournaments", t.id, "matches", id), m),
  );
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
