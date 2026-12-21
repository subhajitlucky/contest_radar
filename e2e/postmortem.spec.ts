import { expect, test, type Page } from "@playwright/test";
import {
  buildPostmortemSelection,
  normalizeContestStandings,
  normalizeContestSubmissions,
  type NormalizedStandingsProblem,
  type PostmortemContestSummary,
  type PostmortemSelection,
} from "../lib/postmortem";

test.use({ serviceWorkers: "block" });

const UPSOLVE_KEY = "contestradar:postmortem:upsolve:v1";
const AI_KEY = "contestradar:ai-coach:v1";

function makeContest(input: {
  contestId: number;
  contestName: string;
  rank: number;
  ratingUpdateTimeSeconds: number;
  oldRating: number;
  newRating: number;
}): PostmortemContestSummary {
  return {
    ...input,
    delta: input.newRating - input.oldRating,
  };
}

function makeSelection(input: {
  contest: PostmortemContestSummary;
  start: number;
  problems: NormalizedStandingsProblem[];
  submissions: Array<{
    id: number;
    index: string;
    verdict: string;
    offset: number;
  }>;
}): PostmortemSelection {
  const rawSubmissions = input.submissions.map((submission) => ({
    id: submission.id,
    contestId: input.contest.contestId,
    creationTimeSeconds: input.start + submission.offset,
    verdict: submission.verdict,
    programmingLanguage: "GNU C++17",
    problem: {
      contestId: input.contest.contestId,
      index: submission.index,
      name: "",
      tags: [],
    },
  }));
  const submissions = normalizeContestSubmissions(
    { status: "OK", result: rawSubmissions },
    input.contest.contestId,
  );
  const standings = normalizeContestStandings({
    status: "OK",
    result: {
      contest: {
        contestId: input.contest.contestId,
        name: input.contest.contestName,
        startTimeSeconds: input.start,
        durationSeconds: 7200,
      },
      problems: input.problems,
      rows: [],
    },
  });
  return buildPostmortemSelection({
    contest: input.contest,
    submissions,
    standings,
  });
}

function buildFixtures() {
  const nowSec = Math.floor(Date.now() / 1000);
  const contest2002 = makeContest({
    contestId: 2002,
    contestName: "Codeforces Round 2002 (Div. 2)",
    rank: 1200,
    ratingUpdateTimeSeconds: nowSec - 2 * 24 * 60 * 60,
    oldRating: 1400,
    newRating: 1440,
  });
  const contest2001 = makeContest({
    contestId: 2001,
    contestName: "Codeforces Round 2001 (Div. 2)",
    rank: 900,
    ratingUpdateTimeSeconds: nowSec - 9 * 24 * 60 * 60,
    oldRating: 1380,
    newRating: 1400,
  });
  const start2002 = contest2002.ratingUpdateTimeSeconds - 7200;
  const start2001 = contest2001.ratingUpdateTimeSeconds - 7200;

  const selection2002 = makeSelection({
    contest: contest2002,
    start: start2002,
    problems: [
      { index: "A", name: "Easy Sum", rating: 800, tags: ["implementation"] },
      { index: "B", name: "Beauty Div", rating: 1800, tags: ["dp"] },
      { index: "C", name: "DP Intro", rating: 1300, tags: ["dp"] },
      { index: "D", name: "Hard Graph", rating: 2100, tags: ["graphs"] },
    ],
    submissions: [
      { id: 1, index: "A", verdict: "WRONG_ANSWER", offset: 300 },
      { id: 2, index: "A", verdict: "OK", offset: 900 },
      { id: 3, index: "B", verdict: "WRONG_ANSWER", offset: 1200 },
      { id: 4, index: "C", verdict: "OK", offset: 1800 },
    ],
  });

  const selection2001 = makeSelection({
    contest: contest2001,
    start: start2001,
    problems: [
      { index: "A", name: "Array Warmup", rating: 800, tags: ["implementation"] },
      { index: "B", name: "Greedy Pick", rating: 1200, tags: ["greedy"] },
    ],
    submissions: [{ id: 5, index: "A", verdict: "OK", offset: 300 }],
  });

  return { contests: [contest2002, contest2001], selection2002, selection2001 };
}

