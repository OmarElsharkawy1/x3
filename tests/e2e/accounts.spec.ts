import type { Browser, Page } from "@playwright/test";
import { askDoc, askedFor, expect, goOffline, inDays, linkPlayer, list, patch, put, read, sealed, seedCup, seedNight, signIn, signInAs, test } from "./fixtures";

const HODA = { email: "hoda@example.com", name: "Hoda N" }; // p7 on the list is Hoda Nabil
const soon = inDays(2);

/** A second phone, on this worker's database. */
async function phone(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, baseURL: "http://127.0.0.1:5199" });
  await sealed(ctx);
  return ctx.newPage();
}
const night = (o: Partial<Parameters<typeof seedNight>[1]> = {}) => seedNight("n1", { name: "Friday Padel", date: soon, open: true, onList: 3, ...o });
const join = (p: Page) => p.getByRole("region", { name: "Joining this night" });
const registration = (p: Page) => p.getByRole("region", { name: "Registration" });
const entry = (id: string) => read(`tournaments/n1/entries/${id}`);
const request = async (id: string) => (await read(`tournaments/n1/applications/${id}`))?.status ?? null;

test("a player joins from the night's link: signs in, says who they are, and sees it when they're confirmed", async ({ page, browser, omar }) => {
  await night();
  const hoda = await phone(browser);
  await hoda.goto("/t/n1");
  await expect(join(hoda)).toContainText("13 places left");
  await expect(join(hoda).getByRole("button", { name: "Sign in to join" })).toBeVisible();
  const uid = await signInAs(hoda, HODA);
  await join(hoda).getByRole("button", { name: "Join" }).click();
  // Leaving something out says what.
  await join(hoda).getByRole("button", { name: "Ask to join" }).click();
  await expect(join(hoda)).toContainText("Still missing: your name, male or female, the side you play");
  await join(hoda).getByLabel("Your name").fill("hoda");
  await join(hoda).getByRole("button", { name: "Hoda Nabil" }).click();
  await join(hoda).getByRole("button", { name: "Female" }).click();
  await join(hoda).getByRole("button", { name: "Left", exact: true }).click();
  await join(hoda).getByRole("button", { name: "Ask to join" }).click();
  await expect(join(hoda)).toContainText("An organizer is checking your account");
  await expect.poll(() => read(`accounts/${uid}`)).toMatchObject({ status: "waiting", playerId: "p7", gender: "f", side: "left", tid: "n1", email: HODA.email });

  // The organizer's phone: Home says so, and the night has the whole story.
  await signIn(page);
  await page.getByRole("link", { name: "1 new account to approve" }).waitFor();
  await page.goto("/t/n1#teams");
  const card = registration(page).getByRole("group", { name: "Hoda N" });
  await expect(card).toContainText("hoda@example.com");
  await expect(card).toContainText("Hoda Nabil");
  await expect(card).toContainText("Female · Left");
  await card.getByRole("button", { name: "Approve and add to this night" }).click();
  await expect(page.locator(".np-list")).toContainText("Hoda Nabil");
  await expect.poll(() => entry("p7")).toMatchObject({ paid: false, addedBy: omar });
  expect(await read("players/p7")).toMatchObject({ uid, side: "left" });
  expect(await read("playerPrivate/p7")).toEqual({ gender: "f" });

  // Hoda's phone, without a reload. And their matches are theirs from now on.
  await expect(join(hoda)).toContainText("You're on the list");
  expect(await hoda.evaluate(() => localStorage.getItem("x3.me"))).toBe("p7");
  await hoda.context().close();
});

