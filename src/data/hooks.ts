import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, getRedirectResult, type User } from "firebase/auth";
import { collection, collectionGroup, doc, documentId, getDocs, getDocsFromServer, limit, onSnapshot, orderBy, query, where, type Query, type QuerySnapshot } from "firebase/firestore";
import { auth, db } from "../firebase";
import { loadMemberships, switchClub as saveCurrentClub, type Membership, type Memberships } from "./api";
import { pairKey } from "../lib/makeTeams";
import { nightChanges } from "../lib/playerStats";
import { withTimeout } from "../lib/timeout";
import { forgetClubs, rememberClubs, rememberedClubs } from "../lib/myClubs";
import type { MoneyNight, MoneyRules, Split } from "../lib/money";
import { clubRanking, type StoredEvent } from "../lib/rating";
import { setMe } from "../lib/me";
import { nightToday } from "../lib/signup";
import type { Account, Application, Entry, Gender, Match, Player, Team, Tournament } from "../lib/types";

export interface Session {
  loading: boolean;
  user: User | null;
  /** The club the app is showing. */
  membership: Membership | null;
  /** Every club you're an admin of. */
  memberships: Membership[];
  /** Shows another of your clubs; remembered on your record. Works offline. */
  switchClub: (clubId: string) => void;
  /** Your player account, null when you haven't signed up; undefined while this phone doesn't know. */
  account: Account | null | undefined;
  /**
   * The server has said, since the app opened, that you're an organizer of the current club. This phone may still
   * remember a club you were removed from: ask for what only organizers may read once this is true, not before.
   */
  confirmed: boolean;
  error: string | null;
}

const NO_CLUBS: Memberships = { current: null, all: [] };

/** Your membership of a tournament's club, whichever club is current. */
export const membershipFor = (s: Pick<Session, "memberships">, clubId: string | undefined): Membership | null =>
  s.memberships.find((m) => m.clubId === clubId) ?? null;

export function useSession(): Session {
  const [user, setUser] = useState<User | null>(null);
  const [clubs, setClubs] = useState<Memberships>(NO_CLUBS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getRedirectResult(auth).catch((e) => setError(friendlyAuthError(e)));
    let last: string | null = null;
    return onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (!u) {
        if (last) forgetClubs(last); // signed out on this device
        last = null;
        setClubs(NO_CLUBS); setLoading(false);
        return;
      }
      last = u.uid;
      // Open on the clubs this device remembers, then check with the server: with no signal that check may never finish.
      const known = rememberedClubs(u.uid);
      setClubs(known ?? NO_CLUBS);
      setLoading(!known);
      try {
        const found = await loadMemberships(u);
        if (last !== u.uid) return; // signed out (or someone else signed in) meanwhile
        // Keep a club picked while the check was running.
        const now = { ...found, current: found.all.find((m) => m.clubId === picked.current) ?? found.current };
        setClubs(now);
        rememberClubs(u.uid, now);
        setError(null);
      } catch (e) {
        console.error(e);
        if (!known) setError("Couldn't load your club. Check your connection and reload.");
      } finally {
        setLoading(false);
      }
    });
  }, []);

  const picked = useRef<string | null>(null);
  const switchClub = useCallback((clubId: string) => {
    picked.current = clubId;
    const next = { ...clubs, current: clubs.all.find((m) => m.clubId === clubId) ?? clubs.current };
    setClubs(next);
    if (user) {
      rememberClubs(user.uid, next);
      saveCurrentClub(user.uid, clubId).catch((e) => console.error(e));
    }
  }, [user, clubs]);

  // Signed in as a player: "Your matches" and "You" on the ranking are theirs, with nothing to pick.
  const account = useOne<Account>(user && `accounts/${user.uid}`);
  const player = account?.status === "approved" ? account.playerId : null;
  useEffect(() => { if (player) setMe(player); }, [player]);

  // A listener, so it comes right by itself when a phone that opened with no signal gets one.
  const seat = user && clubs.current ? `clubs/${clubs.current.clubId}/admins/${user.uid}` : null;
  const [seen, setSeen] = useState<string | null>(null);
  useEffect(() => {
    if (!seat) return;
    return onSnapshot(doc(db, seat), { includeMetadataChanges: true },
      (s) => { if (!s.metadata.fromCache) setSeen(s.exists() ? seat : null); }, (e) => { console.error(e); setSeen(null); });
  }, [seat]);

  return { loading, user, membership: clubs.current, memberships: clubs.all, switchClub, account, confirmed: seat !== null && seen === seat, error };
}

