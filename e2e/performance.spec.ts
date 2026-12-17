import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const CODEFORCES_PROFILE = {
  platform: "codeforces",
  handle: "tourist",
  profileUrl: "https://codeforces.com/profile/tourist",
  rating: 3200,
  maxRating: 3500,
  rankTitle: "Legendary Grandmaster",
  contestsCount: 2,
  history: [
    {
      contestName: "Codeforces Round 981 (Div. 2)",
      date: "2026-12-01T12:00:00.000Z",
      rank: 100,
      rating: 3140,
      delta: 60,
    },
    {
      contestName: "Codeforces Round 982 (Div. 2)",
      date: "2026-12-10T12:00:00.000Z",
      rank: 50,
      rating: 3200,
      delta: 60,
    },
    {
      contestName: "Codeforces Round 983 (Div. 2)",
      date: "2026-12-15T12:00:00.000Z",
      rank: 20,
      rating: 3220,
      delta: 20,
    },
  ],
  tagStats: { dp: 4, graphs: 2, greedy: 1 },
  capabilities: { ratingHistory: true, tags: true },
};

const ATCODER_PROFILE = {
  platform: "atcoder",
  handle: "tourist",
  profileUrl: "https://atcoder.jp/users/tourist",
  rating: 1900,
  maxRating: 1950,
  rankTitle: "Blue",
  contestsCount: 1,
  history: [
    {
      contestName: "AtCoder Beginner Contest 410",
      date: "2026-12-05T12:00:00.000Z",
      rank: 12,
      rating: 1900,
      delta: 20,
    },
  ],
  tagStats: {},
  capabilities: { ratingHistory: true, tags: false },
};

const LEETCODE_PROFILE = {
  platform: "leetcode",
  handle: "neal",
  profileUrl: "https://leetcode.com/u/neal/",
  rating: 1650.5,
  maxRating: 1700,
  rankTitle: "Top 4.6%",
  contestsCount: 2,
  history: [
    {
      contestName: "Weekly Contest 400",
      date: "2026-11-30T12:00:00.000Z",
      rank: 300,
      rating: 1600.5,
      delta: 0,
    },
    {
      contestName: "Weekly Contest 405",
      date: "2026-12-12T12:00:00.000Z",
      rank: 250,
      rating: 1650.5,
      delta: 50,
    },
  ],
  tagStats: { "Dynamic Programming": 5, Array: 8 },
  difficulties: { All: 300, Easy: 120, Medium: 150, Hard: 30 },
  topPercentage: 4.56,
  globalRanking: 12345,
  capabilities: { ratingHistory: true, tags: true },
};

const PROFILES: Record<string, unknown> = {
  "codeforces:tourist": CODEFORCES_PROFILE,
  "atcoder:tourist": ATCODER_PROFILE,
  "leetcode:neal": LEETCODE_PROFILE,
};

async function mockPerformanceApi(
  page: Page,
  options: { ghostFailsFirst?: boolean } = {},
) {
  const calls: string[] = [];
  let ghostCalls = 0;

  await page.route("**/api/performance**", async (route) => {
    const url = new URL(route.request().url());
    const platform = url.searchParams.get("platform") ?? "";
    const handle = (url.searchParams.get("handle") ?? "").trim().toLowerCase();
    calls.push(`${platform}:${handle}`);

    if (platform === "codeforces" && handle === "ghost") {
      ghostCalls += 1;
      if (!options.ghostFailsFirst || ghostCalls > 1) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            ok: true,
            profile: {
              ...CODEFORCES_PROFILE,
              handle: "ghost",
              profileUrl: "https://codeforces.com/profile/ghost",
              rating: 1400,
              maxRating: 1450,
              rankTitle: "Specialist",
              contestsCount: 1,
              history: [
                {
                  contestName: "Codeforces Round 900 (Div. 3)",
                  date: "2026-12-08T12:00:00.000Z",
                  rank: 400,
                  rating: 1400,
                  delta: 15,
                },
              ],
              tagStats: { implementation: 3 },
            },
          }),
        });
        return;
      }

      await route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          errorType: "not_found",
          error: "Handle not found on Codeforces.",
        }),
      });
      return;
    }

    const profile = PROFILES[`${platform}:${handle}`];
    if (profile) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, profile, cached: false, stale: false }),
      });
      return;
    }

    await route.fulfill({
      status: 502,
      contentType: "application/json",
      body: JSON.stringify({
        ok: false,
        errorType: "unavailable",
        error: "Could not reach that platform. Try again shortly.",
      }),
    });
  });

  return calls;
}

