import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { buildCupMatches, CUP_SEATS } from "../../src/lib/cup";

// Seeds the emulators through REST ("Bearer owner" bypasses the rules), then drives the app like a person would.
const FS = "http://127.0.0.1:8080";
// Each worker has its own database, so tests can run side by side.
const PROJECT = `demo-x3-e2e-${process.env.TEST_PARALLEL_INDEX ?? 0}`;
const DOCS = `projects/${PROJECT}/databases/(default)/documents`;
const AUTH = "http://127.0.0.1:9099";
const HEAD = { Authorization: "Bearer owner", "Content-Type": "application/json" };

type Data = Record<string, unknown>;
const val = (v: unknown): Data =>
  v === null ? { nullValue: null }
  : typeof v === "string" ? { stringValue: v }
  : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === "boolean" ? { booleanValue: v }
  : v instanceof Date ? { timestampValue: v.toISOString() }
  : Array.isArray(v) ? { arrayValue: { values: v.map(val) } }
  : { mapValue: { fields: fieldsOf(v as Data) } };
const fieldsOf = (o: Data): Data => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)]));
const plain = (v: any): any => {
  const [k, x] = Object.entries(v)[0] as [string, any];
  return k === "integerValue" ? Number(x)
    : k === "arrayValue" ? (x.values ?? []).map(plain)
    : k === "timestampValue" ? new Date(x)
    : k === "mapValue" ? Object.fromEntries(Object.entries(x.fields ?? {}).map(([a, b]) => [a, plain(b)]))
    : x;
};

/** Writes documents (path → data), all at once. */
export async function put(docs: Record<string, Data>) {
  const writes = Object.entries(docs).map(([path, data]) => ({ update: { name: `${DOCS}/${path}`, fields: fieldsOf(data) } }));
  const r = await fetch(`${FS}/v1/${DOCS}:commit`, { method: "POST", headers: HEAD, body: JSON.stringify({ writes }) });
  if (!r.ok) throw new Error(await r.text());
}
export async function read(path: string): Promise<any> {
  const r = await fetch(`${FS}/v1/${DOCS}/${path}`, { headers: HEAD });
  if (!r.ok) return null;
  const j = await r.json();
  return Object.fromEntries(Object.entries(j.fields ?? {}).map(([k, v]) => [k, plain(v)]));
}
export async function list(path: string): Promise<{ id: string; [k: string]: any }[]> {
  const j = await (await fetch(`${FS}/v1/${DOCS}/${path}?pageSize=300`, { headers: HEAD })).json();
  return (j.documents ?? []).map((d: any) => ({
    id: d.name.split("/").pop(), ...Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, plain(v)])),
  }));
}

/** Deletes one document behind the app's back. */
export const drop = (path: string) => fetch(`${FS}/v1/${DOCS}/${path}`, { method: "DELETE", headers: HEAD });

export const OMAR = { email: "omar@example.com", name: "Omar Adel" };
export const keyOf = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, "");
const FIRST = ["Adam", "Basel", "Dina", "Emad", "Farah", "Galal", "Hoda", "Islam", "Jana", "Karim"];
const LAST = ["Nabil", "Samir", "Tawfik"];
/** p1…p30: "Adam Nabil", "Basel Nabil", … every short form different. */
export const PLAYERS = LAST.flatMap((l) => FIRST.map((f) => `${f} ${l}`)).map((name, i) => ({ id: `p${i + 1}`, name }));