/** One document, live. null when there's none; undefined while loading, or when this phone has no copy and no signal to ask. */
export function useOne<T extends { id: string }>(path: string | null | undefined): T | null | undefined {
  const [got, setGot] = useState<{ path: string; value: T | null }>();
  useEffect(() => {
    if (!path) return;
    return onSnapshot(doc(db, path), { includeMetadataChanges: true }, (s) => {
      if (!s.exists() && s.metadata.fromCache && !s.metadata.hasPendingWrites) return; // the phone doesn't know
      setGot({ path, value: s.exists() ? { id: s.id, ...s.data() } as unknown as T : null });
    }, (e) => console.error(e));
  }, [path]);
  return path && got?.path === path ? got.value : undefined;
}

/* ---------- Player accounts, and asking for a place ---------- */

const byTime = (a: { askedAt?: unknown }, b: { askedAt?: unknown }) => {
  const at = (x: { askedAt?: unknown }) => (x.askedAt as { toMillis(): number } | null)?.toMillis() ?? Infinity;
  return at(a) === at(b) ? 0 : at(a) - at(b);
};

/** Accounts waiting for an organizer, the first to ask first. null while loading. */
export function useWaitingAccounts(on: boolean): Account[] | null {
  const [list, setList] = useState<Account[] | null>(null);
  useEffect(() => {
    if (!on) { setList(null); return; }
    return onSnapshot(query(collection(db, "accounts"), where("status", "==", "waiting")),
      (s) => setList(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Account).sort(byTime)),
      (e) => { console.error(e); setList([]); });
  }, [on]);
  return list;
}

/** Who's male and who's female, for organizers: player id → "m" or "f". Empty while loading. */
export function useGenders(on: boolean): Map<string, Gender> {
  const [map, setMap] = useState<Map<string, Gender>>(new Map());
  useEffect(() => {
    if (!on) return;
    return listenWhole("playerPrivate", collection(db, "playerPrivate"),
      (s) => setMap(new Map(s.docs.map((d) => [d.id, d.data().gender as Gender]))), (e) => console.error(e));
  }, [on]);
  return map;
}

/** Everyone who asked for a place on a night, for its organizers. null while loading. */
export function useApplications(tid: string, on: boolean): Application[] | null {
  const [list, setList] = useState<Application[] | null>(null);
  useEffect(() => {
    if (!on) { setList(null); return; }
    return onSnapshot(collection(db, "tournaments", tid, "applications"),
      (s) => setList(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Application)),
      (e) => { console.error(e); setList([]); });
  }, [tid, on]);
  return list;
}

export interface MyNight { t: Tournament; entry: Entry | null; application: Application | null }
/** Where a player stands with each of these nights: on its list, or asking. null while loading. */
export function useMyNights(nights: Tournament[] | null, playerId: string): MyNight[] | null {
  const [docs, setDocs] = useState<Record<string, unknown>>({});
  const ids = nights?.map((t) => t.id).join(",") ?? "";
  useEffect(() => {
    const stops = (ids ? ids.split(",") : []).flatMap((tid) => ["entries", "applications"].map((kind) => {
      const key = `${tid}/${kind}/${playerId}`;
      const set = (value: unknown) => setDocs((d) => ({ ...d, [key]: value }));
      return onSnapshot(doc(db, "tournaments", tid, kind, playerId), (s) => set(s.exists() ? { id: s.id, ...s.data() } : null), (e) => { console.error(e); set(null); });
    }));
    return () => stops.forEach((stop) => stop());
  }, [ids, playerId]);
  if (!nights) return null;
  const of = (tid: string, kind: string) => docs[`${tid}/${kind}/${playerId}`];
  if (nights.some((t) => of(t.id, "entries") === undefined || of(t.id, "applications") === undefined)) return null;
  return nights.map((t) => ({ t, entry: of(t.id, "entries") as Entry | null, application: of(t.id, "applications") as Application | null }));
}

