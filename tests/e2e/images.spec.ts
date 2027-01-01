import { statSync } from "node:fs";
import { expect, fitsWidth, patch, sealed, seedNight, signIn, test } from "./fixtures";

test("the results image is offered once the final is decided, tiebreak included", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: undefined }));
  const all: Record<string, [number, number]> = {};
  for (const g of ["A", "B"]) for (const r of [0, 1, 2]) for (const k of [0, 1]) all[`${g}-r${r}-${k}`] = [5, 2];
  await seedNight("on", { name: "Night On", date: "2026-12-24", teams: true, scores: { ...all, SF1: [5, 3], SF2: [6, 2], F: [4, 4] } });
  await seedNight("done", { name: "Night Done", date: "2026-12-17", teams: true, scores: { ...all, SF1: [5, 3], SF2: [6, 2], F: [4, 6] } });
  await page.goto("/t/on");
  await expect(page.getByRole("button", { name: "Schedule image" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Results image" })).toHaveCount(0); // level, no tiebreak picked yet
  await page.goto("/t/done");
  for (const [button, file] of [["Results image", "Night-Done-results.png"], ["Schedule image", "Night-Done-schedule.png"]]) {
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).click()]);
    expect(d.suggestedFilename()).toBe(file);
    expect(statSync(await d.path()).size).toBeGreaterThan(50_000);
  }
});

test("the schedule image isn't offered until every team has two players", async ({ page, browser, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { name: "New Night", date: "2027-01-08", onList: 16 }); // the list is full, the teams aren't made
  const seat = (id: string, playerIds: string[]) => patch(`tournaments/n1/teams/${id}`, { playerIds });
  const image = (p: typeof page) => p.getByRole("button", { name: "Schedule image" });
  const share = (p: typeof page) => p.getByRole("button", { name: "Share link" });
  const other = await browser.newContext({ viewport: { width: 390, height: 780 }, baseURL: "http://127.0.0.1:5199" });
  await sealed(other);
  const guest = await other.newPage();
  await guest.goto("/t/n1");
  await signIn(page);
  await page.goto("/t/n1");
  for (const p of [guest, page]) {
    await expect(share(p)).toBeVisible();
    await expect(image(p)).toHaveCount(0);
    await fitsWidth(p);
  }
  let k = 1;
  for (const g of ["A", "B"]) for (let s = 1; s <= 4; s++) await seat(`${g}${s}`, g === "B" && s === 4 ? ["p15"] : [`p${k++}`, `p${k++}`]);
  for (const p of [guest, page]) {
    await expect(p.locator(".match", { hasText: "Farah Samir" }).first()).toBeVisible(); // p15: the teams have arrived
    await expect(image(p)).toHaveCount(0); // and B4 still needs one
  }
  await seat("B4", ["p15", "p16"]);
  for (const p of [guest, page]) await expect(image(p)).toBeVisible(); // by itself, for everyone watching
  await seat("B4", ["p15"]);
  for (const p of [guest, page]) await expect(image(p)).toHaveCount(0); // someone dropped out
  await other.close();
});
