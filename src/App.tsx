import { Link, Route, Routes } from "react-router-dom";
import { useRegisterSW } from "virtual:pwa-register/react";
import { useOnline, useSession } from "./data/hooks";
import { SessionContext } from "./session";
import { firebaseConfigured, usingEmulators } from "./firebase";
import { signOut } from "./data/api";
import Home from "./pages/Home";
import NewTournament from "./pages/NewTournament";
import TournamentPage from "./pages/TournamentPage";
import Admins from "./pages/Admins";
import Players from "./pages/Players";
import InstallHint from "./components/InstallHint";

export default function App() {
  const session = useSession();
  const online = useOnline();
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW();

  return (
    <SessionContext.Provider value={session}>
      <header className="appbar">
        <Link to="/" className="brand" aria-label="X3 Padel home">
          <span className="x3">X3</span>
          <span className="padel">PADEL</span>
        </Link>
        <span className="spacer" />
        {session.user && (
          <>
            {session.membership && <>
              <Link to="/players" className="iconbtn small" style={{ textDecoration: "none" }}>Players</Link>
              <Link to="/admins" className="iconbtn small" style={{ textDecoration: "none" }}>Admins</Link>
            </>}
            <button className="iconbtn" onClick={() => signOut()} title={`Signed in as ${session.user.email ?? ""}. Sign out`} aria-label="Sign out">
              {session.user.photoURL
                ? <img className="avatar" src={session.user.photoURL} alt="" referrerPolicy="no-referrer" />
                : <span className="avatar" />}
            </button>
          </>
        )}
      </header>
      <main className="page">
        {!firebaseConfigured && !usingEmulators && (
          <div className="banner warn">
            Firebase isn't connected yet. Copy <code>.env.example</code> to <code>.env.local</code> and fill in your project's web config (see README).
          </div>
        )}
        {!online && <div className="banner warn">You're offline. Scores you enter are saved on this phone and sync when you're back online.</div>}
        <InstallHint />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/new" element={<NewTournament />} />
          <Route path="/admins" element={<Admins />} />
          <Route path="/players" element={<Players />} />
          <Route path="/t/:id" element={<TournamentPage />} />
          <Route path="*" element={<div className="center"><div className="welcome"><h2>Page not found</h2><Link className="btn" to="/">Go home</Link></div></div>} />
        </Routes>
      </main>
      {needRefresh && (
        <div className="toast" role="status">
          A new version of X3 Padel is ready.
          <button className="btn primary sm" onClick={() => updateServiceWorker(true)}>Reload</button>
        </div>
      )}
    </SessionContext.Provider>
  );
}
