import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { askDoc, askedFor, expect, fitsWidth, inDays, linkPlayer, patch, PLAYERS, put, read, sealed, seedNight, signIn, signInAs, test } from "./fixtures";

const ALL: Record<string, [number, number]> = {};
for (const g of ["A", "B"]) for (const r of [0, 1, 2]) for (const k of [0, 1]) ALL[`${g}-r${r}-${k}`] = [5, 2];

/** Adds what's wrong with the screen it's called on to `problems`. */
const checker = (page: Page, problems: string[]) => async (screen: string) => {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze();
  for (const v of r.violations) for (const n of v.nodes.slice(0, 4)) problems.push(`${screen}: ${v.id} ${n.target.join(" ")} ${n.any[0]?.message.replace(/^.*contrast of/, "contrast") ?? ""}`);
  const small = await page.evaluate(() => [...document.querySelectorAll("button, select, input, a.btn, a.card, a.rank-row, a.acct-link, header a")].flatMap((e) => {
    const b = ((e as HTMLInputElement).type === "checkbox" ? e.closest("label") ?? e : e).getBoundingClientRect(); // a tick's whole row is the target
    return b.width && b.height && b.height < 43.5 ? [`${e.className || e.tagName} "${(e.textContent ?? "").slice(0, 20)}" ${Math.round(b.height)}px`] : [];
  }));
  new Set(small).forEach((x) => problems.push(`${screen}: small ${x}`));
  await fitsWidth(page);
};

