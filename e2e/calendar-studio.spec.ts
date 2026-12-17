import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

function utcDayAt(daysFromNow: number, hourUtc: number): string {
  const date = new Date();
  date.setUTCHours(hourUtc, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + daysFromNow);
  return date.toISOString();
}

function sampleContests() {
  return [
    {
      id: "alpha",
      name: "Alpha Div. 2 Round",
      platform: "Codeforces",
      platformKey: "codeforces",
      startTime: utcDayAt(2, 12),
      endTime: utcDayAt(2, 14),
      duration: 120,
      type: "Div. 2",
      url: "https://codeforces.com/contest/alpha",
      phase: "BEFORE",
      isRegistrationOpen: true,
    },
    {
      id: "beta",
      name: "Beta Weekly Contest",
      platform: "LeetCode",
      platformKey: "leetcode",
      startTime: utcDayAt(2, 13),
      endTime: utcDayAt(2, 15),
      duration: 120,
      type: "Weekly",
      url: "https://leetcode.com/contest/beta/",
      phase: "BEFORE",
      isRegistrationOpen: true,
    },
    {
      id: "gamma",
      name: "Gamma Starters 200",
      platform: "CodeChef",
      platformKey: "codechef",
      startTime: utcDayAt(20, 12),
      endTime: utcDayAt(20, 14),
      duration: 120,
      type: "Starters",
      url: "https://www.codechef.com/contests",
      phase: "BEFORE",
      isRegistrationOpen: true,
    },
    {
      id: "delta",
      name: "Delta ABC 400",
      platform: "AtCoder",
      platformKey: "atcoder",
      startTime: utcDayAt(60, 12),
      endTime: utcDayAt(60, 14),
      duration: 120,
      type: "ABC",
      url: "https://atcoder.jp/contests/delta",
      phase: "BEFORE",
      isRegistrationOpen: true,
    },
    {
      id: "omega",
      name: "Omega Old Round",
      platform: "Codeforces",
      platformKey: "codeforces",
      startTime: utcDayAt(-2, 12),
      endTime: utcDayAt(-2, 14),
      duration: 120,
      type: "Div. 3",
      url: "https://codeforces.com/contest/omega",
      phase: "FINISHED",
      isRegistrationOpen: false,
    },
  ];
}

async function mockContests(page: Page) {
  const data = sampleContests();
  await page.route("**/api/contests", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data,
        timestamp: new Date().toISOString(),
        count: data.length,
      }),
    });
  });
}

