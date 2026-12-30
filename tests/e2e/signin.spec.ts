import type { Page } from "@playwright/test";
import { expect, fitsWidth, OMAR, seedNight, signIn, signInAs, test } from "./fixtures";

/** The phone's share sheet, writing down what it was given. */
const shareSheet = (page: Page) => page.addInitScript(() => {
  (window as any).shared = [];
  Object.defineProperty(navigator, "share", { configurable: true, value: async (d: ShareData) => { (window as any).shared.push(d); } });
});
const shared = (page: Page) => page.evaluate(() => (window as any).shared as ShareData[]);
/** A computer: no share sheet, so links are copied. */
const copies = (page: Page) => page.addInitScript(() => {
  Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t: string) => { (window as any).copied = t; } } });
});
const signInScreen = (page: Page) => page.getByRole("region", { name: "Sign in" });

test("signing in from a night brings you back to it", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { name: "Friday Padel", date: "2026-12-26", teams: true });
  await page.goto("/t/n1");
  await page.getByRole("heading", { name: "Friday Padel" }).waitFor();
  const bar = page.getByRole("banner").getByRole("link", { name: "Sign in" });
  // "Organizer? Sign in to edit." at the bottom goes the same way.
  expect(await page.getByRole("main").getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(await bar.getAttribute("href"));
  await bar.click();
  await expect(signInScreen(page).getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toHaveCount(0); // you're on it
  await signInAs(page, OMAR);
  await expect(page.getByRole("heading", { name: "Friday Padel" })).toBeVisible();
  await expect(page).toHaveURL(/\/t\/n1$/);
  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();
  // The sign-in screen isn't left on the way back.
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Tournaments", exact: true })).toBeVisible();
});

test("the installed iPhone app reloads to sign in, and still comes back to the night", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { name: "Friday Padel", date: "2026-12-26", teams: true });
  await page.goto("/signin?from=%2Ft%2Fn1"); // where Google sends the phone back to
  await signInScreen(page).waitFor();
  await signInAs(page, OMAR);
  await expect(page.getByRole("heading", { name: "Friday Padel" })).toBeVisible();
  await expect(page).toHaveURL(/\/t\/n1$/);
});

test("someone new who signs in from a ranking gets the sign-up form", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await page.goto("/rankings/c/x3");
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await signInScreen(page).waitFor();
  await signInAs(page, { email: "new@example.com", name: "Nour Fathy" });
  await expect(page.getByRole("heading", { name: "Welcome, Nour" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test("the sign-in screen is Home when you're signed out, and an address with nowhere to go back to", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await page.goto("/signin?from=https://evil.example");
  await signInScreen(page).waitFor();
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$|localhost:\d+\/$/);
  await expect(page.getByRole("button", { name: "Back" })).toHaveCount(0);
  await fitsWidth(page);
});

test("Share the app: from the sign-in screen, and above Sign out in the account menu", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await shareSheet(page);
  await page.goto("/");
  const origin = new URL(page.url()).origin;
  await signInScreen(page).getByRole("button", { name: "Share the app" }).click();
  await expect.poll(() => shared(page)).toEqual([{ title: "X3 Padel", text: "X3 Padel: live scores, courts and rankings", url: origin }]);

  await signIn(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  const menu = page.getByRole("dialog", { name: "Account" });
  const names = await menu.getByRole("button").allInnerTexts();
  expect(names.slice(-2)).toEqual(["Share the app", "Sign out"]);
  await menu.getByRole("button", { name: "Share the app" }).click();
  await expect.poll(async () => (await shared(page)).at(-1)?.url).toBe(origin);
});

test("Share the app on a computer copies the link and says so", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await copies(page);
  await page.goto("/");
  await signInScreen(page).getByRole("button", { name: "Share the app" }).click();
  await expect(signInScreen(page).getByRole("button", { name: "Link copied" })).toBeVisible();
  await expect(signInScreen(page).getByRole("status")).toHaveText("Link copied"); // read out too
  expect(await page.evaluate(() => (window as any).copied)).toBe(new URL(page.url()).origin);
  await signIn(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  const menu = page.getByRole("dialog", { name: "Account" });
  await menu.getByRole("button", { name: "Share the app" }).click();
  await expect(menu.getByRole("button", { name: "Link copied" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Share the app" })).toBeVisible(); // and back
});
