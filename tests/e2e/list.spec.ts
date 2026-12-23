import { expect, fitsWidth, list, put, seedNight, signIn, test } from "./fixtures";

test("the list is filled from a WhatsApp message, asking only about the unclear names", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await put({ "players/p31": { name: "Ziad Kamel", nameKey: "ziadkamel", nickname: "Zizo", clubId: "x3", ratedMatches: 0, uid: null, createdBy: "seed" } });
  await seedNight("n1", { date: "2026-12-24", onList: 1 });
  await signIn(page);
  await page.goto("/t/n1#teams");
  const box = page.getByRole("region", { name: "The night's players" });
  await box.getByRole("button", { name: "Paste a list" }).click();
  await box.getByLabel("Paste the list from WhatsApp").fill(
    "Padel Night List 🎾\n1. Adam Nabil ✅\n2. basel nabil\n3. Zizo\n4. Karim\n5. Nour Hassan\n6. Hoda Samirr & Dina Tawfik\n7. علي");
  await box.getByRole("button", { name: "Check the names" }).click();
  await expect(box.getByText("4 on the player list:")).toBeVisible(); // Adam, Basel, Zizo, Dina Tawfik
  await expect(box.getByText("1 already on tonight's list.")).toBeVisible();
  await expect(box.getByText("4 to check:")).toBeVisible();
  await expect(box.getByText("Use English letters only.")).toBeVisible();
  await expect(box.getByRole("button", { name: "Add 3 players" })).toBeVisible();
  await fitsWidth(page);

  await box.getByLabel("Who is Karim?").selectOption({ label: "Karim Samir" });
  await box.getByLabel("Who is Nour Hassan?").selectOption({ label: "New player: Nour Hassan" });
  await box.getByLabel("Leave out علي").click();
  await box.getByRole("button", { name: "Add 5 players" }).click();
  // The one nobody answered stays; the rest are on the list.
  await expect(box.getByText("1 to check:")).toBeVisible();
  await expect(box.locator(".np-name")).toHaveText(["Adam Nabil", "Basel Nabil", "Dina Tawfik", "Karim Samir", "Nour Hassan", "Ziad Kamel"]);
  await box.getByLabel("Who is Hoda Samirr?").selectOption({ label: "Hoda Samir" });
  await box.getByRole("button", { name: "Add 1 player" }).click();
  await expect(box.getByRole("heading")).toHaveText("Players · 7 · 0 paid");
  await expect(box.getByLabel("Paste the list from WhatsApp")).toHaveCount(0);
  expect((await list("players")).filter((p) => p.name === "Nour Hassan")).toHaveLength(1);
  expect(await list("players")).toHaveLength(32);
});

test("the list goes back to WhatsApp with who has paid", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => Object.defineProperty(navigator, "share", { value: undefined }));
  await seedNight("n1", { name: "Padel Night", date: "2026-12-24", onList: 3 });
  await signIn(page);
  await page.goto("/t/n1#teams");
  await page.getByRole("button", { name: "Paid: Basel Nabil" }).click();
  await page.getByRole("button", { name: "Share list" }).click();
  await expect(page.getByText("List copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "*Padel Night*\nThursday 24 December, 9:00 PM\n\n1. Adam Nabil\n2. Basel Nabil ✅\n3. Dina Nabil\n\nPaid ✅ 1 of 3\nhttp://127.0.0.1:5199/t/n1");
});
