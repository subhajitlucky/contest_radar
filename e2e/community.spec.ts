import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block" });

const ID_A = "11111111-1111-4111-8111-111111111111";
const ID_B = "22222222-2222-4222-8222-222222222222";
const ID_PENDING = "33333333-3333-4333-8333-333333333333";

function futureIso(daysFromNow: number, hourUtc: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysFromNow);
  date.setUTCHours(hourUtc, 0, 0, 0);
  return date.toISOString();
}

function sampleContests() {
  const now = new Date().toISOString();
  return [
    {
      id: ID_A,
      title: "Campus Robotics Hack",
      description:
        "Build autonomous robots with mentors, then demo them on stage for judges and students.",
      url: "https://events.example.com/robotics",
      organizer: "Robotics Club",
      startTime: futureIso(3, 9),
      endTime: futureIso(3, 17),
      mode: "offline",
      location: "Main Hall, Campus",
      region: "india",
      tags: ["hackathon", "robotics"],
      eligibility: "College students",
      prize: "$1,000 pool",
      status: "approved",
      verified: true,
      createdAt: now,
      updatedAt: now,
      upvoteCount: 2,
      hasVoted: false,
    },
    {
      id: ID_B,
      title: "Online ICPC Warmup",
      description:
        "A friendly online warmup round for ICPC teams with editorial and practice problems.",
      url: "https://events.example.com/icpc-warmup",
      organizer: "CP Club",
      startTime: futureIso(5, 12),
      endTime: futureIso(5, 15),
      mode: "online",
      location: null,
      region: "global",
      tags: ["icpc", "practice"],
      eligibility: "Open to all",
      prize: "Certificates",
      status: "approved",
      verified: false,
      createdAt: now,
      updatedAt: now,
      upvoteCount: 1,
      hasVoted: false,
    },
  ];
}