/** Every screen, in both themes, at the narrowest phone: readable colours, names on every control, nothing off the side, nothing too small to tap. */
for (const theme of ["light", "dark"] as const) {
  test(`every screen is readable and usable, ${theme}`, async ({ page, omar }) => {
    test.setTimeout(75_000);
    expect(omar).toBeTruthy();
    await page.setViewportSize({ width: 320, height: 700 });
    await page.emulateMedia({ reducedMotion: "reduce" }); // a panel measured while it fades in reads as pale text
    await page.clock.setFixedTime(new Date("2026-12-23T12:00:00+02:00")); // before its nights: once one is on, finished rounds fold
    await page.addInitScript((t) => { localStorage.setItem("x3.theme", t); localStorage.setItem("x3.me", "p1"); }, theme);
    await put({ "clubNames/sh": { name: "SH-Padel" }, "players/p1": { name: PLAYERS[0].name, nameKey: "adamnabil", clubId: "x3", uid: null, createdBy: "s", ratedMatches: 3, ratings: { x3: { rating: 1010, ratedMatches: 3 } } } });
    await seedNight("n1", { date: "2026-12-24", teams: true, paid: ["p1"], scores: { ...ALL, SF1: [5, 3], SF2: [6, 2], F: [4, 6] } });
    await put({
      "tournaments/n1": { ...(await read("tournaments/n1")), finalizedAt: 1 }, // p1's card shows their rating
      "players/p1/ratingEvents/n1_A-r0-0": { tid: "n1", clubId: "x3", matchId: "A-r0-0", date: "2026-12-24", key: "2026-12-24|21:00|n1|A-r0-0", before: 1000, after: 1010, delta: 10, nBefore: 0, gamesFor: 5, gamesAgainst: 2, share: .7, expected: .5, k: 48, teammateId: "p2", opponentIds: ["p7", "p8"] },
    });
    await seedNight("n2", { date: "2026-12-25", teams: true, scores: { ...ALL, SF1: [5, 5], SF2: [6, 2] } }); // a tiebreak to pick
    await page.goto("/");
    const problems: string[] = [];
    const check = checker(page, problems);
    await page.getByRole("button", { name: "Sign in with Google" }).waitFor();
    await check("sign in");
    await page.goto("/t/n1");
    await page.getByRole("banner").getByRole("link", { name: "Sign in" }).waitFor();
    await page.locator(".champ").waitFor();
    await check("a night, signed out");
    await signIn(page);
    await check("home");
    for (const [name, path, ready] of [
      ["matches", "/t/n1", ".champ"], ["standings", "/t/n1#standings", ".tablebox"], ["teams", "/t/n1#teams", ".np-list"], ["money", "/t/n1#money", ".money-grid"],
      ["tiebreak", "/t/n2", ".tb"], ["new", "/new", "#tName"], ["players", "/players", "text=Adam Nabil"], ["admins", "/admins", "text=omar@example.com"], ["finances", "/finances", "h1"],
      ["rankings", "/rankings", "text=SH-Padel"], ["club ranking", "/rankings/c/x3", ".rank-list"], ["how the rankings work", "/rankings/how", "text=Good to know"], ["player", "/rankings/c/x3/p/p1", "h1"],
    ]) {
      await page.goto("about:blank");
      await page.goto(path);
      await page.locator(ready).first().waitFor();
      await page.waitForTimeout(250);
      if (name === "matches") await page.getByRole("link", { name: /Your rating .* from this night/ }).waitFor();
      await check(name);
    }
    await page.goto("/t/n1");
    await page.getByRole("button", { name: "Schedule image" }).click();
    await page.getByRole("dialog", { name: "Schedule" }).getByRole("img").waitFor();
    await check("the schedule image");
    await page.getByRole("button", { name: "Zoom in" }).click();
    await check("the schedule image, zoomed in");
    await page.goto("/rankings/c/x3");
    await page.getByLabel("Search players").fill("adam");
    await check("searching the ranking");
    await page.getByLabel("Search players").fill("nobody");
    await page.getByText("Nobody by that name is ranked").waitFor();
    await check("searching the ranking, nobody found");
    // Panels that open on a tap: a night's details and its questions, a player's form, the pasted list with every kind of row.
    await page.goto("about:blank");
    await page.goto("/t/n2");
    await page.getByRole("button", { name: "Edit details" }).click();
    await page.getByRole("button", { name: "Delete tournament" }).click();
    await page.getByRole("button", { name: "Finalize night" }).click();
    await check("details and questions");
    await page.goto("about:blank");
    await page.goto("/t/n2#teams");
    await page.getByRole("button", { name: "Edit teams" }).click();
    await page.getByRole("button", { name: "Reset teams" }).click();
    await check("team editor");
    await page.locator(".picked .x").first().click();
    await page.getByText("Not saved yet").waitFor();
    await check("unsaved teams");
    await page.getByRole("tab", { name: "Matches" }).click();
    await page.getByRole("button", { name: "Go to teams" }).waitFor();
    await page.locator("#A-r0-0-1").fill("34");
    await page.getByRole("button", { name: "Keep 34" }).waitFor();
    await check("unsaved teams, another tab, and an unlikely score");
    await page.getByRole("button", { name: "Go to teams" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await check("throw the teams away?");
    await page.getByRole("button", { name: "Throw away" }).click();
    await page.goto("/players");
    await page.getByRole("button", { name: "Add player" }).click();
    await page.getByLabel("Full name").fill("Adam");
    await page.getByRole("button", { name: "Edit Adam Nabil" }).click();
    await page.getByRole("button", { name: "Edit details" }).click();
    await check("player forms");
    await page.getByRole("button", { name: "Edit Basel Nabil" }).click();
    await page.getByRole("button", { name: "Same person as…" }).click();
    await page.getByLabel("Their other name").fill("nabil");
    await check("two names: who is it");
    await page.locator(".opts").getByRole("button", { name: "Dina Nabil" }).click();
    await page.getByRole("button", { name: "Merge them" }).waitFor();
    await check("two names: merge them?");
    await page.locator(".acct button").first().click();
    await check("account menu");
    await seedNight("n3", { date: "2026-12-26", onList: 3 });
    await page.goto("/t/n3");
    await page.getByRole("heading", { name: "Teams aren't made yet" }).waitFor();
    await check("no teams yet");
    await page.goto("about:blank");
    await page.goto("/t/n3#teams");
    await page.getByRole("button", { name: "Paste a list" }).click();
    await check("paste");
    await page.getByLabel("Paste the list from WhatsApp").fill("Padel\n1. Adam Nabil ✅\n2. ~Basel Nabil~\n3. Karim\n4. Farah Nabil +1 ✅\n5. Islam Nabil (cancelled)\nReserves\n1. Hoda Nabil");
    await page.getByRole("button", { name: "Check the names" }).click();
    await page.getByRole("group", { name: "Reserves or not sure" }).waitFor();
    await check("pasted list");
    // While the night is on: finished rounds in one row, the round on now marked.
    await page.clock.setFixedTime(new Date("2026-12-25T22:05:00+02:00"));
    await page.goto("about:blank");
    await page.goto("/t/n2");
    await page.getByRole("button", { name: "3 rounds finished" }).waitFor();
    await check("night on");
    // The final's last score, typed here: the champions, twice.
    await page.locator(".tb.ask button").first().click();
    await page.locator("#F-1").fill("6");
    await page.locator("#F-2").fill("4");
    await page.getByRole("button", { name: "Share results image" }).waitFor();
    await check("champions just decided");
    expect(problems.join("\n")).toBe("");
  });

  test(`signing up and joining a night is readable and usable, ${theme}`, async ({ page, browser, omar }) => {
    test.setTimeout(75_000);
    expect(omar).toBeTruthy();
    const problems: string[] = [];
    const phone = async (p: Page) => {
      await p.setViewportSize({ width: 320, height: 700 });
      await p.emulateMedia({ reducedMotion: "reduce" });
      await p.addInitScript((t) => localStorage.setItem("x3.theme", t), theme);
      return checker(p, problems);
    };
    const ctx = await browser.newContext({ baseURL: "http://127.0.0.1:5199" });
    await sealed(ctx);
    const player = await ctx.newPage();
    const [organizer, me] = [await phone(page), await phone(player)];
    await seedNight("n1", { name: "Friday Padel", date: inDays(2), open: true, onList: 3 });

    // The player's phone.
    const join = player.getByRole("region", { name: "Joining this night" });
    await player.goto("/t/n1");
    await join.waitFor();
    await me("join: sign in");
    const uid = await signInAs(player, { email: "hoda@example.com", name: "Hoda N" });
    await join.getByRole("button", { name: "Join" }).click();
    await join.getByRole("button", { name: "Ask to join" }).click();
    await me("join: the form, with what's missing");
    await player.goto("/");
    await player.getByRole("heading", { name: "Play with us" }).waitFor();
    await player.getByText("Here to run tournaments?").click();
    await me("a player's Home: sign up");
    await put({ [`accounts/${uid}`]: askDoc({ email: "hoda@example.com", displayName: "Hoda N", playerId: "p7", gender: "f", side: "left", tid: "n1" }) });
    await player.getByText("An organizer is checking your account").waitFor();
    await me("a player's Home: being checked");

    // The organizer's: every kind of request at once.
    await linkPlayer("u8", "p20", { side: "left", gender: "f" });
    await linkPlayer("u7", "p21", { side: "both" });
    await linkPlayer("u6", "p22");
    await linkPlayer("u5", "p23");
    await askedFor("n1", "p20", "u8");
    for (const [id, u, status] of [["p21", "u7", "declined"], ["p22", "u6", "left"], ["p23", "u5", "left"]]) await put({ [`tournaments/n1/applications/${id}`]: { uid: u, clubId: "x3", tid: "n1", status, askedAt: new Date() } });
    await patch("tournaments/n1/teams/A1", { playerIds: ["p23"] });
    await put({
      "accounts/u1": askDoc({ email: "a.very.long.address.for.one.person@example.com", displayName: "Adm", name: "Adam Nabeel", tid: "n1" }),
      "accounts/u2": askDoc({ email: "dina@example.com", displayName: "Dina", name: "Dina Nabil", gender: "f", side: "both" }),
    });
    await signIn(page);
    await page.getByRole("link", { name: "3 new accounts to approve" }).waitFor();
    await organizer("home: people waiting");
    await page.goto("/t/n1#teams");
    const registration = page.getByRole("region", { name: "Registration" });
    await registration.getByRole("group", { name: "Hoda N" }).getByRole("button", { name: "Don't approve" }).click();
    await registration.getByText("1 declined").click();
    await registration.getByText("is still on A1").waitFor();
    await organizer("registration");
    await page.goto("/players");
    await page.getByRole("group", { name: "Dina" }).getByText("already a player").waitFor();
    await page.getByRole("group", { name: "Adm" }).getByRole("button", { name: "Change" }).click();
    await page.getByLabel("Who is this?").fill("karim");
    await page.getByRole("button", { name: `Edit ${PLAYERS[20].name}` }).click();
    await page.getByRole("button", { name: "Disconnect account" }).click();
    await organizer("accounts on the Players page");

    // Approved: their own page, and the night in each of its states.
    await linkPlayer(uid, "p7", { gender: "f", side: "left" });
    await player.getByRole("heading", { name: "Hoda Nabil" }).waitFor();
    await me("a player's Home: approved");
    await player.goto("/t/n1");
    await join.getByRole("button", { name: "Join" }).click();
    await join.getByText("You've asked to join").waitFor();
    await me("join: asked");
    await put({ "tournaments/n1/entries/p7": { paid: false, clubId: "x3", tid: "n1", addedBy: omar, addedAt: 0 } });
    await join.getByRole("button", { name: "I can't play" }).click();
    await me("join: giving up the place");
    await ctx.close();
    expect(problems.join("\n")).toBe("");
  });
}
