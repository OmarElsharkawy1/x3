import { expect, fitsWidth, list, PLAYERS, put, read, seedNight, signIn, test } from "./fixtures";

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
  await expect(box.getByRole("group", { name: "Playing" }).getByRole("checkbox")).toHaveCount(3); // Basel, Zizo, Dina Tawfik
  await expect(box.getByText("1 already on tonight's list: Adam Nabil.")).toBeVisible();
  await expect(box.getByText("4 to check")).toBeVisible();
  await expect(box.getByText("Not read as names: “Padel Night List”.")).toBeVisible();
  await expect(box.getByRole("button", { name: "Add 3 players" })).toBeVisible();
  await fitsWidth(page);

  await box.getByLabel("Who is Karim?").selectOption({ label: "Karim Samir" });
  await box.getByLabel("Who is Nour Hassan?").selectOption({ label: "New player: Nour Hassan" });
  await box.getByLabel("Leave out علي").click();
  await box.getByRole("button", { name: "Add 5 players" }).click();
  // The one nobody answered stays; the rest are on the list.
  await expect(box.getByText("1 to check")).toBeVisible();
  await expect(box.locator(".np-name")).toHaveText(["Adam Nabil", "Basel Nabil", "Dina Tawfik", "Karim Samir", "Nour Hassan", "Ziad Kamel"]);
  await box.getByLabel("Who is Hoda Samirr?").selectOption({ label: "Hoda Samir" });
  await box.getByRole("button", { name: "Add 1 player" }).click();
  await expect(box.getByRole("heading")).toHaveText("Players · 7 · 0 paid");
  await expect(box.getByLabel("Paste the list from WhatsApp")).toHaveCount(0);
  expect((await list("players")).filter((p) => p.name === "Nour Hassan")).toHaveLength(1);
  expect(await list("players")).toHaveLength(32);
});

test("a real message: cancelled people and reserves stay out unless ticked, and nobody goes missing", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24" });
  await signIn(page);
  await page.goto("/t/n1#teams");
  const box = page.getByRole("region", { name: "The night's players" });
  await box.getByRole("button", { name: "Paste a list" }).click();
  await box.getByLabel("Paste the list from WhatsApp").fill(
    "*Padel Thursday 24/12* 🎾\n9 PM - SH Courts\n\n1️⃣ Adam Nabil ✅\n2️⃣ ~Basel Nabil~\n3️⃣ Dina Nabil (cancelled)\n4️⃣ Emad Nabil +1\n🔟 Farah Nabil\n\nReserves\n1️⃣ Galal Nabil\n2️⃣ Hoda Nabil");
  await box.getByRole("button", { name: "Check the names" }).click();
  const tick = (group: string, name: string) => box.getByRole("group", { name: group }).getByRole("checkbox", { name });
  await expect(tick("Playing", "Farah Nabil")).toBeChecked();
  for (const n of ["Basel Nabil", "Dina Nabil"]) await expect(tick("Cancelled in the message", n)).not.toBeChecked();
  for (const n of ["Galal Nabil", "Hoda Nabil"]) await expect(tick("Reserves or not sure", n)).not.toBeChecked();
  await expect(box.getByText("8 names in the message. Adding 3, so the list will have 3 of 16.")).toBeVisible();

  // The +1 is found by searching everyone; a reserve comes in; someone listed stays out.
  await box.getByRole("textbox", { name: "Who is Emad Nabil's +1?" }).fill("jana s");
  await box.getByRole("button", { name: "Jana Samir" }).click();
  await tick("Reserves or not sure", "Galal Nabil").check();
  await tick("Playing", "Farah Nabil").uncheck();
  await box.getByLabel("✅ means paid: tick 1 as paid").check();
  await fitsWidth(page);
  await box.getByRole("button", { name: "Add 4 players" }).click();
  await expect(box.locator(".np-name")).toHaveText(["Adam Nabil", "Emad Nabil", "Galal Nabil", "Jana Samir"]);
  await expect(box.getByRole("heading")).toHaveText("Players · 4 · 1 paid");
  await expect.poll(async () => (await read("tournaments/n1/entries/p1"))?.paid).toBe(true);
});

test("a newer message says who dropped out, and takes off only those ticked", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true }); // p1…p16 on the list and on teams
  await signIn(page);
  await page.goto("/t/n1#teams");
  const box = page.getByRole("region", { name: "The night's players" });
  await box.getByRole("button", { name: "Paste a list" }).click();
  // Everyone but Adam Samir (p11, on B2); Basel Samir (p12) cancelled; Karim Samir (p20) is new.
  const names = PLAYERS.slice(0, 16).filter((p) => p.id !== "p11").map((p) => (p.id === "p12" ? `~${p.name}~` : p.name));
  await box.getByLabel("Paste the list from WhatsApp").fill([...names, "Karim Samir"].map((n, i) => `${i + 1}. ${n}`).join("\n"));
  await box.getByRole("button", { name: "Check the names" }).click();
  const gone = box.getByRole("group", { name: "On tonight's list, but not playing in this message" });
  await expect(gone.getByRole("checkbox")).toHaveCount(2);
  await expect(gone.getByText("Not in it · on B2")).toBeVisible();
  await expect(gone.getByText("Cancelled · on B2")).toBeVisible();
  await gone.getByRole("checkbox", { name: "Basel Samir" }).check();
  await expect(box.getByText("They also come off their teams. Scores stay.")).toBeVisible();
  await box.getByRole("button", { name: "Add 1, take off 1" }).click();
  await expect(box.getByRole("heading")).toHaveText("Players · 16 · 0 paid");
  await expect(box.locator(".np-name", { hasText: "Basel Samir" })).toHaveCount(0);
  await expect(box.locator(".np-name", { hasText: "Adam Samir" })).toHaveCount(1);
  await expect.poll(async () => (await read("tournaments/n1/teams/B2")).playerIds).toEqual(["p11"]);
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

test("a player box doesn't offer someone as new before the player list has arrived", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true });
  await page.goto("/t/n1"); // a guest first: the phone holds only this night's players
  await expect(page.locator(".match").first()).toContainText("Adam Nabil");
  await signIn(page);
  await context.route(/127\.0\.0\.1:8080/, async (r) => { await new Promise((ok) => setTimeout(ok, 300)); await r.continue().catch(() => {}); });
  await page.goto("/t/n1#teams");
  await page.getByRole("textbox", { name: "Add a player" }).fill("Karim Samir"); // p20, not on this night
  const options = page.getByRole("group", { name: /^Players matching/ });
  await expect(options).toContainText("Loading the player list…");
  await expect(options.getByText("as a new player")).toHaveCount(0);
  await expect(options.getByRole("button", { name: "Karim Samir" })).toBeVisible();
  await expect(options.getByText("as a new player")).toHaveCount(0);
});