test("an approved player asks, is confirmed, gives up the place and asks again", async ({ page, browser, omar }) => {
  expect(omar).toBeTruthy();
  await night();
  const hoda = await phone(browser);
  await hoda.goto("/t/n1");
  const uid = await signInAs(hoda, HODA);
  await linkPlayer(uid, "p7");
  await join(hoda).getByRole("button", { name: "Join", exact: true }).click();
  await expect(join(hoda)).toContainText("You've asked to join");
  // The teams are partly made, without them: the app knows who they are, so it doesn't ask.
  await patch("tournaments/n1/teams/A1", { playerIds: ["p1", "p2"] });
  await expect(hoda.locator(".match").first()).toContainText("Adam Nabil");
  await expect(hoda.getByLabel("Pick your name")).toHaveCount(0);
  await expect.poll(() => request("p7")).toBe("applied");
  await join(hoda).getByRole("button", { name: "Take it back" }).click();
  await expect.poll(() => request("p7")).toBe(null);
  await join(hoda).getByRole("button", { name: "Join", exact: true }).click();

  await signIn(page);
  await page.getByRole("link", { name: "1 player asked to join Friday Padel" }).click();
  await expect(registration(page)).toContainText("Hoda Nabil");
  await registration(page).getByRole("button", { name: "Confirm Hoda Nabil" }).click();
  await expect(join(hoda)).toContainText("You're on the list");
  await expect.poll(() => request("p7")).toBe(null);

  await join(hoda).getByRole("button", { name: "I can't play" }).click();
  await join(hoda).getByRole("button", { name: "Give up my place" }).click();
  await expect(join(hoda)).toContainText("You gave up your place");
  await expect.poll(() => entry("p7")).toBeNull();
  await expect(registration(page)).toContainText("Gave up their place: Hoda Nabil");
  await join(hoda).getByRole("button", { name: "Ask again" }).click();
  await expect(registration(page).getByRole("button", { name: "Confirm Hoda Nabil" })).toBeVisible();

  // Declined: gone from the queue, and they can't ask again. Still one tap to change your mind.
  await registration(page).getByRole("button", { name: "Decline Hoda Nabil" }).click();
  await expect(join(hoda)).toContainText("There's no place for you this night");
  await expect(join(hoda).getByRole("button")).toHaveCount(0);
  await registration(page).getByText("1 declined").click();
  await registration(page).getByRole("button", { name: "Confirm Hoda Nabil" }).click();
  await expect(join(hoda)).toContainText("You're on the list");
  // Paid: they talk to an organizer instead.
  await page.getByRole("button", { name: "Not paid: Hoda Nabil" }).click();
  await expect(join(hoda)).toContainText("you've paid");
  await expect(join(hoda).getByRole("button")).toHaveCount(0);
  await hoda.context().close();
});

test("a full night: people wait in the order they asked, and an organizer picks who gets the free place", async ({ page, browser, omar }) => {
  expect(omar).toBeTruthy();
  await night({ onList: 16 });
  const hoda = await phone(browser);
  await hoda.goto("/t/n1");
  await expect(join(hoda)).toContainText("The list is full");
  const uid = await signInAs(hoda, HODA);
  await linkPlayer(uid, "p17");
  await linkPlayer("someone", "p20", { side: "left", gender: "f" });
  await askedFor("n1", "p20", "someone", new Date(Date.now() - 3_600_000));
  await join(hoda).getByRole("button", { name: "Join the waiting list" }).click();
  await expect(join(hoda)).toContainText("You're on the waiting list");
  await signIn(page);
  await page.goto("/t/n1#teams");
  await expect(registration(page)).toContainText("The list is full");
  await expect(registration(page).locator(".ask-row")).toHaveText([/Karim Samir.*Left · Female/, /Hoda Samir.*Right · Male/]);
  await page.getByRole("button", { name: "Take Adam Nabil off the list" }).click();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(registration(page)).toContainText("1 place left");
  await expect.poll(async () => (await list("tournaments/n1/entries")).length).toBe(15); // nobody moves up by themselves
  await hoda.context().close();
});

test("an organizer opens and closes registration, and guests only see it while it's open", async ({ page, browser, omar }) => {
  expect(omar).toBeTruthy();
  await night({ open: false });
  const guest = await phone(browser);
  await guest.goto("/t/n1");
  await expect(guest.getByText("Teams aren't made yet")).toBeVisible();
  await expect(join(guest)).toHaveCount(0);
  await signIn(page);
  await page.goto("/t/n1#teams");
  await registration(page).getByRole("button", { name: "Open registration" }).click();
  await expect(join(guest)).toContainText("13 places left");
  await expect.poll(async () => (await read("tournaments/n1")).registration).toBe("open");
  await registration(page).getByRole("button", { name: "Close registration" }).click();
  await expect(join(guest)).toHaveCount(0);
  await expect.poll(async () => (await read("tournaments/n1")).registration).toBeUndefined();
  await guest.context().close();
});

