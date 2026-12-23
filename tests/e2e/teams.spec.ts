import { drop, expect, fitsWidth, goOffline, list, PLAYERS, put, seedNight, signIn, test } from "./fixtures";

const pairs = (teams: { playerIds?: string[] }[]) => teams.map((t) => [...(t.playerIds ?? [])].sort().join("|")).filter(Boolean);

test("balanced teams are made from the list, can be made again, and are saved only on Save teams", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  // p1 is the strongest and p16 the weakest; last week p1 played with p2, p3 with p4…
  await put(Object.fromEntries(PLAYERS.slice(0, 16).map((p, i) => [`players/${p.id}`, {
    name: p.name, nameKey: p.name.toLowerCase().replace(" ", ""), clubId: "x3", ratedMatches: 4, uid: null, createdBy: "seed",
    ratings: i === 15 ? {} : { x3: { rating: 1100 - i * 12.5, ratedMatches: 4 } }, // p16 has never been rated here
  }])));
  await seedNight("last", { date: "2026-12-17", teams: true });
  await seedNight("n1", { date: "2026-12-24", onList: 16 });
  await signIn(page);
  await page.goto("/t/n1#teams");
  await page.getByRole("button", { name: "Make balanced teams" }).click();
  await expect(page.getByText("Balanced by X3's rankings: every team averages")).toBeVisible();
  await expect(page.getByText("Nobody has a partner from the last 3 nights.")).toBeVisible();
  await expect(page.getByText("Galal Samir has no rating here yet, so counts as 1000.")).toBeVisible();
  expect(pairs(await list("tournaments/n1/teams"))).toEqual([]); // nothing saved yet
  await fitsWidth(page);
  await page.getByRole("button", { name: "Make different teams" }).click();
  await page.getByRole("button", { name: "Save teams" }).click();
  await expect(page.getByText("Teams saved")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Teams", exact: true })).toBeInViewport(); // not left at the bottom when the boxes close

  const saved = await list("tournaments/n1/teams");
  expect(new Set(saved.flatMap((t) => t.playerIds)).size).toBe(16);
  const last = new Set(pairs(await list("tournaments/last/teams")));
  expect(pairs(saved)).toHaveLength(8);
  expect(pairs(saved).filter((p) => last.has(p))).toEqual([]);
});

test("too many on the list, or scores already in: no teams are made", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", onList: 18 });
  await seedNight("n2", { date: "2026-12-25", teams: true, scores: { "A-r0-0": [5, 2] } });
  await signIn(page);
  await page.goto("/t/n1#teams");
  await expect(page.getByText("18 players on the list and 16 places. Take 2 off the list first.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Make balanced teams" })).toBeDisabled();
  await page.goto("/t/n2#teams");
  await expect(page.getByRole("button", { name: "Edit teams" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Make balanced teams" })).toHaveCount(0);
});

test("without a connection teams are still made, and it says the partners weren't checked", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", onList: 16 });
  await signIn(page);
  await page.goto("/t/n1#teams");
  await expect(page.locator(".np-list li")).toHaveCount(16);
  await goOffline(context);
  await page.reload();
  await page.getByRole("button", { name: "Make balanced teams" }).click();
  await expect(page.getByText("Couldn't check who were partners recently: that needs a connection.")).toBeVisible();
  await expect(page.getByText("Nobody on the list has a rating at X3 yet, so these teams are random.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save teams" })).toBeVisible();
});

