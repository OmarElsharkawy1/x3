import { expect, fitsWidth, goOffline, list, PLAYERS, put, seedNight, signIn, test } from "./fixtures";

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
