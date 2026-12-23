import { drop, expect, fitsWidth, put, read, seedNight, sealed, signIn, test } from "./fixtures";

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
  await expect(card.locator("li.next")).toContainText("Court 1");
  await expect(card.locator("li.next")).toContainText("9:20 PM");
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