/** An empty database, then club "X3" (Finances on) owned by Omar, with the 30 players. */
export async function seedClub() {
  await fetch(`${FS}/emulator/v1/${DOCS}`, { method: "DELETE" });
  // Accounts are shared by the workers and stay: signing in again gives the same uid.
  const idToken = JSON.stringify({ sub: OMAR.email, email: OMAR.email, email_verified: true, name: OMAR.name });
  const j = await (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=fake`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ postBody: `id_token=${encodeURIComponent(idToken)}&providerId=google.com`, requestUri: "http://localhost", returnSecureToken: true }),
  })).json();
  const uid = j.localId as string;
  const docs: Record<string, Data> = {
    "clubs/x3": { name: "X3", ownerUid: uid, finances: true },
    "clubNames/x3": { name: "X3" },
    [`clubs/x3/admins/${uid}`]: { role: "owner", email: OMAR.email, displayName: OMAR.name },
    [`users/${uid}`]: { displayName: OMAR.name, email: OMAR.email, photoUrl: "", clubId: "x3", clubIds: ["x3"] },
  };
  for (const p of PLAYERS) {
    docs[`players/${p.id}`] = { name: p.name, nameKey: keyOf(p.name), clubId: "x3", ratedMatches: 0, uid: null, createdBy: uid };
    docs[`playerNames/${keyOf(p.name)}`] = { playerId: p.id };
  }
  await put(docs);
  return uid;
}

type Ask = { playerId?: string; name?: string; gender?: string; side?: string; tid?: string; askedAt?: Date };
/** Someone who signed up and waits for an organizer. */
export const askDoc = (o: Ask & { email: string; displayName: string }): Data => ({
  displayName: o.displayName, email: o.email, status: "waiting", playerId: o.playerId ?? null, name: o.name ?? null,
  gender: o.gender ?? "m", side: o.side ?? "right", tid: o.tid ?? null, askedAt: o.askedAt ?? new Date(),
});
/** A player on the list whose account an organizer has approved. */
export async function linkPlayer(uid: string, playerId: string, o: { side?: string; gender?: string } = {}) {
  await patch(`players/${playerId}`, { uid, side: o.side ?? "right" });
  await put({
    [`accounts/${uid}`]: { displayName: "A Player", email: "player@example.com", status: "approved", playerId, name: null, tid: null },
    [`playerPrivate/${playerId}`]: { gender: o.gender ?? "m" },
  });
}
/** A linked player's request for a place. */
export const askedFor = (tid: string, playerId: string, uid: string, at = new Date()) =>
  put({ [`tournaments/${tid}/applications/${playerId}`]: { uid, clubId: "x3", tid, status: "applied", askedAt: at } });

/** ROUNDS for 4 teams a group (src/lib/schedule.ts). */
const PAIRS = [[[1, 2], [3, 4]], [[1, 3], [2, 4]], [[1, 4], [2, 3]]];
type Score = [number | null, number | null];
/**
 * An 8-team night. `teams`: A1 = p1 & p2, A2 = p3 & p4 … B4 = p15 & p16. `scores` by match id ("A-r0-0", "SF1").
 * Everyone on a team is on the list; `paid` lists who has paid.
 */
export async function seedNight(id: string, o: {
  name?: string; date: string; startTime?: string; teams?: boolean; onList?: number; paid?: string[]; scores?: Record<string, Score>; open?: boolean;
}) {
  const docs: Record<string, Data> = {
    [`tournaments/${id}`]: { clubId: "x3", name: o.name ?? "Test Night", date: o.date, startTime: o.startTime ?? "21:00", matchMinutes: 20, courts: 4,
      teamsPerGroup: 4, status: "active", knockoutCourts: { sf1: 2, sf2: 3, final: 2 }, createdBy: "seed", ...(o.open && { registration: "open" }) },
  };
  let k = 1;
  for (const g of ["A", "B"]) for (let s = 1; s <= 5; s++) {
    const has = o.teams && s <= 4;
    docs[`tournaments/${id}/teams/${g}${s}`] = { group: g, slot: s, name: "", playerIds: has ? [`p${k++}`, `p${k++}`] : [] };
  }
  const score = (mid: string) => ({ score1: o.scores?.[mid]?.[0] ?? null, score2: o.scores?.[mid]?.[1] ?? null, tiebreakWinner: null });
  PAIRS.forEach((round, r) => round.forEach(([a, b], i) => ["A", "B"].forEach((g) => {
    const mid = `${g}-r${r}-${i}`;
    docs[`tournaments/${id}/matches/${mid}`] = { stage: "group", group: g, round: r, slot: r, court: (g === "A" ? 1 : 3) + i, team1: `${g}${a}`, team2: `${g}${b}`, ...score(mid) };
  })));
  const ko = (mid: string, stage: string, slot: number, court: number, p1: string, p2: string) => {
    docs[`tournaments/${id}/matches/${mid}`] = { stage, group: null, round: slot, slot, court, team1: null, team2: null, placeholder1: p1, placeholder2: p2, ...score(mid) };
  };
  ko("SF1", "semi", 3, 2, "1st Group A", "2nd Group B");
  ko("SF2", "semi", 3, 3, "1st Group B", "2nd Group A");
  ko("F", "final", 4, 2, "Winner SF1", "Winner SF2");
  const listed = o.teams ? 16 : o.onList ?? 0;
  for (let i = 1; i <= listed; i++) docs[`tournaments/${id}/entries/p${i}`] = { paid: o.paid?.includes(`p${i}`) ?? false, clubId: "x3", tid: id, addedBy: "seed" };
  await put(docs);
}

/** A 12-team cup, A1 = p1 & p2 … D3 = p23 & p24, no scores: written by the app's own schedule code. */
export async function seedCup(id: string, date: string) {
  const docs: Record<string, Data> = {
    [`tournaments/${id}`]: { clubId: "x3", name: "Test Cup", date, startTime: "19:00", matchMinutes: 35, courts: 4, teamsPerGroup: 3, format: "cup12",
      status: "active", knockoutCourts: { sf1: 2, sf2: 3, final: 2 }, createdBy: "seed" },
  };
  CUP_SEATS.forEach((seat, i) => {
    docs[`tournaments/${id}/teams/${seat}`] = { group: seat[0], slot: Number(seat[1]), name: "", playerIds: [`p${i * 2 + 1}`, `p${i * 2 + 2}`] };
  });
  for (const { id: mid, ...m } of buildCupMatches()) docs[`tournaments/${id}/matches/${mid}`] = { ...m, score1: null, score2: null, tiebreakWinner: null };
  for (let i = 1; i <= 24; i++) docs[`tournaments/${id}/entries/p${i}`] = { paid: false, clubId: "x3", tid: id, addedBy: "seed" };
  await put(docs);
}

/** Uses this worker's database, and nothing leaves the machine: no Google scripts. Every browser context needs it. */
export async function sealed(ctx: BrowserContext) {
  await ctx.addInitScript((p) => { try { localStorage.setItem("x3.testProject", p); } catch { /* about:blank */ } }, PROJECT);
  await ctx.route((u) => u.hostname !== "127.0.0.1" && u.hostname !== "localhost", (r) => r.abort());
}
export async function signIn(page: Page, who = OMAR) {
  await page.goto("/");
  await page.waitForFunction(() => Boolean((window as any).x3DevSignIn));
  await page.evaluate((w) => (window as any).x3DevSignIn(w.email, w.name), who);
  await page.getByRole("button", { name: /account/i }).waitFor();
  await page.getByRole("heading", { name: "Tournaments", exact: true }).waitFor();
}
/** Signs in as someone who isn't an organizer, wherever the page is. */
export async function signInAs(page: Page, who: { email: string; name: string }): Promise<string> {
  await page.waitForFunction(() => Boolean((window as any).x3DevSignIn));
  return page.evaluate((w) => (window as any).x3DevSignIn(w.email, w.name), who);
}
/** A day from today in Cairo, as "YYYY-MM-DD". */
export const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
/** Changes fields of a document behind the app's back, keeping the rest. */
export const patch = async (path: string, data: Data) => put({ [path]: { ...(await read(path)), ...data } });
/** No signal: the app's own files still load (the service worker's job in production), the database never answers. */
export async function goOffline(ctx: BrowserContext) {
  await ctx.route(/127\.0\.0\.1:(8080|9099)/, (r) => r.abort());
  await ctx.addInitScript(() => Object.defineProperty(navigator, "onLine", { get: () => false }));
}
/** The page never scrolls sideways. */
export async function fitsWidth(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

export const test = base.extend<{ omar: string }>({
  /** A fresh club; the value is Omar's uid. */
  omar: async ({ context }, use) => {
    await sealed(context);
    await use(await seedClub());
  },
});
export { expect };