async function installMocks(page: Page) {
  const fixtures = buildFixtures();
  const apiCalls: string[] = [];
  const externalCalls: string[] = [];
  let failAttempts = 0;

  await page.route("https://codeforces.com/**", async (route) => {
    externalCalls.push(route.request().url());
    await route.abort();
  });
  await page.route("https://api.openai.com/**", async (route) => {
    externalCalls.push(route.request().url());
    await route.abort();
  });

  await page.route("**/api/postmortem**", async (route) => {
    const requestUrl = route.request().url();
    apiCalls.push(requestUrl);
    const url = new URL(requestUrl);
    const handle = url.searchParams.get("handle") ?? "";
    const contestIdRaw = url.searchParams.get("contestId");
    const contestId = contestIdRaw ? Number(contestIdRaw) : 2002;

    if (handle === "unrated") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          profile: { handle: "unrated" },
          contests: [],
          selected: null,
          fetchedAt: new Date().toISOString(),
        }),
      });
      return;
    }

    if (handle === "missing") {
      await route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          error: "Codeforces handle not found. Check the spelling and try again.",
        }),
      });
      return;
    }

    if (handle === "fail" && failAttempts === 0) {
      failAttempts += 1;
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          error: "Could not reach Codeforces right now. Try again shortly.",
        }),
      });
      return;
    }

    const selected =
      contestId === 2001 ? fixtures.selection2001 : fixtures.selection2002;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        profile: { handle },
        contests: fixtures.contests,
        selected,
        fetchedAt: new Date().toISOString(),
      }),
    });
  });

  return { apiCalls, externalCalls };
}

async function loadMockReport(page: Page, handle = "mockuser") {
  await page.goto("/postmortem");
  await page.getByLabel("Codeforces handle").fill(handle);
  await page.getByRole("button", { name: "Build post-mortem" }).click();
}

