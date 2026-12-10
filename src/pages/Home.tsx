import { useState } from "react";
import { Link } from "react-router-dom";
import { useSessionContext } from "../session";
import { createClub, signInWithGoogle } from "../data/api";
import { friendlyAuthError, useClubTournaments } from "../data/hooks";
import { endTime, slotTime } from "../lib/schedule";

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
        {err && <div className="banner err">{err}</div>}
      </div>
    </div>
  );
}

function NoClub() {
  const s = useSessionContext();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="stack" style={{ maxWidth: 520 }}>
      <h1 style={{ fontSize: 26 }}>Welcome, {s.user?.displayName?.split(" ")[0] ?? "organizer"}</h1>
      {s.error && <div className="banner err">{s.error}</div>}
      <div className="card stack">
        <h2>Joining an existing club?</h2>
        <p className="muted small">Ask the club owner to invite <b>{s.user?.email}</b> from their Admins page, then sign out and back in.</p>
      </div>
      <form className="card stack" onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) { setErr("Enter a club name."); return; }
        setBusy(true); setErr(null);
        try { s.setMembership(await createClub(s.user!, name.trim())); }
        catch (e) { console.error(e); setErr("Couldn't create the club. Check your connection and try again."); }
        finally { setBusy(false); }
      }}>
        <h2>Start a new club</h2>
        <label className="field"><span>Club name</span>
          <input id="clubName" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Thursday Padel" maxLength={60} />
        </label>
        {err && <div className="banner err">{err}</div>}
        <button className="btn primary" disabled={busy} type="submit">Create club</button>
      </form>
    </div>
  );
}

function Dashboard() {
  const { membership } = useSessionContext();
  const list = useClubTournaments(membership!.clubId);
  return (
    <>
      <div className="hero">
        <div>
          <div className="label">{membership!.clubName}</div>
          <h1>Tournaments</h1>
        </div>
        <Link className="btn primary" to="/new">+ New tournament</Link>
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
                {" · "}{slotTime(t.startTime, t.matchMinutes, 0)} – {endTime(t)}
              </div>
            </div>
            <span className="pill">{t.teamsPerGroup * 2} teams</span>
          </Link>
        ))}
      </div>
    </>
  );
}
