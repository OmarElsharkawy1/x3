import { useState } from "react";
import { Link } from "react-router-dom";
import { useSessionContext } from "../session";
import { signInWithGoogle, signOut } from "../data/api";
import { friendlyAuthError, useCanSeeMoney, useClubTournaments } from "../data/hooks";
import { slotTime } from "../lib/schedule";
import { finishTime, teamCount } from "../lib/cup";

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
        <div><span className="bigmark">X3</span><div className="bigpadel">PADEL</div></div>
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
          <p className="muted">Create your first one: pick the date, 8 or 10 teams, and type the team names. The schedule is built for you.</p>
          <div><Link className="btn primary" to="/new">Create a tournament</Link></div>
        </div>
      )}
      <div className="list">
        {list?.map((t) => (
          <Link key={t.id} to={`/t/${t.id}`} className="card titem">
            <div>
              <h3>{t.name}</h3>
              <div className="muted small">
                {new Date(t.date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
                {" · "}{slotTime(t.startTime, t.matchMinutes, 0)} – {finishTime(t)}
              </div>
            </div>
            <span className="pill">{teamCount(t)} teams</span>
          </Link>
        ))}
      </div>
    </>
  );
}
