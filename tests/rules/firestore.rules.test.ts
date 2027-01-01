/**
 * Security rules tests: run the app's real Firestore code (src/data/api.ts)
 * against the Firestore emulator as different people.
 *
 *   npm run test:rules
 *
 * Needs Java (the emulator is a .jar). Uses the offline "demo-" project, so
 * nothing touches a real Firebase project.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import type { Account, Match, Player, Team, Tournament } from "../../src/lib/types";
import { CUP_SEATS } from "../../src/lib/cup";
import { replay, type Ratings, type Standing } from "../../src/lib/rating";

// api.ts imports `db` from src/firebase. Swap it for the emulator connection
// of whoever is "signed in" in the current test step.
const h = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../../src/firebase", () => ({
  get db() { return h.db; },
  auth: {},
}));
const api = await import("../../src/data/api");

interface Person { uid: string; email: string; displayName: string }
const OMAR: Person = { uid: "omar", email: "omar@example.com", displayName: "Omar" };
// Mixed case on purpose: Google can return it, invites are keyed lower-case.
const SARA: Person = { uid: "sara", email: "Sara@Example.com", displayName: "Sara" };
const EVE: Person = { uid: "eve", email: "eve@example.com", displayName: "Eve" };

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-x3-padel",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});
afterAll(() => env?.cleanup());
beforeEach(() => env.clearFirestore());

/** Act as a signed-in person. Returns their Firestore; api.ts uses it too. */
function as(p: Person): Firestore {
  h.db = env.authenticatedContext(p.uid, { email: p.email, email_verified: true }).firestore();
  return h.db as Firestore;
}
/** Act as someone with only the tournament link (not signed in). */
function asGuest(): Firestore {
  h.db = env.unauthenticatedContext().firestore();
  return h.db as Firestore;
}
const user = (p: Person) => ({ uid: p.uid, email: p.email, displayName: p.displayName, photoURL: null }) as any;

/** Read without rules, to check what actually got stored. */
async function peek<T = any>(path: string): Promise<T | undefined> {
  let out: T | undefined;
  await env.withSecurityRulesDisabled(async (ctx) => {
    const s = await getDoc(doc(ctx.firestore() as unknown as Firestore, path));
    out = s.exists() ? (s.data() as T) : undefined;
  });
  return out;
}
async function count(path: string): Promise<number> {
  let n = 0;
  await env.withSecurityRulesDisabled(async (ctx) => {
    n = (await getDocs(collection(ctx.firestore() as unknown as Firestore, path))).size;
  });
  return n;
}

/**
 * The app is invite-only: clubs aren't created from it. Set one up directly
 * (the way SH-Court exists in production) with `p` as owner, then `p` signs in.
 */
async function startClub(p: Person, name = "X3 Padel"): Promise<string> {
  const clubId = `club-${p.uid}`;
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(db, "clubs", clubId), { name, ownerUid: p.uid });
    await setDoc(doc(db, "clubs", clubId, "admins", p.uid), { role: "owner", email: p.email.toLowerCase(), displayName: p.displayName });
    await setDoc(doc(db, "users", p.uid), { clubId, email: p.email.toLowerCase(), displayName: p.displayName });
  });
  as(p);
  expect((await api.loadMemberships(user(p))).current).toEqual({ clubId, clubName: name, role: "owner", finances: false });
  return clubId;
}
/** Owner invites `p`, then `p` signs in and becomes an admin. */
async function addAdmin(owner: Person, clubId: string, p: Person) {
  as(owner);
  await api.inviteAdmin(clubId, p.email, owner.uid);
  as(p);
  const m = (await api.loadMemberships(user(p))).current;
  expect(m).toMatchObject({ clubId, role: "admin" });
}
const newTournament = (teamsPerGroup: 4 | 5) => ({
  name: "Thursday night",
  date: "2026-12-10",
  startTime: "21:00",
  matchMinutes: 20,
  teamsPerGroup,
  teamPlayers: {} as Record<string, string[]>,
});
async function loadTournament(db: Firestore, tid: string): Promise<Tournament> {
  const s = await getDoc(doc(db, "tournaments", tid));
  return { id: s.id, ...(s.data() as Omit<Tournament, "id">) };
}
async function loadMatch(db: Firestore, tid: string, id: string): Promise<Match> {
  const s = await getDoc(doc(db, "tournaments", tid, "matches", id));
  return { id: s.id, ...(s.data() as Omit<Match, "id">) };
}

/* ------------------------------------------------------------------ */

describe("user records", () => {
  it("first sign-in creates your record and later sign-ins update it", async () => {
    as(OMAR);
    await assertSucceeds(api.loadMemberships(user(OMAR)));
    await assertSucceeds(api.loadMemberships(user(OMAR)));
    expect(await peek("users/omar")).toMatchObject({ email: "omar@example.com" });
  });

  it("nobody else can read or write your record", async () => {
    as(OMAR);
    await api.loadMemberships(user(OMAR));
    const eve = as(EVE);
    await assertFails(getDoc(doc(eve, "users/omar")));
    await assertFails(setDoc(doc(eve, "users/omar"), { clubId: "x" }));
    await assertFails(getDoc(doc(asGuest(), "users/omar")));
  });
});

describe("clubs and the owner", () => {
  it("nobody can start a new club from the app, not even an existing owner (invite-only)", async () => {
    await startClub(OMAR);
    as(EVE);
    expect((await api.loadMemberships(user(EVE))).current).toBeNull(); // signed in, but nothing to manage
    await assertFails(api.createClub(user(EVE), "Eve's club"));
    as(OMAR);
    await assertFails(api.createClub(user(OMAR), "Second club"));
  });

  it("you can't create a club in someone else's name", async () => {
    const eve = as(EVE);
    await assertFails(setDoc(doc(eve, "clubs/fake"), { name: "Fake", ownerUid: "omar" }));
  });

  it("you can't make yourself owner or admin of someone else's club", async () => {
    const clubId = await startClub(OMAR);
    const eve = as(EVE);
    await assertFails(setDoc(doc(eve, "clubs", clubId, "admins", "eve"), { role: "owner", email: EVE.email }));
    await assertFails(setDoc(doc(eve, "clubs", clubId, "admins", "eve"), { role: "admin", email: EVE.email }));
  });

  it("only the club's admins can see the club and its admin list", async () => {
    const clubId = await startClub(OMAR);
    const eve = as(EVE);
    await assertFails(getDoc(doc(eve, "clubs", clubId)));
    await assertFails(getDocs(collection(eve, "clubs", clubId, "admins")));
    await assertFails(getDoc(doc(eve, "clubs", clubId, "admins", "omar")));
    await assertSucceeds(getDoc(doc(eve, "clubs", clubId, "admins", "eve"))); // own record only: "not an admin"
    await assertFails(getDoc(doc(asGuest(), "clubs", clubId)));
    const omar = as(OMAR);
    await assertSucceeds(getDocs(collection(omar, "clubs", clubId, "admins")));
  });

  it("the owner can rename the club but can't hand it away; others can't edit it", async () => {
    const clubId = await startClub(OMAR);
    const omar = as(OMAR);
    await assertSucceeds(updateDoc(doc(omar, "clubs", clubId), { name: "X3" }));
    await assertFails(updateDoc(doc(omar, "clubs", clubId), { ownerUid: "eve" }));
    const eve = as(EVE);
    await assertFails(updateDoc(doc(eve, "clubs", clubId), { name: "Mine now" }));
  });
});

describe("admin invites", () => {
  it("an invited person becomes an admin the first time they sign in", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    await assertSucceeds(api.inviteAdmin(clubId, "  Sara@Example.com ", OMAR.uid));
    expect(await peek("invites/sara@example.com")).toMatchObject({ clubId, role: "admin" });

    as(SARA);
    expect((await api.loadMemberships(user(SARA))).current).toEqual({ clubId, clubName: "X3 Padel", role: "admin", finances: false });
    expect(await peek("invites/sara@example.com")).toBeUndefined();
    expect(await peek(`clubs/${clubId}/admins/sara`)).toMatchObject({ role: "admin" });
    // Next sign-in finds the club through the user record.
    expect((await api.loadMemberships(user(SARA))).current).toEqual({ clubId, clubName: "X3 Padel", role: "admin", finances: false });
  });

  it("people outside the club can't invite to it", async () => {
    const clubId = await startClub(OMAR);
    as(EVE);
    await assertFails(api.inviteAdmin(clubId, "friend@example.com", EVE.uid));
  });

  it("you can't join a club without an invite, or with another club's invite", async () => {
    const club1 = await startClub(OMAR);
    const club2 = await startClub(EVE, "Other club");
    as(OMAR);
    await api.inviteAdmin(club1, SARA.email, OMAR.uid);
    const sara = as(SARA);
    await assertFails(setDoc(doc(sara, "clubs", club2, "admins", "sara"), { role: "admin", email: "sara@example.com" }));
    const stranger = as({ uid: "x", email: "x@example.com", displayName: "X" });
    await assertFails(setDoc(doc(stranger, "clubs", club1, "admins", "x"), { role: "admin", email: "x@example.com" }));
  });

  it("an invite can't make someone owner, and invite keys must be lower-case", async () => {
    const clubId = await startClub(OMAR);
    const omar = as(OMAR);
    await assertFails(setDoc(doc(omar, "invites/a@example.com"), { clubId, role: "owner" }));
    await assertFails(setDoc(doc(omar, "invites/A@example.com"), { clubId, role: "admin" }));
  });

  it("admins see their club's pending invites; others don't", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    await api.inviteAdmin(clubId, "a@example.com", OMAR.uid);
    const q = (db: Firestore) => getDocs(query(collection(db, "invites"), where("clubId", "==", clubId)));
    await assertSucceeds(q(as(OMAR)));
    await assertFails(q(as(EVE)));
  });

  it("an admin can send the same invite again", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    await api.inviteAdmin(clubId, "a@example.com", OMAR.uid);
    await assertSucceeds(api.inviteAdmin(clubId, "a@example.com", OMAR.uid));
    const omar = as(OMAR);
    await assertFails(setDoc(doc(omar, "invites/a@example.com"), { clubId, role: "owner" }));
  });

  it("another club can't take over a pending invite", async () => {
    const club1 = await startClub(OMAR);
    const club2 = await startClub(EVE, "Other club");
    as(OMAR);
    await api.inviteAdmin(club1, "a@example.com", OMAR.uid);
    as(EVE);
    await assertFails(api.inviteAdmin(club2, "a@example.com", EVE.uid));
    expect(await peek("invites/a@example.com")).toMatchObject({ clubId: club1 });
  });

  it("admins can cancel an invite; others can't", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    await api.inviteAdmin(clubId, "a@example.com", OMAR.uid);
    as(EVE);
    await assertFails(api.cancelInvite("a@example.com"));
    as(OMAR);
    await assertSucceeds(api.cancelInvite("a@example.com"));
  });
});

describe("removing admins", () => {
  it("the owner can remove an admin, who then can't edit anything", async () => {
    const clubId = await startClub(OMAR);
    await addAdmin(OMAR, clubId, SARA);
    as(OMAR);
    const tid = await api.createTournament(clubId, OMAR.uid, newTournament(4));
    await assertSucceeds(api.removeAdmin(clubId, "sara"));

    const sara = as(SARA);
    const m = await loadMatch(sara, tid, "A-r0-0");
    await assertFails(api.saveScore(tid, m, 1, 6, "sara"));
  });

  it("a removed admin can still sign in, and lands on club setup", async () => {
    const clubId = await startClub(OMAR);
    await addAdmin(OMAR, clubId, SARA);
    as(OMAR);
    await api.removeAdmin(clubId, "sara");
    as(SARA);
    expect((await api.loadMemberships(user(SARA))).current).toBeNull();
  });

  it("a removed admin who is invited again gets back in", async () => {
    const clubId = await startClub(OMAR);
    await addAdmin(OMAR, clubId, SARA);
    as(OMAR);
    await api.removeAdmin(clubId, "sara");
    await addAdmin(OMAR, clubId, SARA);
  });

  it("an admin can leave, but can't remove others; nobody can remove the owner", async () => {
    const clubId = await startClub(OMAR);
    await addAdmin(OMAR, clubId, SARA);
    await addAdmin(OMAR, clubId, { uid: "ali", email: "ali@example.com", displayName: "Ali" });
    as(SARA);
    await assertFails(api.removeAdmin(clubId, "ali"));
    await assertFails(api.removeAdmin(clubId, "omar"));
    await assertSucceeds(api.removeAdmin(clubId, "sara"));
    as(OMAR);
    await assertFails(api.removeAdmin(clubId, "omar"));
  });
});

