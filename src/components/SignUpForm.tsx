import { useState } from "react";
import type { User } from "firebase/auth";
import { askForAccount } from "../data/api";
import { useAllPlayers, useOnline } from "../data/hooks";
import type { Account, Gender, Side } from "../lib/types";
import { isNew, newPlayer, withNew } from "../lib/newPlayer";
import { GenderChoice, SideChoice } from "./Choice";
import PlayerPicker from "./PlayerPicker";

/**
 * Who you are, for an organizer to check: your name (picked from the player list, so your matches come with you, or a new
 * one), male or female, and the side you play. `tid` is the night you came to join. What happens next is the parent's:
 * the account turns up as waiting at once, so this closes; if the database refuses it, `onError` says why.
 */
export default function SignUpForm({ user, account, tid, submit, onSent, onError }: {
  user: User; account: Account | null; tid: string | null; submit: string; onSent?: () => void; onError: (message: string | null) => void;
}) {
  const players = useAllPlayers();
  const online = useOnline();
  const [who, setWho] = useState<{ id: string | null; name: string | null }>({ id: account?.playerId ?? null, name: account?.name ?? null });
  const [gender, setGender] = useState<Gender | null>(account?.gender ?? null);
  const [side, setSide] = useState<Side | null>(account?.side ?? null);
  const [tried, setTried] = useState(false);
  const missing = [!who.id && !who.name && "your name", !gender && "male or female", !side && "the side you play"].filter(Boolean);

  const send = () => {
    setTried(true);
    if (missing.length) return;
    onError(null);
    askForAccount(user, { playerId: who.id, name: who.name, gender: gender!, side: side!, tid }).catch((e) => {
      console.error(e);
      onError(e?.code === "permission-denied" ? "That name already has an account. Pick another one, or talk to an organizer." : "Couldn't send it. Check your connection and try again.");
    });
    onSent?.();
  };

  return (
    <form className="stack signup" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <div className="field">
        <span>Your name</span>
        <PlayerPicker inputId="my-name" label="Your name" value={who.name ? "new" : who.id} players={withNew(players ?? [], who.name)} loading={players === null}
          taken={new Map((players ?? []).filter((p) => p.uid && p.uid !== user.uid).map((p) => [p.id, "has an account"]))} takenLabel={(x) => x} online={online}
          onChange={(id) => { if (!isNew(id)) setWho({ id, name: null }); }}
          onAdd={async (name) => { const p = await newPlayer(name); setWho({ id: null, name: p.name }); return p; }} />
        {!who.id && !who.name && <span className="muted small">Played with us before? Pick your name, and your matches and ranking come with it.</span>}
      </div>
      <GenderChoice value={gender} onChange={setGender} />
      <SideChoice value={side} onChange={setSide} />
      {tried && missing.length > 0 && <div className="banner err" role="alert">Still missing: {missing.join(", ")}</div>}
      <div><button type="submit" className="btn primary">{submit}</button></div>
      <p className="muted small">Everyone can see your name and side. Only organizers see your email and whether you're male or female.</p>
    </form>
  );
}
