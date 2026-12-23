import { useState } from "react";
import { Link } from "react-router-dom";
import { useSessionContext } from "../session";
import { signInWithGoogle, signOut } from "../data/api";
import { friendlyAuthError, useCanSeeMoney, useClubTournaments } from "../data/hooks";
import { cairoToday, slotTime, timeRange } from "../lib/schedule";
import type { Tournament } from "../lib/types";
import { finishTime, teamCount } from "../lib/cup";
import { isOn } from "../lib/night";
import Icon from "../components/Icon";
import Loading from "../components/Loading";
import PageHead from "../components/PageHead";
import { useNow } from "../lib/useNow";

export default function Home() {
  const s = useSessionContext();
  if (s.loading) return <Loading what="your tournaments" head />;
  if (!s.user) return <SignIn error={s.error} />;
  if (!s.membership) return <NoClub />;
  return <Dashboard />;
}

function SignIn({ error }: { error: string | null }) {
  const [err, setErr] = useState<string | null>(error);
  const [busy, setBusy] = useState(false);
  return (
    <div className="hero landing">
      <h1>Padel nights, scored live</h1>
      <p className="hero-meta">Players open the link they were sent: scores, courts and rankings, with no account. Organizers sign in to run the night.</p>
      <div className="landing-acts">
        <button className="btn google" disabled={busy} onClick={async () => {
          setBusy(true); setErr(null);
          try { await signInWithGoogle(); } catch (e) { setErr(friendlyAuthError(e)); } finally { setBusy(false); }
        }}><GoogleMark />Sign in with Google</button>
        <Link className="btn" to="/rankings"><Icon name="ranking" />See the player rankings</Link>
      </div>
      {err && <div className="banner err" role="alert">{err}</div>}
    </div>
  );
}

/** Google's own mark, in its own colours, as its sign-in buttons need. */
const GoogleMark = () => (
  <svg className="icon" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

/** Signed in, but not an admin of any club. The app is invite-only. */
function NoClub() {
  const s = useSessionContext();
  return (
    <>
      <PageHead title={`Welcome, ${s.user?.displayName?.split(" ")[0] ?? "there"}`} />
      {s.error && <div className="banner err">{s.error}</div>}
      <div className="card stack">
        <h2>You're not an organizer yet</h2>
        <p>Only people the organizers invite can manage tournaments here. Ask an organizer to invite <b>{s.user?.email}</b> from their Admins page, then sign in again.</p>
        <p className="muted small">Here for the scores? Open the tournament link you were sent, or see the <Link to="/rankings">player rankings</Link>. You don't need to sign in for either.</p>
        <div><button className="btn" onClick={() => signOut()}><Icon name="signout" />Sign out</button></div>
      </div>
    </>
  );
}

function Dashboard() {
  const { membership, user } = useSessionContext();
  const list = useClubTournaments(membership!.clubId);
  const canMoney = useCanSeeMoney(membership, user?.uid);
  // A night runs past midnight: it stays "Tonight" until 5 AM.
  const now = useNow();
  const today = cairoToday(new Date(now.getTime() - 5 * 3_600_000));
  const nights = list ?? []; // newest first
  const sections: [string, Tournament[]][] = [
    ["Tonight", nights.filter((t) => t.date === today)],
    ["Coming up", nights.filter((t) => t.date > today).reverse()],
    ["Past nights", nights.filter((t) => t.date < today)],
  ];
  return (
    <>
      <PageHead eyebrow={membership!.clubName} title="Tournaments">
        <div className="acts home-acts">
          <Link className="act primary" to="/new"><Icon name="plus" />New tournament</Link>
          <Link className="act" to={`/rankings/c/${membership!.clubId}`}><Icon name="ranking" />Rankings</Link>
          {canMoney && <Link className="act" to="/finances"><Icon name="wallet" />Finances</Link>}
        </div>
      </PageHead>
      {list === null && <Loading what="tournaments" />}
      {list?.length === 0 && (
        <div className="card empty">
          <Icon name="racket" size={28} />
          <h2>No tournaments yet</h2>
          <p className="muted">Pick the date and the number of teams, add the night's players, then make the teams. The schedule is built for you.</p>
          <Link className="btn primary" to="/new"><Icon name="plus" />Create a tournament</Link>
        </div>
      )}
      {sections.map(([title, nights]) => nights.length > 0 && (
        <section className="stack" key={title} aria-label={title}>
          <h2 className="label">{title}</h2>
          {title === "Tonight" ? nights.map((t) => <Tonight key={t.id} t={t} now={now} />)
            : <div className="card list-card">{nights.map((t) => <Night key={t.id} t={t} />)}</div>}
        </section>
      ))}
    </>
  );
}

const thisYear = (date: string) => date.slice(0, 4) === cairoToday().slice(0, 4);
const part = (date: string, o: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", o);
const times = (t: Tournament) => timeRange(slotTime(t.startTime, t.matchMinutes, 0), finishTime(t));

/** Tonight's night is what people opened the app for. */
function Tonight({ t, now }: { t: Tournament; now: Date }) {
  return (
    <Link to={`/t/${t.id}`} className="titem tonight">
      <div className="titem-main">
        {isOn(t, now) && <span className="now-pill">On now</span>}
        <h3>{t.name}</h3>
        <div className="muted small">{times(t)} · {teamCount(t)} teams</div>
      </div>
      <span className="go"><Icon name="next" /></span>
    </Link>
  );
}

function Night({ t }: { t: Tournament }) {
  return (
    <Link to={`/t/${t.id}`} className="titem">
      <span className="date"><b>{part(t.date, { day: "numeric" })}</b><small>{part(t.date, { month: "short" })}</small></span>
      <div className="titem-main">
        <h3>{t.name}</h3>
        <div className="muted small">
          {part(t.date, { weekday: "short" })}{!thisYear(t.date) && ` ${t.date.slice(0, 4)}`} {slotTime(t.startTime, t.matchMinutes, 0)} · {teamCount(t)} teams
          {t.finalizedAt != null && <> · <span className="ranked">Ranked</span></>}
        </div>
      </div>
      <Icon name="next" />
    </Link>
  );
}
