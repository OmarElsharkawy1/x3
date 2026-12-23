import { readFileSync } from "node:fs";
import { expect, goOffline, list, put, seedNight, signIn, test } from "./fixtures";

test("the owner downloads a complete backup, and offline is told why it can't", async ({ page, context, omar }) => {
  await seedNight("n1", { date: "2026-12-24", teams: true, paid: ["p1"], scores: { "A-r0-0": [5, 2] } });
  await put({
    "clubs/x3/money/n1": { tournamentName: "Test Night", date: "2026-12-24", fee: 300 },
    "clubs/other": { name: "Other", ownerUid: "someone" },
    "tournaments/theirs": { clubId: "other", name: "Not ours", date: "2026-12-24" },
    "players/p1/ratingEvents/n1_A-r0-0": { tid: "n1", clubId: "x3", date: "2026-12-24", delta: 4 },
    "players/p1/ratingEvents/theirs_A-r0-0": { tid: "theirs", clubId: "other", date: "2026-12-24", delta: 9 },
  });
  await signIn(page);
  await page.goto("/admins");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download a backup" }).click()]);
  expect(file.suggestedFilename()).toMatch(/^X3-backup-\d{4}-\d\d-\d\d\.json$/);
  const { documents: d } = JSON.parse(readFileSync(await file.path(), "utf8"));
  expect(d["tournaments/n1/matches/A-r0-0"]).toMatchObject({ score1: 5, score2: 2 });
  expect(d["tournaments/n1/entries/p1"]).toMatchObject({ paid: true });
  expect(d["clubs/x3/money/n1"]).toMatchObject({ fee: 300 });
  expect(d[`clubs/x3/admins/${omar}`]).toMatchObject({ role: "owner" });
  expect(d["players/p1/ratingEvents/n1_A-r0-0"]).toMatchObject({ delta: 4 });
  const under = (p: string) => Object.keys(d).filter((k) => k.startsWith(p)).length;
  expect([under("tournaments/n1/matches/"), under("tournaments/n1/teams/")]).toEqual([(await list("tournaments/n1/matches")).length, 10]);
  expect(Object.keys(d).filter((k) => /^players\/[^/]+$/.test(k))).toHaveLength(30);
  expect(Object.keys(d).filter((k) => /other|theirs/.test(k))).toEqual([]); // nothing of another club

  await goOffline(context);
  await page.reload();
  await page.getByRole("button", { name: "Download a backup" }).click();
  await expect(page.getByText("Couldn't make the backup.")).toBeVisible();
});
