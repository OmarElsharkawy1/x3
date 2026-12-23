import { expect, fitsWidth, seedNight, sealed, signIn, test } from "./fixtures";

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
  await fetch(`http://127.0.0.1:8080/v1/projects/demo-x3-padel/databases/(default)/documents/clubs/x3/admins/${omar}`, { method: "DELETE", headers: { Authorization: "Bearer owner" } });
  await page.locator("#A-r0-0-1").fill("6");
  await expect(page.getByText("That wasn't saved.")).toBeVisible();
  await expect(page.locator("#A-r0-0-1")).toHaveValue("5");
});