test("teams that aren't saved survive a look at another tab and a reload, and every tab says so", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", onList: 16 });
  await signIn(page);
  await page.goto("/t/n1#teams");
  await page.getByRole("button", { name: "Make balanced teams" }).click();
  const save = page.getByRole("button", { name: "Save teams" });
  await expect(save).toBeInViewport({ ratio: 1 }); // without scrolling past 16 boxes
  await expect(page.getByText("Not saved yet")).toBeVisible();
  const boxes = () => page.locator(".picked > span").allInnerTexts();
  const made = await boxes();
  expect(made).toHaveLength(16);
  await page.getByRole("tab", { name: "Matches" }).click();
  await expect(page.getByText("The teams aren't saved yet.")).toBeInViewport();
  await page.reload();
  await page.getByRole("button", { name: "Go to teams" }).waitFor();
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole("button", { name: "Go to teams" }).click();
  await expect(page.locator(".picked")).toHaveCount(16);
  await expect(page.locator(".np-list li")).toHaveCount(16);
  await page.getByRole("tab", { name: "Matches" }).click();
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole("button", { name: "Go to teams" }).click();
  await expect(page.locator(".np-list li")).toHaveCount(16);
  await expect(save).toBeInViewport({ ratio: 1 }); // the teams, not the list of 16 above them
  await expect.poll(boxes).toEqual(made); // the names arrive a moment after the boxes
  await fitsWidth(page);

  // Cancel asks first: twenty picks are a lot to lose to one tap.
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.locator(".picked")).toHaveCount(16);
  await save.click();
  await expect(page.getByText("Teams saved")).toBeVisible();
  expect(pairs(await list("tournaments/n1/teams"))).toHaveLength(8);
  await page.getByRole("tab", { name: "Matches" }).click();
  await expect(page.getByText("The teams aren't saved yet.")).toHaveCount(0);
});

test("saving over teams another organizer changed meanwhile says so", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true });
  await signIn(page);
  await page.goto("/t/n1#teams");
  await page.getByRole("button", { name: "Edit teams" }).click();
  await expect(page.getByText("Someone else changed the teams")).toHaveCount(0);
  await put({ "tournaments/n1/teams/A1": { group: "A", slot: 1, name: "", playerIds: ["p1", "p20"] } });
  await expect(page.getByText("Someone else changed the teams while you were editing. Saving replaces theirs.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click(); // nothing of ours to lose: no question
  await expect(page.getByRole("button", { name: "Edit teams" })).toBeVisible();
});

test("with no signal Save teams doesn't hang: the teams are kept on the phone", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", onList: 16 });
  await signIn(page);
  await page.goto("/t/n1#teams");
  await expect(page.locator(".np-list li")).toHaveCount(16);
  await goOffline(context);
  await page.reload();
  await page.getByRole("button", { name: "Make balanced teams" }).click();
  await page.getByRole("button", { name: "Save teams" }).click();
  await expect(page.getByText("Saved on this phone. It's sent when you're back online.")).toBeVisible();
  await expect(page.locator(".picked")).toHaveCount(0);
  await expect(page.locator(".np-list li").first()).not.toContainText("No team yet");
});

test("taking someone off the list takes them out of the teams being edited, and blames nobody else", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true });
  await signIn(page);
  await page.goto("/t/n1#teams");
  await page.getByRole("button", { name: "Edit teams" }).click();
  await expect(page.locator(".picked")).toHaveCount(16);
  await page.getByRole("button", { name: `Take ${PLAYERS[0].name} off the list` }).click();
  await page.locator(".np-list .confirm .btn.danger").click();
  await expect(page.locator(".picked")).toHaveCount(15);
  await expect.poll(async () => (await list("tournaments/n1/teams")).find((x) => x.id === "A1")!.playerIds).toEqual(["p2"]);
  await expect(page.getByText("Someone else changed the teams")).toHaveCount(0);
  await expect(page.getByText("Not saved yet")).toHaveCount(0);
});

test("teams the database refuses after all come back to be saved again", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("n1", { date: "2026-12-24", teams: true });
  await signIn(page);
  await page.goto("/t/n1#teams");
  await page.getByRole("button", { name: "Edit teams" }).click();
  await page.locator(".picked .x").first().click();
  // The signal goes, and what comes back isn't what the save was made for.
  await context.setOffline(true);
  await page.getByRole("button", { name: "Save teams" }).click();
  await expect(page.getByText("Saved on this phone.")).toBeVisible();
  await expect(page.locator(".picked")).toHaveCount(0);
  await drop("tournaments/n1/teams/B4");
  await context.setOffline(false);
  await expect(page.getByText("Couldn't save the teams. Try again.")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".picked")).toHaveCount(15);
  await expect(page.getByPlaceholder("Player 1")).toBeVisible();
});
