import { askDoc, expect, fitsWidth, goOffline, patch, PLAYERS, put, seedNight, signIn, test } from "./fixtures";

/** p1 and p2 won twice together on the 12th; on the 19th p1 lost with p3. Newest last. */
async function seedRatings() {
  const E: [string, string, string, number, number, number, string][] = [
    // player, night, match, before, delta, games for (against 3), partner
    ["p1", "old", "A-r0-0", 1000, 12, 5, "p2"], ["p1", "old", "A-r1-0", 1012, 8, 4, "p2"], ["p1", "new", "A-r0-0", 1020, -7.4, 1, "p3"], ["p1", "new", "A-r1-0", 1012.6, 0.4, 3, "p3"],
    ["p2", "old", "A-r0-0", 1000, 12, 5, "p1"], ["p2", "old", "A-r1-0", 1012, 8, 4, "p1"],
    ["p3", "new", "A-r0-0", 1000, -7.4, 1, "p1"], ["p3", "new", "A-r1-0", 992.6, 0.4, 3, "p1"],
  ];
  const now: Record<string, [number, number]> = {};
  const docs: Record<string, Record<string, unknown>> = { "clubNames/sh": { name: "SH-Padel" } };
  E.forEach(([p, tid, mid, before, delta, gf, mate], i) => {
    const date = tid === "old" ? "2026-12-12" : "2026-12-19";
    docs[`players/${p}/ratingEvents/${tid}_${mid}`] = { tid, clubId: "x3", matchId: mid, date, key: `${date}|21:00|${tid}|${mid}`, before, after: before + delta, delta,
      nBefore: i, gamesFor: gf, gamesAgainst: 3, share: .5, expected: .5, k: 48, teammateId: mate, opponentIds: ["p4", "p5"] };
    now[p] = [Math.round((before + delta) * 10) / 10, (now[p]?.[1] ?? 0) + 1];
  });
  for (const [p, [rating, n]] of Object.entries(now)) {
    const x = PLAYERS.find((q) => q.id === p)!;
    docs[`players/${p}`] = { name: x.name, nameKey: x.name.toLowerCase().replace(" ", ""), clubId: "x3", uid: null, createdBy: "seed", ratedMatches: n, ratings: { x3: { rating, ratedMatches: n } } };
  }
  await seedNight("old", { date: "2026-12-12", teams: true });
  await seedNight("new", { date: "2026-12-19", teams: true });
  await seedNight("next", { date: "2026-12-26" });
  for (const id of ["old", "new"]) docs[`tournaments/${id}`] = { clubId: "x3", name: id, date: id === "old" ? "2026-12-12" : "2026-12-19", startTime: "21:00", matchMinutes: 25, courts: 4, teamsPerGroup: 5, status: "active", knockoutCourts: { sf1: 2, sf2: 3, final: 2 }, createdBy: "seed", finalizedAt: 1 };
  await put(docs);
}

test("the ranking shows what the last night changed, and marks you", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedRatings();
  await page.addInitScript(() => localStorage.setItem("x3.me", "p1"));
  await page.goto("/rankings/c/x3");
  const row = (n: string) => page.locator(".rank-list li", { hasText: n });
  await expect(row("Adam Nabil")).toContainText("1013▼ 7");
  await expect(row("Adam Nabil")).toContainText("You");
  await expect(row("Basel Nabil").locator(".delta")).toHaveCount(0); // didn't play that night
  await expect(page.getByText("the last night, Saturday 19 December.")).toBeVisible();
  // Read once: the second visit uses what the phone kept.
  let asked = 0;
  page.on("request", (r) => { if (r.url().includes("firestore") && (r.postData() ?? "").includes("ratingEvents")) asked++; });
  await page.reload();
  await expect(row("Adam Nabil")).toContainText("▼ 7");
  expect(asked).toBe(0);
  await fitsWidth(page);
});

