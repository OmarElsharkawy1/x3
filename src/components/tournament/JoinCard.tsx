import { lazy, Suspense, useState } from "react";
import { applyToNight, leaveNight, takeBackApplication } from "../../data/api";
import { useOne, useOnline } from "../../data/hooks";
import { seatOf } from "../../lib/nightPlayers";
import { isOpen, joinStep, nightToday, placesLeft } from "../../lib/signup";
import type { Application, Entry, Match, Team, Tournament } from "../../lib/types";
import { useNow } from "../../lib/useNow";
import { useSessionContext } from "../../session";
import Icon from "../Icon";
import Loading from "../Loading";
import SignInButton from "../SignInButton";

const SignUpForm = lazy(() => import("../SignUpForm"));

/**
 * A player and this night, at the top of its page: join, wait for an organizer to confirm, give up the place. Shown while
 * registration is open, and after that only to someone who asked or is on the list. An organizer decides every time.
 */
export default function JoinCard({ t, teams, matches, entries, flash }: {
  t: Tournament; teams: Team[]; matches: Match[]; entries: Entry[]; flash: (m: string) => void;
}) {
  const { loading, user, account } = useSessionContext();
  const now = useNow();
  const online = useOnline();
  const [form, setForm] = useState(false);
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const over = t.finalizedAt != null || t.date < nightToday(now) || matches.some((m) => m.score1 != null || m.score2 != null);
  const me = !over && account?.status === "approved" ? account.playerId : null;
  const application = useOne<Application>(me && `tournaments/${t.id}/applications/${me}`);
  if (over || (loading && !me)) return null; // not known yet whether they're an organizer

  const step = joinStep({
    user: Boolean(user), account, open: isOpen(t, matches, now), application,
    entry: entries.find((e) => e.id === me) ?? null, seat: me && seatOf(teams, t.teamsPerGroup, me),
  });
  if (step === "none") return null;

  const free = placesLeft(t, entries);
  const room = free ? `${free} ${free === 1 ? "place" : "places"} left.` : "The list is full, but you can ask for the waiting list.";
  const act = (what: string, task: Promise<void>) => { setAsking(false); task.catch((e) => { console.error(e); flash(`Couldn't ${what}. Try again.`); }); };
  const ask = () => act("ask for a place", applyToNight(t, me!, user!.uid));
  const later = !online && <p className="muted small">It's sent when you're back online.</p>;

  const body = () => {
    if (user && form && (step === "sign-up" || step === "refused" || step === "checking")) return <>
      <h2>Tell us who you are</h2>
      <p className="muted small">Only this once. An organizer checks it, and sees that you want to play this night.</p>
      <Suspense fallback={<Loading what="the form" rows={3} bare />}>
        <SignUpForm user={user} account={account ?? null} tid={t.id} submit="Ask to join" onSent={() => setForm(false)} onError={(m) => { setErr(m); if (m) setForm(true); }} />
      </Suspense>
    </>;
    switch (step) {
      case "sign-in": return <>
        <h2>Join this night</h2>
        <p className="muted">{room}</p>
        <div><SignInButton label="Sign in to join" onStart={() => setForm(true)} onError={setErr} /></div>
      </>;
      case "sign-up": return <>
        <h2>Join this night</h2>
        <p className="muted">{room}</p>
        <div><button type="button" className="btn primary" onClick={() => setForm(true)}>Join</button></div>
      </>;
      case "checking": return <>
        <h2>An organizer is checking your account</h2>
        <p className="muted">{account?.tid === t.id ? "They can see you want to play this night. You'll be on the list here once they add you." : "Once it's approved, you can ask to join here."}</p>
        {later}
        <div><button type="button" className="btn" onClick={() => setForm(true)}>Change what you sent</button></div>
      </>;
      case "refused": return <>
        <h2>An organizer didn't approve your account</h2>
        <p className="muted">Check your name and send it again, or talk to them.</p>
        <div><button type="button" className="btn primary" onClick={() => setForm(true)}>Check and send again</button></div>
      </>;
      case "join": return <>
        <h2>Join this night</h2>
        <p className="muted">{room}</p>
        <div><button type="button" className="btn primary" onClick={ask}>{free ? "Join" : "Join the waiting list"}</button></div>
      </>;
      case "asked": return <>
        <h2>{free ? "You've asked to join" : "You're on the waiting list"}</h2>
        <p className="muted">{free ? "An organizer confirms each player. It shows here when they do." : "The list is full. If someone drops out, an organizer can give you the place."}</p>
        {later}
        <div><button type="button" className="btn" onClick={() => act("take it back", takeBackApplication(t, me!))}>Take it back</button></div>
      </>;
      case "declined": return <>
        <h2>There's no place for you this night</h2>
        <p className="muted">If you think that's a mistake, talk to an organizer.</p>
      </>;
      case "left": return <>
        <h2>You gave up your place</h2>
        <p className="muted">{room}</p>
        <div><button type="button" className="btn" onClick={ask}>Ask again</button></div>
      </>;
      case "on-list": case "on-list-paid": return <>
        <h2 className="on-list"><Icon name="check" />You're on the list</h2>
        <p className="muted">{step === "on-list" ? "Your matches show here once the teams are made." : "And you've paid. If you can't play, talk to an organizer."}</p>
        {step === "on-list" && (asking ? (
          <div className="confirm"><span>Give up your place? If you want it back, an organizer has to confirm you again.</span>
            <button type="button" className="btn danger" onClick={() => act("give up your place", leaveNight(t, me!, user!.uid))}>Give up my place</button>
            <button type="button" className="btn" onClick={() => setAsking(false)}>Keep it</button>
          </div>
        ) : <div><button type="button" className="btn" onClick={() => setAsking(true)}>I can't play</button></div>)}
      </>;
    }
  };
  return (
    <section className="card stack join" aria-label="Joining this night">
      {body()}
      {err && <div className="banner err" role="alert">{err}</div>}
    </section>
  );
}
