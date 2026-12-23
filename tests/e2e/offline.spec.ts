import { expect, goOffline, read, seedNight, signIn, test } from "./fixtures";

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
  await fetch(`http://127.0.0.1:8080/v1/projects/demo-x3-padel/databases/(default)/documents/clubs/x3/admins/${omar}`, { method: "DELETE", headers: { Authorization: "Bearer owner" } });
  await page.goto("/");
  await expect(page.getByText("You're not an organizer yet")).toBeVisible();
  expect(await read(`clubs/x3/admins/${omar}`)).toBeNull();
});