function overflowPx(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

test.describe("AI post-mortem & upsolve coach", () => {
  test("renders the hero and validates handles locally without network calls", async ({
    page,
  }) => {
    const { apiCalls, externalCalls } = await installMocks(page);
    await page.goto("/postmortem");

    const hero = page.getByRole("heading", { level: 1 });
    await expect(hero).toContainText("Contest Post-Mortem");
    await expect(hero).toContainText("Turn one contest into next month's rating.");
    await expect(page.getByLabel("Codeforces handle")).toBeVisible();
    await expect(page.getByRole("button", { name: "Build post-mortem" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "One round, read honestly." }),
    ).toBeVisible();
    expect(apiCalls).toHaveLength(0);

    await page.getByLabel("Codeforces handle").fill("bad handle!");
    await page.getByRole("button", { name: "Build post-mortem" }).click();
    await expect(page.locator("#postmortem-handle-error")).toContainText(
      "Enter a valid Codeforces handle",
    );
    expect(apiCalls).toHaveLength(0);

    await page.getByLabel("Codeforces handle").fill("");
    await page.getByRole("button", { name: "Build post-mortem" }).click();
    await expect(page.locator("#postmortem-handle-error")).toContainText(
      "Enter your Codeforces handle",
    );
    expect(apiCalls).toHaveLength(0);
    expect(externalCalls).toHaveLength(0);
  });

  test("builds the deterministic report from a mocked API with AI setup but no AI call", async ({
    page,
  }) => {
    const { apiCalls, externalCalls } = await installMocks(page);
    await loadMockReport(page);

    await expect(
      page.getByRole("heading", { name: "Codeforces Round 2002 (Div. 2)" }),
    ).toBeVisible();
    expect(apiCalls).toHaveLength(1);
    expect(apiCalls[0]).toContain("handle=mockuser");
    expect(apiCalls[0]).not.toContain("contestId=");

    await expect(page.getByRole("heading", { name: "Summary" })).toBeVisible();
    await expect(page.getByText("2 / 3").first()).toBeVisible();
    await expect(page.getByText("-350").first()).toBeVisible();
    await expect(page.getByText("15m").first()).toBeVisible();

    for (const title of [
      "What went well",
      "Where time leaked",
      "Patterns to fix",
      "Next steps",
      "Solved problems",
      "Upsolve queue",
      "Strengths & focus tags",
      "AI Coach",
    ]) {
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
    }

    const solvedLink = page.getByRole("link", { name: /Easy Sum/ }).first();
    await expect(solvedLink).toHaveAttribute(
      "href",
      "https://codeforces.com/contest/2002/problem/A",
    );
    await expect(solvedLink).toHaveAttribute("target", "_blank");
    await expect(solvedLink).toHaveAttribute("rel", /noreferrer/);

    const csLink = page
      .getByRole("link", { name: /CSCosmos/ })
      .first();
    await expect(csLink).toBeVisible();
    await expect(csLink).toHaveAttribute("href", /^https:\/\/cscosmos\.vercel\.app\//);
    await expect(csLink).toHaveAttribute("target", "_blank");
    await expect(csLink).toHaveAttribute("rel", /noreferrer/);

    await expect(
      page.getByRole("checkbox", { name: /Add to upsolve: B/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Recommended unattempted" }),
    ).toBeVisible();

    const baseUrlInput = page.getByLabel("Base URL");
    await expect(baseUrlInput).toHaveValue("https://api.openai.com/v1");
    await expect(page.getByLabel("Model")).toHaveValue("gpt-4o-mini");
    const apiKeyInput = page.getByLabel("API key");
    await expect(apiKeyInput).toHaveAttribute("type", "password");
    await expect(apiKeyInput).toHaveValue("");
    await expect(
      page.getByRole("button", { name: "Save for this browser session" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Generate AI coaching" }),
    ).toBeDisabled();
    expect(externalCalls).toHaveLength(0);

    await expect
      .poll(() =>
        page.evaluate((key) => window.localStorage.getItem(key), AI_KEY),
      )
      .toBeNull();
  });

  test("switches recent rated contests and refetches with contestId", async ({ page }) => {
    const { apiCalls } = await installMocks(page);
    await loadMockReport(page);
    await expect(
      page.getByRole("heading", { name: "Codeforces Round 2002 (Div. 2)" }),
    ).toBeVisible();

    const chip2002 = page.getByRole("button", {
      name: /Review Codeforces Round 2002/,
    });
    const chip2001 = page.getByRole("button", {
      name: /Review Codeforces Round 2001/,
    });
    await expect(chip2002).toHaveAttribute("aria-pressed", "true");
    await expect(chip2001).toHaveAttribute("aria-pressed", "false");
    await expect(chip2002).toContainText("Rank #1200");
    await expect(chip2002).toContainText("+40");

    await chip2001.click();
    await expect(
      page.getByRole("heading", { name: "Codeforces Round 2001 (Div. 2)" }),
    ).toBeVisible();
    await expect(chip2001).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("link", { name: /Array Warmup/ }).first()).toBeVisible();
    expect(apiCalls).toHaveLength(2);
    expect(apiCalls[1]).toContain("handle=mockuser");
    expect(apiCalls[1]).toContain("contestId=2001");
    await expect.poll(() => page.url()).toContain("contestId=2001");
  });

  test("shows empty state and recoverable errors with retry", async ({ page }) => {
    const { apiCalls } = await installMocks(page);
    await loadMockReport(page, "unrated");
    await expect(
      page.getByRole("heading", {
        name: "No post-mortem to build for @unrated yet.",
      }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "AI Coach" })).toHaveCount(0);

    await page.getByLabel("Codeforces handle").fill("fail");
    await page.getByRole("button", { name: "Build post-mortem" }).click();
    await expect(page.locator("#postmortem-handle-error")).toContainText(
      "Could not reach Codeforces right now.",
    );
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(
      page.getByRole("heading", { name: "Codeforces Round 2002 (Div. 2)" }),
    ).toBeVisible();
    expect(apiCalls).toHaveLength(3);
  });

  test("persists upsolve review scheduling in localStorage across reloads", async ({
    page,
  }) => {
    const { apiCalls } = await installMocks(page);
    await loadMockReport(page);

    const addCheckbox = page.getByRole("checkbox", { name: /Add to upsolve: B/ });
    await addCheckbox.check();
    const inUpsolve = page.getByRole("checkbox", { name: /Remove from upsolve: B/ });
    await expect(inUpsolve).toBeChecked();
    await expect
      .poll(() =>
        page.evaluate((key) => window.localStorage.getItem(key), UPSOLVE_KEY),
      )
      .toContain('"mockuser:2002"');
    const addedRaw = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      UPSOLVE_KEY,
    );
    expect(addedRaw).toContain('"2002:B"');
    expect(addedRaw).toContain('"status":"queued"');

    await page
      .getByRole("button", { name: /Mark solved & schedule next review for B/ })
      .click();
    await expect(page.getByText(/Next review in 3 days/).first()).toBeVisible();
    const doneRaw = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      UPSOLVE_KEY,
    );
    expect(doneRaw).toContain('"status":"done"');
    expect(doneRaw).toContain('"reviews":1');

    // The URL was synced, so reloading auto-loads the same contest from the query.
    const callsBeforeReload = apiCalls.length;
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Codeforces Round 2002 (Div. 2)" }),
    ).toBeVisible();
    expect(apiCalls.length).toBe(callsBeforeReload + 1);
    await expect(
      page.getByRole("checkbox", { name: /Remove from upsolve: B/ }),
    ).toBeChecked();
    await expect(page.getByText(/Next review in 3 days/).first()).toBeVisible();

    await page
      .getByRole("button", { name: /Practice again for B/ })
      .click();
    await expect(page.getByText(/Queued · Due today/).first()).toBeVisible();
    await page
      .getByRole("button", { name: /Mark solved & schedule next review for B/ })
      .click();
    await expect(page.getByText(/Next review in 7 days/).first()).toBeVisible();
  });

  test("saves BYO AI settings only in sessionStorage and clears them", async ({ page }) => {
    const { apiCalls, externalCalls } = await installMocks(page);
    await loadMockReport(page);
    await expect(
      page.getByRole("heading", { name: "Codeforces Round 2002 (Div. 2)" }),
    ).toBeVisible();

    await page.getByLabel("Base URL").fill("http://remote.example.com/v1");
    await page.getByLabel("API key").fill("sk-test-secret");
    await page.getByRole("button", { name: "Save for this browser session" }).click();
    await expect(page.getByText(/Enter a valid base URL/).first()).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate((key) => window.sessionStorage.getItem(key), AI_KEY),
      )
      .toBeNull();

    await page.getByLabel("Base URL").fill("https://api.openai.com/v1/");
    await page.getByLabel("API key").fill("sk-test-secret");
    await page.getByRole("button", { name: "Save for this browser session" }).click();
    await expect(page.getByText("Key saved for this session")).toBeVisible();
    await expect(
      page.getByText("Saved for this browser session", { exact: true }),
    ).toBeVisible();

    const stored = await page.evaluate((key) => window.sessionStorage.getItem(key), AI_KEY);
    expect(stored).toContain("sk-test-secret");
    expect(stored).toContain("https://api.openai.com/v1");
    const localStorageValue = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      AI_KEY,
    );
    expect(localStorageValue).toBeNull();
    const bodyHtml = await page.evaluate(() => document.body.innerHTML);
    expect(bodyHtml).not.toContain("sk-test-secret");

    const generateButton = page.getByRole("button", { name: "Generate AI coaching" });
    await expect(generateButton).toBeEnabled();
    expect(externalCalls).toHaveLength(0);

    await page.getByRole("button", { name: "Clear settings" }).click();
    await expect(page.getByLabel("Base URL")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Generate AI coaching" }),
    ).toBeDisabled();
    await expect
      .poll(() =>
        page.evaluate((key) => window.sessionStorage.getItem(key), AI_KEY),
      )
      .toBeNull();
    expect(apiCalls).toHaveLength(1);
  });

  test("generates AI coaching through the same-origin proxy under the production CSP", async ({
    page,
  }) => {
    const mockBase = process.env.RESEND_API_BASE_URL?.trim().replace(/\/+$/, "");
    test.skip(!mockBase, "mock provider is not configured");
    const { externalCalls } = await installMocks(page);
    await loadMockReport(page);
    await expect(page.getByRole("heading", { name: "AI Coach" })).toBeVisible();

    await page.getByLabel("Base URL").fill(`${mockBase}/v1`);
    await page.getByLabel("API key").fill("sk-e2e-test-key");
    await page.getByRole("button", { name: "Save for this browser session" }).click();
    await expect(page.getByText("Key saved for this session")).toBeVisible();
    await page.getByRole("button", { name: "Generate AI coaching" }).click();
    await expect(
      page.getByText("Mock AI coach response from the local test provider."),
    ).toBeVisible();
    expect(externalCalls).toHaveLength(0);
  });

  test("fits a 390px viewport without horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { apiCalls } = await installMocks(page);
    await page.goto("/postmortem");
    expect(await overflowPx(page)).toBeLessThanOrEqual(1);

    await page.getByLabel("Codeforces handle").fill("mockuser");
    await page.getByRole("button", { name: "Build post-mortem" }).click();
    await expect(
      page.getByRole("heading", { name: "Codeforces Round 2002 (Div. 2)" }),
    ).toBeVisible();
    expect(apiCalls).toHaveLength(1);
    expect(await overflowPx(page)).toBeLessThanOrEqual(1);

    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    expect(await overflowPx(page)).toBeLessThanOrEqual(1);
  });
});