/** Nights still to come, soonest first, whichever club runs them. null while loading. */
export function useComingNights(on = true): Tournament[] | null {
  const [list, setList] = useState<Tournament[] | null>(null);
  useEffect(() => {
    if (!on) { setList(null); return; }
    return onSnapshot(query(collection(db, "tournaments"), where("date", ">=", nightToday(new Date())), orderBy("date")),
      (s) => setList(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament)),
      (e) => { console.error(e); setList([]); });
  }, [on]);
  return list;
}

export function friendlyAuthError(e: any): string {
  switch (e?.code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Sign-in was closed before it finished. Tap Sign in with Google to try again.";
    case "auth/network-request-failed":
      return "No connection. Connect to the internet and try again.";
    case "auth/unauthorized-domain":
      return "This web address isn't allowed to sign in yet. Add it in Firebase → Authentication → Settings → Authorized domains.";
    default:
      return e?.message ? `Sign-in failed: ${e.message}` : "Sign-in failed. Try again.";
  }
}

export interface TournamentData {
  loading: boolean;
  notFound: boolean;
  tournament: Tournament | null;
  teams: Team[];
  matches: Match[];
  /** The night's players (tournaments/{tid}/entries), with their Paid ticks. */
  entries: Entry[];
  fromCache: boolean;
  /** Matches whose score is still waiting on this phone. */
  unsent: Set<string>;
}

/** Live tournament: the doc plus its teams, matches and player list. Works signed out (read-only). */
export function useTournament(id: string | undefined): TournamentData {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loaded, setLoaded] = useState({ t: false, teams: false, matches: false, entries: false });
  const [notFound, setNotFound] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [pending, setPending] = useState(""); // matches with a score only this phone has
  const unsent = useUnsent(pending);

  useEffect(() => {
    if (!id) return;
    setLoaded({ t: false, teams: false, matches: false, entries: false });
    const opts = { includeMetadataChanges: true };
    const u1 = onSnapshot(doc(db, "tournaments", id), opts, (s) => {
      setFromCache(s.metadata.fromCache);
      if (!s.exists()) { setNotFound(true); setTournament(null); }
      else { setNotFound(false); setTournament({ id: s.id, ...(s.data() as Omit<Tournament, "id">) }); }
      setLoaded((l) => ({ ...l, t: true }));
    }, () => { setNotFound(true); setLoaded((l) => ({ ...l, t: true })); });
    const u2 = onSnapshot(collection(db, "tournaments", id, "teams"), (s) => {
      setTeams(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Team, "id">) })));
      setLoaded((l) => ({ ...l, teams: true }));
    });
    const u3 = onSnapshot(collection(db, "tournaments", id, "matches"), opts, (s: QuerySnapshot) => {
      setPending(s.docs.filter((d) => d.metadata.hasPendingWrites).map((d) => d.id).join());
      setMatches(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Match, "id">) })));
      setLoaded((l) => ({ ...l, matches: true }));
    });
    const u4 = onSnapshot(collection(db, "tournaments", id, "entries"), (s) => {
      setEntries(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Entry, "id">) })));
      setLoaded((l) => ({ ...l, entries: true }));
    }, (e) => { console.error(e); setLoaded((l) => ({ ...l, entries: true })); });
    return () => { u1(); u2(); u3(); u4(); };
  }, [id]);

  return {
    loading: !(loaded.t && (notFound || (loaded.teams && loaded.matches && loaded.entries))),
    notFound,
    tournament,
    teams,
    matches,
    entries,
    fromCache,
    unsent,
  };
}

/** Saving takes a moment on any signal: only a score still waiting after this is worth a word. */
const SENT_WITHIN = 3000;