test("the Players page: approve as someone else, a name that's taken, and saying no", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await put({
    "accounts/u1": askDoc({ email: "adm@example.com", displayName: "Adm", name: "Adam Nabeel", askedAt: new Date(1000) }),
    "accounts/u2": askDoc({ email: "dina@example.com", displayName: "Dina", name: "Dina Nabil", gender: "f", side: "both", askedAt: new Date(2000) }),
    "accounts/u3": askDoc({ email: "spam@example.com", displayName: "Free Prizes", name: "Click Here", askedAt: new Date(3000) }),
    "accounts/u4": askDoc({ email: "new@example.com", displayName: "Newcomer", name: "Tarek Fahmy", askedAt: new Date(4000) }),
  });
  await signIn(page);
  await page.goto("/players");
  const who = (name: string) => page.getByRole("group", { name, exact: true });
  await expect(page.getByRole("heading", { name: "4 accounts waiting" })).toBeVisible();
  // Not who they typed.
  await who("Adm").getByRole("button", { name: "Change" }).click();
  await who("Adm").getByLabel("Who is this?").fill("adam nab");
  await who("Adm").getByRole("button", { name: "Adam Nabil" }).click();
  await who("Adm").getByRole("button", { name: "Approve", exact: true }).click();
  await expect(who("Adm")).toHaveCount(0);
  await expect.poll(() => read("players/p1")).toMatchObject({ uid: "u1", name: "Adam Nabil" });
  // A "new" name that's already a player.
  await expect(who("Dina")).toContainText("Dina Nabil is already a player");
  await who("Dina").getByRole("button", { name: "It's them" }).click();
  await who("Dina").getByRole("button", { name: "Approve", exact: true }).click();
  await expect(who("Dina")).toHaveCount(0);
  await expect.poll(() => read("players/p3")).toMatchObject({ uid: "u2", side: "both" });
  // A stranger.
  await who("Free Prizes").getByRole("button", { name: "Don't approve" }).click();
  await who("Free Prizes").getByRole("button", { name: "Don't approve" }).last().click();
  await expect(who("Free Prizes")).toHaveCount(0);
  await expect.poll(() => read("accounts/u3")).toMatchObject({ status: "refused" });
  // Really new.
  await who("Newcomer").getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText("Tarek Fahmy is approved")).toBeVisible();
  expect((await list("players")).filter((p) => p.name === "Tarek Fahmy")).toHaveLength(1);
  expect((await list("players"))).toHaveLength(31);
});

test("a night that's over isn't coming up any more on a player's own page", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedNight("ny", { name: "New Year", date: "2026-12-31", teams: true, paid: ["p7"] });
  await page.clock.setFixedTime(new Date("2027-01-01T00:30:00+02:00")); // running late, past midnight
  await page.goto("/t/ny");
  await linkPlayer(await signInAs(page, HODA), "p7");
  await page.goto("/");
  const coming = page.getByRole("region", { name: "Coming up" });
  await expect(coming).toContainText("New Year");
  await expect(coming).toContainText("You're on the list, and you've paid");
  await patch("tournaments/ny", { finalizedAt: 1 });
  await expect(coming).toContainText("No nights to join yet");
  await expect(coming.locator(".titem")).toHaveCount(0);
});

test("an organizer fills in a player's side and male or female, and disconnects an account", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await linkPlayer("u9", "p2");
  await signIn(page);
  await page.goto("/players");
  await page.getByRole("button", { name: "Edit Adam Nabil" }).click();
  await page.getByRole("button", { name: "Edit details" }).click();
  await page.getByRole("button", { name: "Both sides" }).click();
  await page.getByRole("button", { name: "Male", exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".prow", { hasText: "Adam Nabil" })).toContainText("Both sides · Male");
  await expect.poll(() => read("players/p1")).toMatchObject({ side: "both" });
  expect(await read("playerPrivate/p1")).toEqual({ gender: "m" });
  await page.getByRole("button", { name: "Edit Basel Nabil" }).click();
  await expect(page.getByRole("button", { name: "Delete Basel Nabil" })).toHaveCount(0);
  await page.getByRole("button", { name: "Disconnect account" }).click();
  await page.getByRole("button", { name: "Disconnect", exact: true }).click();
  await expect(page.getByRole("button", { name: "Delete Basel Nabil" })).toBeVisible();
  await expect.poll(() => read("accounts/u9")).toBeNull();
  expect(await read("players/p2")).toMatchObject({ uid: null, name: "Basel Nabil" });
});

