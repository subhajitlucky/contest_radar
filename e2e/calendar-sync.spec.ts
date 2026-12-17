import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const CONNECTION_ID = "11111111-1111-4111-8111-111111111111";

function utcDayAt(daysFromNow: number, hourUtc: number): string {
  const date = new Date();
  date.setUTCHours(hourUtc, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + daysFromNow);
  return date.toISOString();
}

async function mockSignedIn(page: Page) {
  await page.route("**/api/auth/me", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        user: { id: "1", email: "alice@example.com" },
      }),
    });
  });
}

async function mockContests(page: Page) {
  const data = [
    {
      id: "sync-alpha",
      name: "Sync Alpha Round",
      platform: "Codeforces",
      platformKey: "codeforces",
      startTime: utcDayAt(2, 12),
      endTime: utcDayAt(2, 14),
      duration: 120,
      type: "Div. 2",
      url: "https://codeforces.com/contest/sync-alpha",
      phase: "BEFORE",
      isRegistrationOpen: true,
    },
  ];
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

function sampleConnection(overrides: Record<string, unknown> = {}) {
  return {
    id: CONNECTION_ID,
    provider: "google",
    label: "Contest Calendar",
    accountEmail: "alice@example.com",
    calendarId: "primary",
    calendarHost: null,
    syncPlatforms: ["codeforces", "leetcode"],
    syncDays: 30,
    active: true,
    lastSyncedAt: null,
    lastError: null,
    syncedCount: 2,
    ...overrides,
  };
}

test.describe("Calendar two-way sync panel", () => {
  test("renders a sign-in state for signed-out visitors without console errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });

    await mockContests(page);
    // Vercel Analytics isn't served by local `next start`; stub it so this test only
    // asserts application console cleanliness.
    await page.route("**/_vercel/insights/**", (route) =>
      route.fulfill({ status: 200, contentType: "application/javascript", body: "" })
    );
    let connectionsCalled = false;
    await page.route("**/api/auth/me", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ user: null }),
      });
    });
    await page.route("**/api/calendar/connections", async (route) => {
      connectionsCalled = true;
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          error: "Sign in to manage calendar sync.",
        }),
      });
    });

    await page.goto("/calendar");
    await expect(
      page.getByRole("heading", { level: 2, name: "Two-way calendar sync" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Sign in to connect" }),
    ).toHaveAttribute("href", "/login");
    await expect(page.getByText(/free \.ics download/i)).toBeVisible();
    expect(connectionsCalled).toBe(false);
    expect(consoleErrors).toEqual([]);
  });

  test("falls back to the sign-in state when connections answers 401", async ({
    page,
  }) => {
    await mockContests(page);
    await mockSignedIn(page);
    await page.route("**/api/calendar/connections", async (route) => {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          error: "Sign in to manage calendar sync.",
        }),
      });
    });

    await page.goto("/calendar");
    await expect(
      page.getByRole("link", { name: "Sign in to connect" }),
    ).toHaveAttribute("href", "/login");
  });

  test("shows honest unconfigured providers, query banners, sync and disconnect flows", async ({
    page,
  }) => {
    await mockContests(page);
    await mockSignedIn(page);
    let active = true;
    let deleted = false;
    let syncCalls = 0;

    await page.route("**/api/calendar/connections", async (route) => {
      if (route.request().method() !== "GET") {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          connections: deleted
            ? []
            : [sampleConnection({ active })],
          configured: { google: true, microsoft: false, caldav: true },
          serverNow: new Date().toISOString(),
        }),
      });
    });

    await page.route("**/api/calendar/sync", async (route) => {
      syncCalls += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          results: [
            {
              connectionId: CONNECTION_ID,
              ok: true,
              created: 2,
              updated: 1,
              deleted: 0,
              failed: 0,
            },
          ],
        }),
      });
    });

    await page.route(
      `**/api/calendar/connections/${CONNECTION_ID}`,
      async (route) => {
        const method = route.request().method();
        if (method === "PATCH") {
          const body = route.request().postDataJSON() as {
            active?: boolean;
          };
          active = body.active ?? active;
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ok: true,
              connection: sampleConnection({ active }),
            }),
          });
          return;
        }
        if (method === "DELETE") {
          deleted = true;
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ ok: true, remoteDeleted: 3 }),
          });
          return;
        }
        await route.continue();
      },
    );

    await page.goto("/calendar?sync=connected&provider=google");

    await expect(page.getByText(/Connected Google Calendar/i)).toBeVisible();
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(
      page.getByRole("link", { name: /connect google calendar/i }),
    ).toHaveAttribute("href", "/api/calendar/oauth/google/start");
    await expect(
      page.getByText(/Not configured on this deployment/i).first(),
    ).toBeVisible();
    const microsoftConnect = page.getByRole("button", {
      name: /connect outlook calendar/i,
    });
    await expect(microsoftConnect).toBeDisabled();

    const card = page.locator(`[data-connection-id="${CONNECTION_ID}"]`);
    await expect(card).toContainText("Contest Calendar");
    await expect(card).toContainText("alice@example.com");
    await expect(card).toContainText("Codeforces, LeetCode");
    await expect(card).toContainText("Next 30 days");
    await expect(card).toContainText("2 events");
    await expect(card).toContainText("Never synced");

    await card.getByRole("button", { name: /sync now/i }).click();
    await expect(card.getByRole("status")).toContainText(
      "Synced: 2 created, 1 updated, 0 deleted.",
    );
    expect(syncCalls).toBe(1);

    await card
      .getByRole("button", { name: /pause contest calendar/i })
      .click();
    await expect(
      card.getByRole("button", { name: /resume contest calendar/i }),
    ).toBeVisible();
    await card
      .getByRole("button", { name: /resume contest calendar/i })
      .click();
    await expect(
      card.getByRole("button", { name: /pause contest calendar/i }),
    ).toBeVisible();

    await card.getByRole("button", { name: /^disconnect$/i }).click();
    await expect(card).toContainText("Disconnect Contest Calendar?");
    await card
      .getByRole("button", { name: /confirm disconnect/i })
      .click();
    await expect(page.getByText("No calendars connected yet")).toBeVisible();
    expect(deleted).toBe(true);
    await expect(page.getByRole("status").last()).toContainText(
      /Disconnected Contest Calendar/,
    );
  });

  test("validates and connects a CalDAV calendar from the form", async ({
    page,
  }) => {
    await mockContests(page);
    await mockSignedIn(page);
    let created = false;
    let postedBody: Record<string, unknown> | null = null;

    await page.route("**/api/calendar/connections", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          connections: created
            ? [
                sampleConnection({
                  id: "22222222-2222-4222-8222-222222222222",
                  provider: "caldav",
                  label: "Fastmail Contests",
                  accountEmail: "alice@example.com",
                  calendarId: null,
                  calendarHost: "caldav.fastmail.com",
                  syncPlatforms: [],
                  syncDays: 7,
                  syncedCount: 0,
                }),
              ]
            : [],
          configured: { google: false, microsoft: false, caldav: true },
          serverNow: new Date().toISOString(),
        }),
      });
    });

    await page.route("**/api/calendar/caldav", async (route) => {
      postedBody = route.request().postDataJSON() as Record<string, unknown>;
      created = true;
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          connection: sampleConnection({
            id: "22222222-2222-4222-8222-222222222222",
            provider: "caldav",
            label: "Fastmail Contests",
            accountEmail: "alice@example.com",
            calendarId: null,
            calendarHost: "caldav.fastmail.com",
            syncPlatforms: [],
            syncDays: 7,
            syncedCount: 0,
          }),
        }),
      });
    });

    await page.goto("/calendar");
    await expect(page.getByText("No calendars connected yet")).toBeVisible();

    await page.getByRole("button", { name: /connect caldav/i }).click();
    await expect(
      page.getByText("Add a label for this calendar."),
    ).toBeVisible();

    await page.getByLabel("Label").fill("Fastmail Contests");
    await page
      .getByLabel("Calendar URL")
      .fill("https://caldav.fastmail.com/dav/calendars/alice/");
    await page.getByLabel("Email or username").fill("alice@example.com");
    await page.getByLabel("App password").fill("app-password");
    await page.getByLabel("Sync window").selectOption("7");
    await page.getByRole("button", { name: /connect caldav/i }).click();

    await expect(
      page.getByRole("heading", { level: 3, name: "Fastmail Contests" }),
    ).toBeVisible();
    await expect(
      page.locator(
        '[data-connection-id="22222222-2222-4222-8222-222222222222"]',
      ),
    ).toContainText("alice@example.com");
    expect(postedBody).toMatchObject({
      label: "Fastmail Contests",
      calendarUrl: "https://caldav.fastmail.com/dav/calendars/alice/",
      username: "alice@example.com",
      password: "app-password",
      syncPlatforms: [],
      syncDays: 7,
    });
  });

  test("fits a 390px viewport with the sync panel ready", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockContests(page);
    await mockSignedIn(page);
    await page.route("**/api/calendar/connections", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          connections: [sampleConnection()],
          configured: { google: true, microsoft: true, caldav: true },
          serverNow: new Date().toISOString(),
        }),
      });
    });

    await page.goto("/calendar");
    await expect(
      page.getByRole("heading", { level: 2, name: "Two-way calendar sync" }),
    ).toBeVisible();
    await expect(page.locator(`[data-connection-id="${CONNECTION_ID}"]`)).toBeVisible();
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
