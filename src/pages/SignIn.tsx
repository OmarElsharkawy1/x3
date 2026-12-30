import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { GoUp } from "../nav";
import { useSessionContext } from "../session";
import { signInFrom } from "../lib/trail";
import { useTitle } from "../lib/useTitle";
import Icon from "../components/Icon";
import Loading from "../components/Loading";
import ShareApp from "../components/ShareApp";
import SignInButton from "../components/SignInButton";

/** The sign-in screen: Home for anyone signed out, and /signin from the top bar of any other screen. */
export function SignInScreen() {
  const { error } = useSessionContext();
  const [err, setErr] = useState<string | null>(error);
  return (
    <div className="signin">
      <h1>Padel nights, scored live</h1>
      <section className="signin-sheet" aria-labelledby="signin-title">
        <h2 id="signin-title">Sign in</h2>
        <p className="muted">To ask for a place, see your matches and ranking, or run a night.</p>
        <SignInButton onError={setErr} />
        {err && <div className="banner err" role="alert">{err}</div>}
        <p className="muted small">Only watching? You don't need an account: open the link you were sent.</p>
        <div className="signin-more">
          <Link className="btn" to="/rankings"><Icon name="ranking" />Player rankings</Link>
          <ShareApp className="btn" />
        </div>
      </section>
    </div>
  );
}

/**
 * /signin?from=/t/abc: back to that screen once signed in. The address holds it because the installed iPhone app leaves
 * for Google and comes back as a fresh page. Someone who doesn't run a club goes Home from anywhere but a night: that's
 * where the sign-up form and their own nights are.
 */
export default function SignIn() {
  const { loading, user, membership } = useSessionContext();
  const from = signInFrom(useLocation().search);
  useTitle("Sign in");
  if (from === "/") return <GoUp to="/" />; // Home is this same screen
  if (loading) return <Loading what="your account" head />;
  if (user) return <GoUp to={membership || from.startsWith("/t/") ? from : "/"} />;
  return <SignInScreen />;
}