test("the info icon next to Share link opens how the rankings work, and Back returns", async ({ page, omar }) => {
  expect(omar).toBeTruthy(); // the club; nobody is signed in on this phone
  await seedRatings();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/rankings/c/x3");
  await page.locator(".rank-list").waitFor();
  const info = page.locator(".hero").getByRole("link", { name: "How the rankings work" });
  const [i, s] = [(await info.boundingBox())!, (await page.getByRole("button", { name: "Share link" }).boundingBox())!];
  expect(Math.abs(i.y - s.y)).toBeLessThan(2); // side by side
  expect(Math.min(i.width, i.height)).toBeGreaterThanOrEqual(44);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rankings");
  expect((await page.getByRole("heading", { level: 1 }).boundingBox())!.height).toBeLessThan(40); // the title stays on one line
  await fitsWidth(page);
  await info.click();
  await expect(page).toHaveURL("/rankings/how");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How the rankings work");
  await expect(page).toHaveTitle("How the rankings work · X3 Padel");
  await expect(page.getByRole("row", { name: "Win 5–2" })).toHaveText("Win 5–271%+4.6+6.9");
  await expect(page.getByRole("row", { name: "Lose 3–4" })).toHaveText("Lose 3–443%−4.6−6.9");
  await expect(page.getByRole("row", { name: "Win 6–0" })).toHaveText("Win 6–0100%+16.0+24.0");
  await fitsWidth(page);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL("/rankings/c/x3");
  // Opened straight from a link: Back goes to the clubs, never out of the app.
  await page.goto("about:blank");
  await page.goto("/rankings/how");
  await expect(page.getByText("Each club has its own ranking")).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL("/rankings");
});

test("a player's page adds up their matches and draws their rating", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedRatings();
  await page.goto("/rankings/c/x3/p/p1");
  await expect(page.locator(".stats")).toHaveText("Won2Drawn1Lost1Games won52%");
  await expect(page.getByText("Best partner: Basel Nabil +20.0 points in 2 matches together")).toBeVisible();
  const chart = page.getByRole("img", { name: /Rating · all 4 matches: from 1000 to 1013/ });
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".rchart-read")).toHaveText("1013 19 Dec, 1–3 v Emad Nabil & Farah Nabil");
  await page.keyboard.press("Home");
  await expect(page.locator(".rchart-read")).toHaveText("1000 before these matches");
  await fitsWidth(page);
});

test("a night that's over leaves Tonight: once it's finalized, or 3 hours after its planned end", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  const names = (title: string) => page.getByRole("region", { name: title }).locator("h3");
  const at = async (clock: string) => { await page.clock.setFixedTime(new Date(`${clock}:00+02:00`)); await page.reload(); };
  await seedNight("ny", { name: "New Year", date: "2026-12-31", teams: true }); // 21:00, planned to end 22:40
  await seedNight("sat", { name: "Saturday", date: "2027-01-02" });
  await seedNight("dec", { name: "December", date: "2026-12-26", startTime: "16:00" });
  await seedNight("old", { name: "Last January", date: "2026-01-10", startTime: "16:00" });
  await page.clock.setFixedTime(new Date("2027-01-01T00:30:00+02:00"));
  await signIn(page);
  await expect(names("Tonight")).toHaveText(["New Year"]); // running late, past midnight
  await patch("tournaments/ny", { finalizedAt: 1 });
  await expect(names("Past nights")).toHaveText(["New Year", "December", "Last January"]); // by itself, as it's finalized
  await expect(names("Tonight")).toHaveCount(0);
  await expect(names("Coming up")).toHaveText(["Saturday"]);
  // Last week's night doesn't need its year; last January's does.
  await expect(page.locator(".titem", { hasText: "December" })).toContainText("Sat 4:00 PM · 8 teams");
  await expect(page.locator(".titem", { hasText: "Last January" })).toContainText("Sat, 2026 · 4:00 PM · 8 teams");
  await patch("tournaments/ny", { finalizedAt: null });
  await expect(names("Tonight")).toHaveText(["New Year"]);
  await at("2027-01-01T03:00"); // nobody finalized it
  await expect(names("Past nights")).toHaveText(["New Year", "December", "Last January"]);
  await expect(names("Tonight")).toHaveCount(0);
});

