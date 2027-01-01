import { useState } from "react";
import { Link } from "react-router-dom";
import { saveDetails, signOut, withdrawAccount } from "../data/api";
import { useComingNights, useMyNights, useOne, useOnline } from "../data/hooks";
import { isOver } from "../lib/night";
import { mainClub } from "../lib/rating";
import { GENDER_NAMES, isOpen, SIDE_NAMES } from "../lib/signup";
import type { Account, Gender, Player } from "../lib/types";
import { useNow } from "../lib/useNow";
import { useTitle } from "../lib/useTitle";
import { useSessionContext } from "../session";
import { GoHome } from "../nav";
import { GenderChoice, SideChoice } from "../components/Choice";
import Icon from "../components/Icon";
import Loading from "../components/Loading";
import NightRow from "../components/NightRow";
import PageHead from "../components/PageHead";
import SignUpForm from "../components/SignUpForm";

/**
 * A player's own page: sign up, wait for an organizer, then the nights to join, their matches and their details.
 * It's Home for anyone signed in who doesn't run a club, and /me for organizers, who can play too.
 */
export default function PlayerHome() {
  const { loading, user, membership, account, error } = useSessionContext();
  const online = useOnline();
  useTitle(membership ? "Your player profile" : undefined);
  if (loading) return <Loading what="your account" head />;
  if (!user) return <GoHome />;
  const hello = membership ? "Your player profile" : `Welcome, ${user.displayName?.split(" ")[0] ?? "there"}`;
  if (account?.status === "approved" && account.playerId) return <Mine playerId={account.playerId} />;
  // Never the sign-up form to someone this phone just can't place: they may run a club, or be a player already.
  if (!online && (error || account === undefined)) return <>
    <PageHead title={hello} />
    <div className="card empty"><Icon name="alert" /><p className="muted">Connect to the internet to see your account.</p></div>
  </>;
  if (error) return <><PageHead title={hello} /><div className="banner err">{error}</div></>;
  if (account === undefined) return <Loading what="your account" head />;
  return <>
    <PageHead title={hello} />
    <SignUp account={account} />
    {!membership && (
      <details className="how card">
        <summary>Here to run tournaments? <Icon name="down" size={18} /></summary>
        <p>Organizers are invited. Ask one to invite <b>{user.email}</b> from their Admins page, then sign in again.</p>
        <p><button className="btn" onClick={() => signOut()}><Icon name="signout" />Sign out</button></p>
      </details>
    )}
  </>;
}

/** Not a player yet: the form, or what was sent and is waiting. */
function SignUp({ account }: { account: Account | null }) {
  const { user } = useSessionContext();
  const online = useOnline();
  const [changing, setChanging] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const player = useOne<Player>(account?.playerId && `players/${account.playerId}`);
  if (account?.status === "waiting" && !changing) return (
    <section className="card stack">
      <h2>An organizer is checking your account</h2>
      <p>{[account.name ?? player?.name, account.gender && GENDER_NAMES[account.gender], account.side && SIDE_NAMES[account.side]].filter(Boolean).join(" · ")}</p>
      <p className="muted">Once it's approved, the nights you can join show here.{!online && " It's sent when you're back online."}</p>
      <div className="row">
        <button type="button" className="btn" onClick={() => setChanging(true)}>Change what you sent</button>
        <button type="button" className="btn ghost danger" onClick={() => { withdrawAccount(user!.uid).catch((e) => { console.error(e); setErr("Couldn't take it back. Try again."); }); }}>Take it back</button>
      </div>
      {err && <div className="banner err" role="alert">{err}</div>}
    </section>
  );
  return (
    <section className="card stack">
      <h2>{account?.status === "refused" ? "An organizer didn't approve your account" : "Play with us"}</h2>
      <p className="muted">{account?.status === "refused" ? "Check your name and send it again, or talk to them." : "Say who you are once. An organizer checks it, then you can ask to join a night."}</p>
      {err && <div className="banner err" role="alert">{err}</div>}
      <SignUpForm user={user!} account={account} tid={account?.tid ?? null} submit="Send to the organizers" onSent={() => setChanging(false)} onError={setErr} />
    </section>
  );
}

/** An approved player. */
function Mine({ playerId }: { playerId: string }) {
  const now = useNow();
  const player = useOne<Player>(`players/${playerId}`);
  const secret = useOne<{ id: string; gender: Gender }>(`playerPrivate/${playerId}`);
  const nights = useMyNights(useComingNights(), playerId);
  const [err, setErr] = useState(false);
  if (player === undefined) return <Loading what="your page" head />;
  const club = player && mainClub(player);
  const save = (o: Parameters<typeof saveDetails>[1]) => { setErr(false); saveDetails(playerId, o).catch((e) => { console.error(e); setErr(true); }); };
  const mine = nights?.flatMap(({ t, entry, application }) => {
    if (isOver(t, now)) return [];
    const note = entry ? (entry.paid ? "You're on the list, and you've paid" : "You're on the list")
      : application?.status === "applied" ? "You asked to join"
      : isOpen(t, [], now) ? (application?.status === "declined" ? "No place this night" : "Open to join") : null;
    return note ? [{ t, note, good: Boolean(entry) }] : [];
  });
  return <>
    <PageHead eyebrow="Player" title={player?.name ?? "Unknown player"}>
      <div className="acts">
        {club && <Link className="act" to={`/rankings/c/${club}/p/${playerId}`}><Icon name="racket" />Your matches</Link>}
        <Link className="act" to={club ? `/rankings/c/${club}` : "/rankings"}><Icon name="ranking" />Rankings</Link>
      </div>
    </PageHead>
    <section className="stack" aria-label="Coming up">
      <h2 className="label">Coming up</h2>
      {!mine ? <Loading what="nights" bare /> : mine.length
        ? <div className="card list-card">{mine.map(({ t, note, good }) => <NightRow key={t.id} t={t} note={<span className={good ? "pill good" : "pill"}>{good && <Icon name="check" />}{note}</span>} />)}</div>
        : <div className="card empty"><Icon name="racket" /><p className="muted">No nights to join yet. They show here when an organizer opens registration.</p></div>}
    </section>
    <section className="card stack" aria-label="About you">
      <h2>About you</h2>
      <SideChoice value={player?.side ?? null} onChange={(side) => side && save({ side })} />
      <GenderChoice value={secret?.gender ?? null} onChange={(gender) => gender && save({ gender })} />
      {err && <div className="banner err" role="alert">Couldn't save. Check your connection and try again.</div>}
      <p className="muted small">Saved as you tap. Everyone can see your side; only organizers see male or female. To change your name, talk to an organizer.</p>
    </section>
  </>;
}
