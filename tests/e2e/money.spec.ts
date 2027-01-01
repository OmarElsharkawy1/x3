import { expect, fitsWidth, OMAR, put, read, seedNight, signIn, test } from "./fixtures";

const split = async (path: string) => ((await read(path))?.split ?? []).map((r: any) => [r.name, r.pct, r.fromFeesMinusCourts ?? false]);

test("a weekday rule splits the profit, one person from fees minus courts, and one night can differ", async ({ page, omar }) => {
  // Saturday: Hagar 90%, Omar 10% of fees minus courts (Omar always gets the full 10%).
  await put({
    "clubs/x3/admins/hagar": { role: "admin", email: "hagar@example.com", displayName: "Hagar Mohammed" },
    "clubs/x3/moneyAccess/hagar": { displayName: "Hagar Mohammed", email: "hagar@example.com", grantedAt: "seed" },
    "clubs/x3/moneySettings/rules": { rules: { 6: [
      { to: "hagar", name: "Hagar Mohammed", pct: 90 }, { to: omar, name: OMAR.name, pct: 10, fromFeesMinusCourts: true }] } },
  });
  await seedNight("n1", { name: "Saturday Night", date: "2026-12-19", teams: true, paid: ["p1", "p2", "p3", "p4"] });
  await signIn(page);
  await page.goto("/t/n1#money");
  const money = page.locator(".money");
  // An amount is saved when you leave its box.
  const enter = async (label: string, amount: string) => { await page.getByLabel(label).fill(amount); await page.getByLabel(label).blur(); };
  await enter("Fee per player (EGP)", "1000");
  await enter("Courts", "2000");
  await expect(money).toContainText("Paid 4 of 16 · Collected 4,000 · Owed 12,000");
  await expect(money).toContainText("1,800"); // Hagar: 90% of the 2,000 profit
  await enter("Snacks", "1900");
  await expect(money).toContainText("Hagar Mohammed covers 100."); // Omar's 200 doesn't shrink with the snacks
  await expect(money.locator(".split-list")).toContainText(/Hagar Mohammed.*−100.*Omar Adel.*10% of fees − courts.*200/s);
  await expect.poll(() => split("clubs/x3/money/n1")).toEqual([["Hagar Mohammed", 90, false], [OMAR.name, 10, true]]);
  await fitsWidth(page);

  // This night only: Omar's share comes from the profit instead.
  await page.getByRole("button", { name: "Change for this night" }).click();
  const cut = page.getByRole("checkbox", { name: `${OMAR.name} from fees minus courts` });
  await expect(cut).toBeChecked();
  await cut.uncheck();
  await page.getByRole("button", { name: "Save split" }).click();
  await expect(money.locator(".split-list")).toContainText(/Hagar Mohammed.*90.*Omar Adel.*10/s);
  await expect.poll(() => split("clubs/x3/money/n1")).toEqual([["Hagar Mohammed", 90, false], [OMAR.name, 10, false]]);
  expect((await read("clubs/x3/moneySettings/rules"))?.rules[6][1].fromFeesMinusCourts).toBe(true); // the Saturday rule didn't change

  // Finances: the same numbers, and who still owes.
  await page.goto("/finances");
  await expect(page.locator(".hero")).toContainText("100");
  await expect(page.locator(".fin-night")).toContainText("Collected 4,000 · Expenses 3,900 · Profit 100");
  await expect(page.getByRole("button", { name: "Show all 12" })).toBeVisible();
});

test("money is not shown to a guest, or to an admin who isn't switched on", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-19", teams: true });
  await put({ "clubs/x3/money/n1": { tournamentName: "Test Night", date: "2026-12-19", fee: 300, paid: [], courts: 100, snacks: 0, other: 0, split: [{ to: "fund", name: "Tournament fund", pct: 100 }] } });
  await page.goto("/t/n1#money");
  await expect(page.getByRole("tab", { name: "Teams" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Money" })).toHaveCount(0);
  await expect(page.locator(".money")).toHaveCount(0);
});

test("two amounts entered one right after the other are both kept", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-19", teams: true, paid: ["p1"] });
  await signIn(page);
  await page.goto("/t/n1#money");
  const box = async (label: string) => (await page.getByLabel(label).elementHandle())!;
  // Both before the phone's database has answered the first: the second once put the night's starting fee (0) back.
  await page.evaluate((boxes) => {
    for (const [el, amount] of boxes as [HTMLInputElement, string][]) {
      el.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, amount);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.blur();
    }
  }, [[await box("Fee per player (EGP)"), "1000"], [await box("Courts"), "2000"]] as const);
  await expect.poll(async () => { const m = await read("clubs/x3/money/n1"); return [m?.fee, m?.courts, m?.split?.length]; }).toEqual([1000, 2000, 1]);
  await expect(page.locator(".money")).toContainText("Collected 1,000");
});
