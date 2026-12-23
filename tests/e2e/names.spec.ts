import type { BrowserContext, Page } from "@playwright/test";
import { drop, expect, goOffline, put, seedNight, test } from "./fixtures";

/** Remembers whether the page ever said "Unknown player", however briefly, and everything the first match card showed. */
const watch = (page: Page) => page.addInitScript(() => {
  const w = window as any;
  w.unknown = 0;
  w.cards = [];
  new MutationObserver(() => {
    if (document.body?.textContent?.includes("Unknown player")) w.unknown++;
    const card = document.querySelector(".match")?.textContent;
    if (card && w.cards.at(-1) !== card) w.cards.push(card);
  }).observe(document, { childList: true, subtree: true, characterData: true });
});
const unknown = (page: Page) => page.evaluate(() => (window as any).unknown as number);
const cards = (page: Page) => page.evaluate(() => (window as any).cards as string[]);
/** A signal where every answer takes a moment. */
const slow = (ctx: BrowserContext) => ctx.route(/127\.0\.0\.1:8080/, async (r) => { await new Promise((ok) => setTimeout(ok, 250)); await r.continue().catch(() => {}); });
/** p17 & p18 (Hoda and Islam Samir), who aren't on any other seeded team. */
const NEW_PAIR = { group: "A", slot: 1, name: "", playerIds: ["p17", "p18"] };

test("a phone that has only met some of tonight's players waits for the other names", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("last", { date: "2026-12-17", teams: true });
  await seedNight("tonight", { date: "2026-12-24", teams: true });
  await put({ "tournaments/tonight/teams/A1": NEW_PAIR });
  await watch(page);
  await slow(context);
  await page.goto("/t/last");
  await expect(page.locator(".match").first()).toContainText("Adam Nabil");
  await page.goto("/t/tonight");
  await expect(page.locator(".match").first()).toContainText("Hoda Samir");
  await expect(page.locator(".match").first()).toContainText("Islam Samir");
  expect(await unknown(page)).toBe(0);
});

test("a team changed while you watch goes straight from the old names to the new ones", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("tonight", { date: "2026-12-24", teams: true });
  await watch(page);
  await slow(context);
  await page.goto("/t/tonight");
  await expect(page.locator(".match").first()).toContainText("Adam Nabil");
  await put({ "tournaments/tonight/teams/A1": NEW_PAIR });
  await expect(page.locator(".match").first()).toContainText("Hoda Samir");
  expect(await cards(page)).toHaveLength(2);
  expect(await unknown(page)).toBe(0);
});

test("the first teams of a night appear with their names", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("tonight", { date: "2026-12-24", onList: 16 });
  await watch(page);
  await slow(context);
  await page.goto("/t/tonight");
  await expect(page.getByText("Teams aren't made yet").first()).toBeVisible();
  await seedNight("tonight", { date: "2026-12-24", teams: true });
  await expect(page.locator(".match").first()).toContainText("Adam Nabil");
  expect(await cards(page)).toHaveLength(1); // never "Group A · Team 1" on the way
  expect(await unknown(page)).toBe(0);
});

test("someone deleted from the player list still shows as Unknown player, with a signal and without", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("tonight", { date: "2026-12-24", teams: true });
  await drop("players/p1");
  await page.goto("/t/tonight");
  await expect(page.locator(".match").first()).toContainText("Unknown player");
  await expect(page.locator(".match").first()).toContainText("Basel Nabil");
  await goOffline(context);
  await page.goto("/t/tonight");
  await expect(page.locator(".match").first()).toContainText("Unknown player");
  await expect(page.locator(".match").first()).toContainText("Basel Nabil");
});

test("a night opened before opens at once with no signal and on one that carries nothing", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("tonight", { date: "2026-12-24", teams: true });
  await page.goto("/t/tonight");
  await expect(page.locator(".match").first()).toContainText("Adam Nabil");
  await watch(page);
  await context.route(/127\.0\.0\.1:(8080|9099)/, () => {}); // two bars, and nothing gets through
  await page.goto("/t/tonight");
  await expect(page.locator(".match").first()).toContainText("Adam Nabil", { timeout: 3000 });
  expect(await unknown(page)).toBe(0);
});