test("from the Players page: someone who came from a night goes on its list in the same tap, or waits their turn", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await night();
  await put({
    "accounts/u1": askDoc({ email: "a@example.com", displayName: "Aya", name: "Aya Fathy", gender: "f", tid: "n1", askedAt: new Date(1000) }),
    "accounts/u2": askDoc({ email: "b@example.com", displayName: "Bassem", playerId: "p9", tid: "n1", askedAt: new Date(2000) }),
  });
  await signIn(page);
  await page.goto("/players");
  await expect(page.getByRole("group", { name: "Aya" })).toContainText("Wants to play Friday Padel");
  await page.getByRole("group", { name: "Aya" }).getByRole("button", { name: "Approve and add to Friday Padel" }).click();
  await expect(page.getByText("Aya Fathy is approved and on the list")).toBeVisible();
  await page.getByRole("group", { name: "Bassem" }).getByRole("button", { name: "Approve only" }).click();
  await expect(page.getByText("Jana Nabil is approved")).toBeVisible();
  const aya = (await list("players")).find((p) => p.name === "Aya Fathy")!;
  expect(await entry(aya.id)).toMatchObject({ paid: false });
  expect(await entry("p9")).toBeNull();
  expect(await request("p9")).toBe("applied");
});

test("someone gives up their place while they're being put on a team: the organizer sees it and sorts it out", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await night();
  await linkPlayer("u7", "p17");
  await patch("tournaments/n1/teams/A1", { playerIds: ["p17", "p1"] });
  await put({ "tournaments/n1/applications/p17": { uid: "u7", clubId: "x3", tid: "n1", status: "left", askedAt: new Date() } });
  await signIn(page);
  await page.goto("/t/n1#teams");
  await expect(registration(page)).toContainText("Hoda Samir gave up their place, and is still on A1.");
  await registration(page).getByRole("button", { name: "Take them off A1" }).click();
  await expect(registration(page)).toContainText("Gave up their place: Hoda Samir");
  await expect.poll(async () => (await read("tournaments/n1/teams/A1")).playerIds).toEqual(["p1"]);
});

test("an organizer can be a player too, from the account menu", async ({ page, omar }) => {
  await linkPlayer(omar, "p1", { side: "left" });
  await night({ open: false });
  await signIn(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("link", { name: "Your player profile" }).click();
  await expect(page.getByRole("heading", { name: "Adam Nabil" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Friday Padel/ })).toContainText("You're on the list");
  await expect(page.getByRole("button", { name: "Left", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Tournaments", exact: true })).toBeVisible();
});

test("sign up from Home: wait, fix it when it isn't approved, then their own page", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await night();
  await seedNight("closed", { name: "Not Open Yet", date: soon });
  await page.goto("/");
  const uid = await signInAs(page, HODA);
  await expect(page.getByRole("heading", { name: "Play with us" })).toBeVisible();
  await page.getByLabel("Your name").fill("Hoda Fathy");
  await page.getByRole("button", { name: /Add “Hoda Fathy” as a new player/ }).click();
  await page.getByRole("button", { name: "Female" }).click();
  await page.getByRole("button", { name: "Both sides" }).click();
  await page.getByRole("button", { name: "Send to the organizers" }).click();
  await expect(page.getByText("An organizer is checking your account")).toBeVisible();
  await expect(page.getByText("Friday Padel")).toHaveCount(0); // nights are for approved players
  await expect.poll(() => read(`accounts/${uid}`)).toMatchObject({ name: "Hoda Fathy", playerId: null, tid: null });
  await patch(`accounts/${uid}`, { status: "refused", decidedBy: "omar" });
  await expect(page.getByText("An organizer didn't approve your account")).toBeVisible();
  await page.getByRole("button", { name: "Remove Hoda Fathy" }).click();
  await page.getByLabel("Your name").fill("hoda");
  await page.getByRole("button", { name: "Hoda Nabil" }).click();
  await page.getByRole("button", { name: "Send to the organizers" }).click();
  await expect(page.getByText("An organizer is checking your account")).toBeVisible();

  await linkPlayer(uid, "p7", { gender: "f", side: "both" });
  await expect(page.getByRole("heading", { name: "Hoda Nabil" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Friday Padel/ })).toContainText("Open to join");
  await expect(page.getByText("Not Open Yet")).toHaveCount(0);
  await page.getByRole("button", { name: "Left", exact: true }).click();
  await expect.poll(async () => (await read("players/p7")).side).toBe("left");
  await page.getByRole("button", { name: "Male", exact: true }).click();
  await expect.poll(() => read("playerPrivate/p7")).toEqual({ gender: "m" });
  await page.getByRole("link", { name: /Friday Padel/ }).click();
  await join(page).getByRole("button", { name: "Join", exact: true }).click();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("link", { name: /Friday Padel/ })).toContainText("You asked to join");
});

test("an organizer signing in on a new phone isn't offered a place while the app finds out who they are", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await night();
  await page.goto("/t/n1");
  await expect(join(page).getByRole("button", { name: "Sign in to join" })).toBeVisible();
  await page.evaluate(() => {
    new MutationObserver(() => { if ([...document.querySelectorAll(".join button")].some((b) => b.textContent === "Join")) (window as any).offered = true; })
      .observe(document, { childList: true, subtree: true, characterData: true });
  });
  await signInAs(page, { email: "omar@example.com", name: "Omar Test" });
  await expect(page.getByRole("button", { name: "Edit details" })).toBeVisible();
  await expect(join(page)).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).offered ?? false)).toBe(false);
});

