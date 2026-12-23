import { drop, expect, fitsWidth, PLAYERS, put, read, seedNight, sealed, signIn, test } from "./fixtures";

const ROUND1 = { "A-r0-0": [5, 2], "A-r0-1": [4, 3], "B-r0-0": [6, 1], "B-r0-1": [2, 5] } as Record<string, [number, number]>;
/** Freeze the page's clock at a Cairo time (UTC+2 in winter); timers keep running. */
const at = (page: import("@playwright/test").Page, cairo: string) => page.clock.setFixedTime(new Date(`${cairo}:00+02:00`));

test("a player picks their name once and sees their next match on every night", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true, scores: ROUND1 });
  await seedNight("n2", { date: "2026-12-31", teams: true });
  await at(page, "2026-12-24T21:25");
  await page.goto("/t/n1");
  await page.getByLabel("Pick your name").selectOption({ label: "Adam Nabil" });
  const card = page.getByRole("region", { name: "Your matches" });
  await expect(card).toContainText("A1 with Basel Nabil · 1 won");
  await expect(card.locator(".me-next")).toContainText("Court 1");
  await expect(card.locator(".me-next")).toContainText("On now");
  await expect(page.locator(".match.mine")).not.toHaveCount(0);
  await card.getByRole("button", { name: "Show all 3 matches" }).click();
  await expect(card.locator("li")).toHaveCount(3);
  await fitsWidth(page);

  await page.goto("/t/n2");
  await expect(card).toContainText("Adam Nabil");
  await card.getByRole("button", { name: "Not you?" }).click();
  await expect(page.getByLabel("Pick your name")).toBeVisible();
});

test("on the night the round being played is marked, and the finished ones are folded", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true, scores: ROUND1 });
  await at(page, "2026-12-24T21:25");
  await page.goto("/t/n1");
  await expect(page.locator(".slot.live")).toContainText("Round 2");
  await expect(page.locator(".now-pill")).toHaveCount(1);
  await expect(page.locator("section.slot").first().locator(".match")).toHaveCount(0); // round 1, folded
  await page.getByRole("button", { name: /Round 1/ }).click();
  await expect(page.locator("section.slot").first().locator(".match")).toHaveCount(4);
});

test("days later nothing is on now and nothing is folded", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true, scores: ROUND1 });
  await at(page, "2026-12-28T12:00");
  await page.goto("/t/n1");
  await expect(page.locator("section.slot").first().locator(".match")).toHaveCount(4);
  await expect(page.locator(".now-pill")).toHaveCount(0);
});

test("a round doesn't fold while its last score is typed, and everyone sees the champions at the top", async ({ page, browser, omar }) => {
  expect(omar).toBeTruthy();
  const all: Record<string, [number, number]> = {};
  for (const g of ["A", "B"]) for (const r of [0, 1, 2]) for (const k of [0, 1]) all[`${g}-r${r}-${k}`] = [5, 2];
  await seedNight("n1", { date: "2026-12-24", teams: true, scores: { ...all, SF1: [5, 3], SF2: [6, 2] } });
  await at(page, "2026-12-24T22:25");
  await signIn(page);
  await page.goto("/t/n1");
  await page.locator("#F-1").fill("4");
  await page.locator("#F-2").fill("6");
  await expect(page.locator(".champ")).toContainText("Beat Adam N. & Basel N. 6–4 in the final");
  await expect(page.locator("#F-2")).toBeVisible();

  const guest = await browser.newContext({ baseURL: "http://127.0.0.1:5199", viewport: { width: 320, height: 640 } });
  await sealed(guest);
  const g = await guest.newPage();
  await g.goto("/t/n1");
  await expect(g.locator(".champ")).toContainText("Champions");
  const [champ, first] = await Promise.all([g.locator(".champ").boundingBox(), g.locator("section.slot").first().boundingBox()]);
  expect(champ!.y).toBeLessThan(first!.y);
  await fitsWidth(g);
  await guest.close();
});

test("a score the database refuses is reported, and the old one comes back", async ({ page, omar }) => {
  await seedNight("n1", { date: "2026-12-24", teams: true, scores: ROUND1 });
  await at(page, "2026-12-24T21:25");
  await signIn(page);
  await page.goto("/t/n1");
  await page.getByRole("button", { name: /Round 1/ }).click();
  await expect(page.locator("#A-r0-0-1")).toHaveValue("5");
  await drop(`clubs/x3/admins/${omar}`);
  await page.locator("#A-r0-0-1").fill("6");
  await expect(page.getByText("That wasn't saved.")).toBeVisible();
  await expect(page.locator("#A-r0-0-1")).toHaveValue("5");
});

