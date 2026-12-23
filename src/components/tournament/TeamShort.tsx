import { teamName, type Labels } from "./shared";

/** A team's short name that breaks only between its two players, never inside a name (unless one alone is too long). */
export default function TeamShort({ labels, id }: { labels: Labels; id: string | null }) {
  const names = (teamName(labels, id) ?? "").split(" & ");
  return <>{names.map((x, i) => <span className="nb" key={i}>{x}{i < names.length - 1 && " &"}</span>).flatMap((el, i) => (i ? [" ", el] : [el]))}</>;
}
