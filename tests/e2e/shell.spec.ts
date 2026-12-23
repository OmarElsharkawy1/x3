import { expect, goOffline, seedNight, signIn, test } from "./fixtures";

test("a screen that fails to load says so, and Home still works", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { name: "Thursday Night", date: "2026-12-24", teams: true });
  await signIn(page);
  await context.route(/pages\/Players\.tsx/, (r) => r.abort());
  await page.getByRole("link", { name: "Players", exact: true }).click();
  await expect(page.getByRole("heading", { name: "This screen stopped working" })).toBeVisible();
  await page.getByRole("link", { name: "X3 Padel home" }).click();
  await expect(page.getByText("Thursday Night")).toBeVisible();
});

test("the top bar shows before any code runs", async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, baseURL: "http://127.0.0.1:5199" });
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page.locator(".appbar .brand")).toHaveText("X3PADEL");
  await ctx.close();
});

test("the install tip waits for the second visit, and offline a player is told the scores may be old", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true });
  const tip = page.getByText("Add to Home Screen");
  await page.goto("/t/n1");
  await expect(page.locator(".match").first()).toBeVisible();
  await expect(tip).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".match").first()).toBeVisible();
  await expect(tip).toHaveCount(0); // the same visit
  const later = await context.newPage();
  await later.goto("/t/n1");
  await expect(later.getByText("Add to Home Screen")).toBeVisible();
  await later.getByRole("button", { name: "Hide this tip" }).click();
  await expect(later.getByText("Add to Home Screen")).toHaveCount(0);
  await goOffline(context);
  await later.goto("/t/n1");
  await expect(later.getByText("You're offline. What you see here may be out of date.")).toBeVisible();
  await expect(later.getByText("Scores you enter")).toHaveCount(0);
});