/** Scores typed on another phone, straight into the database. */
async function scored(tid: string, scores: Record<string, [number, number]>) {
  for (const [id, [score1, score2]] of Object.entries(scores)) {
    await put({ [`tournaments/${tid}/matches/${id}`]: { ...(await read(`tournaments/${tid}/matches/${id}`)), score1, score2 } });
  }
}
const round = (r: number) => Object.fromEntries(["A", "B"].flatMap((g) => [0, 1].map((k) => [`${g}-r${r}-${k}`, [5, 2]]))) as Record<string, [number, number]>;

test("a phone that opened the link in round 1 finds the round on now when it opens it again", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true });
  await at(page, "2026-12-24T21:05");
  await page.goto("/t/n1");
  await expect(page.locator(".slot.live")).toContainText("Round 1");
  await page.goto("about:blank");
  await scored("n1", { ...round(0), ...round(1) });
  await at(page, "2026-12-24T21:45");
  await page.goto("/t/n1");
  // The finished rounds are one row, and the round on now is the first with matches.
  await expect(page.getByRole("button", { name: "2 rounds finished" })).toBeVisible();
  await expect(page.locator("section.slot").first()).toContainText("Round 3");
  await page.getByRole("button", { name: "2 rounds finished" }).click();
  await expect(page.locator("section.slot")).toHaveCount(5);
  await page.getByRole("button", { name: /Round 1/ }).click();
  await expect(page.locator("section.slot").first().locator(".match")).toHaveCount(4);
});

test("a phone woken later in the night shows the round on now", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true });
  await at(page, "2026-12-24T21:05");
  await page.goto("/t/n1");
  await expect(page.locator(".slot.live")).toContainText("Round 1");
  await page.mouse.click(5, 5); // they've used the page: nothing may fold under their thumb now
  const seen = (state: string) => page.evaluate((v) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
  await scored("n1", round(0));
  await expect(page.locator(".slot.live")).toContainText("Round 2");
  await expect(page.locator("section.slot").first().locator(".match")).toHaveCount(4); // still open
  await seen("hidden");
  await at(page, "2026-12-24T21:45");
  await scored("n1", round(1));
  await seen("visible");
  await expect(page.getByRole("button", { name: "2 rounds finished" })).toBeVisible();
});

test("a player knocked out is told so", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true, scores: { ...round(0), ...round(1), ...round(2) } });
  await at(page, "2026-12-24T22:05");
  await page.goto("/t/n1");
  await page.getByLabel("Pick your name").selectOption({ label: "Hoda Nabil" }); // A4
  await expect(page.getByRole("region", { name: "Your matches" })).toContainText("No more matches for you tonight.");
});

test("a score coming in is pointed out to whoever is watching, and the title is celebrated once", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  const all: Record<string, [number, number]> = {};
  for (const g of ["A", "B"]) for (const r of [0, 1, 2]) for (const k of [0, 1]) all[`${g}-r${r}-${k}`] = [5, 2];
  await seedNight("n1", { date: "2026-12-24", teams: true, scores: { ...all, SF1: [5, 3], SF2: [6, 2] } });
  await at(page, "2026-12-24T22:25");
  await page.goto("/t/n1");
  await expect(page.locator(".match").last()).toContainText("Court 2");
  await expect(page.locator(".score.new")).toHaveCount(0); // opening the page isn't news
  const final = "tournaments/n1/matches/F";
  await put({ [final]: { ...(await read(final)), score1: 4, score2: 6 } });
  await expect(page.locator(".score.new")).toHaveCount(2);
  await expect(page.locator(".champ.fresh")).toContainText("Champions");
  await expect(page.locator(".score.new")).toHaveCount(0);

  await page.reload();
  await expect(page.locator(".champ")).toContainText("Champions");
  await expect(page.locator(".champ.fresh")).toHaveCount(0);
});

