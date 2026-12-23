import { collection, collectionGroup, doc, getDocFromServer, getDocsFromServer, query, Timestamp, where, type Query } from "firebase/firestore";
import { db } from "../firebase";

type Json = null | string | number | boolean | Json[] | { [k: string]: Json };
export interface Backup { app: "x3-padel"; version: 1; clubId: string; madeAt: string; documents: Record<string, Json> }

/** Dates as {"$time": "2026-12-24T19:00:00.000Z"}, so a restore can tell them from text. */
function plain(v: unknown): Json {
  if (v instanceof Timestamp) return { $time: v.toDate().toISOString() };
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return (v ?? null) as Json;
}

/**
 * Everything the club's owner may read, as path → document: the club, its admins and invites, every night with its
 * teams, matches, player list and requests, the shared players and their accounts, the club's rating events, and the money where it has Finances.
 * Read from the server, never the phone's cache, so it's complete or it fails. Restoring is a job by hand (docs/DATA_MODEL.md).
 */
export async function readBackup(clubId: string, finances: boolean): Promise<Backup> {
  const documents: Record<string, Json> = {};
  const all = async (q: Query, keep: (d: Record<string, unknown>) => boolean = () => true) => {
    const s = await getDocsFromServer(q);
    for (const d of s.docs) if (keep(d.data())) documents[d.ref.path] = plain(d.data());
    return s.docs;
  };
  const one = async (...path: [string, ...string[]]) => {
    const d = await getDocFromServer(doc(db, path[0], ...path.slice(1)));
    if (d.exists()) documents[d.ref.path] = plain(d.data());
  };
  const club = (name: string) => collection(db, "clubs", clubId, name);
  const nights = await all(query(collection(db, "tournaments"), where("clubId", "==", clubId)));
  await Promise.all([
    one("clubs", clubId), one("clubNames", clubId), one("ratings", "state"),
    all(club("admins")), all(query(collection(db, "invites"), where("clubId", "==", clubId))),
    ...(finances ? [all(club("money")), all(club("moneySettings")), all(club("moneyAccess"))] : []),
    all(collection(db, "players")), all(collection(db, "playerPrivate")), all(collection(db, "accounts")),
    all(query(collectionGroup(db, "entries"), where("clubId", "==", clubId))),
    // By date, which has the index a search across players needs.
    all(query(collectionGroup(db, "ratingEvents"), where("date", ">=", "")), (e) => e.clubId === clubId),
    ...nights.flatMap((n) => [all(collection(n.ref, "teams")), all(collection(n.ref, "matches")), all(collection(n.ref, "applications"))]),
  ]);
  return { app: "x3-padel", version: 1, clubId, madeAt: new Date().toISOString(), documents };
}
