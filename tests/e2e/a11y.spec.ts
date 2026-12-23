import AxeBuilder from "@axe-core/playwright";
import { expect, fitsWidth, PLAYERS, put, read, seedNight, signIn, test } from "./fixtures";

const ALL: Record<string, [number, number]> = {};
for (const g of ["A", "B"]) for (const r of [0, 1, 2]) for (const k of [0, 1]) ALL[`${g}-r${r}-${k}`] = [5, 2];

/** Every screen, in both themes, at the narrowest phone: readable colours, names on every control, nothing off the side, nothing too small to tap. */
for (const theme of ["light", "dark"] as const) {
  test(`every screen is readable and usable, ${theme}`, async ({ page, omar }) => {
    test.setTimeout(75_000);
    expect(omar).toBeTruthy();
    await page.setViewportSize({ width: 320, height: 700 });
    await page.emulateMedia({ reducedMotion: "reduce" }); // a panel measured while it fades in reads as pale text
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
    const check = async (screen: string) => {
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze();
      for (const v of r.violations) for (const n of v.nodes.slice(0, 4)) problems.push(`${screen}: ${v.id} ${n.target.join(" ")} ${n.any[0]?.message.replace(/^.*contrast of/, "contrast") ?? ""}`);
      const small = await page.evaluate(() => [...document.querySelectorAll("button, select, input, a.btn, a.card, a.rank-row, header a")].flatMap((e) => {
        const b = ((e as HTMLInputElement).type === "checkbox" ? e.closest("label") ?? e : e).getBoundingClientRect(); // a tick's whole row is the target
        return b.width && b.height && b.height < 43.5 ? [`${e.className || e.tagName} "${(e.textContent ?? "").slice(0, 20)}" ${Math.round(b.height)}px`] : [];
      }));
      new Set(small).forEach((s) => problems.push(`${screen}: small ${s}`));
      await fitsWidth(page);
    };
    await page.getByRole("button", { name: "Sign in with Google" }).waitFor();
    await check("sign in");
    await signIn(page);
    await check("home");
    for (const [name, path, ready] of [
      ["matches", "/t/n1", ".champ"], ["standings", "/t/n1#standings", ".tablebox"], ["teams", "/t/n1#teams", ".np-list"], ["money", "/t/n1#money", ".money-grid"],
      ["tiebreak", "/t/n2", ".tb"], ["new", "/new", "#tName"], ["players", "/players", "text=Adam Nabil"], ["admins", "/admins", "text=omar@example.com"], ["finances", "/finances", "h1"],
      ["rankings", "/rankings", "text=SH-Padel"], ["club ranking", "/rankings/c/x3", ".rank-list"], ["player", "/rankings/c/x3/p/p1", "h1"],
    ]) {
      await page.goto("about:blank");
      await page.goto(path);
      await page.locator(ready).first().waitFor();
      await page.waitForTimeout(250);
      if (name === "matches") await page.getByRole("link", { name: /Your rating .* from this night/ }).waitFor();
      await check(name);
    }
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
    await page.getByRole("button", { name: "Name & nickname" }).click();
    await check("player forms");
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
}