test("Home puts tonight first, then what's coming; a new night starts like the last one", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedRatings();
  await seedNight("later", { name: "Later", date: "2027-01-02" });
  await page.clock.setFixedTime(new Date("2026-12-20T08:00:00Z"));
  await signIn(page);
  await expect(page.getByRole("region", { name: "Tonight" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Coming up" }).locator("h3")).toHaveText(["Test Night", "Later"]);
  await expect(page.getByRole("region", { name: "Past nights" }).locator("h3")).toHaveText(["new", "old"]);
  await patch("tournaments/new", { finalizedAt: null });
  await page.clock.setFixedTime(new Date("2026-12-19T22:30:00Z")); // 00:30 in Cairo: they're still playing
  await page.reload();
  await expect(page.getByRole("region", { name: "Tonight" }).locator("h3")).toHaveText(["new"]);

  await seedNight("later", { name: "Later", date: "2027-01-02" });
  await page.getByRole("link", { name: "New tournament" }).click();
  await expect(page.getByRole("button", { name: "8 teams" })).toHaveAttribute("aria-pressed", "true"); // the latest night has 8
  await fitsWidth(page);
});

test("with no signal the last night's changes aren't worked out from the few records the phone has", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedRatings();
  await page.goto("/rankings/c/x3"); // the ranking and the nights are on the phone…
  await expect(page.locator(".rank-list .delta")).toHaveCount(2);
  await page.goto("/rankings/c/x3/p/p1"); // …and only one player's records of that night
  await expect(page.locator(".stats")).toBeVisible();
  await page.evaluate(() => localStorage.removeItem("x3.lastNight.x3"));
  await goOffline(context);
  await page.goto("/rankings/c/x3");
  await expect(page.locator(".rank-list li")).toHaveCount(3);
  await page.waitForTimeout(3000);
  expect(await page.evaluate(() => localStorage.getItem("x3.lastNight.x3"))).toBeNull();
  await expect(page.locator(".rank-list .delta")).toHaveCount(0);
});

test("a phone that holds part of a list never shows it as the whole", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedRatings();
  const x = PLAYERS[19]; // rated, but on neither night's teams, so the tournament page doesn't fetch them
  await put({ "players/p20": { name: x.name, nameKey: "karimsamir", clubId: "x3", uid: null, createdBy: "seed", ratedMatches: 1, ratings: { x3: { rating: 1100, ratedMatches: 1 } } } });
  // Everything each screen ever showed, however briefly.
  await page.addInitScript(() => {
    const seen = ((window as any).seen = new Set<string>());
    new MutationObserver(() => {
      const rows = document.querySelectorAll(".rank-row").length;
      if (rows) seen.add(`${rows} ranked`);
      const stats = document.querySelector(".stats")?.textContent;
      if (stats) seen.add(stats);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await context.route(/127\.0\.0\.1:8080/, async (r) => { await new Promise((ok) => setTimeout(ok, 250)); await r.continue().catch(() => {}); });
  const seen = () => page.evaluate(() => [...(window as any).seen]);
  await page.goto("/t/new");
  await expect(page.locator(".match").first()).toContainText("Adam Nabil");
  await page.goto("/rankings/c/x3");
  await expect(page.locator(".rank-list .delta").first()).toBeVisible(); // it has read the last night: p1's two matches of four
  expect(await seen()).toEqual(["4 ranked"]);
  await page.goto("/rankings/c/x3/p/p1");
  await expect(page.locator(".stats")).toHaveText("Won2Drawn1Lost1Games won52%");
  expect(await seen()).toEqual(["Won2Drawn1Lost1Games won52%"]);
});

test("a whole list stays whole: the phone's part doesn't come back a few seconds later", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedRatings();
  const x = PLAYERS[19];
  await put({ "players/p20": { name: x.name, nameKey: "karimsamir", clubId: "x3", uid: null, createdBy: "seed", ratedMatches: 1, ratings: { x3: { rating: 1100, ratedMatches: 1 } } } });
  await page.goto("/t/new"); // the phone now has sixteen of the players…
  await expect(page.locator(".match").first()).toContainText("Adam Nabil");
  await page.goto("/rankings/c/x3");
  await expect(page.locator(".rank-list .delta").first()).toBeVisible(); // …and the last night's matches
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("x3.whole.")).forEach((k) => localStorage.removeItem(k)));
  await page.goto("about:blank"); // someone new is rated while the app is closed
  await put({ "players/p21": { name: "Late Joiner", nameKey: "latejoiner", clubId: "x3", uid: null, createdBy: "seed", ratedMatches: 1, ratings: { x3: { rating: 1200, ratedMatches: 1 } } } });
  const player = await context.newPage();
  await Promise.all([page.goto("/rankings/c/x3"), player.goto("/rankings/c/x3/p/p1")]);
  await expect(page.locator(".rank-list li")).toHaveCount(5);
  await expect(player.locator(".stats")).toHaveText("Won2Drawn1Lost1Games won52%");
  await page.waitForTimeout(6000);
  await expect(page.locator(".rank-list li")).toHaveCount(5);
  await expect(player.locator(".stats")).toHaveText("Won2Drawn1Lost1Games won52%");
  await expect(player.getByText("These are the matches saved on this phone.")).toHaveCount(0);
});

test("with no signal a player's page says it only has this phone's matches", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await seedRatings();
  await page.goto("/rankings/c/x3");
  await expect(page.locator(".rank-list .delta").first()).toBeVisible();
  await goOffline(context);
  await page.goto("/rankings/c/x3/p/p1");
  await expect(page.locator(".stats")).toBeVisible();
  await expect(page.getByText("These are the matches saved on this phone. Connect to see them all.")).toBeVisible();
});