test("your next match says if it's on now, or what it comes after when the night runs late", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  const { "B-r0-0": _, ...most } = ROUND1; // three of round 1's four matches are in: it's still on
  await seedNight("n1", { date: "2026-12-24", teams: true, scores: most });
  await page.addInitScript(() => localStorage.setItem("x3.me", "p1"));
  await at(page, "2026-12-24T21:15");
  await page.goto("/t/n1");
  const next = page.getByRole("region", { name: "Your matches" }).locator(".me-next");
  await expect(next).toContainText("Next, after Round 1");
  await expect(next).toContainText("9:20 PM");
  await at(page, "2026-12-24T21:31");
  await page.reload();
  await expect(next).toContainText("Next, after Round 1");
  await expect(next).not.toContainText("9:20 PM"); // it can't be: round 1 isn't over
  await scored("n1", { "B-r0-0": [6, 1] });
  await expect(next).toContainText("On now");
});

test("typing in a box with a score replaces it, and an unlikely number is asked about before anyone sees it", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true, scores: ROUND1 });
  await at(page, "2026-12-28T12:00");
  await signIn(page);
  await page.goto("/t/n1");
  const box = page.locator("#A-r0-0-1");
  const saved = async () => (await read("tournaments/n1/matches/A-r0-0")).score1;
  await expect(box).toHaveValue("5");
  await box.tap();
  await box.evaluate((e: HTMLInputElement) => { e.type = "text"; e.setSelectionRange(1, 1); e.type = "number"; }); // phones that drop the selection put the cursor after the 5
  await page.keyboard.type("3");
  await expect(box).toHaveValue("3");
  await expect.poll(saved).toBe(3);
  await page.keyboard.type("4"); // oops, on the same visit to the box
  await expect(page.getByText("34 games? That isn't saved yet.")).toBeVisible();
  await page.waitForTimeout(400);
  expect(await saved()).toBe(3);
  await page.locator("#A-r0-0-2").tap();
  await box.tap();
  await page.keyboard.type("4");
  await expect(page.getByText("isn't saved yet")).toHaveCount(0);
  await expect.poll(saved).toBe(4);
  await box.fill("18");
  await page.getByRole("button", { name: "Keep 18" }).click();
  await expect.poll(saved).toBe(18);
  await expect(page.getByText("isn't saved yet")).toHaveCount(0);
  // The same digit again, then another: a real two-digit score.
  await box.fill("1");
  await page.locator("#A-r0-0-2").tap();
  await box.tap();
  await page.keyboard.type("10");
  await expect.poll(saved).toBe(10);
});

test("a number still in question stays in question while the other box is filled in", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true });
  await signIn(page);
  await page.goto("/t/n1");
  await page.locator("#A-r0-0-1").fill("34");
  await page.locator("#A-r0-0-2").fill("5");
  await expect.poll(async () => (await read("tournaments/n1/matches/A-r0-0")).score2).toBe(5);
  await expect(page.getByText("34 games? That isn't saved yet.")).toBeVisible();
  expect((await read("tournaments/n1/matches/A-r0-0")).score1).toBeNull();
  await page.getByRole("button", { name: "Keep 34" }).click();
  await expect.poll(async () => (await read("tournaments/n1/matches/A-r0-0")).score1).toBe(34);
  await expect(page.getByText("That isn't saved yet.")).toHaveCount(0);
});

test("a tab opens at its start, wherever the last one was scrolled to", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true, scores: ROUND1 });
  await page.goto("/t/n1");
  await expect(page.locator(".match")).toHaveCount(15);
  await page.evaluate(() => window.scrollTo(0, 1500));
  await page.getByRole("tab", { name: "Standings" }).click();
  const gap = async (what: string) => {
    const [bar, box] = await Promise.all([page.getByRole("tablist").boundingBox(), page.locator(what).first().boundingBox()]);
    return Math.round(box!.y - bar!.y - bar!.height);
  };
  await expect.poll(() => gap("[aria-label='Group A table']")).toBeGreaterThanOrEqual(0);
  expect(await gap("[aria-label='Group A table']")).toBeLessThan(40);
  await page.evaluate(() => window.scrollTo(0, 0)); // from the top nothing moves
  await page.getByRole("tab", { name: "Matches" }).click();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("a night with no teams yet says so, and who's on the list", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", onList: 5 });
  await page.addInitScript(() => localStorage.setItem("x3.me", "p2"));
  await page.goto("/t/n1");
  await expect(page.getByRole("heading", { name: "Teams aren't made yet" })).toBeVisible();
  await expect(page.getByText("5 of 16 players are on the list so far.")).toBeVisible();
  await expect(page.getByText("You're on the list")).toBeVisible();
  await expect(page.locator(".match")).toHaveCount(0);
  await page.getByRole("tab", { name: "Standings" }).click();
  await expect(page.getByRole("heading", { name: "Teams aren't made yet" })).toBeVisible();
  await expect(page.locator(".standing")).toHaveCount(0);
  await page.getByRole("button", { name: "See the players" }).click();
  await expect(page.locator(".np-list li")).toHaveCount(5);
  await fitsWidth(page);
});

