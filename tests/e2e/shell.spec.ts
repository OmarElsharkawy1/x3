import { expect, seedNight, signIn, test } from "./fixtures";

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