async function mockCommunityApi(page: Page) {
  const contests = sampleContests();
  const votes: Record<string, { count: number; voted: boolean }> = {
    [ID_A]: { count: 2, voted: false },
    [ID_B]: { count: 1, voted: false },
  };
  let submittedPayload: Record<string, unknown> | null = null;
  let pendingContest: Record<string, unknown> | null = null;

  await page.route(/\/api\/community\/contests(?:\?.*)?$/, async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      submittedPayload = request.postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          contest: { id: ID_PENDING, status: "pending" },
          message:
            "Thanks! Your contest is pending moderation review. Approved contests appear on the board.",
        }),
      });
      return;
    }

    const url = new URL(request.url());
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    const mode = url.searchParams.get("mode");
    const region = url.searchParams.get("region");
    const tag = url.searchParams.get("tag");

    const filtered = contests.filter((contest) => {
      if (mode && contest.mode !== mode) return false;
      if (region && contest.region !== region) return false;
      if (tag && !contest.tags.includes(tag)) return false;
      if (q) {
        const haystack = `${contest.title} ${contest.description} ${contest.organizer} ${contest.tags.join(" ")}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    const withVotes = filtered.map((contest) => ({
      ...contest,
      upvoteCount: votes[contest.id]?.count ?? contest.upvoteCount,
      hasVoted: votes[contest.id]?.voted ?? contest.hasVoted,
    }));

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        contests: withVotes,
        total: withVotes.length,
        hasMore: false,
        serverNow: new Date().toISOString(),
        limit: 12,
        offset: 0,
      }),
    });
  });

  await page.route(/\/api\/community\/contests\/[^/]+\/vote$/, async (route) => {
    const request = route.request();
    const id = request.url().split("/").slice(-2, -1)[0] ?? "";
    const current = votes[id] ?? { count: 0, voted: false };
    current.voted = !current.voted;
    current.count = Math.max(0, current.count + (current.voted ? 1 : -1));
    votes[id] = current;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        voted: current.voted,
        upvoteCount: current.count,
      }),
    });
  });

  await page.route(/\/api\/community\/moderation(?:\?.*)?$/, async (route) => {
    if (route.request().headers()["authorization"] !== "Bearer test-token") {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "Unauthorized." }),
      });
      return;
    }
    if (!pendingContest) {
      const now = new Date().toISOString();
      pendingContest = {
        id: ID_A,
        title: "Pending Campus Hack",
        description:
          "A brand new campus hackathon awaiting moderator review before it appears publicly.",
        url: "https://events.example.com/pending",
        organizer: "Campus Club",
        startTime: futureIso(10, 9),
        endTime: futureIso(10, 17),
        mode: "offline",
        location: "Seminar Hall",
        region: "india",
        tags: ["hackathon"],
        eligibility: "Students",
        prize: "Swag",
        status: "pending",
        verified: false,
        createdAt: now,
        updatedAt: now,
        moderatedAt: null,
        submitterName: "Asha",
        rejectionReason: null,
        upvoteCount: 0,
      };
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        contests: [pendingContest],
        total: 1,
        hasMore: false,
        status: "pending",
      }),
    });
  });

  await page.route(/\/api\/community\/contests\/[^/]+\/moderate$/, async (route) => {
    if (route.request().headers()["authorization"] !== "Bearer test-token") {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "Unauthorized." }),
      });
      return;
    }
    const body = route.request().postDataJSON() as { action?: string };
    const updated = {
      ...(pendingContest as Record<string, unknown>),
      status: body.action === "approve" ? "approved" : (pendingContest as Record<string, unknown>).status,
      verified: body.action === "verify" ? true : false,
      moderatedAt: new Date().toISOString(),
    };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, action: body.action, contest: updated }),
    });
  });

  return {
    getSubmittedPayload: () => submittedPayload,
  };
}

test.describe("Community contest board", () => {
  test("renders the hub and filters by mode, tag, and search", async ({ page }) => {
    await mockCommunityApi(page);
    await page.goto("/community");

    await expect(
      page.getByRole("heading", { level: 1, name: /beyond the big five/i }),
    ).toBeVisible();
    await expect(page.getByText("Campus Robotics Hack")).toBeVisible();
    await expect(page.getByText("Online ICPC Warmup")).toBeVisible();

    await page.locator('button[data-mode="offline"]').click();
    await expect(page.locator(`[data-community-contest="${ID_A}"]`)).toBeVisible();
    await expect(page.locator(`[data-community-contest="${ID_B}"]`)).toHaveCount(0);

    await page.locator('button[data-mode="online"]').click();
    await page.locator('button[data-tag="icpc"]').click();
    await expect(page.locator(`[data-community-contest="${ID_B}"]`)).toBeVisible();
    await expect(page.locator(`[data-community-contest="${ID_A}"]`)).toHaveCount(0);

    await page.getByLabel("Search").fill("zzz-no-match");
    await expect(page.getByText("No approved contests match these filters.")).toBeVisible();

    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await expect(page.locator(`[data-community-contest="${ID_A}"]`)).toBeVisible();
    await expect(page.locator(`[data-community-contest="${ID_B}"]`)).toBeVisible();
  });

  test("toggles an upvote optimistically and rolls back on error", async ({ page }) => {
    await mockCommunityApi(page);
    await page.goto("/community");

    const voteButton = page.locator(
      `[data-community-contest="${ID_A}"] button[aria-pressed]`,
    );
    await expect(voteButton).toHaveAttribute("aria-pressed", "false");
    await expect(voteButton).toContainText("2");

    await voteButton.click();
    await expect(voteButton).toHaveAttribute("aria-pressed", "true");
    await expect(voteButton).toContainText("3");

    await voteButton.click();
    await expect(voteButton).toHaveAttribute("aria-pressed", "false");
    await expect(voteButton).toContainText("2");

    await page.route(/\/api\/community\/contests\/[^/]+\/vote$/, async (route) => {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ ok: false, error: "Vote failed." }),
      });
    });

    await voteButton.click();
    await expect(voteButton).toHaveAttribute("aria-pressed", "false");
    await expect(voteButton).toContainText("2");
    await expect(page.getByText("Vote failed.").first()).toBeAttached();
  });

  test("submits a contest and shows the pending moderation state", async ({ page }) => {
    const api = await mockCommunityApi(page);
    await page.goto("/community/submit");

    await page.getByLabel(/contest title/i).fill("Spring Campus Hackathon");
    await page.getByLabel(/organizer/i).fill("Campus Coding Club");
    await page.getByLabel(/official link/i).fill("https://events.example.com/spring-hack");
    await page
      .getByLabel(/description/i)
      .fill("A two-day campus hackathon with mentors, workshops, and final demos for students.");
    await page.getByLabel(/^start/i).fill("2027-06-01T10:00");
    await page.getByLabel(/^end/i).fill("2027-06-01T18:00");
    await page.getByLabel(/^region/i).selectOption("india");
    await page.getByLabel(/^tags/i).fill("hackathon");
    await page.getByLabel(/^tags/i).press("Enter");
    await expect(page.getByRole("button", { name: "Remove tag hackathon" })).toBeVisible();
    await page.getByLabel(/your name/i).fill("Asha");

    await page.getByRole("button", { name: /submit for review/i }).click();

    await expect(page.getByRole("heading", { name: "Submission received." })).toBeVisible();
    await expect(page.getByText(/pending moderation review/i).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "View community board" })).toBeVisible();

    const payload = api.getSubmittedPayload();
    expect(payload?.title).toBe("Spring Campus Hackathon");
    expect(payload?.url).toBe("https://events.example.com/spring-hack");
    expect(payload?.region).toBe("india");
    expect(payload?.tags).toEqual(["hackathon"]);
    expect(payload?.website).toBe("");
    expect(String(payload?.startTime)).toMatch(/^2027-06-01T/);
  });

  test("unlocks moderation with a token, approves a pending contest, and stores the token only in sessionStorage", async ({
    page,
  }) => {
    await mockCommunityApi(page);
    await page.goto("/community/moderation");

    await expect(page.getByText(/COMMUNITY_MODERATION_TOKEN/).first()).toBeVisible();
    await page.getByLabel("Moderation token").fill("test-token");
    await page.getByRole("button", { name: /unlock queue/i }).click();

    await expect(page.getByText("Pending Campus Hack")).toBeVisible();
    await expect(page.getByText(/Asha/)).toBeVisible();

    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(page.getByText(/Approved:/).last()).toBeVisible();

    const stored = await page.evaluate(() =>
      window.sessionStorage.getItem("contestradar:community:moderation:v1"),
    );
    expect(stored).toBe("test-token");
    expect(page.url()).not.toContain("test-token");

    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await expect(page.getByText("Moderation queue access")).toBeVisible();
    const cleared = await page.evaluate(() =>
      window.sessionStorage.getItem("contestradar:community:moderation:v1"),
    );
    expect(cleared).toBeNull();
  });

  test("does not overflow horizontally at 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockCommunityApi(page);

    await page.goto("/community");
    await expect(page.getByText("Campus Robotics Hack")).toBeVisible();
    const hubOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(hubOverflow).toBeLessThanOrEqual(1);

    await page.goto("/community/submit");
    await expect(page.getByRole("heading", { name: /put your contest/i })).toBeVisible();
    const submitOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(submitOverflow).toBeLessThanOrEqual(1);
  });
});