describe("tournaments", () => {
  for (const n of [4, 5] as const) {
    it(`an admin creates a ${n * 2}-team tournament with all its teams and matches`, async () => {
      const clubId = await startClub(OMAR);
      as(OMAR);
      const tid = await assertSucceeds(api.createTournament(clubId, OMAR.uid, newTournament(n)));
      expect(await count(`tournaments/${tid}/teams`)).toBe(10);
      expect(await count(`tournaments/${tid}/matches`)).toBe(n === 4 ? 15 : 23);
    });
  }

  it("an admin creates, resets and clears a 12-team cup; outsiders can't create one", async () => {
    const clubId = await startClub(OMAR);
    const omar = as(OMAR);
    const tid = await assertSucceeds(api.createTournament(clubId, OMAR.uid, {
      ...newTournament(4), format: "cup12", teamPlayers: { D3: ["p1", "p2"] } }));
    expect(await peek(`tournaments/${tid}`)).toMatchObject({ format: "cup12", teamsPerGroup: 3 });
    expect(await count(`tournaments/${tid}/teams`)).toBe(12);
    expect(await count(`tournaments/${tid}/matches`)).toBe(19);
    expect(await peek(`tournaments/${tid}/teams/D3`)).toMatchObject({ group: "D", slot: 3, playerIds: ["p1", "p2"] });
    expect(await peek(`tournaments/${tid}/matches/QF2`)).toMatchObject({ stage: "quarter", court: 2, placeholder1: "1st Group C" });

    let t = await loadTournament(omar, tid);
    await assertSucceeds(api.saveScore(tid, await loadMatch(omar, tid, "D-r2-0"), 1, 6, OMAR.uid));
    await assertSucceeds(api.clearScores(t));
    expect(await count(`tournaments/${tid}/matches`)).toBe(19);
    expect(await peek(`tournaments/${tid}/matches/D-r2-0`)).toMatchObject({ score1: null });
    await assertSucceeds(api.resetTeams(t));
    expect(await count(`tournaments/${tid}/teams`)).toBe(12);
    expect(await peek(`tournaments/${tid}/teams/D3`)).toMatchObject({ playerIds: [] });

    // A cup keeps its size.
    t = await loadTournament(omar, tid);
    await expect(api.setFormat(t, 4)).rejects.toThrow();
    await assertFails(updateDoc(doc(omar, "tournaments", tid), { teamsPerGroup: 4 }));
    await assertFails(updateDoc(doc(omar, "tournaments", tid), { format: null, teamsPerGroup: 4 }));
    // An 8-team night can't turn into a cup, and a cup needs groups of 3.
    const eight = await api.createTournament(clubId, OMAR.uid, newTournament(4));
    await assertFails(updateDoc(doc(omar, "tournaments", eight), { format: "cup12", teamsPerGroup: 3 }));
    await assertFails(setDoc(doc(omar, "tournaments", "bad"), { clubId, teamsPerGroup: 4, format: "cup12" }));

    as(EVE);
    await assertFails(api.createTournament(clubId, EVE.uid, { ...newTournament(4), format: "cup12" }));
  });

  it("anyone with the link reads the tournament live, without signing in", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const tid = await api.createTournament(clubId, OMAR.uid, newTournament(4));
    const guest = asGuest();
    await assertSucceeds(getDoc(doc(guest, "tournaments", tid)));
    await assertSucceeds(getDocs(collection(guest, "tournaments", tid, "teams")));
    await assertSucceeds(getDocs(collection(guest, "tournaments", tid, "matches")));
  });

  it("the home page lists the club's tournaments", async () => {
    const clubId = await startClub(OMAR);
    const omar = as(OMAR);
    await api.createTournament(clubId, OMAR.uid, newTournament(4));
    const list = await assertSucceeds(
      getDocs(query(collection(omar, "tournaments"), where("clubId", "==", clubId), orderBy("date", "desc"))),
    );
    expect(list.size).toBe(1);
  });

  it("guests and outsiders can't create, edit or delete a club's tournaments", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const tid = await api.createTournament(clubId, OMAR.uid, newTournament(4));
    await startClub(EVE, "Other club"); // Eve is an admin, but of a different club

    for (const act of [() => as(EVE), () => asGuest()]) {
      const db = act();
      const t = await loadTournament(db, tid);
      const m = await loadMatch(db, tid, "A-r0-0");
      await assertFails(api.createTournament(clubId, "eve", newTournament(4)));
      await assertFails(api.saveScore(tid, m, 1, 6, "eve"));
      await assertFails(api.saveTiebreak(tid, m, 1, "eve"));
      await assertFails(api.saveTeamPlayers(tid, { A1: ["x"] }));
      await assertFails(api.updateTournament(tid, { name: "Hacked" }));
      await assertFails(api.setFormat(t, 5));
      await assertFails(api.clearScores(t));
      await assertFails(api.resetTeams(t));
      await assertFails(api.deleteTournament(tid));
      await assertFails(updateDoc(doc(db, "tournaments", tid, "teams", "A1"), { name: "Hacked" }));
    }
    expect(await count(`tournaments/${tid}/matches`)).toBe(15);
  });

  it("an invited admin can run the whole night", async () => {
    const clubId = await startClub(OMAR);
    await addAdmin(OMAR, clubId, SARA);
    const sara = as(SARA);
    const tid = await assertSucceeds(api.createTournament(clubId, "sara", newTournament(4)));

    await assertSucceeds(api.updateTournament(tid, { name: "Friday night", startTime: "20:30", matchMinutes: 25 }));
    const ali = await api.addPlayer(clubId, "sara", "Ali Hassan");
    await assertSucceeds(api.saveTeamPlayers(tid, { A1: [ali.id], B2: [] }));
    await assertSucceeds(api.saveScore(tid, await loadMatch(sara, tid, "A-r0-0"), 1, 6, "sara"));
    await assertSucceeds(api.saveScore(tid, await loadMatch(sara, tid, "A-r0-0"), 2, 4, "sara"));
    const sf1 = await loadMatch(sara, tid, "SF1");
    await assertSucceeds(api.saveScore(tid, sf1, 1, 5, "sara", ["A1", "B2"]));
    await assertSucceeds(api.saveTiebreak(tid, sf1, 1, "sara"));
    expect(await peek(`tournaments/${tid}/matches/SF1`)).toMatchObject({ team1: "A1", team2: "B2", score1: 5, tiebreakWinner: 1 });
  });

  it("switching 8 ↔ 10 teams rebuilds the schedule", async () => {
    const clubId = await startClub(OMAR);
    const omar = as(OMAR);
    const tid = await api.createTournament(clubId, OMAR.uid, newTournament(4));
    await api.saveScore(tid, await loadMatch(omar, tid, "A-r0-0"), 1, 6, OMAR.uid);

    await assertSucceeds(api.setFormat(await loadTournament(omar, tid), 5));
    expect(await count(`tournaments/${tid}/matches`)).toBe(23);
    expect(await peek(`tournaments/${tid}`)).toMatchObject({ teamsPerGroup: 5 });
    expect(await peek(`tournaments/${tid}/matches/A-r0-0`)).toMatchObject({ score1: null });

    await assertSucceeds(api.setFormat(await loadTournament(omar, tid), 4));
    expect(await count(`tournaments/${tid}/matches`)).toBe(15);
  });

  it("clear scores and reset teams work on the biggest (10-team) format", async () => {
    const clubId = await startClub(OMAR);
    const omar = as(OMAR);
    const p1 = await api.addPlayer(clubId, OMAR.uid, "Omar Elsharkawy");
    const p2 = await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    const tid = await api.createTournament(clubId, OMAR.uid, { ...newTournament(5), teamPlayers: { A1: [p1.id, p2.id] } });
    await api.saveScore(tid, await loadMatch(omar, tid, "B-r1-1"), 2, 3, OMAR.uid);

    await assertSucceeds(api.clearScores(await loadTournament(omar, tid)));
    expect(await peek(`tournaments/${tid}/matches/B-r1-1`)).toMatchObject({ score2: null });
    expect(await peek(`tournaments/${tid}/teams/A1`)).toMatchObject({ playerIds: [p1.id, p2.id] });

    await assertSucceeds(api.resetTeams(await loadTournament(omar, tid)));
    expect(await peek(`tournaments/${tid}/teams/A1`)).toMatchObject({ name: "", playerIds: [] });
    expect(await count(`tournaments/${tid}/matches`)).toBe(23);
  });

  it("teams are made of players and changing them keeps the scores", async () => {
    const clubId = await startClub(OMAR);
    const omar = as(OMAR);
    const p1 = await api.addPlayer(clubId, OMAR.uid, "Omar Elsharkawy");
    const p2 = await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    const tid = await api.createTournament(clubId, OMAR.uid, { ...newTournament(4), teamPlayers: { A1: [p1.id, p2.id] } });
    expect(await peek(`tournaments/${tid}/teams/A1`)).toMatchObject({ name: "", playerIds: [p1.id, p2.id] });
    expect(await peek(`tournaments/${tid}/teams/B1`)).toMatchObject({ playerIds: [] });

    await api.saveScore(tid, await loadMatch(omar, tid, "A-r0-0"), 1, 4, OMAR.uid);
    await assertSucceeds(api.saveTeamPlayers(tid, { A1: [p2.id], B1: [p1.id] }));
    expect(await peek(`tournaments/${tid}/teams/A1`)).toMatchObject({ playerIds: [p2.id] });
    expect(await peek(`tournaments/${tid}/teams/B1`)).toMatchObject({ playerIds: [p1.id] });
    expect(await peek(`tournaments/${tid}/matches/A-r0-0`)).toMatchObject({ score1: 4 });
  });

  it("switching from 10 to 8 teams takes the players off A5 and B5; switching back keeps everyone", async () => {
    const clubId = await startClub(OMAR);
    const omar = as(OMAR);
    const [a, b, c] = [
      await api.addPlayer(clubId, OMAR.uid, "Omar Elsharkawy"),
      await api.addPlayer(clubId, OMAR.uid, "Ali Hassan"),
      await api.addPlayer(clubId, OMAR.uid, "Karim Adel"),
    ];
    const tid = await api.createTournament(clubId, OMAR.uid, { ...newTournament(5), teamPlayers: { A1: [a.id], A5: [b.id], B5: [c.id] } });
    await assertSucceeds(api.setFormat(await loadTournament(omar, tid), 4));
    expect(await peek(`tournaments/${tid}/teams/A5`)).toMatchObject({ playerIds: [] });
    expect(await peek(`tournaments/${tid}/teams/B5`)).toMatchObject({ playerIds: [] });
    expect(await peek(`tournaments/${tid}/teams/A1`)).toMatchObject({ playerIds: [a.id] });
    // Nothing hidden is left, so Ali can be deleted without a message he can't act on.
    await assertSucceeds(api.deletePlayer(b));

    await api.saveTeamPlayers(tid, { A2: [c.id] });
    await assertSucceeds(api.setFormat(await loadTournament(omar, tid), 5));
    expect(await peek(`tournaments/${tid}/teams/A1`)).toMatchObject({ playerIds: [a.id] });
    expect(await peek(`tournaments/${tid}/teams/A2`)).toMatchObject({ playerIds: [c.id] });
  });

  it("an admin deletes a tournament with all its teams and matches", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const tid = await api.createTournament(clubId, OMAR.uid, newTournament(5));
    await assertSucceeds(api.deleteTournament(tid));
    expect(await peek(`tournaments/${tid}`)).toBeUndefined();
    expect(await count(`tournaments/${tid}/teams`)).toBe(0);
    expect(await count(`tournaments/${tid}/matches`)).toBe(0);
  });

  it("a tournament can't move to another club or get an unknown format", async () => {
    const clubId = await startClub(OMAR);
    const omar = as(OMAR);
    const tid = await api.createTournament(clubId, OMAR.uid, newTournament(4));
    await assertFails(updateDoc(doc(omar, "tournaments", tid), { clubId: "other" }));
    await assertFails(updateDoc(doc(omar, "tournaments", tid), { teamsPerGroup: 6 }));
    await assertFails(setDoc(doc(omar, "tournaments/bad"), { clubId, name: "Bad", teamsPerGroup: 3 }));
    await assertSucceeds(setDoc(doc(omar, "tournaments/good"), { clubId, name: "Good", teamsPerGroup: 5 }));
  });

  it("teams and matches can't be written under a tournament that doesn't exist", async () => {
    await startClub(OMAR);
    const omar = as(OMAR);
    await assertFails(setDoc(doc(omar, "tournaments/nope/matches/F"), { score1: 1 }));
    await assertFails(setDoc(doc(omar, "tournaments/nope/teams/A1"), { name: "x" }));
  });

  it("admins of another club can't plant teams or matches in this club's tournament", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const tid = await api.createTournament(clubId, OMAR.uid, newTournament(4));
    await startClub(EVE, "Other club");
    const eve = as(EVE);
    await assertFails(setDoc(doc(eve, "tournaments", tid, "matches", "X"), { score1: 1 }));
    await assertFails(deleteDoc(doc(eve, "tournaments", tid, "teams", "A1")));
  });
});