/** The matches whose score has been waiting on this phone for a while. Empty again the moment it's sent. */
function useUnsent(pending: string): Set<string> {
  const [late, setLate] = useState("");
  useEffect(() => {
    if (!pending) { setLate(""); return; }
    const timer = setTimeout(() => setLate(pending), SENT_WITHIN);
    return () => clearTimeout(timer);
  }, [pending]);
  return useMemo(() => {
    const now = new Set(pending.split(","));
    return new Set(late.split(",").filter((id) => id && now.has(id)));
  }, [late, pending]);
}

/**
 * The players on a tournament's teams, live by ID, so a rename shows without a
 * reload. Public: works for guests. Loading while someone's name is still on its
 * way: a phone that has met only some of them on other nights answers with those
 * first. Someone missing once it has loaded was deleted (or there's no signal).
 */
export function useTeamPlayers(teams: Team[]): { players: Map<string, Player>; loading: boolean } {
  const key = [...new Set(teams.flatMap((t) => t.playerIds ?? []))].sort().join(",");
  const [players, setPlayers] = useState<Map<string, Player>>(new Map());
  const [answered, setAnswered] = useState(""); // the IDs the last answer was for
  useEffect(() => {
    if (!key) return;
    const ids = key.split(",").slice(0, 30); // 12 teams × 2 players fit one "in" query
    return listenWhole(null, query(collection(db, "players"), where(documentId(), "in", ids)), (s) => {
      setPlayers(new Map(s.docs.map((d) => [d.id, { id: d.id, ...(d.data() as Omit<Player, "id">) }])));
      setAnswered(key);
    }, (e) => {
      console.error(e);
      setAnswered(key);
    }, (s) => s.size === ids.length);
  }, [key]);
  return { players, loading: key !== "" && answered !== key && key.split(",").some((id) => !players.has(id)) };
}

export function useClubTournaments(clubId: string | undefined) {
  const [list, setList] = useState<Tournament[] | null>(null);
  useEffect(() => {
    if (!clubId) return;
    const q = query(collection(db, "tournaments"), where("clubId", "==", clubId), orderBy("date", "desc"));
    return onSnapshot(q, (s) => setList(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Tournament, "id">) }))), (e) => {
      console.error(e);
      setList([]);
    });
  }, [clubId]);
  return list;
}

/** How long a list the phone may hold only part of waits for the server. A slow link needs a few round trips. */
const WHOLE_WITHIN = 5000;

/**
 * Listens to a list the phone may hold only part of (a tournament page fetches just its own players). The first answer
 * is then the phone's part, which would pass for everything: it's held back until the server answers, or for a moment
 * when there's no answer. `whole` is false while it's only the phone's copy. With a `name`, the phone remembers it has
 * had all of this list once: its copy is then whole, if a little old, and shows at once. So does a copy that's `enough`.
 */
function listenWhole(name: string | null, q: Query, next: (s: QuerySnapshot, whole: boolean) => void, fail: (e: unknown) => void,
  enough: (s: QuerySnapshot) => boolean = () => false): () => void {
  const key = `x3.whole.${name}`;
  let had = false;
  try { had = name !== null && localStorage.getItem(key) === "1"; } catch { /* private mode */ }
  let held: QuerySnapshot | null = null;
  let waiting = !had;
  let shown = "";
  const show = (s: QuerySnapshot) => {
    const whole = had || !s.metadata.fromCache;
    if (shown === String(whole) && !s.docChanges().length) return; // only the metadata changed
    shown = String(whole);
    next(s, whole);
  };
  const timer = setTimeout(() => { waiting = false; if (held) show(held); }, navigator.onLine ? WHOLE_WITHIN : 0);
  const stop = onSnapshot(q, { includeMetadataChanges: true }, (s: QuerySnapshot) => {
    if (!s.metadata.fromCache) {
      waiting = false;
      if (name !== null && !had) try { localStorage.setItem(key, "1"); } catch { /* it waits again next time */ }
      had = true; // and stays whole if the signal goes
    }
    if (waiting && !enough(s)) { held = s; return; }
    held = null; // or the timer would put the phone's part back over this
    show(s);
  }, fail);
  return () => { clearTimeout(timer); stop(); };
}