test("closing registration doesn't lose the people already waiting", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await night({ open: false });
  await linkPlayer("u8", "p20");
  await askedFor("n1", "p20", "u8");
  await signIn(page);
  await page.getByRole("link", { name: "1 player asked to join Friday Padel" }).click();
  await expect(registration(page)).toContainText("Closed");
  await registration(page).getByRole("button", { name: "Confirm Karim Samir" }).click();
  await expect(page.locator(".np-list")).toContainText("Karim Samir");
});

test("the 12-team cup takes registrations the same way", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await seedCup("c1", soon);
  await signIn(page);
  await page.goto("/t/c1#teams");
  await registration(page).getByRole("button", { name: "Open registration" }).click();
  await expect(registration(page)).toContainText("The list is full"); // 24 of 24
  await expect.poll(async () => (await read("tournaments/c1")).registration).toBe("open");
});

test("with no signal, nobody is told to sign up when the phone just doesn't know them", async ({ page, context, omar }) => {
  expect(omar).toBeTruthy();
  await night();
  await page.goto("/t/n1");
  await signInAs(page, HODA);
  await expect(join(page).getByRole("button", { name: "Join" })).toBeVisible(); // the server says: no account
  await goOffline(context);
  await page.goto("/");
  await expect(page.getByText("Connect to the internet to see your account")).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0);
});

test("balanced teams put a right with a left, and the team boxes show sides", async ({ page, omar }) => {
  expect(omar).toBeTruthy();
  await night({ onList: 16, open: false });
  for (let i = 1; i <= 16; i++) await patch(`players/p${i}`, { side: i <= 7 ? "right" : i <= 14 ? "left" : "both" });
  await signIn(page);
  await page.goto("/t/n1#teams");
  await expect(page.locator(".night-players")).toContainText("7 right · 7 left · 2 both sides");
  await page.getByRole("button", { name: "Make balanced teams" }).click();
  await expect(page.locator(".seat").first()).toContainText(/Right|Left|Both sides/);
  await expect(page.locator(".teamcols")).not.toContainText("Both play");
  // Two rights by hand: allowed, and said.
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Throw away" }).click();
  await page.getByRole("button", { name: "Edit teams" }).click();
  await page.locator("#player-A1-1").fill("adam nab");
  await page.getByRole("button", { name: /^Adam Nabil/ }).click();
  await page.locator("#player-A1-2").fill("basel nab");
  await page.getByRole("button", { name: /^Basel Nabil/ }).click();
  await expect(page.locator(".seat").first()).toContainText("Both play right");
});
