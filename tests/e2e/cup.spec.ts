import AxeBuilder from "@axe-core/playwright";
import { expect, fitsWidth, read, seedCup, signIn, test } from "./fixtures";

test("the 12-team cup: first to 6, the third of each group goes out, the quarter-finals fill themselves", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ reducedMotion: "reduce" }); // text measured while a tab fades in reads as pale
  await seedCup("c1", "2026-12-24");
  await signIn(page);
  await page.goto("/t/c1");
  const boxes = (round: number) => page.locator(`#slot-r${round} input`);
  await expect(boxes(0)).toHaveCount(8);

  // 5–2 isn't finished: nobody has 6.
  await boxes(0).nth(0).fill("5");
  await boxes(0).nth(1).fill("2");
  await boxes(0).nth(1).blur();
  await expect(page.getByText("One team needs 6 games (6–0 to 6–5).")).toBeVisible();
  // The 5 on its own is a half-entered score, saved; the 2 that would make 5–2 a result never is.
  await expect.poll(async () => (await read("tournaments/c1/matches/A-r0-0")).score1).toBe(5);
  expect((await read("tournaments/c1/matches/A-r0-0")).score2).toBeNull();

  // The first team of every match wins 6–2.
  for (const r of [0, 1, 2]) for (let i = 0; i < 8; i += 2) {
    await boxes(r).nth(i).fill("6");
    await boxes(r).nth(i + 1).fill("2");
    await boxes(r).nth(i + 1).blur();
  }
  await page.getByRole("tab", { name: "Standings" }).click();
  await expect(page.locator(".tablebox", { hasText: /Group [A-D]/ })).toHaveCount(4);
  await expect(page.getByText("Out", { exact: true })).toHaveCount(4);
  await fitsWidth(page);
  const a11y = async () => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.map((v) => `${v.id} ${v.nodes[0].target}`);
  expect(await a11y()).toEqual([]);

  await page.getByRole("tab", { name: "Matches" }).click();
  await expect(page.getByText(/1st Group|2nd Group/)).toHaveCount(0); // every quarter-final has its two teams
  await fitsWidth(page);
  expect(await a11y()).toEqual([]);
});