/** The one player list every club shares, live, sorted by name. null while loading (or when `on` is false). */
export function useAllPlayers(on = true): Player[] | null {
  const [list, setList] = useState<Player[] | null>(null);
  useEffect(() => {
    if (!on) { setList(null); return; }
    return listenWhole("players", collection(db, "players"), (s) => {
      const players = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Player, "id">) }));
      setList(players.sort((a, b) => a.name.localeCompare(b.name)));
    }, (e) => {
      console.error(e);
      setList([]);
    });
  }, [on]);
  return list;
}

/** Live: ratings/state's stale nights ({ [tid]: date to replay from }). null while loading. */
export function useRatingsState(): Record<string, string> | null {
  const [stale, setStale] = useState<Record<string, string> | null>(null);
  useEffect(() => onSnapshot(doc(db, "ratings", "state"), (s) => setStale((s.exists() && s.data().stale) || {}), (e) => {
    console.error(e);
    setStale({});
  }), []);
  return stale;
}

/** Live: a player's rated matches at one club, newest first, `pageSize` at a time. `more` is null when all are shown; `whole` is false when they're only the ones on this phone. */
export function usePlayerEvents(playerId: string, clubId: string, pageSize = 20): { events: StoredEvent[] | null; more: (() => void) | null; whole: boolean } {
  const [shown, setShown] = useState(pageSize);
  const [state, setState] = useState<{ id: string; events: StoredEvent[]; hasMore: boolean; whole: boolean } | null>(null);
  const id = `${clubId}|${playerId}`;
  useEffect(() => { setShown(pageSize); }, [id, pageSize]);
  useEffect(() => listenWhole(null,
    // One extra tells whether there are more.
    query(collection(db, "players", playerId, "ratingEvents"), where("clubId", "==", clubId), orderBy("key", "desc"), limit(shown + 1)),
    (s, whole) => setState({ id, whole, events: s.docs.slice(0, shown).map((d) => ({ ...(d.data() as StoredEvent), playerId })), hasMore: s.docs.length > shown }),
    (e) => { console.error(e); setState({ id, whole: true, events: [], hasMore: false }); },
  ), [id, playerId, clubId, shown]);
  const mine = state?.id === id ? state : null;
  return { events: mine?.events ?? null, more: mine?.hasMore ? () => setShown((n) => n + pageSize) : null, whole: mine?.whole ?? true };
}

/** What a finalized night did to one player's rating: the sum of their matches that night. null until it's known. */
export function useNightChange(t: Pick<Tournament, "id" | "finalizedAt">, playerId: string | null): number | null {
  const counted = t.finalizedAt != null && playerId !== null;
  const [state, setState] = useState<{ id: string; sum: number } | null>(null);
  const id = `${t.id}|${playerId}`;
  useEffect(() => {
    if (!counted) return;
    return listenWhole(null, query(collection(db, "players", playerId!, "ratingEvents"), where("tid", "==", t.id)),
      (s, whole) => setState(whole && s.size ? { id, sum: s.docs.reduce((n, d) => n + (d.data() as StoredEvent).delta, 0) } : null),
      (e) => { console.error(e); setState(null); });
  }, [id, counted, playerId, t.id]);
  return counted && state?.id === id ? state.sum : null;
}

/**
 * What the club's last finalized night did to each player's rating (playerId → points), with its date. Read once per
 * device and ranking, then remembered: a night is about 100 records and the free plan counts reads.
 */