describe("players", () => {
  /** A hand-made player + lock batch, as a buggy or hostile client might write it. */
  function playerBatch(db: Firestore, clubId: string, key: string, data: Record<string, unknown> = {}, withLock = true) {
    const b = writeBatch(db);
    const ref = doc(collection(db, "players"));
    if (withLock) b.set(doc(db, "playerNames", key), { playerId: ref.id });
    b.set(ref, { name: "Ali Hassan", nameKey: key, clubId, rating: 1000, ratedMatches: 0, uid: null, createdBy: "omar", ...data });
    return b;
  }

  it("an admin adds a player: the player and the name lock are saved", async () => {
    const clubId = await startClub(OMAR);
    const p = await assertSucceeds(api.addPlayer(clubId, OMAR.uid, "  omar   elsharkawy "));
    expect(p).toMatchObject({ name: "Omar Elsharkawy", nameKey: "omarelsharkawy", clubId, ratedMatches: 0, uid: null });
    const stored = (await peek(`players/${p.id}`))!;
    expect(stored).toMatchObject({ name: "Omar Elsharkawy", nameKey: "omarelsharkawy", createdBy: "omar", ratedMatches: 0 });
    expect(stored.rating).toBeUndefined();
    expect(stored.ratings).toBeUndefined();
    expect(await peek(`playerNames/omarelsharkawy`)).toEqual({ playerId: p.id });
  });

  it("the same name can't be added twice, even written differently", async () => {
    const clubId = await startClub(OMAR);
    await addAdmin(OMAR, clubId, SARA);
    as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Omar Elsharkawy");
    as(SARA);
    await expect(api.addPlayer(clubId, SARA.uid, "omar el-sharkawy")).rejects.toMatchObject({ playerId: p.id });
    expect(await count("players")).toBe(1);
  });

  it("the database itself refuses a second player with a taken name", async () => {
    // Two admins adding at the same moment: both passed the app's check.
    const clubId = await startClub(OMAR);
    const db = as(OMAR);
    await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    await assertFails(playerBatch(db, clubId, "alihassan").commit());
    expect(await count("players")).toBe(1);
  });

  it("a new player's key must match its name, start at 1000, and hold its lock", async () => {
    const clubId = await startClub(OMAR);
    const db = as(OMAR);
    await assertFails(playerBatch(db, clubId, "someoneelse").commit());
    await assertFails(playerBatch(db, clubId, "alihassan", { rating: 1500 }).commit());
    await assertFails(playerBatch(db, clubId, "alihassan", {}, false).commit());
    await assertSucceeds(playerBatch(db, clubId, "alihassan").commit());
  });

  it("an app that hasn't updated can't write an overall rating, but can still add players", async () => {
    const clubId = await startClub(OMAR);
    const db = as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Omar Elsharkawy");
    await assertFails(updateDoc(doc(db, "players", p.id), { rating: 2000 }));
    // The old Finalize: events and the overall rating in one batch. All of it is refused.
    const b = writeBatch(db);
    b.set(doc(db, "players", p.id, "ratingEvents", "t1_A-r0-0"), { tid: "t1", matchId: "A-r0-0", date: "2026-12-10" });
    b.update(doc(db, "players", p.id), { rating: 1008, ratedMatches: 1 });
    await assertFails(b.commit());
    expect(await count(`players/${p.id}/ratingEvents`)).toBe(0);
    // A new player can't bring club numbers with them; the old app's "rating: 1000" is still fine.
    await assertFails(playerBatch(db, clubId, "alihassan", { ratings: {} }).commit());
    await assertSucceeds(playerBatch(db, clubId, "alihassan", { rating: 1000 }).commit());
  });

  it("an admin renames a player; the old name is freed and the new one locked", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Omar Elsharkawi");
    const r = await assertSucceeds(api.renamePlayer(p, "Omar Elsharkawy", clubId));
    expect(r).toMatchObject({ id: p.id, name: "Omar Elsharkawy", nameKey: "omarelsharkawy" });
    expect(await peek(`playerNames/omarelsharkawi`)).toBeUndefined();
    expect(await peek(`playerNames/omarelsharkawy`)).toEqual({ playerId: p.id });
    await assertSucceeds(api.addPlayer(clubId, OMAR.uid, "Omar Elsharkawi"));
  });

  it("renaming to a taken name fails and changes nothing", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const ali = await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    const p = await api.addPlayer(clubId, OMAR.uid, "Ali Hasan");
    await expect(api.renamePlayer(p, "ali hassan", clubId)).rejects.toMatchObject({ playerId: ali.id });
    expect(await peek(`players/${p.id}`)).toMatchObject({ name: "Ali Hasan", nameKey: "alihasan" });
    expect(await peek(`playerNames/alihasan`)).toEqual({ playerId: p.id });
  });

  it("changing only capitals keeps the lock", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Ronald Mcdonald");
    await assertSucceeds(api.renamePlayer(p, "ronald mcDonald", clubId));
    expect(await peek(`players/${p.id}`)).toMatchObject({ name: "Ronald McDonald", nameKey: "ronaldmcdonald" });
    expect(await peek(`playerNames/ronaldmcdonald`)).toEqual({ playerId: p.id });
  });

  it("a name lock can't be removed while its player still holds it", async () => {
    const clubId = await startClub(OMAR);
    const db = as(OMAR);
    await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    await assertFails(deleteDoc(doc(db, "playerNames", "alihassan")));
  });

  it("an admin deletes a player who never played and isn't on a team", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    await assertSucceeds(api.deletePlayer(p));
    expect(await peek(`players/${p.id}`)).toBeUndefined();
    expect(await peek(`playerNames/alihassan`)).toBeUndefined();
    await assertSucceeds(api.addPlayer(clubId, OMAR.uid, "Ali Hassan"));
  });

  it("a player on a team can't be deleted", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    const tid = await api.createTournament(clubId, OMAR.uid, newTournament(4));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore() as unknown as Firestore, "tournaments", tid, "teams", "A1"), { playerIds: [p.id] });
    });
    as(OMAR);
    await expect(api.deletePlayer(p)).rejects.toMatchObject({ tournamentName: "Thursday night", date: "2026-12-10" });
    expect(await peek(`players/${p.id}`)).toBeDefined();
  });

  it("a player with rated matches can't be deleted", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore() as unknown as Firestore, "players", p.id), { ratedMatches: 3 });
    });
    as(OMAR);
    await assertFails(api.deletePlayer({ ...p, ratedMatches: 3 }));
    expect(await peek(`players/${p.id}`)).toBeDefined();
  });

  it("guests can read players, but not the name locks", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    const guest = asGuest();
    const list = await assertSucceeds(getDocs(query(collection(guest, "players"), where("clubId", "==", clubId))));
    expect(list.size).toBe(1);
    await assertFails(getDoc(doc(guest, "playerNames", "alihassan")));
  });

  it("outsiders can't add, rename or delete players; other clubs can't act in your club's name", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    await startClub(SARA);
    for (const who of [EVE, SARA]) {
      as(who);
      await assertFails(api.addPlayer(clubId, who.uid, "Eve Adams"));
      await assertFails(api.renamePlayer(p, "Ali Hassan Two", clubId));
      await assertFails(api.deletePlayer(p));
    }
    as(EVE);
    await assertFails(api.renamePlayer(p, "Ali Hassan Two", "club-eve"));
    expect(await peek(`players/${p.id}`)).toMatchObject({ name: "Ali Hassan" });
  });

  it("the database refuses outsiders' and other clubs' own writes to players and name locks", async () => {
    // Hand-made writes: the app's own read check never runs, so only the rules can refuse these.
    const clubId = await startClub(OMAR);
    as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    const saraClub = await startClub(SARA);
    for (const who of [EVE, SARA]) {
      const db = as(who);
      await assertFails(playerBatch(db, clubId, "eveadams", { name: "Eve Adams", createdBy: who.uid }).commit());
      await assertFails(updateDoc(doc(db, "players", p.id), { name: "Ali hassan" })); // same key: no lock involved
      const b = writeBatch(db);
      b.delete(doc(db, "playerNames", "alihassan"));
      b.set(doc(db, "playerNames", "alihassantwo"), { playerId: p.id });
      b.update(doc(db, "players", p.id), { name: "Ali Hassan Two", nameKey: "alihassantwo" });
      await assertFails(b.commit());
      await assertFails(deleteDoc(doc(db, "players", p.id)));
    }
    // A lock that doesn't match its player's name is refused, and the old per-club locks are gone.
    const sara = as(SARA);
    await assertFails(setDoc(doc(sara, "playerNames", "alihassantwo"), { playerId: p.id }));
    await assertFails(setDoc(doc(sara, "clubs", saraClub, "playerNames", "alihassan"), { playerId: p.id }));
    // Sara's own club doesn't let her act without naming it.
    await assertFails(updateDoc(doc(sara, "players", p.id), { name: "Ali hassan", editedInClub: clubId }));
    expect(await peek(`players/${p.id}`)).toMatchObject({ name: "Ali Hassan", nameKey: "alihassan" });
    expect(await peek(`playerNames/alihassan`)).toEqual({ playerId: p.id });
    expect(await count("players")).toBe(1);
  });

  it("an admin sets, changes and clears a nickname; another club's admin can too", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Ahmed Awad");
    const r = await assertSucceeds(api.renamePlayer(p, p.name, clubId, "awad"));
    expect(r).toMatchObject({ name: "Ahmed Awad", nickname: "Awad" });
    expect(await peek(`players/${p.id}`)).toMatchObject({ name: "Ahmed Awad", nameKey: "ahmedawad", nickname: "Awad" });
    const sara = await startClub(SARA, "SH-Padel");
    as(SARA);
    const r2 = await assertSucceeds(api.renamePlayer(r, r.name, sara, "Wadi"));
    expect(await peek(`players/${p.id}`)).toMatchObject({ nickname: "Wadi", editedInClub: sara });
    const r3 = await assertSucceeds(api.renamePlayer(r2, r2.name, sara, ""));
    expect(r3.nickname).toBeUndefined();
    expect(await peek(`players/${p.id}`)).not.toHaveProperty("nickname");
  });

  it("a rename and a nickname in one write; a rename without a nickname keeps it", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Ahmed Awaad");
    const r = await assertSucceeds(api.renamePlayer(p, "Ahmed Awad", clubId, "Awad"));
    expect(await peek(`players/${p.id}`)).toMatchObject({ name: "Ahmed Awad", nameKey: "ahmedawad", nickname: "Awad" });
    expect(await peek("playerNames/ahmedawad")).toEqual({ playerId: p.id });
    expect(await peek("playerNames/ahmedawaad")).toBeUndefined();
    await assertSucceeds(api.renamePlayer(r, "Ahmed Awwad", clubId));
    expect(await peek(`players/${p.id}`)).toMatchObject({ name: "Ahmed Awwad", nickname: "Awad" });
  });

  it("the database refuses a bad nickname, and outsiders", async () => {
    const clubId = await startClub(OMAR);
    const db = as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Ahmed Awad");
    for (const nickname of ["Abcdefghijklmnop", "22", "Awad!", 5, ""]) {
      await assertFails(updateDoc(doc(db, "players", p.id), { nickname, editedInClub: clubId }));
    }
    await assertFails(updateDoc(doc(db, "players", p.id), { nickname: "Awad", ratedMatches: 3 }));
    await expect(api.renamePlayer(p, p.name, clubId, "Awad!")).rejects.toThrow("Use English letters and numbers only.");
    // Nor on a player being added.
    await assertFails(playerBatch(as(OMAR), clubId, "alihassan", { nickname: "Awad!" }).commit());
    await assertSucceeds(playerBatch(as(OMAR), clubId, "alihassan", { nickname: "Ali" }).commit());
    await assertFails(updateDoc(doc(asGuest(), "players", p.id), { nickname: "Awad" }));
    await assertFails(updateDoc(doc(as(EVE), "players", p.id), { nickname: "Awad", editedInClub: "club-eve" }));
    expect(await peek(`players/${p.id}`)).not.toHaveProperty("nickname");
  });

  it("the database refuses a hand-made rename to a taken name, with or without the lock", async () => {
    const clubId = await startClub(OMAR);
    const db = as(OMAR);
    const ali = await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    const q = await api.addPlayer(clubId, OMAR.uid, "Ali Hasan");
    await assertFails(updateDoc(doc(db, "players", q.id), { name: "Ali Hassan", nameKey: "alihassan" }));
    const b = writeBatch(db);
    b.delete(doc(db, "playerNames", "alihasan"));
    b.set(doc(db, "playerNames", "alihassan"), { playerId: q.id });
    b.update(doc(db, "players", q.id), { name: "Ali Hassan", nameKey: "alihassan" });
    await assertFails(b.commit());
    expect(await peek(`playerNames/alihassan`)).toEqual({ playerId: ali.id });
    expect(await peek(`players/${q.id}`)).toMatchObject({ nameKey: "alihasan" });
  });

  it("a player can't move to another club", async () => {
    const clubId = await startClub(OMAR);
    const db = as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    await assertFails(updateDoc(doc(db, "players", p.id), { clubId: "club-sara" }));
  });

  it("one list: a name is unique across clubs", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Omar Elsharkawy");
    const sara = await startClub(SARA, "SH-Padel");
    as(SARA);
    await expect(api.addPlayer(sara, SARA.uid, "omar el-sharkawy")).rejects.toMatchObject({ playerId: p.id });
    expect(await count("players")).toBe(1);
  });

  it("two clubs adding the same new name at the same moment: exactly one wins", async () => {
    const c1 = await startClub(OMAR);
    const c2 = await startClub(SARA, "SH-Padel");
    // Both passed the app's check; the database decides.
    const results = await Promise.allSettled([
      playerBatch(as(OMAR), c1, "alihassan", { createdBy: "omar" }).commit(),
      playerBatch(as(SARA), c2, "alihassan", { createdBy: "sara" }).commit(),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await count("players")).toBe(1);
    // The app then reports the loser's attempt as a taken name.
    as(SARA);
    await expect(api.addPlayer(c2, SARA.uid, "Ali Hassan")).rejects.toBeInstanceOf(api.NameTakenError);
  });

  it("another club's admin can add and rename players, but not delete the other club's", async () => {
    const clubId = await startClub(OMAR);
    as(OMAR);
    const p = await api.addPlayer(clubId, OMAR.uid, "Ali Hasan");
    const sara = await startClub(SARA, "SH-Padel");
    as(SARA);
    const r = await assertSucceeds(api.renamePlayer(p, "Ali Hassan", sara));
    expect(r).toMatchObject({ id: p.id, name: "Ali Hassan", clubId });
    expect(await peek(`players/${p.id}`)).toMatchObject({ name: "Ali Hassan", nameKey: "alihassan", clubId, editedInClub: sara });
    expect(await peek("playerNames/alihasan")).toBeUndefined();
    expect(await peek("playerNames/alihassan")).toEqual({ playerId: p.id });
    await assertSucceeds(api.renamePlayer(r, "Ali hassan", sara)); // capitals only
    await assertFails(api.deletePlayer(r));
    const own = await assertSucceeds(api.addPlayer(sara, SARA.uid, "Karim Samir"));
    as(OMAR);
    await assertFails(api.deletePlayer(own));
    as(SARA);
    await assertSucceeds(api.deletePlayer(own));
  });
});