test("searching the ranking keeps everyone's real place", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedRatings();
  await page.goto("/rankings/c/x3");
  const rows = page.locator(".rank-list li");
  await expect(rows).toHaveCount(3);
  const place = await rows.filter({ hasText: "Dina Nabil" }).locator(".rank-pos").innerText();
  const search = page.getByLabel("Search players");
  await search.fill("dina");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Dina Nabil");
  await expect(rows.first().locator(".rank-pos")).toHaveText(place); // 3rd stays 3rd
  expect(place).toBe("3");
  // On the shared list, but never rated here.
  await search.fill("hoda");
  await expect(rows).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("Nobody by that name is ranked at X3 yet.");
  await search.fill("دينا");
  await expect(page.getByRole("status")).toHaveText("Names are in English letters.");
  await page.getByRole("button", { name: "Clear the search" }).click();
  await expect(rows).toHaveCount(3);
  await expect(search).toBeFocused();
  await search.fill("adam");
  await rows.first().getByRole("link").click();
  await expect(page.getByRole("heading", { name: "Adam Nabil" })).toBeVisible();
});

test("searching the Players page: at the top, above the accounts waiting, and by nickname too", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await put({ "accounts/u1": askDoc({ email: "a@example.com", displayName: "Aya", name: "Aya Fathy" }) });
  await patch("players/p7", { nickname: "Dodo" });
  await signIn(page);
  await page.goto("/players");
  const waiting = page.getByRole("region", { name: "New accounts" });
  await waiting.waitFor();
  const search = page.getByLabel("Search players");
  expect((await search.boundingBox())!.y).toBeLessThan((await waiting.boundingBox())!.y);
  await search.fill("nabil");
  await expect(page.locator(".prow")).toHaveCount(10);
  await expect(page.getByRole("heading", { name: "10 of 30 players" })).toBeVisible();
  await expect(waiting).toHaveCount(0); // the results come first
  await search.fill("dodo");
  await expect(page.locator(".prow")).toHaveCount(1);
  await expect(page.locator(".prow")).toContainText("Hoda Nabil");
  await search.fill("zzz");
  await expect(page.getByRole("status")).toHaveText("No player by that name.");
  await page.getByRole("button", { name: "Clear the search" }).click();
  await expect(page.locator(".prow")).toHaveCount(30);
  await expect(waiting).toBeVisible();
});