test("nobody is through before a match is played, and the teams that miss out say so once a group is done", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true });
  await seedNight("n2", { date: "2026-12-24", teams: true, scores: { ...round(0), ...round(1), ...round(2) } });
  await page.goto("/t/n1#standings");
  await expect(page.locator(".standing tbody tr")).toHaveCount(8);
  await expect(page.locator(".standing tr.q")).toHaveCount(0);
  await page.goto("/t/n2");
  await page.getByRole("tab", { name: "Standings" }).click();
  await expect(page.locator(".standing tr.q")).toHaveCount(4);
  await expect(page.locator(".standing").getByText("Out", { exact: true })).toHaveCount(4);
});

test("after the night the group rounds fold, and a player's card leads to their rating", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true, scores: { ...round(0), ...round(1), ...round(2), SF1: [5, 3], SF2: [6, 2], F: [4, 6] } });
  const me = PLAYERS[0];
  const ev = (mid: string, delta: number, tid = "n1") => ({ tid, clubId: "x3", matchId: mid, date: "2026-12-24", key: `2026-12-24|21:00|${tid}|${mid}`, before: 1000, after: 1000 + delta, delta, nBefore: 0,
    gamesFor: 5, gamesAgainst: 2, share: .7, expected: .5, k: 48, teammateId: "p2", opponentIds: ["p7", "p8"] });
  await put({
    "tournaments/n1": { ...(await read("tournaments/n1")), finalizedAt: 1 },
    "players/p1": { name: me.name, nameKey: "adamnabil", clubId: "x3", uid: null, createdBy: "s", ratedMatches: 3, ratings: { x3: { rating: 1020.4, ratedMatches: 3 } } },
    "players/p1/ratingEvents/n1_A-r0-0": ev("A-r0-0", 12.2), "players/p1/ratingEvents/n1_A-r1-0": ev("A-r1-0", 2.2), "players/p1/ratingEvents/other_A-r0-0": ev("A-r0-0", 6, "other"),
  });
  await page.addInitScript(() => localStorage.setItem("x3.me", "p1"));
  await at(page, "2026-12-25T12:00");
  await page.goto("/t/n1");
  await expect(page.getByRole("button", { name: "3 rounds finished" })).toBeVisible();
  await expect(page.locator("section.slot").first()).toContainText("Semi-finals");
  const rating = page.getByRole("link", { name: /Your rating/ });
  await expect(rating).toContainText("1020");
  await expect(rating).toContainText("▲ 14 from this night"); // this night's two matches only
  await rating.click();
  await expect(page).toHaveURL(/\/rankings\/c\/x3\/p\/p1$/);
});

test("a level semi-final isn't ticked off until its winner is picked; under the final the champions can be shared", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true, scores: { ...round(0), ...round(1), ...round(2), SF1: [5, 5], SF2: [6, 2] } });
  await at(page, "2026-12-24T22:15");
  await signIn(page);
  await page.goto("/t/n1");
  const sf1 = page.locator(".match", { has: page.locator("#SF1-1") });
  await expect(sf1).toContainText("Pick the winner");
  await expect(sf1.getByText("Played")).toHaveCount(0);
  await sf1.getByRole("button", { name: "Adam N. & Basel N." }).click();
  await expect(sf1.getByText("Played")).toHaveCount(1);
  await page.locator("#F-1").fill("6");
  await page.locator("#F-2").fill("4");
  const note = page.locator(".champ-note");
  await expect(note).toContainText("Champions: Adam N. & Basel N.");
  await expect(note.getByRole("button", { name: "Share results image" })).toBeVisible();
});