describe("several clubs", () => {
  const KARIM: Person = { uid: "karim", email: "karim@example.com", displayName: "Karim" };
  /** A second club made by hand (the way SH-Padel is), with Omar as owner and listed on his record. */
  async function secondClubForOmar(c1: string) {
    const c2 = "club-padel";
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(db, "clubs", c2), { name: "SH-Padel", ownerUid: "omar" });
      await setDoc(doc(db, "clubs", c2, "admins", "omar"), { role: "owner", email: OMAR.email, displayName: "Omar" });
      await updateDoc(doc(db, "users", "omar"), { clubIds: [c1, c2] });
    });
    return c2;
  }

  it("an admin of one club accepts an invite to another and keeps both", async () => {
    const c1 = await startClub(OMAR, "SH-Court");
    await addAdmin(OMAR, c1, SARA);
    const c2 = await startClub(KARIM, "SH-Padel");
    as(KARIM);
    await api.inviteAdmin(c2, SARA.email, KARIM.uid);
    as(SARA);
    const r = await api.loadMemberships(user(SARA));
    expect(r.current).toEqual({ clubId: c2, clubName: "SH-Padel", role: "admin", finances: false });
    expect(r.all.map((m) => m.clubId)).toEqual([c1, c2]);
    expect(await peek("users/sara")).toMatchObject({ clubId: c2, clubIds: [c1, c2] });
    expect(await peek("invites/sara@example.com")).toBeUndefined();
    // The next sign-in keeps both and stays on the club joined last.
    const again = await api.loadMemberships(user(SARA));
    expect(again.current?.clubId).toBe(c2);
    expect(again.all).toHaveLength(2);
  });

  it("a club you were removed from drops off your list", async () => {
    const c1 = await startClub(OMAR, "SH-Court");
    await addAdmin(OMAR, c1, SARA);
    const c2 = await startClub(KARIM, "SH-Padel");
    as(KARIM);
    await api.inviteAdmin(c2, SARA.email, KARIM.uid);
    as(SARA);
    await api.loadMemberships(user(SARA));
    as(KARIM);
    await api.removeAdmin(c2, "sara");
    as(SARA);
    const r = await api.loadMemberships(user(SARA));
    expect(r.current).toEqual({ clubId: c1, clubName: "SH-Court", role: "admin", finances: false });
    expect(r.all).toHaveLength(1);
    expect(await peek("users/sara")).toMatchObject({ clubId: c1, clubIds: [c1] });
  });

  it("a club listed without an admin record gives nothing", async () => {
    const c1 = await startClub(OMAR, "SH-Court");
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, "users", "eve"), { clubId: c1, clubIds: [c1], email: EVE.email });
    });
    const eve = as(EVE);
    expect(await api.loadMemberships(user(EVE))).toEqual({ current: null, all: [] });
    await assertFails(getDoc(doc(eve, "clubs", c1)));
    await assertFails(getDocs(collection(eve, "clubs", c1, "admins")));
  });

  it("no money in a club without Finances, owner included", async () => {
    const c = await startClub(OMAR, "SH-Padel");
    const omar = as(OMAR);
    const tid = await api.createTournament(c, OMAR.uid, newTournament(4));
    const t = { id: tid, name: "Night", date: "2026-12-12" };
    const blank = { fee: 300, paid: [] as string[], courts: 0, snacks: 0, other: 0, split: [{ to: "fund", name: "Tournament fund", pct: 100 }] };
    await assertFails(api.saveMoneyNight(c, t, { courts: 500 }, OMAR.uid, blank));
    await assertFails(getDoc(doc(omar, `clubs/${c}/money/${tid}`)));
    await assertFails(getDoc(doc(omar, `clubs/${c}/moneySettings/rules`)));
  });

  it("switching club saves it on your record; both clubs stay listed", async () => {
    const c1 = await startClub(OMAR, "SH-Court");
    const c2 = await secondClubForOmar(c1);
    as(OMAR);
    let r = await api.loadMemberships(user(OMAR));
    expect(r.current?.clubId).toBe(c1);
    expect(r.all.map((m) => m.clubName)).toEqual(["SH-Court", "SH-Padel"]);
    await assertSucceeds(api.switchClub(OMAR.uid, c2));
    r = await api.loadMemberships(user(OMAR));
    expect(r.current).toEqual({ clubId: c2, clubName: "SH-Padel", role: "owner", finances: false });
    expect(r.all).toHaveLength(2);
    as(EVE);
    await assertFails(api.switchClub(OMAR.uid, c1)); // someone else's record
  });
});

describe("money", () => {
  const KARIM: Person = { uid: "karim", email: "karim@example.com", displayName: "Karim" };
  const FUND100 = [{ to: "fund", name: "Tournament fund", pct: 100 }];
  const blank = { fee: 300, paid: [] as string[], courts: 0, snacks: 0, other: 0, split: FUND100 };
  const access = (p: Person) => ({ uid: p.uid, displayName: p.displayName, email: p.email.toLowerCase() });
  const night = (clubId: string, tid: string) => `clubs/${clubId}/money/${tid}`;

  /** Omar owns the club; Sara and Eve are admins. Nobody but Omar can see money yet. */
  async function club() {
    const clubId = await startClub(OMAR);
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore() as unknown as Firestore, "clubs", clubId), { finances: true });
    });
    await addAdmin(OMAR, clubId, SARA);
    await addAdmin(OMAR, clubId, EVE);
    as(OMAR);
    const tid = await api.createTournament(clubId, OMAR.uid, newTournament(4));
    return { clubId, t: { id: tid, name: "Saturday night", date: "2026-12-12" } };
  }

  it("the owner sees and records money; an admin needs the owner's switch", async () => {
    const { clubId, t } = await club();
    as(OMAR);
    await assertSucceeds(api.saveMoneyNight(clubId, t, { courts: 500 }, OMAR.uid, blank));
    expect(await api.canSeeMoney(clubId, OMAR.uid, "owner")).toBe(true);

    const sara = as(SARA);
    expect(await api.canSeeMoney(clubId, SARA.uid, "admin")).toBe(false);
    await assertFails(getDoc(doc(sara, night(clubId, t.id))));

    as(OMAR);
    await assertSucceeds(api.grantMoney(clubId, access(SARA)));
    const sara2 = as(SARA);
    expect(await api.canSeeMoney(clubId, SARA.uid, "admin")).toBe(true);
    await assertSucceeds(getDoc(doc(sara2, night(clubId, t.id))));
    await assertSucceeds(api.setPaid(clubId, t, "p1", true, SARA.uid));

    as(EVE);
    expect(await api.canSeeMoney(clubId, EVE.uid, "admin")).toBe(false);
    expect(await peek(night(clubId, t.id))).toMatchObject({
      fee: 300, courts: 500, paid: ["p1"], split: FUND100, tournamentName: "Saturday night", date: "2026-12-12", updatedBy: "sara",
    });
  });

  it("admins without access, guests and other clubs can't read or write money", async () => {
    const { clubId, t } = await club();
    as(OMAR);
    await api.saveMoneyNight(clubId, t, {}, OMAR.uid, blank);
    await api.saveMoneyRules(clubId, { rules: { "6": FUND100 } });
    await startClub(KARIM);
    for (const who of [() => as(EVE), () => asGuest(), () => as(KARIM)]) {
      const db = who();
      await assertFails(getDoc(doc(db, night(clubId, t.id))));
      await assertFails(getDocs(collection(db, "clubs", clubId, "money")));
      await assertFails(getDoc(doc(db, "clubs", clubId, "moneySettings", "rules")));
      await assertFails(getDocs(collection(db, "clubs", clubId, "moneyAccess")));
      await assertFails(setDoc(doc(db, night(clubId, t.id)), { fee: 1 }, { merge: true }));
      await assertFails(setDoc(doc(db, "clubs", clubId, "moneySettings", "rules"), { rules: {} }));
    }
    expect(await peek(night(clubId, t.id))).toMatchObject({ fee: 300 });
  });

  it("only the owner grants access, and only to an admin of the club", async () => {
    const { clubId, t } = await club();
    as(SARA);
    await assertFails(api.grantMoney(clubId, access(EVE)));
    as(OMAR);
    await assertFails(api.grantMoney(clubId, { uid: "stranger", displayName: "Stranger", email: "stranger@example.com" }));
    await assertSucceeds(api.grantMoney(clubId, access(SARA)));
    as(SARA);
    await assertFails(api.grantMoney(clubId, access(EVE)));
    await assertFails(api.revokeMoney(clubId, EVE.uid));

    as(OMAR);
    await api.saveMoneyNight(clubId, t, {}, OMAR.uid, blank);
    await assertSucceeds(api.revokeMoney(clubId, SARA.uid));
    const sara = as(SARA);
    await assertFails(getDoc(doc(sara, night(clubId, t.id))));
  });

  it("two people ticking at the same moment both count", async () => {
    const { clubId, t } = await club();
    as(OMAR);
    await api.grantMoney(clubId, access(SARA));
    await api.saveMoneyNight(clubId, t, {}, OMAR.uid, blank);
    as(SARA);
    const a = api.setPaid(clubId, t, "p1", true, SARA.uid);
    as(OMAR);
    const b = api.setPaid(clubId, t, "p2", true, OMAR.uid);
    await Promise.all([a, b]);
    expect([...(await peek(night(clubId, t.id)))!.paid].sort()).toEqual(["p1", "p2"]);
    await api.setPaid(clubId, t, "p1", false, OMAR.uid);
    expect((await peek(night(clubId, t.id)))!.paid).toEqual(["p2"]);
  });

  it("removing an admin takes their money access away", async () => {
    const { clubId } = await club();
    as(OMAR);
    await api.grantMoney(clubId, access(SARA));
    await assertSucceeds(api.removeAdmin(clubId, SARA.uid));
    expect(await peek(`clubs/${clubId}/moneyAccess/sara`)).toBeUndefined();
  });

  it("a removed admin's leftover access record gives nothing", async () => {
    const { clubId, t } = await club();
    as(OMAR);
    await api.grantMoney(clubId, access(SARA));
    await api.saveMoneyNight(clubId, t, {}, OMAR.uid, blank);
    await env.withSecurityRulesDisabled(async (ctx) => {
      await deleteDoc(doc(ctx.firestore() as unknown as Firestore, "clubs", clubId, "admins", "sara"));
    });
    const sara = as(SARA);
    await assertFails(getDoc(doc(sara, night(clubId, t.id))));
    expect(await peek(`clubs/${clubId}/moneyAccess/sara`)).toBeDefined();
  });
});

/* ------------------------------------------------------------------ */

