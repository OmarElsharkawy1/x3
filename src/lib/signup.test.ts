import { describe, expect, it } from "vitest";
import { isOpen, joinStep, placesLeft, requests, sameSide, sideCounts } from "./signup";
import type { Account, Application, Entry, Match, Tournament } from "./types";

const night = (o: Partial<Tournament> = {}) => ({ date: "2026-12-24", teamsPerGroup: 5, registration: "open", ...o }) as Tournament;
const cairo = (s: string) => new Date(`${s}+02:00`); // Cairo in winter
const none: Match[] = [];

describe("isOpen", () => {
  it("open until it's played", () => {
    expect(isOpen(night(), none, cairo("2026-12-20T12:00"))).toBe(true);
    expect(isOpen(night(), none, cairo("2026-12-24T23:50"))).toBe(true);
    expect(isOpen(night(), none, cairo("2026-12-25T02:00"))).toBe(true); // the same night still
  });
  it("closed: not opened, the day after, finalized, or a score is in", () => {
    expect(isOpen(night({ registration: undefined }), none, cairo("2026-12-20T12:00"))).toBe(false);
    expect(isOpen(night(), none, cairo("2026-12-25T06:00"))).toBe(false);
    expect(isOpen(night({ finalizedAt: 1 }), none, cairo("2026-12-20T12:00"))).toBe(false);
    expect(isOpen(night(), [{ score1: null, score2: 0 } as Match], cairo("2026-12-20T12:00"))).toBe(false);
  });
});

const entry = (id: string, paid = false) => ({ id, paid }) as Entry;
it("placesLeft: never below zero", () => {
  expect(placesLeft(night(), Array.from({ length: 17 }, (_, i) => entry(`p${i}`)))).toBe(3);
  expect(placesLeft(night({ teamsPerGroup: 4 }), Array.from({ length: 17 }, (_, i) => entry(`p${i}`)))).toBe(0);
});

describe("joinStep", () => {
  const account = (o: Partial<Account> = {}) => ({ status: "approved", playerId: "me", ...o }) as Account;
  const app = (status: Application["status"]) => ({ id: "me", status }) as Application;
  const step = (o: Partial<Parameters<typeof joinStep>[0]>) =>
    joinStep({ user: true, account: account(), open: true, entry: null, seat: null, application: null, ...o });

  it("on the way to an account", () => {
    expect(step({ user: false, account: undefined })).toBe("sign-in");
    expect(step({ account: null })).toBe("sign-up");
    expect(step({ account: account({ status: "waiting" }) })).toBe("checking");
    expect(step({ account: account({ status: "refused" }) })).toBe("refused");
  });
  it("with one", () => {
    expect(step({})).toBe("join");
    expect(step({ application: app("applied") })).toBe("asked");
    expect(step({ application: app("declined") })).toBe("declined");
    expect(step({ application: app("left") })).toBe("left");
    expect(step({ entry: entry("me") })).toBe("on-list");
    expect(step({ entry: entry("me", true) })).toBe("on-list-paid");
    // Being on the list beats an old note.
    expect(step({ entry: entry("me"), application: app("left") })).toBe("on-list");
  });
  it("says nothing while it doesn't know, or once you're on a team", () => {
    expect(step({ account: undefined })).toBe("none"); // the phone hasn't heard about the account yet
    expect(step({ application: undefined })).toBe("none");
    expect(step({ entry: entry("me"), seat: "A1" })).toBe("none");
  });
  it("closed: only what concerns you already", () => {
    for (const o of [{ user: false, account: undefined }, { account: null }, { account: account({ status: "waiting" }) }, {}, { application: app("left") }]) expect(step({ open: false, ...o })).toBe("none");
    expect(step({ open: false, entry: entry("me") })).toBe("on-list");
    expect(step({ open: false, application: app("applied") })).toBe("asked");
    expect(step({ open: false, application: app("declined") })).toBe("declined");
  });
});

it("requests: oldest first, a new one still on its way last, and nobody who's on the list", () => {
  const at = (s: number) => ({ toMillis: () => s * 1000 });
  const a = (id: string, status: Application["status"], askedAt: unknown) => ({ id, status, askedAt }) as Application;
  const r = requests([a("late", "applied", at(30)), a("sending", "applied", null), a("first", "applied", at(10)), a("in", "applied", at(5)), a("no", "declined", at(1)), a("out", "left", at(2))], [entry("in")]);
  expect(r.asked.map((x) => x.id)).toEqual(["first", "late", "sending"]);
  expect(r.declined.map((x) => x.id)).toEqual(["no"]);
  expect(r.left.map((x) => x.id)).toEqual(["out"]);
});

it("sides: two rights or two lefts clash, anything else goes", () => {
  expect(sameSide("right", "right")).toBe(true);
  expect(sameSide("left", "left")).toBe(true);
  for (const [a, b] of [["right", "left"], ["both", "both"], ["right", "both"], ["right", undefined], [undefined, undefined]] as const) expect(sameSide(a, b)).toBe(false);
  expect(sideCounts(["right", "left", "right", "both", undefined])).toBe("2 right · 1 left · 1 both sides · 1 not set");
  expect(sideCounts(["right", "right"])).toBe("2 right");
  expect(sideCounts([undefined])).toBe("");
});
