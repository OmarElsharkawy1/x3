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
  for (const [button, title, file] of [["Results image", "Results", "Night-Done-results.png"], ["Schedule image", "Schedule", "Night-Done-schedule.png"]]) {
    await page.getByRole("button", { name: button }).click();
    const view = page.getByRole("dialog", { name: title });
    await expect(view.getByRole("button", { name: "Share" })).toHaveCount(0); // this browser can't share files
    const [d] = await Promise.all([page.waitForEvent("download"), view.getByRole("button", { name: "Download" }).click()]);
    expect(d.suggestedFilename()).toBe(file);
    expect(statSync(await d.path()).size).toBeGreaterThan(50_000);
    await expect(view.getByRole("button", { name: "Downloaded" })).toBeVisible();
    await view.getByRole("button", { name: "Close" }).click();
    await expect(view).toHaveCount(0);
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

/** A phone whose share sheet takes files: what was sent is in `window.sent`. */
const shareSheet = () => {
  (window as any).sent = [];
  Object.defineProperty(navigator, "canShare", { value: () => true });
  Object.defineProperty(navigator, "share", { value: async (d: any) => { (window as any).sent.push(d.files[0].name); } });
};

test("the schedule image opens in the app to look at; sharing and downloading are up to you", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await page.addInitScript(shareSheet);
  await seedNight("n1", { name: "Friday Night", date: "2027-01-08", teams: true });
  await page.goto("/t/n1");
  const tile = page.getByRole("button", { name: "Schedule image" });
  const view = page.getByRole("dialog", { name: "Schedule" });
  const sent = () => page.evaluate(() => (window as any).sent);
  await tile.click();
  const picture = view.getByRole("img", { name: "Schedule of Friday Night" });
  await expect(picture).toBeVisible();
  await expect.poll(() => picture.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1080);
  expect(await sent()).toEqual([]); // looking doesn't share
  await fitsWidth(page);

  // The whole picture across the screen first, then big enough to read.
  const width = async () => (await picture.boundingBox())!.width;
  expect(await width()).toBeLessThanOrEqual(390);
  await view.getByRole("button", { name: "Zoom in" }).click();
  expect(await width()).toBeGreaterThan(750);
  await expect(view.getByRole("button", { name: "Download" })).toBeInViewport(); // the buttons stay put
  await picture.click();
  expect(await width()).toBeLessThanOrEqual(390);

  await view.getByRole("button", { name: "Share" }).click();
  await expect.poll(sent).toEqual(["Friday-Night-schedule.png"]);
  const [d] = await Promise.all([page.waitForEvent("download"), view.getByRole("button", { name: "Download" }).click()]);
  expect(d.suggestedFilename()).toBe("Friday-Night-schedule.png");

  await page.keyboard.press("Escape"); // what Android's Back does to it
  await expect(view).toHaveCount(0);
  await expect(page).toHaveURL(/\/t\/n1/); // still on the night
  await expect(tile).toBeFocused();
  await tile.click(); // and it opens again
  await expect(picture).toBeVisible();
});

test("on the installed iPhone app, where a download goes nowhere, it says how to save the picture", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await page.addInitScript(shareSheet);
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await seedNight("n1", { date: "2027-01-08", teams: true });
  await page.goto("/t/n1");
  await page.getByRole("button", { name: "Schedule image" }).click();
  const view = page.getByRole("dialog", { name: "Schedule" });
  await expect(view).toContainText("To save it to Photos, tap Share, then Save Image.");
  await expect(view.getByRole("button", { name: "Share" })).toBeVisible();
  await expect(view.getByRole("button", { name: "Download" })).toHaveCount(0);
  // The phone refuses the share sheet: it says so, and the picture stays.
  await page.evaluate(() => { (window as any).sent = null; });
  await view.getByRole("button", { name: "Share" }).click();
  await expect(view.locator("p", { hasText: "Couldn't open sharing. Try again." })).toBeVisible();
  await expect(view.getByRole("img")).toBeVisible();
});