describe("ratings", () => {
  const KARIM: Person = { uid: "karim", email: "karim@example.com", displayName: "Karim" };

  /** Players written directly (as if added from the Players page), all at 1000. */
  async function seedPlayers(clubId: string, prefix: string, n: number): Promise<string[]> {
    const ids = Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore;
      for (const id of ids) {
        await setDoc(doc(db, "players", id), { name: `Player ${id}`, nameKey: id, clubId, ratedMatches: 0, uid: null, createdBy: "seed" });
      }
    });
    return ids;
  }
  /** Gives every group match a score: team 1 wins 6–(i mod 6), or 4–(i mod 4) on an 8/10-team night. */
  async function scoreGroups(tid: string, cup: boolean) {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore;
      const ms = await getDocs(collection(db, "tournaments", tid, "matches"));
      let i = 0;
      for (const d of ms.docs) {
        if (d.data().stage !== "group") continue;
        await updateDoc(d.ref, cup ? { score1: 6, score2: i % 6 } : { score1: 4, score2: i % 4 });
        i++;
      }
    });
  }
  async function night(db: Firestore, tid: string) {
    const [t, teams, matches] = await Promise.all([
      loadTournament(db, tid),
      getDocs(collection(db, "tournaments", tid, "teams")),
      getDocs(collection(db, "tournaments", tid, "matches")),
    ]);
    return {
      t,
      teams: teams.docs.map((d) => ({ id: d.id, ...d.data() }) as Team),
      matches: matches.docs.map((d) => ({ id: d.id, ...d.data() }) as Match),
    };
  }
  /**
   * Every player's stored numbers at each club where they have a rated match. Also checks that the
   * total kept for the delete guard adds up, and that no overall rating is stored.
   */
  async function ratings(): Promise<Ratings> {
    const out: Ratings = {};
    await env.withSecurityRulesDisabled(async (ctx) => {
      const ps = await getDocs(collection(ctx.firestore() as unknown as Firestore, "players"));
      ps.forEach((d) => {
        const r: Record<string, Standing> = d.data().ratings ?? {};
        expect(d.data().ratedMatches, d.id).toBe(Object.values(r).reduce((n, x) => n + x.ratedMatches, 0));
        expect(d.data().rating, d.id).toBeUndefined();
        out[d.id] = Object.fromEntries(Object.entries(r).filter(([, x]) => x.ratedMatches > 0));
      });
    });
    return out;
  }
  /** What finalizing only `nights` from scratch would give everyone (the unit-tested replay as the oracle). */
  function fresh(ids: string[], nights: Awaited<ReturnType<typeof night>>[]): Ratings {
    const done = nights.map((n) => ({ ...n, t: { ...n.t, finalizedAt: n.t.finalizedAt ?? 1 } }));
    const out = replay({ from: "2000-01-01", nights: done, existing: [], players: {} }).players;
    return Object.fromEntries(ids.map((id) => [id, out[id] ?? {}]));
  }
  /** A 10-team night in Omar's club with 20 seeded players and every group match scored. */
  async function tenTeamNight(clubId: string, ids: string[], date = "2026-12-10", who = OMAR) {
    const seats = ["A1", "A2", "A3", "A4", "A5", "B1", "B2", "B3", "B4", "B5"];
    const teamPlayers = Object.fromEntries(seats.map((s, i) => [s, [ids[2 * i], ids[2 * i + 1]]]));
    as(who);
    const tid = await api.createTournament(clubId, who.uid, { ...newTournament(5), date, teamPlayers });
    await scoreGroups(tid, false);
    return tid;
  }

  it("an admin of only the second club finalizes a cup night that includes a player from the first club", async () => {
    const c1 = await startClub(OMAR, "SH-Court");
    const [courtPlayer] = await seedPlayers(c1, "court", 1);
    const c2 = await startClub(KARIM, "SH-Padel");
    const padel = await seedPlayers(c2, "padel", 23);
    const ids = [courtPlayer, ...padel];
    const teamPlayers = Object.fromEntries(CUP_SEATS.map((s, i) => [s, [ids[2 * i], ids[2 * i + 1]]]));
    const karim = as(KARIM);
    const tid = await api.createTournament(c2, KARIM.uid, { ...newTournament(4), format: "cup12", teamPlayers });
    await scoreGroups(tid, true);
    await assertSucceeds(api.finalizeNight(await loadTournament(karim, tid)));

    const p = (await peek(`players/${courtPlayer}`))!;
    // The night counts for SH-Padel's ranking, not the player's home club.
    expect(p.ratings[c2].rating).not.toBe(1000);
    expect(p.ratings[c2].ratedMatches).toBe(2);
    expect(p.ratings[c1]).toBeUndefined();
    expect(p.ratedMatches).toBe(2);
    expect(await count(`players/${courtPlayer}/ratingEvents`)).toBe(2);
    expect((await peek(`tournaments/${tid}`))!.finalizedAt).toBeDefined();
    expect((await peek("ratings/state"))!.stale).toEqual({});
    expect(await ratings()).toEqual(fresh(ids, [await night(karim, tid)]));
  });

  it("guests and outsiders can't write ratings; anyone can read them", async () => {
    const c1 = await startClub(OMAR, "SH-Court");
    const ids = await seedPlayers(c1, "p", 20);
    const tid = await tenTeamNight(c1, ids);
    await api.finalizeNight(await loadTournament(as(OMAR), tid));

    const guest = asGuest();
    await assertSucceeds(getDoc(doc(guest, "ratings", "state")));
    const events = await assertSucceeds(getDocs(query(collectionGroup(guest, "ratingEvents"), where("date", ">=", "2026-12-01"))));
    expect(events.size).toBe(80); // 20 group matches × 4 players
    for (const db of [guest, as(EVE)]) {
      await assertFails(setDoc(doc(db, "players", "p1", "ratingEvents", "x"), { date: "2026-12-10" }));
      await assertFails(updateDoc(doc(db, "players", "p1"), { rating: 2000 }));
      await assertFails(updateDoc(doc(db, "players", "p1"), { ratings: { [c1]: { rating: 2000, ratedMatches: 1 } } }));
      await assertFails(setDoc(doc(db, "ratings", "state"), { stale: {} }));
    }
    // Naming Omar's club on your own user record doesn't make you its admin.
    const eve = as(EVE);
    await setDoc(doc(eve, "users", "eve"), { clubId: c1 });
    await assertFails(updateDoc(doc(eve, "players", "p1"), { rating: 2000 }));
    await assertFails(updateDoc(doc(eve, "players", "p1"), { "ratings.x": { rating: 2000, ratedMatches: 1 } }));
    await assertFails(setDoc(doc(eve, "ratings", "state"), { stale: {} }));
  });

  it("a finalized night can't be deleted; undo takes it out of the ratings and then it can", async () => {
    const c1 = await startClub(OMAR, "SH-Court");
    const ids = await seedPlayers(c1, "p", 20);
    const tid = await tenTeamNight(c1, ids);
    const omar = as(OMAR);
    await api.finalizeNight(await loadTournament(omar, tid));
    expect((await peek("players/p1"))!.ratedMatches).toBe(4);
    await assertFails(api.deleteTournament(tid));

    await api.undoFinalize(await loadTournament(omar, tid));
    const p1 = (await peek("players/p1"))!;
    expect(p1.ratedMatches).toBe(0);
    expect(Object.values(p1.ratings ?? {}).filter((x: any) => x.ratedMatches > 0)).toEqual([]);
    expect(await count("players/p1/ratingEvents")).toBe(0);
    expect((await peek(`tournaments/${tid}`))!.finalizedAt).toBeUndefined();
    await assertSucceeds(api.deleteTournament(tid));
  });

  it("edits on a finalized night mark it stale, and recalculating gives a fresh finalize's ratings", async () => {
    const c1 = await startClub(OMAR, "SH-Court");
    await addAdmin(OMAR, c1, SARA);
    const ids = await seedPlayers(c1, "p", 20);
    const tid = await tenTeamNight(c1, ids);
    await api.finalizeNight(await loadTournament(as(OMAR), tid));

    const sara = as(SARA);
    const t = await loadTournament(sara, tid);
    await assertSucceeds(api.saveScore(t, await loadMatch(sara, tid, "A-r0-0"), 2, 4, "sara"));
    expect((await peek("ratings/state"))!.stale).toEqual({ [tid]: "2026-12-10" });
    // Moving the night earlier means replaying from the earlier date.
    await assertSucceeds(api.updateTournament(t, { date: "2026-12-08" }));
    expect((await peek("ratings/state"))!.stale).toEqual({ [tid]: "2026-12-08" });
    // A name change alone doesn't touch the ratings.
    await api.updateTournament({ ...t, date: "2026-12-08" }, { name: "Renamed" });
    expect((await peek("ratings/state"))!.stale).toEqual({ [tid]: "2026-12-08" });

    await assertSucceeds(api.recalculate());
    expect((await peek("ratings/state"))!.stale).toEqual({});
    expect(await ratings()).toEqual(fresh(ids, [await night(sara, tid)]));
  });

  it("undo on the earlier of two finalized nights re-rates the later one", async () => {
    const c1 = await startClub(OMAR, "SH-Court");
    const ids = await seedPlayers(c1, "p", 20);
    const first = await tenTeamNight(c1, ids, "2026-12-10");
    const second = await tenTeamNight(c1, [...ids].reverse(), "2026-12-12");
    const omar = as(OMAR);
    await api.finalizeNight(await loadTournament(omar, first));
    await api.finalizeNight(await loadTournament(omar, second));
    expect(await ratings()).toEqual(fresh(ids, [await night(omar, first), await night(omar, second)]));

    await api.undoFinalize(await loadTournament(omar, first));
    expect(await ratings()).toEqual(fresh(ids, [await night(omar, second)]));
    expect(await count("players/p1/ratingEvents")).toBe(4);
  });

  it("a recalculation interrupted part-way gives the clean result when run again", async () => {
    const c1 = await startClub(OMAR, "SH-Court");
    const ids = await seedPlayers(c1, "p", 20);
    const tid = await tenTeamNight(c1, ids);
    const omar = as(OMAR);
    await api.finalizeNight(await loadTournament(omar, tid));
    const t = await loadTournament(omar, tid);
    await api.saveScore(t, await loadMatch(omar, tid, "A-r0-0"), 2, 4, OMAR.uid);
    await api.saveScore(t, await loadMatch(omar, tid, "B-r1-1"), 1, 0, OMAR.uid);

    const ops = await api.planRecalculation();
    expect(ops.length).toBeGreaterThan(20);
    await api.commitOps(ops.slice(0, 10), 5); // stops after two small batches
    expect(await api.recalculate(5)).toBe(80);
    expect((await peek("ratings/state"))!.stale).toEqual({});
    expect(await ratings()).toEqual(fresh(ids, [await night(omar, tid)]));
  });

  it("a night moves only its own club's ratings", async () => {
    const c1 = await startClub(OMAR, "X3");
    const c2 = await startClub(KARIM, "SH-Padel");
    const ids = await seedPlayers(c1, "p", 20);
    const first = await tenTeamNight(c1, ids, "2026-12-10");
    const second = await tenTeamNight(c2, [...ids].reverse(), "2026-12-12", KARIM);
    const omar = as(OMAR);
    await api.finalizeNight(await loadTournament(omar, first));
    const karim = as(KARIM);
    await api.finalizeNight(await loadTournament(karim, second));

    const both = await ratings();
    expect(both).toEqual(fresh(ids, [await night(karim, first), await night(karim, second)]));
    expect(Object.keys(both.p1).sort()).toEqual([c1, c2].sort());
    const events = await getDocs(collectionGroup(asGuest(), "ratingEvents"));
    expect(events.size).toBe(160);
    events.forEach((d) => expect(d.data().clubId).toBe(d.data().tid === first ? c1 : c2));

    await api.undoFinalize(await loadTournament(as(OMAR), first));
    const after = await ratings();
    expect(after).toEqual(fresh(ids, [await night(karim, second)]));
    for (const id of ids) {
      expect(after[id][c2]).toEqual(both[id][c2]);
      expect(after[id][c1]).toBeUndefined();
    }
  });
});

describe("club names", () => {
  it("anyone reads; only the owner writes a name", async () => {
    const c1 = await startClub(OMAR, "X3");
    await addAdmin(OMAR, c1, SARA);
    await assertSucceeds(setDoc(doc(as(OMAR), "clubNames", c1), { name: "X3" }));
    await assertSucceeds(getDoc(doc(asGuest(), "clubNames", c1)));
    await assertSucceeds(getDocs(collection(asGuest(), "clubNames")));
    await assertFails(setDoc(doc(as(SARA), "clubNames", c1), { name: "Sara's club" }));
    await assertFails(setDoc(doc(as(EVE), "clubNames", c1), { name: "Eve's club" }));
    await assertFails(setDoc(doc(asGuest(), "clubNames", c1), { name: "Guests" }));
    await assertFails(setDoc(doc(as(OMAR), "clubNames", c1), { name: "" }));
    await assertFails(setDoc(doc(as(OMAR), "clubNames", c1), { name: "X3", extra: 1 }));
    await assertFails(setDoc(doc(as(OMAR), "clubNames", "club-someone"), { name: "Not mine" }));
    await assertFails(deleteDoc(doc(as(SARA), "clubNames", c1)));
    expect(await peek(`clubNames/${c1}`)).toEqual({ name: "X3" });
  });
});

