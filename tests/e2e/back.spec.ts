import type { Page } from "@playwright/test";
import { expect, PLAYERS, put, seedNight, signIn, test } from "./fixtures";

/** The screen, and how many screens Back has behind it. */
const at = async (page: Page, path: string, depth: number) => {
  await expect.poll(() => page.evaluate(() => `${location.pathname} ${history.state?.idx}`)).toBe(`${path} ${depth}`);
};
const link = (page: Page, name: string) => page.getByRole("link", { name, exact: true });
const back = (page: Page) => page.getByRole("button", { name: "Back", exact: true });
const rated = () => put({
  "clubNames/sh": { name: "SH-Padel" },
  "players/p1": { name: PLAYERS[0].name, nameKey: "adamnabil", clubId: "x3", uid: null, createdBy: "s", ratedMatches: 6, ratings: { x3: { rating: 1040, ratedMatches: 6 } } },
});

test("Back walks up from where you are, and one Back from Home leaves the app", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await rated();
  await seedNight("n1", { date: "2026-12-24", teams: true });
  await signIn(page);
  await expect(back(page)).toHaveCount(0);
  await page.getByRole("heading", { name: "Test Night" }).click();
  await at(page, "/t/n1", 1);
  await page.getByRole("tab", { name: "Teams" }).click(); // tabs aren't screens
  await at(page, "/t/n1", 1);
  await link(page, "Player rankings").click();
  await at(page, "/rankings/c/x3", 2);
  await page.locator(".rank-row", { hasText: "Adam Nabil" }).click();
  await at(page, "/rankings/c/x3/p/p1", 3);
  await page.reload();
  await back(page).click();
  await at(page, "/rankings/c/x3", 2);
  await back(page).click();
  await at(page, "/t/n1", 1);
  await expect(page.getByRole("tab", { name: "Teams" })).toHaveAttribute("aria-selected", "true");
  await link(page, "Players").click();
  await link(page, "Admins").click(); // sideways: swapped
  await at(page, "/admins", 2);
  await page.locator("a.brand").click(); // the logo empties the path
  await at(page, "/", 0);
});

test("opened from a link, Back goes to the parent; a double tap never leaves the app", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await rated();
  await page.goto("/rankings/c/x3/p/p1");
  for (const parent of ["/rankings/c/x3", "/rankings", "/"]) {
    await back(page).click();
    await at(page, parent, 0);
  }
  await page.goto("/rankings");
  await link(page, "X3").click();
  await at(page, "/rankings/c/x3", 1);
  await page.evaluate(() => { const b = document.querySelector<HTMLElement>('button[aria-label="Back"]')!; b.click(); b.click(); });
  await at(page, "/rankings", 0);
  await page.waitForTimeout(400);
  await at(page, "/rankings", 0);
});