test.describe("Calendar Studio", () => {
  test("renders, filters by platform and window, and restores saved preferences", async ({
    page,
  }) => {
    await mockContests(page);
    await page.goto("/calendar");

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /your schedule, on your terms\./i,
      })
    ).toBeVisible();
    await expect(page.getByText(/times in IST/i).first()).toBeVisible();

    const rows = page.locator("[data-contest-key]");
    const summary = page.getByRole("complementary", {
      name: "Export and summary",
    });

    await expect(rows).toHaveCount(3);
    await expect(page.getByText("Omega Old Round")).toHaveCount(0);
    await expect(summary).toContainText("3 rounds in view · 3 included");

    const codeforcesChip = page.locator(
      'button[data-platform="codeforces"][aria-pressed]'
    );
    await expect(codeforcesChip).toHaveAttribute("aria-pressed", "true");
    await expect(codeforcesChip).toContainText("1");

    await page.getByRole("button", { name: "90 days" }).click();
    await expect(rows).toHaveCount(4);
    await expect(summary).toContainText("4 rounds in view · 4 included");

    await page.getByRole("button", { name: "30 days" }).click();
    await expect(rows).toHaveCount(3);

    await codeforcesChip.click();
    await expect(codeforcesChip).toHaveAttribute("aria-pressed", "false");
    await expect(rows).toHaveCount(2);
    await expect(page.getByText("Alpha Div. 2 Round")).toHaveCount(0);
    await expect(summary).toContainText("2 rounds in view · 2 included");

    const feedUrl = page.getByLabel("Subscribe feed URL");
    await expect(feedUrl).toHaveValue(
      /^https?:\/\/.+\/api\/calendar\.ics\?platforms=leetcode,codechef,atcoder,hackerrank&days=30$/
    );

    // Reload: window and platform choices come back from localStorage.
    await page.reload();
    await expect(rows).toHaveCount(2);
    await expect(
      page.locator('button[data-platform="codeforces"][aria-pressed]')
    ).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByRole("button", { name: "30 days" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(page.getByLabel("Subscribe feed URL")).toHaveValue(
      /^https?:\/\/.+\/api\/calendar\.ics\?platforms=leetcode,codechef,atcoder,hackerrank&days=30$/
    );

    await page.getByRole("button", { name: "Select all" }).click();
    await expect(rows).toHaveCount(3);

    const betaRow = page.locator('[data-contest-key="leetcode:beta"]');
    await expect(
      betaRow.getByRole("link", { name: /view details for beta weekly contest/i })
    ).toHaveAttribute("href", "/contests/leetcode/beta");
    await expect(
      betaRow.getByRole("link", {
        name: /add beta weekly contest to google calendar/i,
      })
    ).toHaveAttribute("href", /^https:\/\/calendar\.google\.com\/calendar\/render\?/);
  });

  test("saved only reads local favorites and updates the empty state", async ({
    page,
  }) => {
    await mockContests(page);
    await page.goto("/calendar");

    const rows = page.locator("[data-contest-key]");
    await expect(rows).toHaveCount(3);

    await page.evaluate(() => {
      window.localStorage.setItem(
        "cr-favorites:v1",
        JSON.stringify(["codechef:gamma"])
      );
      window.dispatchEvent(new Event("cr-favorites-updated"));
    });

    const savedOnly = page.getByRole("button", { name: /saved only/i });
    await expect(savedOnly).toContainText("1");
    await savedOnly.click();
    await expect(savedOnly).toHaveAttribute("aria-pressed", "true");
    await expect(rows).toHaveCount(1);
    await expect(page.getByText("Gamma Starters 200")).toBeVisible();

    await page.getByRole("button", { name: "7 days" }).click();
    await expect(rows).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: /no saved rounds in this view/i })
    ).toBeVisible();

    await page.getByRole("button", { name: "Show all rounds" }).click();
    await expect(savedOnly).toHaveAttribute("aria-pressed", "false");
    await expect(rows).toHaveCount(2);
  });

  test("flags overlaps, resolves them, and exports only included rounds", async ({
    page,
  }) => {
    await mockContests(page);
    await page.goto("/calendar");

    const rows = page.locator("[data-contest-key]");
    const summary = page.getByRole("complementary", {
      name: "Export and summary",
    });

    await expect(rows).toHaveCount(3);
    const alphaRow = page.locator('[data-contest-key="codeforces:alpha"]');
    const betaRow = page.locator('[data-contest-key="leetcode:beta"]');
    const gammaRow = page.locator('[data-contest-key="codechef:gamma"]');

    await expect(alphaRow).toHaveAttribute("data-clashing", "true");
    await expect(betaRow).toHaveAttribute("data-clashing", "true");
    await expect(gammaRow).toHaveAttribute("data-clashing", "false");
    await expect(alphaRow).toContainText(
      "Overlaps with Beta Weekly Contest by 1h"
    );
    await expect(betaRow).toContainText(
      "Overlaps with Alpha Div. 2 Round by 1h"
    );
    await expect(summary).toContainText("1 clash");

    await summary
      .getByRole("button", { name: /skip clashing rounds/i })
      .click();
    await expect(page.locator('[data-clashing="true"]')).toHaveCount(0);
    await expect(summary).toContainText(
      "3 rounds in view · 2 included · 1 skipped"
    );
    await expect(alphaRow).toHaveAttribute("data-included", "true");
    await expect(betaRow).toHaveAttribute("data-included", "false");
    await expect(
      page.getByRole("checkbox", { name: /include beta weekly contest/i })
    ).not.toBeChecked();

    await page.getByRole("button", { name: "Include all" }).click();
    await expect(alphaRow).toHaveAttribute("data-clashing", "true");
    await expect(betaRow).toHaveAttribute("data-clashing", "true");

    await page
      .getByRole("checkbox", { name: /include alpha div\. 2 round/i })
      .uncheck();
    await expect(alphaRow).toHaveAttribute("data-included", "false");
    await expect(page.locator('[data-clashing="true"]')).toHaveCount(0);
    await expect(summary).toContainText(
      "3 rounds in view · 2 included · 1 skipped"
    );

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      summary.getByRole("button", { name: /download \.ics/i }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      /^contestradar-.+-30d\.ics$/
    );
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const ics = await readFile(downloadPath as string, "utf8");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("Beta Weekly Contest");
    expect(ics).toContain("Gamma Starters 200");
    expect(ics).not.toContain("Alpha Div. 2 Round");
    await expect(summary.getByRole("status")).toContainText(
      /Downloaded contestradar-.+-30d\.ics with 2 rounds\./
    );
  });

  test("shows an error state and retries the schedule request", async ({
    page,
  }) => {
    const data = sampleContests();
    let shouldFail = true;
    let calls = 0;

    await page.route("**/api/contests", async (route) => {
      calls += 1;
      if (shouldFail) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ success: false, error: "boom" }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data,
          timestamp: new Date().toISOString(),
          count: data.length,
        }),
      });
    });

    await page.goto("/calendar");

    const alert = page
      .getByRole("alert")
      .filter({ hasText: "Couldn't load the schedule." });
    await expect(alert).toContainText("Couldn't load the schedule.");
    await expect(alert).toContainText("status 500");
    await expect(
      page.getByRole("button", { name: /download \.ics/i })
    ).toBeDisabled();

    shouldFail = false;
    await alert.getByRole("button", { name: /try again/i }).click();
    await expect(page.locator("[data-contest-key]")).toHaveCount(3);
    expect(calls).toBeGreaterThanOrEqual(2);
  });

  test("fits a 390px viewport without horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockContests(page);
    await page.goto("/calendar");

    await expect(page.locator("[data-contest-key]")).toHaveCount(3);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /your schedule, on your terms\./i,
      })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /download \.ics/i })
    ).toBeVisible();

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