describe("the night's players", () => {
  /** Omar's club with a 10-team night and three players; returns what the tests need. */
  async function night() {
    const clubId = await startClub(OMAR);
    const omar = as(OMAR);
    const p1 = await api.addPlayer(clubId, OMAR.uid, "Omar Elsharkawy");
    const p2 = await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    const p3 = await api.addPlayer(clubId, OMAR.uid, "Karim Saleh");
    const tid = await api.createTournament(clubId, OMAR.uid, newTournament(5));
    const t = await loadTournament(omar, tid);
    return { clubId, omar, t, tid, p1, p2, p3 };
  }
  const entries = async (db: Firestore, tid: string) =>
    (await getDocs(collection(db, "tournaments", tid, "entries"))).docs.map((d) => ({ id: d.id, paid: d.data().paid }));
  const teamsOf = async (db: Firestore, tid: string) =>
    (await getDocs(collection(db, "tournaments", tid, "teams"))).docs.map((d) => ({ id: d.id, ...d.data() }) as Team);

  it("an admin adds players, ticks and unticks Paid, and removes one; anyone reads the list", async () => {
    const { omar, t, tid, p1, p2, p3 } = await night();
    for (const p of [p1, p2, p3]) await assertSucceeds(api.addEntry(t, p.id, OMAR.uid));
    expect(await peek(`tournaments/${tid}/entries/${p1.id}`)).toMatchObject({ paid: false, clubId: t.clubId, tid, addedBy: OMAR.uid });
    await assertSucceeds(api.setEntryPaid(t, p1.id, true, OMAR.uid));
    await assertSucceeds(api.setEntryPaid(t, p2.id, true, OMAR.uid));
    await assertSucceeds(api.setEntryPaid(t, p2.id, false, OMAR.uid));
    await assertSucceeds(api.removeEntry(t, p3.id, await teamsOf(omar, tid)));
    const guest = asGuest();
    expect((await entries(guest, tid)).sort((a, b) => a.id.localeCompare(b.id)))
      .toEqual([{ id: p1.id, paid: true }, { id: p2.id, paid: false }].sort((a, b) => a.id.localeCompare(b.id)));
  });

  it("adding a player already on the list leaves them once with their Paid tick", async () => {
    const { t, tid, p1 } = await night();
    await api.addEntry(t, p1.id, OMAR.uid);
    await api.setEntryPaid(t, p1.id, true, OMAR.uid);
    await assertSucceeds(api.addEntry(t, p1.id, OMAR.uid));
    expect(await count(`tournaments/${tid}/entries`)).toBe(1);
    expect(await peek(`tournaments/${tid}/entries/${p1.id}`)).toMatchObject({ paid: true });
  });

  it("guests, outsiders and another club's admin can't add, tick or remove", async () => {
    const { omar, t, tid, p1, p2 } = await night();
    await api.addEntry(t, p1.id, OMAR.uid);
    const teams = await teamsOf(omar, tid);
    await startClub(SARA, "SH-Padel");
    for (const who of [() => asGuest(), () => as(EVE), () => as(SARA)]) {
      who();
      await assertFails(api.addEntry(t, p2.id, "x"));
      await assertFails(api.setEntryPaid(t, p1.id, true, "x"));
      await assertFails(api.removeEntry(t, p1.id, teams));
    }
    expect(await peek(`tournaments/${tid}/entries/${p1.id}`)).toMatchObject({ paid: false });
  });

  it("the database refuses a list record for a player who doesn't exist, or a tick that changes more than Paid", async () => {
    const { omar, t, tid, p1 } = await night();
    const ref = (id: string) => doc(omar, "tournaments", tid, "entries", id);
    await assertFails(setDoc(ref("nobody"), { paid: false, clubId: t.clubId, tid, addedBy: OMAR.uid }));
    await assertFails(setDoc(ref(p1.id), { paid: "yes", clubId: t.clubId, tid, addedBy: OMAR.uid }));
    await assertFails(setDoc(ref(p1.id), { paid: false, clubId: "club-other", tid, addedBy: OMAR.uid }));
    await assertFails(setDoc(ref(p1.id), { paid: false, clubId: t.clubId, tid, addedBy: "someone-else" }));
    await api.addEntry(t, p1.id, OMAR.uid);
    await assertFails(updateDoc(ref(p1.id), { paid: true, clubId: "club-other" }));
    await assertFails(updateDoc(ref(p1.id), { addedBy: "someone-else" }));
    await assertSucceeds(updateDoc(ref(p1.id), { paid: true }));
  });

  it("removing a player who is on a team takes them off the team and keeps the scores", async () => {
    const { omar, t, tid, p1, p2 } = await night();
    for (const p of [p1, p2]) await api.addEntry(t, p.id, OMAR.uid);
    await api.saveTeamPlayers(t, { A1: [p1.id, p2.id] });
    await api.saveScore(t, await loadMatch(omar, tid, "A-r0-0"), 1, 4, OMAR.uid);
    const a1 = (await teamsOf(omar, tid)).find((x) => x.id === "A1")!;
    expect(a1.playerIds).toEqual([p1.id, p2.id]);
    await assertSucceeds(api.removeEntry(t, p1.id, await teamsOf(omar, tid)));
    expect(await peek(`tournaments/${tid}/teams/A1`)).toMatchObject({ playerIds: [p2.id] });
    expect(await peek(`tournaments/${tid}/entries/${p1.id}`)).toBeUndefined();
    expect(await peek(`tournaments/${tid}/matches/A-r0-0`)).toMatchObject({ score1: 4 });
  });

  it("reset teams keeps the list; deleting the tournament keeps it frozen", async () => {
    const { omar, t, tid, p1, p2, p3 } = await night();
    for (const p of [p1, p2]) await api.addEntry(t, p.id, OMAR.uid);
    await api.setEntryPaid(t, p1.id, true, OMAR.uid);
    await api.saveTeamPlayers(t, { A1: [p1.id, p2.id] });
    await assertSucceeds(api.resetTeams(await loadTournament(omar, tid)));
    expect(await count(`tournaments/${tid}/entries`)).toBe(2);
    expect(await peek(`tournaments/${tid}/teams/A1`)).toMatchObject({ playerIds: [] });
    await assertSucceeds(api.deleteTournament(tid));
    expect(await peek(`tournaments/${tid}`)).toBeUndefined();
    expect(await count(`tournaments/${tid}/entries`)).toBe(2);
    await assertFails(api.setEntryPaid(t, p2.id, true, OMAR.uid));
    await assertFails(api.addEntry(t, p3.id, OMAR.uid));
  });

  it("Save teams puts picked players on the list, even a whole cup of 24 at once", async () => {
    const clubId = await startClub(OMAR);
    const omar = as(OMAR);
    const tid = await api.createTournament(clubId, OMAR.uid, { ...newTournament(4), format: "cup12" });
    const t = await loadTournament(omar, tid);
    const ps = [];
    for (let i = 0; i < 24; i++) ps.push(await api.addPlayer(clubId, OMAR.uid, `Player ${String.fromCharCode(97 + i)}${String.fromCharCode(97 + i)} Test`));
    const seats = Object.fromEntries(["A", "B", "C", "D"].flatMap((g) => [1, 2, 3].map((k) => `${g}${k}`)).map((s, i) => [s, [ps[2 * i].id, ps[2 * i + 1].id]]));
    await assertSucceeds(api.saveTeamPlayers(t, seats, { clubId, uid: OMAR.uid, ids: ps.map((p) => p.id) }));
    expect(await count(`tournaments/${tid}/entries`)).toBe(24);
    expect(await peek(`tournaments/${tid}/entries/${ps[23].id}`)).toMatchObject({ paid: false, clubId, tid });
    expect(await peek(`tournaments/${tid}/teams/D3`)).toMatchObject({ playerIds: [ps[22].id, ps[23].id] });
    // A few at once go in the same write as the teams.
    const { t: t2, p1, p2 } = await night();
    await assertSucceeds(api.saveTeamPlayers(t2, { A1: [p1.id, p2.id] }, { clubId: t2.clubId, uid: OMAR.uid, ids: [p1.id, p2.id] }));
    expect(await count(`tournaments/${t2.id}/entries`)).toBe(2);
  });

  it("a club's list records are found in one query", async () => {
    const { t, p1, p2 } = await night();
    await api.addEntry(t, p1.id, OMAR.uid);
    const sara = await startClub(SARA, "SH-Padel");
    const s = as(SARA);
    const st = await loadTournament(s, await api.createTournament(sara, SARA.uid, newTournament(4)));
    await api.addEntry(st, p2.id, SARA.uid);
    const guest = asGuest();
    const mine = await getDocs(query(collectionGroup(guest, "entries"), where("clubId", "==", t.clubId)));
    expect(mine.docs.map((d) => [d.id, d.data().tid])).toEqual([[p1.id, t.id]]);
  });
});

/* ---------- Player accounts and registering for a night ---------- */

const ALI: Person = { uid: "ali-uid", email: "Ali.Hassan@Example.com", displayName: "Ali H" };
type Ask = { playerId?: string | null; name?: string | null; gender?: "m" | "f"; side?: "right" | "left" | "both"; tid?: string | null };