export function useLastNight(clubId: string, players: Player[] | null): { date: string; changes: Record<string, number> } | null {
  const [found, setFound] = useState<{ stamp: string; date: string; changes: Record<string, number> } | null>(null);
  // Changes when any rating here does: a new night, an undo, a recalculation.
  const stamp = useMemo(() => players && `${clubId}|${clubRanking(players, clubId).map((r) => `${r.p.id}${r.s.rating}/${r.s.ratedMatches}`).join()}`, [players, clubId]);
  useEffect(() => {
    if (!stamp || stamp === `${clubId}|`) return;
    const key = `x3.lastNight.${clubId}`;
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      if (saved?.stamp === stamp) { setFound(saved); return; }
    } catch { /* read it again */ }
    let on = true;
    (async () => {
      // From the server: the phone may hold only some of these, and the result is kept.
      const nights = await getDocsFromServer(query(collection(db, "tournaments"), where("clubId", "==", clubId), orderBy("date", "desc"), limit(8)));
      const night = nights.docs.find((d) => d.data().finalizedAt);
      if (!night || !on) return;
      const date = String(night.data().date);
      const events = await getDocsFromServer(query(collectionGroup(db, "ratingEvents"), where("date", "==", date)));
      if (!on || !events.size) return;
      const next = { stamp, date, changes: nightChanges(events.docs.map((d) => ({ ...(d.data() as StoredEvent), playerId: d.ref.parent.parent!.id })), night.id) };
      setFound(next);
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* asked again next time */ }
    })().catch((e) => console.error(e));
    return () => { on = false; };
  }, [stamp, clubId]);
  return found?.stamp === stamp ? found : null;
}

/** Every club's public name (clubNames), by name; null while loading. */
export function useClubNames(): { id: string; name: string }[] | null {
  const [names, setNames] = useState<{ id: string; name: string }[] | null>(null);
  useEffect(() => onSnapshot(
    collection(db, "clubNames"),
    (s) => setNames(s.docs.map((d) => ({ id: d.id, name: String(d.data().name ?? "") })).sort((a, b) => a.name.localeCompare(b.name))),
    (e) => { console.error(e); setNames([]); },
  ), []);
  return names;
}

export interface AdminRow { uid: string; role: string; email: string; displayName: string }
export interface InviteRow { email: string }

export function useClubAdmins(clubId: string | undefined) {
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  useEffect(() => {
    if (!clubId) return;
    const u1 = onSnapshot(collection(db, "clubs", clubId, "admins"), (s) =>
      setAdmins(s.docs.map((d) => ({ uid: d.id, ...(d.data() as any) }))),
    );
    const u2 = onSnapshot(query(collection(db, "invites"), where("clubId", "==", clubId)), (s) =>
      setInvites(s.docs.map((d) => ({ email: d.id }))),
    );
    return () => { u1(); u2(); };
  }, [clubId]);
  return { admins, invites };
}

export function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
}

/* ---------------- Money (only for the owner and admins the owner allows) ---------------- */

/** Live: true for the owner; for an admin, while their moneyAccess record exists. null while checking. */
export function useMoneyAccess(m: Membership | null, uid: string | undefined): boolean | null {
  const [allowed, setAllowed] = useState<{ key: string; yes: boolean } | null>(null);
  // Clubs without Finances have no money at all (the rules refuse it too).
  const clubId = m?.finances ? m.clubId : undefined, owner = m?.role === "owner";
  const key = `${clubId}/${uid}`;
  useEffect(() => {
    if (!clubId || !uid || owner) return;
    return onSnapshot(doc(db, "clubs", clubId, "moneyAccess", uid),
      (d) => setAllowed({ key, yes: d.exists() }), () => setAllowed({ key, yes: false }));
  }, [clubId, uid, owner, key]);
  if (!clubId || !uid) return false;
  if (owner) return true;
  return allowed && allowed.key === key ? allowed.yes : null;
}

export const useCanSeeMoney = (m: Membership | null, uid: string | undefined): boolean => useMoneyAccess(m, uid) === true;

/** The uids the owner has switched on. Readable only by people who can see money. */
export function useMoneyAccessIds(clubId: string | undefined): Set<string> {
  const [ids, setIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!clubId) return;
    return onSnapshot(collection(db, "clubs", clubId, "moneyAccess"), (s) => setIds(new Set(s.docs.map((d) => d.id))), () => setIds(new Set()));
  }, [clubId]);
  return ids;
}

