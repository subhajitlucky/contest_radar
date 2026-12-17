import { expect, test, type Page } from "@playwright/test";

const CHECKLIST_KEY = "contestradar:copilot:checklist:v1";
const UPSOLVE_KEY = "contestradar:copilot:upsolve:v1";

function isoFromNow(hours: number): string {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

function mockContest(overrides: {
  id: number;
  name: string;
  platformKey: "codeforces" | "atcoder";
  platform: "Codeforces" | "AtCoder";
  type: string;
  startHours: number;
}) {
  const startTime = isoFromNow(overrides.startHours);
  const endTime = isoFromNow(overrides.startHours + 2);
  return {
    id: overrides.id,
    name: overrides.name,
    platform: overrides.platform,
    platformKey: overrides.platformKey,
    startTime,
    endTime,
    duration: 120,
    type: overrides.type,
    url: "https://example.com/contest",
    phase: "BEFORE",
    isRegistrationOpen: true,
  };
}

const CONTESTS = [
  mockContest({
    id: 1000,
    name: "Codeforces Round 1000 (Div. 2)",
    platformKey: "codeforces",
    platform: "Codeforces",
    type: "Div. 2",
    startHours: 36,
  }),
  mockContest({
    id: 1001,
    name: "Codeforces Round 1001 (Div. 1)",
    platformKey: "codeforces",
    platform: "Codeforces",
    type: "Div. 1",
    startHours: 24,
  }),
  mockContest({
    id: 410,
    name: "AtCoder Beginner Contest 410",
    platformKey: "atcoder",
    platform: "AtCoder",
    type: "ABC",
    startHours: 60,
  }),
];

function mockRating() {
  const nowSec = Math.floor(Date.now() / 1000);
  const day = 24 * 60 * 60;
  return {
    ok: true,
    profile: {
      handle: "mockuser",
      rating: 1542,
      maxRating: 1602,
      rank: "specialist",
      maxRank: "expert",
      avatar: null,
      country: "India",
      organization: null,
      contribution: 10,
      friends: 5,
    },
    stats: { contests: 14, bestRank: 420, maxDelta: 88 },
    history: [
      {
        contestId: 981,
        contestName: "Codeforces Round 981 (Div. 2)",
        rank: 2200,
        timestamp: nowSec - 12 * day,
        oldRating: 1500,
        newRating: 1530,
        delta: 30,
      },
      {
        contestId: 982,
        contestName: "Codeforces Round 982 (Div. 2)",
        rank: 2500,
        timestamp: nowSec - 7 * day,
        oldRating: 1530,
        newRating: 1515,
        delta: -15,
      },
      {
        contestId: 983,
        contestName: "Codeforces Round 983 (Div. 2)",
        rank: 1000,
        timestamp: nowSec - 2 * day,
        oldRating: 1515,
        newRating: 1542,
        delta: 27,
      },
    ],
  };
}

async function mockSchedule(page: Page) {
  await page.route("**/api/contests**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: CONTESTS,
        timestamp: new Date().toISOString(),
        count: CONTESTS.length,
      }),
    });
  });
}