describe("player accounts", () => {
  /** Omar's club with two players on the shared list. */
  async function players() {
    const clubId = await startClub(OMAR);
    const p1 = await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    const p2 = await api.addPlayer(clubId, OMAR.uid, "Karim Saleh");
    return { clubId, p1, p2 };
  }
  async function ask(who: Person, o: Ask) {
    as(who);
    await api.askForAccount(user(who), { playerId: null, name: null, gender: "m", side: "right", tid: null, ...o });
  }
  const account = async (uid: string) => ({ id: uid, ...(await peek(`accounts/${uid}`)) }) as Account;
  /** Omar approves `uid`'s account. */
  async function approve(clubId: string, uid: string, o: Parameters<typeof api.approveAccount>[2] = {}) {
    const a = await account(uid);
    as(OMAR);
    return api.approveAccount(a, { uid: OMAR.uid, clubId }, o);
  }

  it("asks to be a player on the list, and is approved: linked, with the side public and male/female private", async () => {
    const { clubId, p1 } = await players();
    await assertSucceeds(ask(ALI, { playerId: p1.id, gender: "m", side: "left" }));
    expect(await peek(`accounts/${ALI.uid}`)).toMatchObject({
      displayName: "Ali H", email: ALI.email, status: "waiting", playerId: p1.id, name: null, gender: "m", side: "left", tid: null,
    });
    expect(await approve(clubId, ALI.uid)).toBe(p1.id);
    expect(await peek(`players/${p1.id}`)).toMatchObject({ uid: ALI.uid, side: "left", name: "Ali Hassan" });
    expect(await peek(`players/${p1.id}`)).not.toHaveProperty("gender");
    expect(await peek(`playerPrivate/${p1.id}`)).toEqual({ gender: "m" });
    const a = await peek(`accounts/${ALI.uid}`);
    expect(a).toMatchObject({ status: "approved", playerId: p1.id, decidedBy: OMAR.uid });
    // The player's record is now the only place for these.
    for (const k of ["gender", "side"]) expect(a).not.toHaveProperty(k);
  });

  it("asks as someone new, and approving adds them to the shared list with their name lock", async () => {
    const { clubId } = await players();
    await ask(ALI, { name: "Ali  mahmoud", side: "both", gender: "m" });
    expect(await peek(`accounts/${ALI.uid}`)).toMatchObject({ playerId: null, name: "Ali Mahmoud" });
    const id = await approve(clubId, ALI.uid);
    expect(await peek(`players/${id}`)).toMatchObject({
      name: "Ali Mahmoud", nameKey: "alimahmoud", clubId, uid: ALI.uid, side: "both", ratedMatches: 0, createdBy: OMAR.uid,
    });
    expect(await peek("playerNames/alimahmoud")).toEqual({ playerId: id });
    expect(await peek(`playerPrivate/${id}`)).toEqual({ gender: "m" });
    expect(await peek(`accounts/${ALI.uid}`)).toMatchObject({ status: "approved", playerId: id });
  });

  it("an organizer links a new name to the player they really are", async () => {
    const { clubId, p1 } = await players();
    await ask(ALI, { name: "Aly Hassan" });
    expect(await approve(clubId, ALI.uid, { playerId: p1.id })).toBe(p1.id);
    expect(await peek(`players/${p1.id}`)).toMatchObject({ name: "Ali Hassan", uid: ALI.uid });
    expect(await peek("playerNames/alyhassan")).toBeUndefined();
  });

  it("two people say they're the same player: the second approval is refused, and says so", async () => {
    const { clubId, p1 } = await players();
    await ask(ALI, { playerId: p1.id });
    await ask(EVE, { playerId: p1.id });
    await approve(clubId, ALI.uid);
    await expect(approve(clubId, EVE.uid)).rejects.toThrow(api.PlayerHasAccountError);
    expect(await peek(`players/${p1.id}`)).toMatchObject({ uid: ALI.uid });
    expect(await peek(`accounts/${EVE.uid}`)).toMatchObject({ status: "waiting" });
  });

  it("the new name was taken while they waited: the organizer is told whose it is", async () => {
    const { clubId } = await players();
    await ask(ALI, { name: "Ali Mahmoud" });
    as(OMAR);
    const taken = await api.addPlayer(clubId, OMAR.uid, "Ali Mahmoud");
    await expect(approve(clubId, ALI.uid)).rejects.toMatchObject({ name: "NameTakenError", playerId: taken.id });
    expect(await approve(clubId, ALI.uid, { playerId: taken.id })).toBe(taken.id);
  });

  it("not approved: they can fix it and send it again, or take it back", async () => {
    const { p1, p2 } = await players();
    await ask(ALI, { playerId: p1.id });
    const a = await account(ALI.uid);
    as(OMAR);
    await assertSucceeds(api.refuseAccount(a, OMAR.uid));
    expect(await peek(`accounts/${ALI.uid}`)).toMatchObject({ status: "refused", decidedBy: OMAR.uid });
    await assertSucceeds(ask(ALI, { playerId: p2.id }));
    expect(await peek(`accounts/${ALI.uid}`)).toMatchObject({ status: "waiting", playerId: p2.id });
    expect(await peek(`accounts/${ALI.uid}`)).not.toHaveProperty("decidedBy");
    await assertSucceeds(api.withdrawAccount(ALI.uid));
    expect(await peek(`accounts/${ALI.uid}`)).toBeUndefined();
  });

  it("disconnecting an account keeps the player, who can then be claimed again", async () => {
    const { clubId, p1 } = await players();
    await ask(ALI, { playerId: p1.id });
    await approve(clubId, ALI.uid);
    as(OMAR);
    await assertSucceeds(api.disconnectAccount({ ...p1, uid: ALI.uid }));
    expect(await peek(`accounts/${ALI.uid}`)).toBeUndefined();
    expect(await peek(`players/${p1.id}`)).toMatchObject({ uid: null, name: "Ali Hassan" });
    await assertSucceeds(ask(EVE, { playerId: p1.id }));
  });

  it("the database refuses faked requests", async () => {
    const { clubId, p1 } = await players();
    const eve = as(EVE);
    const good = { displayName: "Eve", email: EVE.email, status: "waiting", playerId: p1.id, name: null, gender: "f", side: "left", tid: null, askedAt: serverTimestamp() };
    const mine = doc(eve, "accounts", EVE.uid);
    for (const bad of [
      { status: "approved" }, { email: "omar@example.com" }, { gender: "x" }, { side: "middle" }, { playerId: "nobody" },
      { playerId: null, name: "عمر" }, { playerId: null, name: null }, { name: "Both Given" }, { extra: 1 }, { askedAt: new Date(0) },
    ]) await assertFails(setDoc(mine, { ...good, ...bad }));
    await assertFails(setDoc(doc(eve, "accounts", "someone-else"), good));
    await assertSucceeds(setDoc(mine, good));
    // And nobody approves themselves, or takes a player by hand.
    await assertFails(updateDoc(mine, { status: "approved" }));
    await assertFails(updateDoc(doc(eve, "players", p1.id), { uid: EVE.uid }));
    const b = writeBatch(eve);
    b.update(mine, { status: "approved", playerId: p1.id });
    b.update(doc(eve, "players", p1.id), { uid: EVE.uid });
    await assertFails(b.commit());
    // Someone already linked can't be claimed.
    await ask(ALI, { playerId: p1.id });
    await approve(clubId, ALI.uid);
    as(EVE);
    await assertFails(updateDoc(doc(h.db as Firestore, "accounts", EVE.uid), { playerId: p1.id, askedAt: serverTimestamp() }));
  });

  it("an organizer can't link half: the account and the player always go together", async () => {
    const { p1 } = await players();
    await ask(ALI, { playerId: p1.id });
    const omar = as(OMAR);
    await assertFails(updateDoc(doc(omar, "players", p1.id), { uid: ALI.uid }));
    await assertFails(updateDoc(doc(omar, "accounts", ALI.uid), { status: "approved" }));
  });

  it("only organizers read who's waiting and who's male or female; each person reads their own", async () => {
    const { clubId, p1, p2 } = await players();
    await ask(ALI, { playerId: p1.id });
    const waiting = (db: Firestore) => getDocs(query(collection(db, "accounts"), where("status", "==", "waiting")));
    expect((await waiting(as(OMAR))).size).toBe(1);
    await assertSucceeds(getDoc(doc(as(ALI), "accounts", ALI.uid)));
    for (const db of [asGuest(), as(EVE)]) {
      await assertFails(waiting(db));
      await assertFails(getDoc(doc(db, "accounts", ALI.uid)));
    }
    await approve(clubId, ALI.uid);
    as(OMAR);
    await api.renamePlayer(p2, p2.name, clubId, undefined, { side: "left", gender: "f" });
    expect((await getDocs(collection(as(OMAR), "playerPrivate"))).size).toBe(2);
    await assertSucceeds(getDoc(doc(as(ALI), "playerPrivate", p1.id)));
    await assertFails(getDoc(doc(as(ALI), "playerPrivate", p2.id)));
    await assertFails(getDocs(collection(asGuest(), "playerPrivate")));
  });

  it("a player changes their own side and male/female, and nothing else", async () => {
    const { clubId, p1, p2 } = await players();
    await ask(ALI, { playerId: p1.id, side: "right" });
    await approve(clubId, ALI.uid);
    const ali = as(ALI);
    await assertSucceeds(api.saveDetails(p1.id, { side: "both", gender: "f" }));
    expect(await peek(`players/${p1.id}`)).toMatchObject({ side: "both" });
    expect(await peek(`playerPrivate/${p1.id}`)).toEqual({ gender: "f" });
    await assertFails(api.saveDetails(p2.id, { side: "left" }));
    await assertFails(api.saveDetails(p2.id, { gender: "m" }));
    const me = doc(ali, "players", p1.id);
    for (const bad of [{ side: "up" }, { name: "Ali The Great" }, { ratedMatches: 50 }, { ratings: { x: { rating: 9000, ratedMatches: 1 } } }, { uid: null }, { nickname: "Boss" }])
      await assertFails(updateDoc(me, bad));
    await assertFails(setDoc(doc(ali, "playerPrivate", p1.id), { gender: "m", note: "hi" }));
  });

  it("an organizer sets the side and male/female with the name in one write, and clears them", async () => {
    const { clubId, p1 } = await players();
    as(OMAR);
    const after = await api.renamePlayer(p1, "Ali Hassan", clubId, "Aloush", { side: "left", gender: "m" });
    expect(after).toMatchObject({ nickname: "Aloush", side: "left" });
    expect(await peek(`playerPrivate/${p1.id}`)).toEqual({ gender: "m" });
    await api.renamePlayer(after, "Ali Hassan", clubId, "Aloush", { side: null, gender: null });
    expect(await peek(`players/${p1.id}`)).not.toHaveProperty("side");
    expect(await peek(`playerPrivate/${p1.id}`)).toBeUndefined();
    // A rename that doesn't mention them leaves them alone.
    await api.renamePlayer(p1, "Ali Hassan", clubId, undefined, { side: "right", gender: "m" });
    await api.renamePlayer(p1, "Ali Hassan Jr", clubId);
    expect(await peek(`players/${p1.id}`)).toMatchObject({ name: "Ali Hassan Jr", side: "right" });
    expect(await peek(`playerPrivate/${p1.id}`)).toEqual({ gender: "m" });
  });

  it("a player with an account can't be deleted until it's disconnected; then nothing of them is left", async () => {
    const { clubId, p1 } = await players();
    await ask(ALI, { playerId: p1.id });
    await approve(clubId, ALI.uid);
    as(OMAR);
    await assertFails(api.deletePlayer({ ...p1, uid: ALI.uid }));
    await api.disconnectAccount({ ...p1, uid: ALI.uid });
    await assertSucceeds(api.deletePlayer(p1));
    expect(await peek(`players/${p1.id}`)).toBeUndefined();
    expect(await peek(`playerPrivate/${p1.id}`)).toBeUndefined();
  });

  it("signing up never makes anyone an organizer", async () => {
    const { clubId, p1 } = await players();
    await ask(ALI, { playerId: p1.id });
    await approve(clubId, ALI.uid);
    as(ALI);
    expect((await api.loadMemberships(user(ALI))).current).toBeNull();
    await assertFails(api.createTournament(clubId, ALI.uid, newTournament(4)));
    await assertFails(api.addPlayer(clubId, ALI.uid, "New Person"));
  });
});

describe("registering for a night", () => {
  /** A 8-team night open for registration; Ali is a linked player, Karim isn't. */
  async function night() {
    const clubId = await startClub(OMAR);
    const p1 = await api.addPlayer(clubId, OMAR.uid, "Ali Hassan");
    const p2 = await api.addPlayer(clubId, OMAR.uid, "Karim Saleh");
    const tid = await api.createTournament(clubId, OMAR.uid, newTournament(4));
    const t = await loadTournament(as(OMAR), tid);
    await link(ALI, p1.id, clubId);
    as(OMAR);
    await api.setRegistration(t, true);
    return { clubId, t, tid, p1, p2 };
  }
  async function link(who: Person, playerId: string, clubId: string) {
    as(who);
    await api.askForAccount(user(who), { playerId, name: null, gender: "m", side: "right", tid: null });
    const a = { id: who.uid, ...(await peek(`accounts/${who.uid}`)) } as Account;
    as(OMAR);
    await api.approveAccount(a, { uid: OMAR.uid, clubId });
  }
  const asked = async (db: Firestore, tid: string) => (await getDocs(collection(db, "tournaments", tid, "applications"))).docs.map((d) => ({ id: d.id, status: d.data().status }));

  it("a player asks, the organizer sees it and confirms: on the list, not paid, and the request is gone", async () => {
    const { clubId, t, tid, p1 } = await night();
    as(ALI);
    await assertSucceeds(api.applyToNight(t, p1.id, ALI.uid));
    expect(await peek(`tournaments/${tid}/applications/${p1.id}`)).toMatchObject({ uid: ALI.uid, clubId, tid, status: "applied" });
    expect(await asked(as(OMAR), tid)).toEqual([{ id: p1.id, status: "applied" }]);
    await assertSucceeds(api.addEntry(t, p1.id, OMAR.uid));
    expect(await peek(`tournaments/${tid}/entries/${p1.id}`)).toMatchObject({ paid: false, addedBy: OMAR.uid });
    expect(await count(`tournaments/${tid}/applications`)).toBe(0);
    // Already on the list: nothing to ask for.
    as(ALI);
    await assertFails(api.applyToNight(t, p1.id, ALI.uid));
  });

  it("asking works only while registration is open", async () => {
    const { t, p1 } = await night();
    as(OMAR);
    await api.setRegistration(t, false);
    expect(await peek(`tournaments/${t.id}`)).not.toHaveProperty("registration");
    as(ALI);
    await assertFails(api.applyToNight(t, p1.id, ALI.uid));
    as(OMAR);
    await api.setRegistration(t, true);
    as(ALI);
    await assertSucceeds(api.applyToNight(t, p1.id, ALI.uid));
    await assertSucceeds(api.takeBackApplication(t, p1.id));
    await assertSucceeds(api.applyToNight(t, p1.id, ALI.uid));
  });

  it("declined for the night: the player can't ask again, and the organizer can still confirm", async () => {
    const { t, tid, p1 } = await night();
    as(ALI);
    await api.applyToNight(t, p1.id, ALI.uid);
    as(OMAR);
    await assertSucceeds(api.declineApplication(t, p1.id, OMAR.uid));
    expect(await peek(`tournaments/${tid}/applications/${p1.id}`)).toMatchObject({ status: "declined", decidedBy: OMAR.uid });
    as(ALI);
    await assertFails(api.applyToNight(t, p1.id, ALI.uid));
    await assertFails(api.takeBackApplication(t, p1.id));
    as(OMAR);
    await assertSucceeds(api.addEntry(t, p1.id, OMAR.uid));
    expect(await count(`tournaments/${tid}/applications`)).toBe(0);
  });

  it("a confirmed player can leave until they've paid, and can ask again", async () => {
    const { t, tid, p1 } = await night();
    as(OMAR);
    await api.addEntry(t, p1.id, OMAR.uid);
    await api.setEntryPaid(t, p1.id, true, OMAR.uid);
    as(ALI);
    await assertFails(api.leaveNight(t, p1.id, ALI.uid));
    as(OMAR);
    await api.setEntryPaid(t, p1.id, false, OMAR.uid);
    as(ALI);
    await assertSucceeds(api.leaveNight(t, p1.id, ALI.uid));
    expect(await peek(`tournaments/${tid}/entries/${p1.id}`)).toBeUndefined();
    expect(await asked(as(OMAR), tid)).toEqual([{ id: p1.id, status: "left" }]);
    as(ALI);
    await assertSucceeds(api.applyToNight(t, p1.id, ALI.uid));
    expect(await peek(`tournaments/${tid}/applications/${p1.id}`)).toMatchObject({ status: "applied" });
  });

  it("nobody puts themselves on the list, asks for someone else, jumps the queue or reads who asked", async () => {
    const { clubId, t, tid, p1, p2 } = await night();
    const ali = as(ALI);
    const ask = (id: string, o = {}) => setDoc(doc(ali, "tournaments", tid, "applications", id),
      { uid: ALI.uid, clubId, tid, status: "applied", askedAt: serverTimestamp(), ...o });
    await assertFails(api.addEntry(t, p1.id, ALI.uid));
    await assertFails(ask(p2.id));
    await assertFails(ask(p1.id, { askedAt: new Date(0) }));
    await assertFails(ask(p1.id, { uid: EVE.uid }));
    await assertFails(ask(p1.id, { note: "please" }));
    await assertFails(asked(ali, tid));
    await assertSucceeds(ask(p1.id));
    await assertSucceeds(getDoc(doc(ali, "tournaments", tid, "applications", p1.id)));
    for (const db of [asGuest(), as(EVE)]) {
      await assertFails(asked(db, tid));
      await assertFails(getDoc(doc(db, "tournaments", tid, "applications", p1.id)));
      await assertFails(api.declineApplication(t, p1.id, "x"));
      await assertFails(api.setRegistration(t, false));
    }
    // On the list, they can't tick themselves paid or take anyone else off.
    as(OMAR);
    await api.addEntry(t, p1.id, OMAR.uid);
    await api.addEntry(t, p2.id, OMAR.uid);
    as(ALI);
    await assertFails(api.setEntryPaid(t, p1.id, true, ALI.uid));
    await assertFails(api.leaveNight(t, p2.id, ALI.uid));
    await assertFails(deleteDoc(doc(h.db as Firestore, "tournaments", tid, "entries", p1.id))); // without leaving a note
  });

  it("approving someone who came from the night adds them in the same step, or keeps their place in the queue", async () => {
    const { clubId, t, tid, p2 } = await night();
    const ask = async (who: Person, o: Ask) => {
      as(who);
      await api.askForAccount(user(who), { playerId: null, name: null, gender: "m", side: "right", tid, ...o });
      return { id: who.uid, ...(await peek(`accounts/${who.uid}`)) } as Account;
    };
    const eve = await ask(EVE, { name: "Eve Nabil", gender: "f" });
    const sara = await ask(SARA, { playerId: p2.id, gender: "f" });
    as(OMAR);
    const id = await api.approveAccount(eve, { uid: OMAR.uid, clubId }, { night: t, add: true });
    expect(await peek(`tournaments/${tid}/entries/${id}`)).toMatchObject({ paid: false, clubId, tid });
    await api.approveAccount(sara, { uid: OMAR.uid, clubId }, { night: t });
    expect(await peek(`tournaments/${tid}/entries/${p2.id}`)).toBeUndefined();
    const kept = await peek(`tournaments/${tid}/applications/${p2.id}`);
    expect(kept).toMatchObject({ status: "applied", uid: SARA.uid });
    expect(kept.askedAt.toMillis()).toBe((sara.askedAt as any).toMillis());
  });

  it("another club's organizer approves accounts, but has no say in this club's night", async () => {
    const { t, tid, p1, p2 } = await night();
    const other = await startClub(SARA, "SH-Padel");
    as(EVE);
    await api.askForAccount(user(EVE), { playerId: p2.id, name: null, gender: "f", side: "left", tid });
    const eve = { id: EVE.uid, ...(await peek(`accounts/${EVE.uid}`)) } as Account;
    as(ALI);
    await api.applyToNight(t, p1.id, ALI.uid);
    const sara = as(SARA);
    await assertFails(asked(sara, tid));
    await assertFails(api.addEntry(t, p1.id, SARA.uid));
    await assertFails(api.approveAccount(eve, { uid: SARA.uid, clubId: other }, { night: t, add: true }));
    await assertSucceeds(api.approveAccount(eve, { uid: SARA.uid, clubId: other }));
  });

  it("deleting a night takes its requests with it", async () => {
    const { t, tid, p1 } = await night();
    as(ALI);
    await api.applyToNight(t, p1.id, ALI.uid);
    as(OMAR);
    await assertSucceeds(api.deleteTournament(tid));
    expect(await count(`tournaments/${tid}/applications`)).toBe(0);
  });

  it("Save teams takes away the requests of the people it adds", async () => {
    const { clubId, t, tid, p1 } = await night();
    as(ALI);
    await api.applyToNight(t, p1.id, ALI.uid);
    as(OMAR);
    await assertSucceeds(api.saveTeamPlayers(t, { A1: [p1.id] }, { clubId, uid: OMAR.uid, ids: [p1.id] }));
    expect(await count(`tournaments/${tid}/applications`)).toBe(0);
    expect(await count(`tournaments/${tid}/entries`)).toBe(1);
  });
});