/** Who can receive profit: the owner and the admins with money access. */
export function useMoneyPeople(clubId: string | undefined): { to: string; name: string }[] {
  const { admins } = useClubAdmins(clubId);
  const access = useMoneyAccessIds(clubId);
  return admins
    .filter((a) => a.role === "owner" || access.has(a.uid))
    .map((a) => ({ to: a.uid, name: a.displayName || a.email }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Every recorded night, newest first. null while loading. */
export function useMoneyNights(clubId: string | undefined): MoneyNight[] | null {
  const [list, setList] = useState<MoneyNight[] | null>(null);
  useEffect(() => {
    if (!clubId) return;
    return onSnapshot(query(collection(db, "clubs", clubId, "money"), orderBy("date", "desc")), (s) => {
      setList(s.docs.map((d) => {
        const x = d.data();
        return {
          id: d.id, tournamentName: String(x.tournamentName ?? ""), date: String(x.date ?? ""),
          fee: num(x.fee), paid: Array.isArray(x.paid) ? x.paid : [], courts: num(x.courts), snacks: num(x.snacks), other: num(x.other),
          split: Array.isArray(x.split) ? (x.split as Split) : [],
        };
      }));
    }, () => setList([]));
  }, [clubId]);
  return list;
}

/** Every night's list records in a club (Paid ticks for the money pages), live. null while loading. */
export function useClubEntries(clubId: string | undefined): Entry[] | null {
  const [list, setList] = useState<Entry[] | null>(null);
  useEffect(() => {
    if (!clubId) return;
    return listenWhole(`entries.${clubId}`, query(collectionGroup(db, "entries"), where("clubId", "==", clubId)), (s) => {
      setList(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Entry, "id">) })));
    }, (e) => { console.error(e); setList([]); });
  }, [clubId]);
  return list;
}

/** The weekday profit rules; { rules: {} } when none are set yet. null while loading. */
export function useMoneyRules(clubId: string | undefined): MoneyRules | null {
  const [rules, setRules] = useState<MoneyRules | null>(null);
  useEffect(() => {
    if (!clubId) return;
    return onSnapshot(doc(db, "clubs", clubId, "moneySettings", "rules"),
      (d) => setRules({ rules: (d.data()?.rules as MoneyRules["rules"]) ?? {} }),
      () => setRules({ rules: {} }));
  }, [clubId]);
  return rules;
}

/** Each listed tournament's teams, read once (the Finances page's owed list doesn't need them live). */
export function useTeamsOnce(ids: string[]): Record<string, Team[]> {
  const [byId, setById] = useState<Record<string, Team[]>>({});
  const asked = useRef(new Set<string>());
  const key = [...ids].sort().join(",");
  useEffect(() => {
    key.split(",").filter((id) => id && !asked.current.has(id)).forEach((id) => {
      asked.current.add(id);
      getDocs(collection(db, "tournaments", id, "teams"))
        .then((snap) => setById((m) => ({ ...m, [id]: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Team, "id">) })) })))
        .catch(() => { asked.current.delete(id); });
    });
  }, [key]);
  return byId;
}

/** How many of the club's nights back "recent partners" goes. */
export const RECENT_NIGHTS = 3;

/** Who partnered whom on the club's last nights before this one (pairKey), to keep them apart in "Make teams". null when it can't be read in time. */
export async function recentPartners(t: Pick<Tournament, "id" | "clubId" | "date">): Promise<Set<string> | null> {
  const load = async () => {
    const nights = await getDocsFromServer(query(collection(db, "tournaments"), where("clubId", "==", t.clubId), where("date", "<=", t.date), orderBy("date", "desc"), limit(RECENT_NIGHTS + 1)));
    const ids = nights.docs.map((d) => d.id).filter((id) => id !== t.id).slice(0, RECENT_NIGHTS);
    const teams = await Promise.all(ids.map((id) => getDocsFromServer(collection(db, "tournaments", id, "teams"))));
    return new Set(teams.flatMap((s) => s.docs).flatMap((d) => {
      const [a, b] = (d.data() as Team).playerIds ?? [];
      return a && b ? [pairKey(a, b)] : [];
    }));
  };
  return withTimeout(load(), 5_000).catch((e) => { console.error(e); return null; });
}
