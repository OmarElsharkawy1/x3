import { Link } from "react-router-dom";
import { useApplications, useWaitingAccounts } from "../data/hooks";
import type { Tournament } from "../lib/types";
import { useSessionContext } from "../session";
import Icon from "./Icon";

/** On an organizer's Home: who's waiting for an answer, as the app can't send notifications. Nothing when nobody is. */
export default function Waiting({ nights }: { nights: Tournament[] }) {
  const { confirmed } = useSessionContext();
  const accounts = useWaitingAccounts(confirmed);
  return <>
    {Boolean(accounts?.length) && (
      <Link className="card golink" to="/players"><Icon name="person" /><span>{accounts!.length} new {accounts!.length === 1 ? "account" : "accounts"} to approve</span><Icon name="next" /></Link>
    )}
    {confirmed && nights.map((t) => <Asked key={t.id} t={t} />)}
  </>;
}

function Asked({ t }: { t: Tournament }) {
  const n = useApplications(t.id, true)?.filter((a) => a.status === "applied").length ?? 0;
  if (!n) return null;
  return <Link className="card golink" to={`/t/${t.id}#teams`}><Icon name="racket" /><span>{n} {n === 1 ? "player" : "players"} asked to join {t.name}</span><Icon name="next" /></Link>;
}
