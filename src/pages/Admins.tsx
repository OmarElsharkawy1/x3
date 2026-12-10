import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useSessionContext } from "../session";
import { useClubAdmins } from "../data/hooks";
import { cancelInvite, inviteAdmin, removeAdmin } from "../data/api";

export default function Admins() {
  const s = useSessionContext();
  const { admins, invites } = useClubAdmins(s.membership?.clubId);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [confirmUid, setConfirmUid] = useState<string | null>(null);

  if (s.loading) return <div className="center muted">Loading…</div>;
  if (!s.user || !s.membership) return <Navigate to="/" replace />;
  const isOwner = s.membership.role === "owner";

  return (
    <div className="stack" style={{ maxWidth: 620 }}>
      <div>
        <div className="label">{s.membership.clubName}</div>
        <h1 style={{ fontSize: 26 }}>Admins</h1>
      </div>
      <div className="card stack">
        <h2>Current admins</h2>
        {admins.map((a) => (
          <div key={a.uid} className="row" style={{ justifyContent: "space-between" }}>
            <div>
              <b>{a.displayName || a.email}</b>{a.uid === s.user!.uid && <span className="muted"> (you)</span>}
              <div className="muted small">{a.email}</div>
            </div>
            <div className="row">
              <span className="pill">{a.role === "owner" ? "Owner" : "Admin"}</span>
              {isOwner && a.role !== "owner" && (confirmUid !== a.uid
                ? <button className="btn ghost sm" onClick={() => setConfirmUid(a.uid)}>Remove</button>
                : <span className="confirm">Remove?
                    <button className="btn danger sm" onClick={async () => { await removeAdmin(s.membership!.clubId, a.uid); setConfirmUid(null); }}>Remove</button>
                    <button className="btn sm" onClick={() => setConfirmUid(null)}>Keep</button>
                  </span>)}
            </div>
          </div>
        ))}
      </div>

      <form className="card stack" onSubmit={async (e) => {
        e.preventDefault();
        const v = email.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { setMsg({ kind: "err", text: "Enter a valid email address." }); return; }
        try {
          await inviteAdmin(s.membership!.clubId, v, s.user!.uid);
          setEmail("");
          setMsg({ kind: "ok", text: `Invited ${v}. They become an admin the first time they sign in with that Google account.` });
        } catch { setMsg({ kind: "err", text: "Couldn't send the invite. Check your connection and try again." }); }
      }}>
        <h2>Invite an admin</h2>
        <p className="muted small">Admins can create tournaments, edit teams and enter scores.</p>
        <label className="field"><span>Their Google email</span>
          <input id="inviteEmail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="friend@gmail.com" autoComplete="off" />
        </label>
        {msg && <div className={`banner ${msg.kind === "err" ? "err" : ""}`}>{msg.text}</div>}
        <div><button className="btn primary" type="submit">Send invite</button></div>
        {invites.length > 0 && (
          <div className="stack">
            <span className="label">Waiting to sign in</span>
            {invites.map((i) => (
              <div key={i.email} className="row" style={{ justifyContent: "space-between" }}>
                <span>{i.email}</span>
                <button type="button" className="btn ghost sm" onClick={() => cancelInvite(i.email)}>Cancel invite</button>
              </div>
            ))}
          </div>
        )}
      </form>
    </div>
  );
}
