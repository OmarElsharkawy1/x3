import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { useSessionContext } from "../session";
import { useCanSeeMoney, useClubTournaments } from "../data/hooks";
import { slotTime, timeRange } from "../lib/schedule";
import { nightToday } from "../lib/signup";
import type { Tournament } from "../lib/types";
import { finishTime, teamCount } from "../lib/cup";
import { isOn } from "../lib/night";
import Icon from "../components/Icon";
import Loading from "../components/Loading";
import NightRow from "../components/NightRow";
import PageHead from "../components/PageHead";
import SignInButton from "../components/SignInButton";
import { useNow } from "../lib/useNow";

const PlayerHome = lazy(() => import("./PlayerHome"));
const Waiting = lazy(() => import("../components/Waiting"));

export default function Home() {
  const s = useSessionContext();
  if (s.loading) return <Loading what="your tournaments" head />;
  if (!s.user) return <SignIn error={s.error} />;
  if (!s.membership) return <PlayerHome />; // signed in, not an organizer (that's by invitation): a player
  return <Dashboard />;
}

function SignIn({ error }: { error: string | null }) {
  const [err, setErr] = useState<string | null>(error);
  return (
    <div className="hero landing">
      <h1>Padel nights, scored live</h1>
      <p className="hero-meta">Open the link you were sent for scores, courts and rankings, with no account. Sign in to join a night, or to run one.</p>
      <div className="landing-acts">
        <SignInButton onError={setErr} />
        <Link className="btn" to="/rankings"><Icon name="ranking" />See the player rankings</Link>
      </div>
      {err && <div className="banner err" role="alert">{err}</div>}
    </div>
  );
}

function Dashboard() {
  const { membership, user } = useSessionContext();
  const list = useClubTournaments(membership!.clubId);
  const canMoney = useCanSeeMoney(membership, user?.uid);
  // A night runs past midnight: it stays "Tonight" until 5 AM.
  const now = useNow();
  const today = nightToday(now);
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
      <Suspense><Waiting nights={nights.filter((t) => t.date >= today && t.registration === "open")} /></Suspense>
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
            : <div className="card list-card">{nights.map((t) => <NightRow key={t.id} t={t} />)}</div>}
        </section>
      ))}
    </>
  );
}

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
