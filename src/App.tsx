import { lazy, Suspense, useRef } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { useRegisterSW } from "virtual:pwa-register/react";
import { useOnline, useSession } from "./data/hooks";
import { SessionContext } from "./session";
import { firebaseConfigured, usingEmulators } from "./firebase";
import Home from "./pages/Home";
import SignIn from "./pages/SignIn";
import TournamentPage from "./pages/TournamentPage";
import { ClubRankings, RankingsPicker } from "./pages/Rankings";
import PlayerHistory, { OldPlayerLink } from "./pages/PlayerHistory";
import ErrorBoundary from "./components/ErrorBoundary";
import InstallHint from "./components/InstallHint";
import Icon from "./components/Icon";
import Loading from "./components/Loading";
import AccountMenu, { type UpdateCheck } from "./components/AccountMenu";
import { SERVER_TIMEOUT_MS, withTimeout } from "./lib/timeout";
import { BackButton, SideLink, SignInLink, UpLink, useTrail } from "./nav";

// Organizer screens load when opened, so players following a link don't download them. (Installed, all of it is offline.)
const SIDE = ["/players", "/admins"];
const NewTournament = lazy(() => import("./pages/NewTournament"));
const Admins = lazy(() => import("./pages/Admins"));
const Players = lazy(() => import("./pages/Players"));
const Finances = lazy(() => import("./pages/Finances"));
const PlayerHome = lazy(() => import("./pages/PlayerHome"));
const HowRankings = lazy(() => import("./pages/HowRankings"));

export default function App() {
  const session = useSession();
  const online = useOnline();
  useTrail();
  const { pathname } = useLocation();
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, r) { registration.current = r; },
  });
  const checkForUpdate = async (): Promise<UpdateCheck> => {
    const r = registration.current;
    if (!r) return "unavailable";
    if (!navigator.onLine) throw new Error("offline");
    await withTimeout(r.update(), SERVER_TIMEOUT_MS);
    return r.installing || r.waiting ? "found" : "none";
  };
  // On a first visit no service worker controls the page yet, so the new version is already active and a plain
  // reload is all it takes (asking it to take over would wait for an event that never comes).
  const applyUpdate = () => (navigator.serviceWorker?.controller ? updateServiceWorker(true) : location.reload());

  return (
    <SessionContext.Provider value={session}>
      <header className="appbar">
        <BackButton />
        <UpLink to="/" className="brand" aria-label="X3 Padel home">
          <span className="x3">X3</span>{" "}
          <span className="padel">PADEL</span>
        </UpLink>
        <span className="spacer" />
        {!session.loading && !session.user && pathname !== "/" && pathname !== "/signin" && <SignInLink className="navlink" />}
        {session.user && (
          <>
            {session.membership && <>
              <SideLink to="/players" among={SIDE} className="navlink" aria-current={pathname === "/players" ? "page" : undefined}>Players</SideLink>
              <SideLink to="/admins" among={SIDE} className="navlink" aria-current={pathname === "/admins" ? "page" : undefined}>Admins</SideLink>
            </>}
            <AccountMenu user={session.user} membership={session.membership} memberships={session.memberships}
              onSwitchClub={session.switchClub} needRefresh={needRefresh}
              onUpdate={applyUpdate} checkForUpdate={checkForUpdate} />
          </>
        )}
      </header>
      <aside className="notices" aria-label="Notices">
        {!firebaseConfigured && !usingEmulators && (
          <div className="banner warn">
            Firebase isn't connected yet. Copy <code>.env.example</code> to <code>.env.local</code> and fill in your project's web config (see README).
          </div>
        )}
        {!online && <div className="banner" role="status"><Icon name="alert" /><span>{session.membership
          ? "You're offline. Scores you enter are saved on this phone and sent when you're back online."
          : "You're offline. What you see here may be out of date."}</span></div>}
        <InstallHint />
      </aside>
      <main className="page">
        <ErrorBoundary resetKey={pathname}>
        <Suspense fallback={<Loading what="this screen" head />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="/new" element={<NewTournament />} />
          <Route path="/admins" element={<Admins />} />
          <Route path="/players" element={<Players />} />
          <Route path="/finances" element={<Finances />} />
          <Route path="/me" element={<PlayerHome />} />
          <Route path="/rankings" element={<RankingsPicker />} />
          <Route path="/rankings/how" element={<HowRankings />} />
          <Route path="/rankings/c/:clubId" element={<ClubRankings />} />
          <Route path="/rankings/c/:clubId/p/:playerId" element={<PlayerHistory />} />
          <Route path="/rankings/p/:playerId" element={<OldPlayerLink />} />
          <Route path="/t/:id" element={<TournamentPage />} />
          <Route path="*" element={<div className="center"><div className="welcome"><h2>Page not found</h2><UpLink className="btn" to="/">Go home</UpLink></div></div>} />
        </Routes>
        </Suspense>
        </ErrorBoundary>
      </main>
      {needRefresh && (
        <div className="toast" role="status">
          A new version of X3 Padel is ready.
          <button className="btn primary" onClick={applyUpdate}>Reload</button>
        </div>
      )}
    </SessionContext.Provider>
  );
}
