import { statSync } from "node:fs";
import { expect, seedNight, test } from "./fixtures";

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
