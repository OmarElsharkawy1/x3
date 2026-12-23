import { useState } from "react";
import { Link } from "react-router-dom";
import { useSessionContext } from "../session";
import { signInWithGoogle, signOut } from "../data/api";
import { friendlyAuthError, useCanSeeMoney, useClubTournaments } from "../data/hooks";
import { cairoToday, slotTime } from "../lib/schedule";
import type { Tournament } from "../lib/types";
import { finishTime, teamCount } from "../lib/cup";
import { useNow } from "../lib/useNow";

export default function Home() {
  const s = useSessionContext();
  if (s.loading) return <div className="center muted">Loading…</div>;
  if (!s.user) return <SignIn error={s.error} />;
  if (!s.membership) return <NoClub />;
  return <Dashboard />;
}

function SignIn({ error }: { error: string | null }) {
  const [err, setErr] = useState<string | null>(error);
  const [busy, setBusy] = useState(false);
  return (
    <div className="center">
      <div className="welcome">
        <h1><span className="bigmark">X3</span>{" "}<span className="bigpadel">PADEL</span></h1>
        <p className="muted">Friendly padel tournaments in Cairo. Organizers sign in to set up teams and log scores. Players open the tournament link they were sent.</p>
        <button className="btn primary" disabled={busy} onClick={async () => {
          setBusy(true); setErr(null);
          try { await signInWithGoogle(); } catch (e) { setErr(friendlyAuthError(e)); } finally { setBusy(false); }
        }}>Sign in with Google</button>
        <Link className="btn" to="/rankings">See the player rankings</Link>
        {err && <div className="banner err">{err}</div>}
      </div>
    </div>
  );
}

/** Signed in, but not an admin of any club. The app is invite-only. */
function NoClub() {
  const s = useSessionContext();
  return (
    <div className="stack" style={{ maxWidth: 520 }}>
      <h1 style={{ fontSize: 26 }}>Welcome, {s.user?.displayName?.split(" ")[0] ?? "there"}</h1>
      {s.error && <div className="banner err">{s.error}</div>}
      <div className="card stack">
        <h2>You're not an organizer yet</h2>
        <p>Only people the organizers invite can manage tournaments here. Ask an organizer to invite <b>{s.user?.email}</b> from their Admins page, then sign in again.</p>
        <p className="muted small">Here for the scores? Open the tournament link you were sent, or see the <Link to="/rankings">player rankings</Link>. You don't need to sign in for either.</p>
        <div><button className="btn" onClick={() => signOut()}>Sign out</button></div>
      </div>
    </div>
  );
}

function Dashboard() {
  const { membership, user } = useSessionContext();
  const list = useClubTournaments(membership!.clubId);
  const canMoney = useCanSeeMoney(membership, user?.uid);
  // A night runs past midnight: it stays "Tonight" until 5 AM.
  const today = cairoToday(new Date(useNow().getTime() - 5 * 3_600_000));
  const nights = list ?? []; // newest first
  const sections: [string, Tournament[]][] = [
    ["Tonight", nights.filter((t) => t.date === today)],
    ["Coming up", nights.filter((t) => t.date > today).reverse()],
    ["Past nights", nights.filter((t) => t.date < today)],
  ];
  return (
    <>
      <div className="hero">
        <div>
          <div className="label">{membership!.clubName}</div>
          <h1>Tournaments</h1>
        </div>
        <div className="row">
          <Link className="btn" to={`/rankings/c/${membership!.clubId}`}>Rankings</Link>
          {canMoney && <Link className="btn" to="/finances">Finances</Link>}
          <Link className="btn primary" to="/new">+ New tournament</Link>
        </div>
      </div>
      {list === null && <div className="muted">Loading tournaments…</div>}
      {list?.length === 0 && (
        <div className="card stack">
          <h2>No tournaments yet</h2>
          <p className="muted">Create your first one: pick the date and the number of teams, add the night's players, then make the teams. The schedule is built for you.</p>
          <div><Link className="btn primary" to="/new">Create a tournament</Link></div>
        </div>
      )}
      {sections.map(([title, nights]) => nights.length > 0 && (
        <section className="stack" style={{ gap: 10 }} key={title} aria-label={title}>
          <h2 className="label">{title}</h2>
          <div className="list">{nights.map((t) => <Night key={t.id} t={t} tonight={t.date === today} />)}</div>
        </section>
      ))}
    </>
  );
}

/** "Thu 24 Dec"; the year only when it isn't this one. */
const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", {
  weekday: "short", day: "numeric", month: "short", ...(date.slice(0, 4) === cairoToday().slice(0, 4) ? {} : { year: "numeric" }),
});
/** "9:00 – 11:20 PM", "9:00 PM – 12:30 AM". */
const timeRange = (t: Tournament) => {
  const end = finishTime(t), start = slotTime(t.startTime, t.matchMinutes, 0);
  return `${start.slice(-2) === end.slice(-2) ? start.slice(0, -3) : start} – ${end}`;
};

function Night({ t, tonight }: { t: Tournament; tonight: boolean }) {
  return (
    <Link to={`/t/${t.id}`} className={`card titem${tonight ? " tonight" : ""}`}>
      <div>
        <h3>{t.name}</h3>
        <div className="muted small">
          {day(t.date)} · {timeRange(t)}
        </div>
      </div>
      <span className="titem-side">
        <span className="pill">{teamCount(t)} teams</span>
        {t.finalizedAt != null && <span className="muted small">✓ In the rankings</span>}
      </span>
    </Link>
  );
}
