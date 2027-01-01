import type { ReactNode } from "react";
import PageHead from "../components/PageHead";
import { K_NEW, K_SETTLED, NEW_BADGE_UNDER, NEW_MATCHES, START_RATING, expected, ratingChange, signed } from "../lib/rating";
import { useTitle } from "../lib/useTitle";

/* Every number here comes from lib/rating.ts, so the guide can't say something the ratings don't do. */
const pct = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`;
const mean = ([a, b]: readonly number[]) => (a + b) / 2;
const won = ([g1, g2]: readonly number[]) => g1 / (g1 + g2);

const YOU = [1040, 1000], THEY = [980, 960]; // the example's players
const EXP = expected(mean(YOU), mean(THEY));
const AHEAD = 200; // "a win can cost you points"
const AHEAD_EXP = expected(START_RATING + AHEAD, START_RATING);

const Over = ({ top, under }: { top: ReactNode; under: ReactNode }) => <span className="over"><span>{top}</span><span>{under}</span></span>;
const K = ({ k }: { k: number }) => <>K&nbsp;=&nbsp;{k}</>;

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return <li className="card"><span className="step-no" aria-hidden="true">{n}</span><div className="step"><h3>{title}</h3>{children}</div></li>;
}

/** What each score does to a player's rating, when their team was expected to win `exp` of the games. */
function Scores({ exp, scores, label }: { exp: number; scores: [number, number][]; label: string }) {
  return (
    <div className="tablebox">
      <table aria-label={label}>
        <thead><tr><th scope="col">Score</th><th scope="col">Actual share</th><th scope="col">Change, <K k={K_SETTLED} /></th><th scope="col">Change, <K k={K_NEW} /></th></tr></thead>
        <tbody>
          {scores.map((s) => (
            <tr key={s.join()}>
              <th scope="row">{s[0] > s[1] ? "Win" : "Lose"} {s[0]}–{s[1]}</th>
              <td>{pct(won(s))}</td>
              {[K_SETTLED, K_NEW].map((k) => {
                const d = ratingChange(k, won(s), exp);
                return <td key={k} className={`delta${d > 0 ? " up" : d < 0 ? " down" : ""}`}>{signed(d)}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Rule = ({ title, children }: { title: string; children: ReactNode }) => <div className="rule"><h3>{title}</h3><p>{children}</p></div>;

/** /rankings/how: how a rating is worked out, for anyone. Opened by the "i" on a club's ranking. */
export default function HowRankings() {
  useTitle("How the rankings work");
  return (
    <>
      <PageHead title="How the rankings work">
        <p className="hero-meta">Your rating goes up when you win more of the games than expected, and down when you win fewer. So the score matters, not only who won, and so does how strong the other team is.</p>
      </PageHead>
      <div className="guide">
        <section>
          <h2>The four steps</h2>
          <ol className="steps">
            <Step n={1} title="Team rating">
              <p>The average of the two players. Everyone starts at {START_RATING}.</p>
              <div className="formula">Team rating = <Over top="Player 1 + Player 2" under="2" /></div>
            </Step>
            <Step n={2} title="Expected share of the games">
              <p>What the two team ratings say you should win.</p>
              <div className="formula">Expected = <Over top="1" under={<>1 + 10<sup>(Opponents − Your team) / 400</sup></>} /></div>
              <table aria-label="Expected share of the games">
                <thead><tr><th scope="col">Your team is higher by</th><th scope="col">Expected share</th></tr></thead>
                <tbody>{[0, 50, 100, 200].map((d) => <tr key={d}><th scope="row">{d}</th><td>{pct(expected(START_RATING + d, START_RATING))}</td></tr>)}</tbody>
              </table>
              <p className="muted small">The other team is expected to win the rest: 50 lower means {pct(expected(START_RATING - 50, START_RATING))}.</p>
            </Step>
            <Step n={3} title="Actual share of the games">
              <div className="formula">Actual = <Over top="Games you won" under="All games in the match" /></div>
            </Step>
            <Step n={4} title="Your new rating">
              <div className="formula">Change = K × (Actual&nbsp;−&nbsp;Expected)</div>
              <div className="formula">New rating = Old rating + Change</div>
              <p><b>K</b> is how fast your rating moves. It's <b>{K_NEW}</b> for your first {NEW_MATCHES} rated matches in a club, so new players find their level quickly, then <b>{K_SETTLED}</b>. The change is rounded to one decimal.</p>
            </Step>
          </ol>
        </section>
        <section>
          <h2>An example</h2>
          <p>Your team is {YOU[0]} and {YOU[1]}, so <b>{mean(YOU)}</b>. The other team is {THEY[0]} and {THEY[1]}, so <b>{mean(THEY)}</b>. You're {mean(YOU) - mean(THEY)} higher, so you're expected to win {pct(EXP, 1)} of the games.</p>
          <p>You win <b>5–2</b>. That's 5 of 7 games, or {pct(5 / 7, 1)}. With K at {K_SETTLED}:</p>
          <div className="formula"><span>Change = {K_SETTLED} × ({(5 / 7).toFixed(3)} − {EXP.toFixed(3)}) = <span className="delta up">{signed(ratingChange(K_SETTLED, 5 / 7, EXP))}</span></span></div>
          <p>The same match with other scores:</p>
          <Scores exp={EXP} scores={[[5, 2], [4, 3], [3, 4]]} label="The example with other scores" />
          <p className="muted small">The other team moves the opposite way, each player by their own K.</p>
        </section>
        <section>
          <h2>Between two equal teams</h2>
          <p>Both are expected to win half the games, so only the margin counts.</p>
          <Scores exp={0.5} scores={[[6, 0], [6, 2], [6, 3], [6, 5]]} label="Between two equal teams" />
        </section>
        <section>
          <h2>Good to know</h2>
          <div className="card">
            <Rule title="A win can cost you points">If your team is {AHEAD} higher, you're expected to win {pct(AHEAD_EXP)} of the games. Win only 4–3 and that's {pct(4 / 7)}, so you each lose {Math.abs(ratingChange(K_SETTLED, 4 / 7, AHEAD_EXP))} rating points (<K k={K_SETTLED} />).</Rule>
            <Rule title="Tiebreaks count as one game">A semi-final or final that ends level on games adds one game for the tiebreak winner: 5–5 becomes 6–5.</Rule>
            <Rule title="Some matches don't count">A match with no score, a 0–0, or a knockout that ends level with no tiebreak winner changes nothing.</Rule>
            <Rule title="Ratings move when the night is finalized">An organizer does that once the scores are in. Matches are rated in the order they were played.</Rule>
            <Rule title="Each club has its own ranking">You start at {START_RATING} in each club, and only that club's nights change your rating there.</Rule>
            <Rule title="Your place in the ranking">Highest rating first. Players with the same rating share a place. <b>New</b> means fewer than {NEW_BADGE_UNDER} rated matches, so that rating can still move a lot. Tap a player to see what each match did to their rating.</Rule>
          </div>
        </section>
      </div>
    </>
  );
}