async function overflowPx(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

test.describe("multi-platform performance tracker", () => {
  test("adds handles, renders charts, stats, insights, and updates the share URL", async ({
    page,
  }) => {
    await mockPerformanceApi(page);
    await page.goto("/performance");

    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Multi-Platform Performance",
    );
    await expect(page.getByText("One handle. Every rating.").first()).toBeVisible();
    await expect(page.getByText(/Sign in to save handles on your profile/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: "One handle. Every rating." })).toBeVisible();

    await page.locator("#performance-handle").fill("tourist");
    await page.getByRole("button", { name: "Add handle" }).click();

    await expect(page.getByRole("heading", { level: 3, name: "tourist" }).first()).toBeVisible();
    await expect(page.getByText("3200").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Combined snapshot" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Rating progress" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Contest activity" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Performance insights" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Strengths" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Practice gaps" })).toBeVisible();
    await expect(page.getByRole("img", { name: /Normalized rating progress/i })).toBeVisible();
    await expect(page.getByRole("img", { name: /Contest activity/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /CSCosmos: Array Visualizer/i }).first()).toBeVisible();
    const cfCard = page.locator("article", { hasText: "tourist" }).first();
    await expect(cfCard.getByText("Codeforces Round 983 (Div. 2)").first()).toBeVisible();

    const chartTableToggle = page.getByRole("button", {
      name: "Show rating data table",
    });
    await chartTableToggle.click();
    await expect(page.getByRole("table", { name: /Rating history data/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Hide rating data table" })).toBeVisible();

    await expect(page).toHaveURL(/codeforces=tourist/);

    await page.locator("#performance-platform").selectOption("atcoder");
    await page.locator("#performance-handle").fill("tourist");
    await page.getByRole("button", { name: "Add handle" }).click();

    await expect(page).toHaveURL(/atcoder=tourist/);
    await expect(page).toHaveURL(/codeforces=tourist/);
    await expect(page.locator("article")).toHaveCount(2);
    const atcoderCard = page.locator("article", { hasText: "AtCoder" }).first();
    await expect(atcoderCard.getByText("AtCoder Beginner Contest 410").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy share link" })).toBeVisible();
  });

  test("restores handles from the share URL and keeps recent handles in localStorage", async ({
    page,
  }) => {
    const calls = await mockPerformanceApi(page);
    await page.goto("/performance?codeforces=tourist&leetcode=neal");

    await expect(page.locator("article")).toHaveCount(2);
    const leetcodeCard = page.locator("article", { hasText: "LeetCode" }).first();
    await expect(leetcodeCard.getByText("1650.5").first()).toBeVisible();
    await expect(leetcodeCard.getByText("Top 4.6%").first()).toBeVisible();
    await expect(page.getByText("Dynamic programming").first()).toBeVisible();
    await expect(page).toHaveURL(/codeforces=tourist/);
    await expect(page).toHaveURL(/leetcode=neal/);
    expect(calls).toEqual(["codeforces:tourist", "leetcode:neal"]);

    const stored = await page.evaluate(() =>
      window.localStorage.getItem("contestradar:performance:recent:v1"),
    );
    expect(stored).toContain("tourist");
    expect(stored).toContain("neal");

    await page.goto("/performance");
    await expect(page.getByRole("button", { name: /Add Codeforces handle tourist/i })).toBeVisible();
    await page.getByRole("button", { name: /Add Codeforces handle tourist/i }).click();
    await expect(page.locator("article")).toHaveCount(1);
    await expect(page.getByText("3200").first()).toBeVisible();
  });

  test("validates an invalid handle locally without calling the API", async ({
    page,
  }) => {
    const calls = await mockPerformanceApi(page);
    await page.goto("/performance");

    await page.locator("#performance-handle").fill("bad handle!");
    await page.getByRole("button", { name: "Add handle" }).click();

    await expect(page.locator("#performance-add-error")).toContainText(
      "Enter a valid Codeforces handle",
    );
    expect(calls).toHaveLength(0);
    await expect(page.locator("article")).toHaveCount(0);
  });

  test("shows a per-platform error card with Retry and Remove, then recovers", async ({
    page,
  }) => {
    await mockPerformanceApi(page, { ghostFailsFirst: true });
    await page.goto("/performance");

    await page.locator("#performance-handle").fill("ghost");
    await page.getByRole("button", { name: "Add handle" }).click();

    const card = page.locator("article", { hasText: "ghost" });
    await expect(card).toBeVisible();
    await expect(card.getByRole("alert")).toContainText(
      "Handle not found on Codeforces.",
    );
    await expect(page).toHaveURL(/codeforces=ghost/);

    await card.getByRole("button", { name: "Retry" }).click();
    await expect(card.getByText("1400").first()).toBeVisible();
    await expect(card.getByText("Specialist").first()).toBeVisible();
    await expect(card.getByText("Codeforces Round 900 (Div. 3)").first()).toBeVisible();

    await card.getByRole("button", { name: "Remove" }).click();
    await expect(page.locator("article")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "One handle. Every rating." })).toBeVisible();
    await expect(page).toHaveURL(/\/performance$/);
  });

  test("fits a 390px mobile viewport without horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockPerformanceApi(page);
    await page.goto("/performance?codeforces=tourist&atcoder=tourist&leetcode=neal");

    await expect(page.locator("article")).toHaveCount(3);
    await expect(page.getByText("Combined snapshot")).toBeVisible();
    await expect(page.getByRole("img", { name: /Normalized rating progress/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Practice gaps" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Performance insights" })).toBeVisible();

    expect(await overflowPx(page)).toBeLessThanOrEqual(1);

    await page.getByRole("button", { name: "90 days" }).click();
    await expect(page.getByRole("button", { name: "90 days" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(await overflowPx(page)).toBeLessThanOrEqual(1);

    await page.getByRole("button", { name: "Show activity data table" }).click();
    await expect(page.getByRole("table", { name: /Contest counts/i })).toBeVisible();
    expect(await overflowPx(page)).toBeLessThanOrEqual(1);
  });
});