test.describe("contest copilot", () => {
  test("renders hero, form, and preview without calling the rating API", async ({
    page,
  }) => {
    let ratingCalls = 0;
    await mockSchedule(page);
    await page.route("**/api/rating**", async (route) => {
      ratingCalls += 1;
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "unexpected rating call" }),
      });
    });

    await page.goto("/copilot");

    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toContainText("Contest Copilot");
    await expect(heading).toContainText("Your next rating climb, planned.");
    await expect(page.getByLabel("Codeforces handle")).toBeVisible();
    await expect(page.getByRole("button", { name: "Build my plan" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "From handle to habit in one page." })).toBeVisible();
    await expect(page.getByText(/Guidance, not official/i)).toBeVisible();
    expect(ratingCalls).toBe(0);
  });

  test("validates an invalid handle locally without a network request", async ({
    page,
  }) => {
    let ratingCalls = 0;
    await mockSchedule(page);
    await page.route("**/api/rating**", async (route) => {
      ratingCalls += 1;
      await route.fulfill({ status: 500, body: "{}" });
    });

    await page.goto("/copilot");
    await page.getByLabel("Codeforces handle").fill("bad handle!");
    await page.getByRole("button", { name: "Build my plan" }).click();

    await expect(page.locator("#copilot-handle-error")).toContainText(
      "Enter a valid Codeforces handle",
    );
    expect(ratingCalls).toBe(0);
  });

  test("fits a narrow mobile viewport without horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mockSchedule(page);
    await page.route("**/api/rating**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(mockRating()),
      });
    });

    const overflowPx = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );

    await page.goto("/copilot");
    await expect(page.getByLabel("Codeforces handle")).toBeVisible();
    expect(await overflowPx()).toBeLessThanOrEqual(1);

    await page.getByLabel("Codeforces handle").fill("mockuser");
    await page.getByRole("button", { name: "Build my plan" }).click();
    await expect(
      page.getByRole("heading", { level: 2, name: "mockuser" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Post-contest recap." }),
    ).toBeVisible();
    expect(await overflowPx()).toBeLessThanOrEqual(1);
  });

  test("builds recommendations, weekly checklist, and recap from mocked APIs", async ({
    page,
  }) => {
    await mockSchedule(page);
    await page.route("**/api/rating**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(mockRating()),
      });
    });

    await page.goto("/copilot");
    await page.getByLabel("Codeforces handle").fill("mockuser");
    await page.getByRole("button", { name: "Build my plan" }).click();

    await expect(
      page.getByRole("heading", { level: 2, name: "mockuser" }),
    ).toBeVisible();
    await expect(page.getByText("1542").first()).toBeVisible();

    await expect(
      page.getByRole("heading", { name: "Rounds worth your time." }),
    ).toBeVisible();
    await expect(page.getByText("Codeforces Round 1000 (Div. 2)").first()).toBeVisible();
    await expect(page.getByText("AtCoder Beginner Contest 410").first()).toBeVisible();
    await expect(page.getByText("Skip for now — likely too advanced")).toBeVisible();
    await expect(page.getByText("Codeforces Round 1001 (Div. 1)").first()).toBeVisible();

    await expect(
      page.getByRole("heading", { name: "Weekly prep plan." }),
    ).toBeVisible();
    const progress = page.getByRole("progressbar", {
      name: "Weekly prep plan progress",
    });
    await expect(progress).toHaveAttribute("aria-valuenow", "0");

    const upsolveTask = page.getByRole("checkbox", {
      name: /Upsolve 2 problems from your last rated round/,
    });
    await upsolveTask.check();
    await expect(upsolveTask).toBeChecked();
    await expect(progress).toHaveAttribute("aria-valuenow", "1");

    const checklistRaw = await page.evaluate((key) => {
      return window.localStorage.getItem(key);
    }, CHECKLIST_KEY);
    expect(checklistRaw).toContain("mockuser:");
    expect(checklistRaw).toContain("upsolve");

    await expect(
      page.getByRole("heading", { name: "Post-contest recap." }),
    ).toBeVisible();
    await expect(page.getByText(/Rank #1000/).first()).toBeVisible();
    await expect(page.getByText("+27 points")).toBeVisible();

    const takeaway = page.getByRole("checkbox", {
      name: "Write a 2-line takeaway for the next round",
    });
    await takeaway.first().check();
    await expect(takeaway.first()).toBeChecked();

    const upsolveRaw = await page.evaluate((key) => {
      return window.localStorage.getItem(key);
    }, UPSOLVE_KEY);
    expect(upsolveRaw).toContain('"983"');
    expect(upsolveRaw).toContain("write-takeaway");

    await page.reload();
    await page.getByLabel("Codeforces handle").fill("mockuser");
    await page.getByRole("button", { name: "Build my plan" }).click();
    await expect(
      page.getByRole("heading", { level: 2, name: "mockuser" }),
    ).toBeVisible();
    await expect(
      page.getByRole("checkbox", {
        name: /Upsolve 2 problems from your last rated round/,
      }),
    ).toBeChecked();
    await expect(
      page.getByRole("checkbox", {
        name: "Write a 2-line takeaway for the next round",
      }).first(),
    ).toBeChecked();
  });
});
