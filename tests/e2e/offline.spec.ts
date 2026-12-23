import { drop, expect, goOffline, read, seedNight, signIn, test } from "./fixtures";

test("an organizer who opens the app with no signal still gets their club and the score boxes", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { name: "Thursday Night", date: "2026-12-24", teams: true });
  await signIn(page);
  await page.getByText("Thursday Night").click();
  await expect(page.getByRole("button", { name: "Edit details" })).toBeVisible();

  await goOffline(context);
  await page.goto("/");
  await expect(page.getByText("Thursday Night")).toBeVisible();
  await page.goto("/t/n1");
  await expect(page.locator("#A-r0-0-1")).toBeEnabled();
  await page.locator("#A-r0-0-1").fill("5");
  await expect(page.locator("#A-r0-0-1")).toHaveValue("5");
});

test("someone removed as an organizer loses the organizer screens when the app checks", async ({ page, omar }) => {
  await seedNight("n1", { name: "Thursday Night", date: "2026-12-24", teams: true });
  await signIn(page);
  await expect(page.getByText("Thursday Night")).toBeVisible();
  await drop(`clubs/x3/admins/${omar}`);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Play with us" })).toBeVisible();
  await expect(page.getByRole("link", { name: "New tournament" })).toHaveCount(0);
  expect(await read(`clubs/x3/admins/${omar}`)).toBeNull();
});

/** Two bars and nothing gets through: the phone says it's online, and requests wait forever. */
const stuck = (context: import("@playwright/test").BrowserContext) => context.route(/127\.0\.0\.1:(8080|9099)/, () => {});

test("an organizer on a signal that carries nothing isn't kept waiting for the sign-in check", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { name: "Thursday Night", date: "2026-12-24", teams: true });
  await signIn(page);
  await page.goto("/t/n1");
  await expect(page.locator("#A-r0-0-1")).toBeEnabled();
  await stuck(context);
  await page.goto("/t/n1");
  await expect(page.locator("#A-r0-0-1")).toBeEnabled({ timeout: 7000 });
});

test("a score that hasn't reached the database says so, until it has", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true });
  await signIn(page);
  await page.goto("/t/n1");
  const card = page.locator(".match").first();
  await page.locator("#A-r0-0-1").fill("5");
  await page.locator("#A-r0-0-2").fill("2");
  await expect.poll(async () => (await read("tournaments/n1/matches/A-r0-0"))?.score2).toBe(2);
  await page.waitForTimeout(3500);
  await expect(card).toContainText("Played"); // it arrived: just the green tick
  await context.setOffline(true);
  await page.locator("#A-r0-1-1").fill("4");
  await page.locator("#A-r0-1-2").fill("3");
  const second = page.locator(".match").nth(1);
  await expect(second).toContainText("Not sent yet");
  await expect(card).not.toContainText("Not sent yet");
  await context.setOffline(false);
  await expect(second).toContainText("Played", { timeout: 20_000 });
});