describe("two names, one person", () => {
  /** Karim Saleh has played; Ali signed up as the new name "Karim A. Saleh" and was approved. A night open for registration. */
  async function doubled() {
    const clubId = await startClub(OMAR);
    const real = await api.addPlayer(clubId, OMAR.uid, "Karim Saleh");
    const mate = await api.addPlayer(clubId, OMAR.uid, "Tarek Fahmy");
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore() as unknown as Firestore, "players", real.id), { ratedMatches: 8, ratings: { [clubId]: { rating: 936.5, ratedMatches: 8 } } });
    });
    as(ALI);
    await api.askForAccount(user(ALI), { playerId: null, name: "Karim A. Saleh", gender: "m", side: "both", tid: null });
    const a = { id: ALI.uid, ...(await peek(`accounts/${ALI.uid}`)) } as Account;
    as(OMAR);
    const extraId = await api.approveAccount(a, { uid: OMAR.uid, clubId });
    const night = async (name: string, date = "2027-01-02") => {
      const t = await loadTournament(as(OMAR), await api.createTournament(clubId, OMAR.uid, { ...newTournament(4), name, date }));
      await api.setRegistration(t, true);
      return t;
    };
    const by = { uid: OMAR.uid, clubId, clubIds: [clubId] };
    return { clubId, mate, night, by, real: await player(real.id), extra: await player(extraId) };
  }
  const player = async (id: string) => ({ id, ...(await peek(`players/${id}`)) }) as Player;
  const listed = (t: Tournament, p: Player) => peek(`tournaments/${t.id}/entries/${p.id}`);
  const request = (t: Tournament, p: Player) => peek(`tournaments/${t.id}/applications/${p.id}`);

  it("the account, side and places move to the real player, who keeps their ranking; the extra name is gone", async () => {
    const { clubId, mate, night, by, real, extra } = await doubled();
    const [paid, asked, both, old] = [await night("Paid"), await night("Asked"), await night("Both"), await night("Nothing")];
    await api.saveTeamPlayers(paid, { A1: [extra.id, mate.id] }, { clubId, uid: OMAR.uid, ids: [extra.id, mate.id] });
    await api.setEntryPaid(paid, extra.id, true, OMAR.uid);
    as(ALI);
    await api.applyToNight(asked, extra.id, ALI.uid);
    const askedAt = (await request(asked, extra)).askedAt.toMillis();
    as(OMAR);
    await api.addEntry(both, real.id, OMAR.uid);
    await api.addEntry(both, extra.id, OMAR.uid);
    await api.setEntryPaid(both, extra.id, true, OMAR.uid);

    expect((await api.mergePlayer(extra, real, by)).sort()).toEqual([paid.id, asked.id, both.id].sort());

    expect(await peek(`accounts/${ALI.uid}`)).toMatchObject({ status: "approved", playerId: real.id, email: ALI.email });
    expect(await player(real.id)).toMatchObject({ name: "Karim Saleh", uid: ALI.uid, side: "both", ratedMatches: 8, ratings: { [clubId]: { rating: 936.5 } } });
    expect(await peek(`playerPrivate/${real.id}`)).toEqual({ gender: "m" });
    for (const path of [`players/${extra.id}`, `playerPrivate/${extra.id}`, `playerNames/${extra.nameKey}`]) expect(await peek(path)).toBeUndefined();
    expect(await listed(paid, real)).toMatchObject({ paid: true, tid: paid.id, clubId });
    expect((await peek<Team>(`tournaments/${paid.id}/teams/A1`))!.playerIds).toEqual([real.id, mate.id]);
    expect(await count(`tournaments/${paid.id}/entries`)).toBe(2);
    const moved = await request(asked, real);
    expect(moved).toMatchObject({ status: "applied", uid: ALI.uid });
    expect(moved.askedAt.toMillis()).toBe(askedAt); // the same place in the queue
    expect(await count(`tournaments/${asked.id}/applications`)).toBe(1);
    expect(await listed(both, real)).toMatchObject({ paid: true }); // on it twice, paid once: that's paid
    expect(await count(`tournaments/${both.id}/entries`)).toBe(1);
    expect(await count(`tournaments/${old.id}/entries`)).toBe(0);
    // The player's own phone: they're the real player now.
    as(ALI);
    await assertSucceeds(api.saveDetails(real.id, { side: "left" }));
    await assertSucceeds(api.takeBackApplication(asked, real.id));
    // And the name can be used again.
    as(OMAR);
    await assertSucceeds(api.addPlayer(clubId, OMAR.uid, "Karim A. Saleh"));
  });

  it("someone declined for a night, or who gave up their place, stays so", async () => {
    const { night, by, real, extra } = await doubled();
    const [no, left] = [await night("No"), await night("Left")];
    as(ALI);
    await api.applyToNight(no, extra.id, ALI.uid);
    as(OMAR);
    await api.declineApplication(no, extra.id, OMAR.uid);
    await api.addEntry(left, extra.id, OMAR.uid);
    as(ALI);
    await api.leaveNight(left, extra.id, ALI.uid);
    as(OMAR);
    await api.mergePlayer(extra, real, by);
    expect(await request(no, real)).toMatchObject({ status: "declined" });
    expect(await request(left, real)).toMatchObject({ status: "left" });
    as(ALI);
    await assertFails(api.applyToNight(no, real.id, ALI.uid));
    await assertSucceeds(api.applyToNight(left, real.id, ALI.uid));
  });

  it("two names nobody has an account for: what the real one is missing is filled in, and nothing else changes", async () => {
    const { clubId, by, mate } = await doubled();
    const extra = await api.addPlayer(clubId, OMAR.uid, "Tarek Fahmi");
    await api.renamePlayer(extra, extra.name, clubId, "Fahmi", { side: "left", gender: "m" });
    await api.renamePlayer(mate, mate.name, clubId, "", { side: "right", gender: null });
    await api.mergePlayer(await player(extra.id), await player(mate.id), by);
    expect(await player(mate.id)).toMatchObject({ uid: null, side: "right", nickname: "Fahmi" });
    expect(await peek(`playerPrivate/${mate.id}`)).toEqual({ gender: "m" });
    expect(await peek(`players/${extra.id}`)).toBeUndefined();
  });

  it("interrupted part-way, doing it again finishes it", async () => {
    const { night, by, real, extra } = await doubled();
    const [n1, n2] = [await night("One"), await night("Two")];
    await api.addEntry(n1, extra.id, OMAR.uid);
    await api.addEntry(n2, extra.id, OMAR.uid);
    // The account has moved and one night is done; the other, and the extra name, aren't.
    const db = as(OMAR);
    const b = writeBatch(db);
    b.update(doc(db, "accounts", ALI.uid), { playerId: real.id });
    b.update(doc(db, "players", real.id), { uid: ALI.uid });
    b.update(doc(db, "players", extra.id), { uid: null });
    await b.commit();
    await api.addEntry(n1, real.id, OMAR.uid);
    await api.removeEntry(n1, extra.id, []);
    await assertSucceeds(api.mergePlayer(await player(extra.id), await player(real.id), by));
    for (const t of [n1, n2]) { expect(await listed(t, real)).toBeTruthy(); expect(await listed(t, extra)).toBeUndefined(); }
    expect(await peek(`players/${extra.id}`)).toBeUndefined();
  });

  it("changes nothing when it can't be done: both on a team, another club's night, or both have played or have accounts", async () => {
    const { clubId, mate, night, by, real, extra } = await doubled();
    const t = await night("Friday");
    await api.saveTeamPlayers(t, { A1: [extra.id, mate.id], A2: [real.id] }, { clubId, uid: OMAR.uid, ids: [extra.id, mate.id, real.id] });
    const still = async () => {
      expect(await peek(`accounts/${ALI.uid}`)).toMatchObject({ playerId: extra.id });
      expect(await player(extra.id)).toMatchObject({ uid: ALI.uid });
      expect((await player(real.id)).uid).toBeNull();
    };
    await expect(api.mergePlayer(extra, real, by)).rejects.toMatchObject({ name: "MergeError", reason: "teams", night: "Friday" });
    await still();
    await api.removeEntry(t, real.id, [{ id: "A2", playerIds: [real.id] } as Team]);
    const other = await startClub(SARA, "SH-Padel");
    const theirs = await loadTournament(as(SARA), await api.createTournament(other, SARA.uid, { ...newTournament(4), name: "SH Night" }));
    await api.addEntry(theirs, extra.id, SARA.uid);
    as(OMAR);
    await expect(api.mergePlayer(extra, real, by)).rejects.toMatchObject({ name: "MergeError", reason: "club", night: "SH Night" });
    await still();
    await expect(api.mergePlayer(real, extra, by)).rejects.toMatchObject({ name: "MergeError", reason: "played" });
    await still();
    as(EVE);
    await api.askForAccount(user(EVE), { playerId: real.id, name: null, gender: "f", side: "left", tid: null });
    as(OMAR);
    await api.approveAccount({ id: EVE.uid, ...(await peek(`accounts/${EVE.uid}`)) } as Account, { uid: OMAR.uid, clubId });
    await expect(api.mergePlayer(extra, real, by)).rejects.toMatchObject({ name: "PlayerHasAccountError" });
    expect(await peek(`accounts/${ALI.uid}`)).toMatchObject({ playerId: extra.id });
  });

  it("a team changed on a finalized night asks for the rankings to be worked out again", async () => {
    const { mate, night, by, real, extra, clubId } = await doubled();
    const t = await night("Done");
    await api.saveTeamPlayers(t, { A1: [extra.id, mate.id] }, { clubId, uid: OMAR.uid, ids: [extra.id, mate.id] });
    await env.withSecurityRulesDisabled(async (ctx) => { await updateDoc(doc(ctx.firestore() as unknown as Firestore, "tournaments", t.id), { finalizedAt: serverTimestamp() }); });
    await api.mergePlayer(extra, real, by);
    expect(await peek("ratings/state")).toMatchObject({ stale: { [t.id]: "2027-01-02" } });
  });

  it("the database refuses a half-moved account, and anyone but an organizer moving one", async () => {
    const { real, extra, clubId } = await doubled();
    const move = (db: Firestore, o: { from?: boolean; into?: boolean; account?: Record<string, unknown> } = {}) => {
      const b = writeBatch(db);
      b.update(doc(db, "accounts", ALI.uid), { playerId: real.id, ...o.account });
      if (o.into !== false) b.update(doc(db, "players", real.id), { uid: ALI.uid });
      if (o.from !== false) b.update(doc(db, "players", extra.id), { uid: null });
      return b.commit();
    };
    await assertFails(move(as(OMAR), { into: false }));
    await assertFails(move(as(OMAR), { from: false })); // one account on two players
    await assertFails(move(as(OMAR), { account: { email: "someone@else.com" } }));
    await assertFails(move(as(ALI)));
    await assertFails(move(as(EVE)));
    await assertFails(updateDoc(doc(as(OMAR), "players", extra.id), { uid: null }));
    await startClub(SARA, "SH-Padel"); // any club's organizer can, like approving
    await assertSucceeds(move(as(SARA)));
    await assertFails(api.deletePlayer(await player(extra.id))); // but only the club that added a name removes it
    expect(clubId).toBeTruthy();
  });
});
