import { useTitle } from "../lib/useTitle";
import { readBackup } from "../data/backup";
import { cairoToday } from "../lib/schedule";
import { useState } from "react";
import { GoHome } from "../nav";
import { useSessionContext } from "../session";
import { useClubAdmins, useMoneyAccessIds } from "../data/hooks";
import Icon from "../components/Icon";
import Loading from "../components/Loading";
import PageHead from "../components/PageHead";
import { cancelInvite, grantMoney, inviteAdmin, removeAdmin, revokeMoney } from "../data/api";

export default function Admins() {
  useTitle("Admins");
  const s = useSessionContext();
  const { admins, invites } = useClubAdmins(s.membership?.clubId);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [confirmUid, setConfirmUid] = useState<string | null>(null);
  const isOwner = s.membership?.role === "owner";
  // Only the owner of a club with Finances has money switches (the rules refuse anyone else).
  const moneySwitches = isOwner && s.membership?.finances === true;
  const moneyIds = useMoneyAccessIds(moneySwitches ? s.membership?.clubId : undefined);
  const [moneyErr, setMoneyErr] = useState(false);
  const [removeErr, setRemoveErr] = useState(false);

  if (s.loading) return <Loading what="admins" head />;
  if (!s.user || !s.membership) return <GoHome />;

  const setMoney = (a: { uid: string; displayName: string; email: string }, on: boolean) => {
    setMoneyErr(false);
    const clubId = s.membership!.clubId;
    (on ? grantMoney(clubId, { uid: a.uid, displayName: a.displayName || a.email, email: a.email }) : revokeMoney(clubId, a.uid))
      .catch(() => setMoneyErr(true));
  };

  return (
    <>
      <PageHead eyebrow={s.membership.clubName} title="Admins"><p className="hero-meta">Admins create tournaments, edit teams and enter scores.</p></PageHead>
      <div className="card stack">
        <h2>Current admins</h2>
        {removeErr && <div className="banner err" role="alert">Couldn't remove them. Check your connection and try again.</div>}
        {moneyErr && <div className="banner err" role="alert">Couldn't change money access. Check your connection and try again.</div>}
        {admins.map((a) => (
          <div key={a.uid} className="admin-row">
            <div className="between">
              <div>
                <b>{a.displayName || a.email}</b>{a.uid === s.user!.uid && <span className="muted"> (you)</span>}
                <div className="muted small">{a.email}</div>
              </div>
              {a.role === "owner" ? <span className="pill">Owner</span>
                : isOwner ? confirmUid !== a.uid && <button className="btn ghost danger" onClick={() => setConfirmUid(a.uid)}>Remove</button>
                : <span className="pill">Admin</span>}
            </div>
            {confirmUid === a.uid && (
              <div className="confirm"><span>Remove {a.displayName || a.email} from the admins?</span>
                <button className="btn danger" onClick={() => {
                  setConfirmUid(null);
                  setRemoveErr(false);
                  removeAdmin(s.membership!.clubId, a.uid).catch(() => setRemoveErr(true));
                }}>Remove</button>
                <button className="btn" onClick={() => setConfirmUid(null)}>Keep</button>
              </div>
            )}
          {moneySwitches && a.role !== "owner" && (
            <label className="switch">
              <input type="checkbox" checked={moneyIds.has(a.uid)} onChange={(e) => setMoney(a, e.target.checked)}
                aria-label={`${a.displayName || a.email} can see money`} />
              <span>Can see money</span>
            </label>
          )}
          </div>
        ))}
        {moneySwitches && <p className="muted small">Money is private: only you and the admins you switch on see each night's fees, expenses and profit.</p>}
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
        <label className="field"><span>Their Google email</span>
          <input id="inviteEmail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="friend@gmail.com" autoComplete="off" />
        </label>
        {msg && <div className={msg.kind === "err" ? "banner err" : "banner ok"} role="status">{msg.kind === "ok" && <Icon name="check" />}<span>{msg.text}</span></div>}
        <div><button className="btn primary" type="submit">Send invite</button></div>
        {invites.length > 0 && (
          <div className="stack">
            <h3>Waiting to sign in</h3>
            {invites.map((i) => (
              <div key={i.email} className="between">
                <span style={{ overflowWrap: "anywhere" }}>{i.email}</span>
                <button type="button" className="btn ghost" onClick={() => cancelInvite(i.email)}>Cancel invite</button>
              </div>
            ))}
          </div>
        )}
      </form>
      {isOwner && <BackupCard clubId={s.membership.clubId} clubName={s.membership.clubName} finances={s.membership.finances === true} />}
    </>
  );
}

/** The free plan makes no backups, so the owner can keep one. */
function BackupCard({ clubId, clubName, finances }: { clubId: string; clubName: string; finances: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const save = async () => {
    setState("busy");
    try {
      const url = URL.createObjectURL(new Blob([JSON.stringify(await readBackup(clubId, finances))], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${clubName.replace(/[^A-Za-z0-9]+/g, "-")}-backup-${cairoToday()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setState("done");
    } catch (e) {
      console.error(e);
      setState("failed");
    }
  };
  return (
    <div className="card stack">
      <h2>Backup</h2>
      <p className="muted small">
        A file with every night, score, player and rating of {clubName}{finances ? ", and its money" : ""}. Nothing is backed up by itself, so keep one
        after a big night. It holds {finances ? "private amounts and " : ""}admins' emails: don't share it.
      </p>
      {state === "done" && <div className="banner ok" role="status"><Icon name="check" />Backup saved. Look in your downloads.</div>}
      {state === "failed" && <div className="banner err" role="alert">Couldn't make the backup. It needs a connection: check yours and try again.</div>}
      <div><button type="button" className="btn" disabled={state === "busy"} onClick={save}><Icon name="download" />{state === "busy" ? "Collecting…" : "Download a backup"}</button></div>
    </div>
  );
}
