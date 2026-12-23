import { describe, expect, it } from "vitest";
import { nightChanges, playerStats, ratingLine } from "./playerStats";
import type { StoredEvent } from "./rating";

const ev = (i: number, o: Partial<StoredEvent> = {}): StoredEvent => ({
  playerId: "me", tid: i < 3 ? "n1" : "n2", clubId: "x3", matchId: `A-r${i}-0`, date: i < 3 ? "2026-12-12" : "2026-12-19", key: `k${i}`,
  before: 1000 + i * 10, after: 1010 + i * 10, delta: 10, nBefore: i, gamesFor: 5, gamesAgainst: 2, share: .7, expected: .5, k: 48,
  teammateId: "ali", opponentIds: ["x", "y"], ...o,
});

describe("a player's numbers", () => {
  // As they're stored: newest first.
  const events = [
    ev(4, { gamesFor: 3, gamesAgainst: 3, tiebreak: "lost", delta: -4, teammateId: "sara" }),
    ev(3, { gamesFor: 2, gamesAgainst: 5, delta: -8, teammateId: "sara" }),
    ev(2, { gamesFor: 4, gamesAgainst: 4, delta: 0, teammateId: "solo" }),
    ev(1), ev(0, { delta: 6 }),
  ];
  it("counts wins, draws and losses; a tiebreak decides a level knockout", () => {
    expect(playerStats(events)).toMatchObject({ won: 2, drawn: 1, lost: 2, gamesWon: 19, games: 35 });
  });
  it("finds the partner they gain the most with, among those they've played with twice", () => {
    expect(playerStats(events).best).toEqual({ id: "ali", matches: 2, delta: 16 });
    expect(playerStats(events.slice(0, 3)).best).toBeNull(); // only losing pairs, and one single match
    expect(playerStats([])).toEqual({ won: 0, drawn: 0, lost: 0, games: 0, gamesWon: 0, best: null });
  });
  it("draws the rating from where it started, oldest first", () => {
    const line = ratingLine(events);
    expect(line).toHaveLength(6);
    expect(line[0]).toEqual({ rating: 1000, event: null });
    expect(line.slice(1).map((p) => p.event!.key)).toEqual(["k0", "k1", "k2", "k3", "k4"]);
    expect(line[5].rating).toBe(1050);
    expect(ratingLine([])).toEqual([]);
  });
});

describe("what the last night changed", () => {
  it("adds up each player's points on that night only", () => {
    const all = [ev(0), ev(3), ev(4, { delta: -2.5 }), ev(3, { playerId: "ali", delta: 7.7 })];
    expect(nightChanges(all, "n2")).toEqual({ me: 7.5, ali: 7.7 });
  });
});
