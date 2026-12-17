import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const CHECKLIST_KEY = "contestradar:companion:checklists:v1";
const SNAPSHOT_KEY = "contestradar:companion:schedule:v1";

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
  durationHours?: number;
}) {
  const durationHours = overrides.durationHours ?? 2;
  return {
    id: overrides.id,
    name: overrides.name,
    platform: overrides.platform,
    platformKey: overrides.platformKey,
    startTime: isoFromNow(overrides.startHours),
    endTime: isoFromNow(overrides.startHours + durationHours),
    duration: durationHours * 60,
    type: overrides.type,
    url: "https://example.com/contest",
    phase: "BEFORE",
    isRegistrationOpen: true,
  };
}

function sampleContests() {
  return [
    mockContest({
      id: 1000,
      name: "Codeforces Round 1000 (Div. 2)",
      platformKey: "codeforces",
      platform: "Codeforces",
      type: "Div. 2",
      startHours: 3,
    }),
    mockContest({
      id: 410,
      name: "AtCoder Beginner Contest 410",
      platformKey: "atcoder",
      platform: "AtCoder",
      type: "ABC",
      startHours: 26,
    }),
  ];
}

async function mockSchedule(page: Page, data = sampleContests()) {
  await page.route("**/api/contests**", async (route) => {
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

test.describe("Contest Day Companion", () => {
  test("renders hero, now/next cards, agenda, checklist, install hint, and extras", async ({
    page,
  }) => {
    await mockSchedule(page);
    await page.goto("/companion");

    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Ready when the clock starts.",
    );
    await expect(page.getByText("Contest Day Companion").first()).toBeVisible();

    const nowNext = page.getByRole("region", {
      name: "Live and coming up.",
    });
    await expect(nowNext).toBeVisible();
    await expect(
      page.locator('[data-install-state="manual"]'),
    ).toContainText("Use your browser menu → Add to Home Screen");
    await expect(page.getByText("Times in IST").first()).toBeVisible();

    const nextCard = nowNext.locator('[data-contest-key="codeforces:1000"]');
    await expect(nextCard).toBeVisible();
    await expect(nextCard).toContainText("Codeforces Round 1000 (Div. 2)");
    await expect(nextCard).toContainText("Starts in");
    await expect(nextCard.locator('[data-countdown="codeforces:1000"]')).toHaveText(
      /\d/,
    );
    await expect(
      nextCard.getByRole("link", {
        name: "View contest: Codeforces Round 1000 (Div. 2)",
      }),
    ).toHaveAttribute("href", "/contests/codeforces/1000");
    await expect(
      nextCard.getByRole("link", { name: /Add .* to Google Calendar/ }),
    ).toHaveAttribute(
      "href",
      /^https:\/\/calendar\.google\.com\/calendar\/render\?/,
    );
    await expect(
      nextCard.getByRole("button", {
        name: "Download .ics for Codeforces Round 1000 (Div. 2)",
      }),
    ).toBeVisible();
    await expect(
      nextCard.getByRole("button", {
        name: "Copy link for Codeforces Round 1000 (Div. 2)",
      }),
    ).toBeVisible();

    const agenda = page.getByRole("region", { name: "Today & next 7 days" });
    await expect(agenda).toBeVisible();
    await expect(agenda.locator("[data-contest-key]")).toHaveCount(2);
    await expect(
      agenda.locator('[data-contest-key="atcoder:410"]'),
    ).toContainText("AtCoder Beginner Contest 410");
    await expect(
      agenda.getByRole("link", {
        name: "View details for AtCoder Beginner Contest 410",
      }),
    ).toHaveAttribute("href", "/contests/atcoder/410");

    const progress = page.getByRole("progressbar", {
      name: "Checklist progress for Codeforces Round 1000 (Div. 2)",
    });
    await expect(progress).toHaveAttribute("aria-valuenow", "0");
    await expect(
      page.getByRole("checkbox", {
        name: "Read the rules, scoring, and penalty format",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("checkbox", {
        name: "Pre-write DSU/segment tree templates",
      }),
    ).toBeVisible();

    await expect(
      page.getByRole("heading", {
        name: "Keep the signal after the round.",
      }),
    ).toBeVisible();
    const extras = page.getByRole("region", {
      name: "Keep the signal after the round.",
    });
    await expect(
      extras.getByRole("link", { name: /Calendar Studio/ }),
    ).toHaveAttribute("href", "/calendar");
    await expect(
      extras.getByRole("link", { name: /^Alerts/ }),
    ).toHaveAttribute("href", "/alerts");
    await expect(
      extras.getByRole("link", { name: /Contest Copilot/ }),
    ).toHaveAttribute("href", "/copilot");
    const extensionLink = extras.getByRole("link", {
      name: /Browser extension/,
    });
    await expect(extensionLink).toHaveAttribute(
      "href",
      "https://github.com/subhajitlucky/contest_radar/tree/main/extension",
    );
    await expect(extensionLink).toHaveAttribute("target", "_blank");
  });

  test("renders a live contest with an end countdown", async ({ page }) => {
    const live = mockContest({
      id: 2000,
      name: "Codeforces Round 2000 (Div. 3)",
      platformKey: "codeforces",
      platform: "Codeforces",
      type: "Div. 3",
      startHours: -0.5,
      durationHours: 2,
    });
    await mockSchedule(page, [live]);
    await page.goto("/companion");

    const nowNext = page.getByRole("region", { name: "Live and coming up." });
    const card = nowNext.locator('[data-contest-key="codeforces:2000"]');
    await expect(card).toBeVisible();
    await expect(card).toContainText("Live now");
    await expect(card).toContainText("Ends in");
    await expect(card.locator('[data-countdown="codeforces:2000"]')).toHaveText(
      /\d/,
    );
    await expect(
      page.getByRole("progressbar", {
        name: "Checklist progress for Codeforces Round 2000 (Div. 3)",
      }),
    ).toBeVisible();
  });

  test("persists checklist toggles and custom items across reloads", async ({
    page,
  }) => {
    await mockSchedule(page);
    await page.goto("/companion");

    const rules = page.getByRole("checkbox", {
      name: "Read the rules, scoring, and penalty format",
    });
    const progress = page.getByRole("progressbar", {
      name: "Checklist progress for Codeforces Round 1000 (Div. 2)",
    });
    await expect(progress).toHaveAttribute("aria-valuenow", "0");
    await rules.check();
    await expect(rules).toBeChecked();
    await expect(progress).toHaveAttribute("aria-valuenow", "17");

    await page
      .getByLabel("Add a custom item")
      .fill("Charge headphones");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(
      page.getByText('Added "Charge headphones" to the checklist.'),
    ).toBeAttached();

    const custom = page.getByRole("checkbox", { name: "Charge headphones" });
    await expect(custom).toBeVisible();
    await custom.check();
    await expect(custom).toBeChecked();
    await expect(progress).toHaveAttribute("aria-valuenow", "29");
    await expect(page.getByText("2 / 7 done")).toBeVisible();

    const storedRaw = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      CHECKLIST_KEY,
    );
    expect(storedRaw).toContain('"codeforces:1000"');
    expect(storedRaw).toContain('"rules"');
    expect(storedRaw).toContain('"custom-charge-headphones"');

    await page.reload();
    await expect(
      page.getByRole("checkbox", {
        name: "Read the rules, scoring, and penalty format",
      }),
    ).toBeChecked();
    await expect(
      page.getByRole("checkbox", { name: "Charge headphones" }),
    ).toBeChecked();
    await expect(
      page.getByRole("progressbar", {
        name: "Checklist progress for Codeforces Round 1000 (Div. 2)",
      }),
    ).toHaveAttribute("aria-valuenow", "29");

    await page
      .getByRole("button", { name: "Delete custom item: Charge headphones" })
      .click();
    await expect(
      page.getByRole("checkbox", { name: "Charge headphones" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("progressbar", {
        name: "Checklist progress for Codeforces Round 1000 (Div. 2)",
      }),
    ).toHaveAttribute("aria-valuenow", "17");

    await page.getByRole("button", { name: "Reset checklist" }).click();
    await expect(page.getByText("Checklist reset.")).toBeAttached();
    await expect(
      page.getByRole("progressbar", {
        name: "Checklist progress for Codeforces Round 1000 (Div. 2)",
      }),
    ).toHaveAttribute("aria-valuenow", "0");
    await expect(
      page.getByRole("checkbox", {
        name: "Read the rules, scoring, and penalty format",
      }),
    ).not.toBeChecked();
  });

  test("falls back to the saved offline snapshot when the request fails", async ({
    page,
  }) => {
    await mockSchedule(page);
    await page.goto("/companion");
    await expect(
      page
        .getByRole("region", { name: "Live and coming up." })
        .locator('[data-contest-key="codeforces:1000"]'),
    ).toBeVisible();

    await expect
      .poll(() =>
        page.evaluate((key) => window.localStorage.getItem(key), SNAPSHOT_KEY),
      )
      .toContain("Codeforces Round 1000 (Div. 2)");

    await page.unroute("**/api/contests**");
    await page.route("**/api/contests**", async (route) => {
      await route.abort();
    });

    await page.reload();
    await expect(page.locator('[data-using-snapshot="true"]')).toBeVisible();
    await expect(
      page.getByText(/Showing saved schedule from .* — offline or request failed/),
    ).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Live and coming up." })
        .locator('[data-contest-key="codeforces:1000"]'),
    ).toContainText("Codeforces Round 1000 (Div. 2)");
    await expect(
      page
        .getByRole("region", { name: "Today & next 7 days" })
        .locator("[data-contest-key]"),
    ).toHaveCount(2);
    await expect(
      page.getByRole("button", { name: "Retry live" }),
    ).toBeVisible();
  });

  test("shows an error state with retry when no snapshot is available", async ({
    page,
  }) => {
    let shouldFail = true;
    let calls = 0;
    await page.route("**/api/contests**", async (route) => {
      calls += 1;
      if (shouldFail) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ success: false, error: "boom" }),
        });
        return;
      }
      const data = sampleContests();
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

    await page.goto("/companion");
    const alert = page
      .getByRole("alert")
      .filter({ hasText: "Couldn't load the schedule." });
    await expect(alert).toContainText("Couldn't load the schedule.");
    await expect(alert).toContainText("status 500");

    shouldFail = false;
    await alert.getByRole("button", { name: "Try again" }).click();
    await expect(
      page
        .getByRole("region", { name: "Live and coming up." })
        .locator('[data-contest-key="codeforces:1000"]'),
    ).toBeVisible();
    expect(calls).toBeGreaterThanOrEqual(2);
  });

  test("fits a 390px viewport without horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockSchedule(page);
    await page.goto("/companion");

    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Ready when the clock starts.",
    );
    await expect(
      page
        .getByRole("region", { name: "Live and coming up." })
        .locator('[data-contest-key="codeforces:1000"]'),
    ).toBeVisible();
    await expect(page.getByLabel("Add a custom item")).toBeVisible();

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
