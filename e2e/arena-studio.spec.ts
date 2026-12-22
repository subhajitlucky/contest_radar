import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { authHeaders, createTestAccount, signInContext } from "./helpers";

const WORKER_TOKEN = process.env.JUDGE_WORKER_TOKEN ?? "e2e-judge-worker-token";
const WORKER_PATH = path.resolve(process.cwd(), "judge-worker/worker.mjs");

function runJudgeOnce(baseURL: string): string {
  const result = spawnSync(process.execPath, [WORKER_PATH, "--once"], {
    env: { ...process.env, JUDGE_WORKER_URL: baseURL, JUDGE_WORKER_TOKEN: WORKER_TOKEN },
    encoding: "utf8",
    timeout: 90_000,
  });
  if (result.status !== 0) {
    throw new Error(`judge worker failed (${result.status}): ${result.stderr} ${result.stdout}`);
  }
  return result.stderr;
}

function startJudgeLoop(baseURL: string, seconds = 40) {
  return spawn(
    process.execPath,
    [WORKER_PATH, "--max-seconds", String(seconds), "--poll-ms", "300"],
    {
      env: { ...process.env, JUDGE_WORKER_URL: baseURL, JUDGE_WORKER_TOKEN: WORKER_TOKEN },
      stdio: "ignore",
    }
  );
}

function isoMinutesFromNow(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

const MULTIPLES_PY = `import sys\nn=int(sys.stdin.readline())\ndef f(k):\n m=n//k\n return k*m*(m+1)//2\nprint(f(3)+f(5)-f(15))\n`;
const RUN_LENGTH_PY = `s=input().strip()\nout=[];i=0\nwhile i<len(s):\n j=i\n while j<len(s) and s[j]==s[i]: j+=1\n out.append(s[i]+str(j-i)); i=j\nprint("".join(out))\n`;

async function fillEditor(page: Page, scope: Locator, code: string) {
  const content = scope.locator(".cm-content");
  await content.click();
  await page.keyboard.press("Control+A");
  await page.keyboard.insertText(code);
}

async function createContest(
  request: import("@playwright/test").APIRequestContext,
  headers: Record<string, string>,
  input: { title: string; policy?: string; problemIds?: string[] }
) {
  const response = await request.post("/api/arena/contests", {
    headers,
    data: {
      title: input.title,
      startsAt: isoMinutesFromNow(-1),
      endsAt: isoMinutesFromNow(30),
      policy: input.policy ?? "agent-allowed",
      track: "code",
      problemIds: input.problemIds ?? ["code-multiples-sum", "code-run-length", "code-max-subarray"],
    },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).contest.slug as string;
}

test.describe("Arena Studio", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(150_000);

  test("owned code archive lists 12 problems with search, filters, and public detail", async ({
    page,
  }) => {
    await page.goto("/arena/problems");
    await expect(
      page.getByRole("heading", { level: 1, name: /Every code problem/i })
    ).toBeVisible();
    await expect(page.getByText("12 of 12 problems")).toBeVisible();
    await expect(page.getByText("Count Islands")).toBeVisible();
    await expect(page.getByText("Top K Frequent Values")).toBeVisible();

    await page.getByLabel("Search problems").fill("island");
    await expect(page.getByText("1 of 12 problems")).toBeVisible();
    await expect(page.getByText("Count Islands")).toBeVisible();
    await page.getByLabel("Search problems").fill("");
    await page.getByLabel("Difficulty").selectOption("hard");
    await expect(page.getByText("Top K Frequent Values")).toBeVisible();
    await expect(page.getByText("Count Islands")).toBeHidden();
    await page.getByLabel("Difficulty").selectOption("all");

    await page.getByLabel("Search problems").fill("longest");
    await expect(page.getByText("1 of 12 problems")).toBeVisible();
    await page.getByRole("link", { name: "View problem" }).click();
    await expect(page).toHaveURL(/\/arena\/problems\/code-longest-unique$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Longest Unique Window" })
    ).toBeVisible();
    await expect(page.getByText("Public samples")).toBeVisible();
    await expect(page.getByText("Starter code")).toBeVisible();
    const html = await page.content();
    expect(html).not.toContain("expected_output");
    expect(html).not.toContain("isSample");

    await page.goto("/arena/problems/no-such-problem");
    await expect(page.getByRole("heading", { name: "Problem not found." })).toBeVisible();

    await page.setViewportSize({ width: 360, height: 844 });
    await page.goto("/arena/problems");
    await expect(page.getByRole("heading", { level: 1, name: /Every code problem/i })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("Arena Studio: drafts, sandboxed sample/custom runs, samples unaffected by runs, and submission history", async ({
    page,
    context,
    request,
    baseURL,
  }) => {
    const host = await createTestAccount("studiohost");
    const player = await createTestAccount("studioplayer");
    let worker: ReturnType<typeof startJudgeLoop> | null = null;
    try {
      await signInContext(context, player, baseURL);
      const hostHeaders = authHeaders(host, baseURL);
      const playerHeaders = authHeaders(player, baseURL);
      const slug = await createContest(request, hostHeaders, {
        title: "E2E Studio Workspace",
        policy: "human-only",
      });
      const join = await request.post(`/api/arena/contests/${slug}/join`, {
        headers: playerHeaders,
        data: {},
      });
      expect(join.status()).toBe(200);

      const judgeStatus = await request.get("/api/arena/judge-status");
      expect(judgeStatus.status()).toBe(200);
      const judgeBody = await judgeStatus.json();
      expect(judgeBody).toMatchObject({ ok: true });
      expect(typeof judgeBody.queued).toBe("number");
      expect(typeof judgeBody.runsQueued).toBe("number");

      worker = startJudgeLoop(baseURL ?? "http://127.0.0.1:3100");
      await page.goto(`/arena/${slug}`);
      await expect(page.getByRole("heading", { level: 1, name: "E2E Studio Workspace" })).toBeVisible();
      const problemSection = page.locator('section[aria-labelledby="arena-problems-heading"]');
      await problemSection.locator("li", { hasText: "Sum of Multiples" }).getByRole("button", { name: "Open" }).click();
      const codeRunner = page.locator('section[aria-labelledby="arena-code-runner-heading"]');
      await expect(codeRunner.getByText("Arena Studio")).toBeVisible();
      await expect(codeRunner.locator(".cm-editor")).toBeVisible();
      await expect(codeRunner.getByText("Problem statement")).toBeVisible();
      await expect(codeRunner.getByText("Sample tests")).toBeVisible();
      await codeRunner.getByLabel("Language").selectOption("python");
      await fillEditor(page, codeRunner, MULTIPLES_PY);
      await expect(codeRunner.getByText("Draft autosaved locally")).toBeVisible();

      // Draft survives a reload for the same problem + language.
      await page.reload();
      await page.locator('section[aria-labelledby="arena-problems-heading"]').locator("li", { hasText: "Sum of Multiples" }).getByRole("button", { name: "Open" }).click();
      const runnerAgain = page.locator('section[aria-labelledby="arena-code-runner-heading"]');
      await runnerAgain.getByLabel("Language").selectOption("python");
      await expect(runnerAgain.getByText("Draft restored")).toBeVisible();
      await expect(runnerAgain.locator(".cm-content")).toContainText("f(3)+f(5)-f(15)");

      // Sample run passes in the sandbox and does not create a judged submission.
      await runnerAgain.getByRole("tab", { name: "Tests" }).click();
      await runnerAgain.getByRole("button", { name: "Run sample 1" }).last().click();
      await expect(runnerAgain.getByText("Sample passed.")).toBeVisible({ timeout: 25_000 });
      await expect(runnerAgain.getByText("33").last()).toBeVisible();
      const afterSample = await (
        await request.get(`/api/arena/contests/${slug}/code-submissions`, { headers: playerHeaders })
      ).json();
      expect(afterSample.submissions).toHaveLength(0);

      // Wrong sample output gives a verdict without hidden expected values.
      await runnerAgain.locator(".cm-content").click();
      await page.keyboard.press("Control+A");
      await page.keyboard.insertText("print(0)\n");
      await runnerAgain.getByRole("tab", { name: "Tests" }).click();
      await runnerAgain.getByRole("button", { name: "Run sample 1" }).last().click();
      await expect(runnerAgain.getByText("Wrong answer").first()).toBeVisible({ timeout: 25_000 });
      await expect(runnerAgain.getByText(/Sample output did not match/)).toBeVisible();

      // Custom input runs against arbitrary stdin with no expected output.
      await runnerAgain.locator(".cm-content").click();
      await page.keyboard.press("Control+A");
      await page.keyboard.insertText(MULTIPLES_PY);
      await runnerAgain.getByRole("tab", { name: "Tests" }).click();
      await runnerAgain.getByLabel("Custom input").fill("10\n");
      await runnerAgain.getByRole("button", { name: "Run custom input" }).click();
      await expect(runnerAgain.getByText("Run finished", { exact: true })).toBeVisible({ timeout: 25_000 });
      await expect(runnerAgain.getByText("Your output")).toBeVisible();
      const afterRuns = await (await request.get(`/api/arena/contests/${slug}/code-run`, { headers: playerHeaders })).json();
      expect(afterRuns.runs.length).toBeGreaterThanOrEqual(3);
      expect(afterRuns.runs.some((run: { mode: string }) => run.mode === "custom")).toBe(true);
      const submissionsStillEmpty = await (
        await request.get(`/api/arena/contests/${slug}/code-submissions`, { headers: playerHeaders })
      ).json();
      expect(submissionsStillEmpty.submissions).toHaveLength(0);

      // Submit solution through the studio toolbar; verdict arrives and history records it.
      await runnerAgain.getByRole("button", { name: "Submit solution" }).click();
      await expect(runnerAgain.getByRole("status").getByText("Accepted!")).toBeVisible({ timeout: 25_000 });
      await runnerAgain.getByRole("tab", { name: "Submissions" }).click();
      await expect(runnerAgain.getByText("1 recent")).toBeVisible();
      await expect(runnerAgain.getByText("Sum of Multiples").last()).toBeVisible();

      // Mobile tabs switch between Problem / Code / Results without page overflow.
      await page.setViewportSize({ width: 360, height: 844 });
      await page.goto(`/arena/${slug}`);
      await page.locator('section[aria-labelledby="arena-problems-heading"]').locator("li", { hasText: "Sum of Multiples" }).getByRole("button", { name: /Open|View solved/ }).click();
      const mobileRunner = page.locator('section[aria-labelledby="arena-code-runner-heading"]');
      await mobileRunner.getByRole("tab", { name: "Code" }).click();
      await expect(mobileRunner.locator(".cm-editor")).toBeVisible();
      await mobileRunner.getByRole("tab", { name: "Results" }).click();
      await expect(mobileRunner.getByRole("tab", { name: "Result", exact: true })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(1);
    } finally {
      worker?.kill("SIGTERM");
      await Promise.all([host.cleanup(), player.cleanup()]);
    }
  });

  test("Agent Bridge submits and polls code with a scoped arena agent only on agent-allowed contests", async ({
    page,
    context,
    request,
    baseURL,
  }) => {
    const owner = await createTestAccount("bridgeowner");
    const outsider = await createTestAccount("bridgeout");
    try {
      await signInContext(context, owner, baseURL);
      const ownerHeaders = authHeaders(owner, baseURL);
      const outsiderHeaders = authHeaders(outsider, baseURL);
      const createAgent = async (name: string, scopes: string[]) => {
        const response = await request.post("/api/user/arena-agents", {
          headers: ownerHeaders,
          data: { action: "create", name, division: "autonomous", scopes },
        });
        expect(response.status()).toBe(201);
        return (await response.json()) as { token: string; agent: { id: string; handle: string } };
      };
      const fullAgent = await createAgent("Bridge Bot", ["arena:read", "arena:submit"]);
      const readOnlyAgent = await createAgent("Bridge Reader", ["arena:read"]);
      const submitOnlyAgent = await createAgent("Bridge Writer", ["arena:submit"]);

      const slug = await createContest(request, ownerHeaders, {
        title: "E2E Agent Bridge Code Round",
        policy: "agent-allowed",
        problemIds: ["code-multiples-sum", "code-run-length", "code-max-subarray"],
      });
      // Host is auto-joined. Another Agent Bridge contest with human-only policy rejects handoff.
      const humanOnlySlug = await createContest(request, ownerHeaders, {
        title: "E2E Human Only Code Round",
        policy: "human-only",
        problemIds: ["code-multiples-sum", "code-run-length", "code-max-subarray"],
      });

      // Unauthorized/unsupported requests fail cleanly.
      expect(
        (
          await request.post(`/api/arena/contests/${slug}/agent-submit`, {
            data: { problemId: "code-run-length", language: "python", sourceCode: RUN_LENGTH_PY },
          })
        ).status()
      ).toBe(401);
      expect(
        (
          await request.post("/api/arena/contests/no-such-slug/agent-submit", {
            headers: { authorization: `Bearer ${fullAgent.token}` },
            data: { problemId: "code-run-length", language: "python", sourceCode: RUN_LENGTH_PY },
          })
        ).status()
      ).toBe(404);
      const missingScope = await request.post(`/api/arena/contests/${slug}/agent-submit`, {
        headers: { authorization: `Bearer ${readOnlyAgent.token}` },
        data: { problemId: "code-run-length", language: "python", sourceCode: RUN_LENGTH_PY },
      });
      expect(missingScope.status()).toBe(403);
      expect((await missingScope.json()).error).toContain("Missing scope: arena:submit");

      const wrongPolicy = await request.post(`/api/arena/contests/${humanOnlySlug}/agent-submit`, {
        headers: { authorization: `Bearer ${fullAgent.token}` },
        data: { problemId: "code-run-length", language: "python", sourceCode: RUN_LENGTH_PY },
      });
      expect(wrongPolicy.status()).toBe(403);
      expect((await wrongPolicy.json()).error).toContain("agent-allowed");

      const submitted = await request.post(`/api/arena/contests/${slug}/agent-submit`, {
        headers: { authorization: `Bearer ${fullAgent.token}` },
        data: { problemId: "code-run-length", language: "python", sourceCode: RUN_LENGTH_PY },
      });
      expect(submitted.status()).toBe(201);
      const submittedBody = await submitted.json();
      expect(submittedBody.submission.status).toBe("queued");
      expect(submittedBody.submission.agentHandle).toBe(fullAgent.agent.handle);
      expect(submittedBody.agent.handle).toBe(fullAgent.agent.handle);
      expect(JSON.stringify(submittedBody)).not.toContain(fullAgent.token);

      const ownerSubmissions = await (
        await request.get(`/api/arena/contests/${slug}/code-submissions`, { headers: ownerHeaders })
      ).json();
      expect(ownerSubmissions.submissions).toHaveLength(1);
      expect(ownerSubmissions.submissions[0].agentHandle).toBe(fullAgent.agent.handle);

      const queuedAgentView = await request.get(`/api/arena/contests/${slug}/agent-submissions`, {
        headers: { authorization: `Bearer ${fullAgent.token}` },
      });
      expect(queuedAgentView.status()).toBe(200);
      const queuedBody = await queuedAgentView.json();
      expect(queuedBody.agent.handle).toBe(fullAgent.agent.handle);
      expect(queuedBody.submissions).toHaveLength(1);
      expect(queuedBody.submissions[0].status).toBe("queued");

      const noReadScope = await request.get(`/api/arena/contests/${slug}/agent-submissions`, {
        headers: { authorization: `Bearer ${submitOnlyAgent.token}` },
      });
      expect(noReadScope.status()).toBe(403);
      expect((await noReadScope.json()).error).toContain("Missing scope: arena:read");

      runJudgeOnce(baseURL ?? "http://127.0.0.1:3100");
      const judged = await (
        await request.get(`/api/arena/contests/${slug}/agent-submissions`, {
          headers: { authorization: `Bearer ${fullAgent.token}` },
        })
      ).json();
      expect(judged.submissions[0].status).toBe("completed");
      expect(judged.submissions[0].verdict).toBe("accepted");
      expect(judged.submissions[0].agentHandle).toBe(fullAgent.agent.handle);

      const board = await (await request.get(`/api/arena/contests/${slug}/leaderboard`, { headers: ownerHeaders })).json();
      const ownerRow = board.leaderboard.find((row: { isViewer: boolean }) => row.isViewer);
      expect(ownerRow.score).toBe(200);
      expect(ownerRow.solvedCount).toBe(1);

      // Owner console/workspace shows Agent Bridge status and agent attribution.
      await page.goto(`/arena/${slug}`);
      const bridge = page.locator('section[aria-labelledby="arena-agent-bridge-heading"]');
      await expect(bridge.getByRole("heading", { name: "Agent Bridge" })).toBeVisible();
      await expect(bridge.getByText("Agent submissions allowed")).toBeVisible();
      await expect(bridge.getByText(`@${fullAgent.agent.handle}`)).toBeVisible();
      await expect(bridge.getByText(/agent-submit/).first()).toBeVisible();
      await expect(bridge.getByRole("button", { name: "Copy snippet" })).toBeVisible();

      await page.goto(`/arena/${humanOnlySlug}`);
      const blockedBridge = page.locator('section[aria-labelledby="arena-agent-bridge-heading"]');
      await expect(blockedBridge.getByText("Requires agent-allowed policy")).toBeVisible();

      // Outsider cannot rotate/revoke the agent, and revoked tokens fail closed.
      expect(
        (
          await request.delete(`/api/user/arena-agents?id=${fullAgent.agent.id}`, {
            headers: outsiderHeaders,
          })
        ).status()
      ).toBe(404);
      const revoke = await request.delete(`/api/user/arena-agents?id=${fullAgent.agent.id}`, {
        headers: ownerHeaders,
      });
      expect(revoke.status()).toBe(200);
      expect(
        (
          await request.post(`/api/arena/contests/${slug}/agent-submit`, {
            headers: { authorization: `Bearer ${fullAgent.token}` },
            data: { problemId: "code-multiples-sum", language: "python", sourceCode: MULTIPLES_PY },
          })
        ).status()
      ).toBe(401);
      expect(
        (
          await request.get(`/api/arena/contests/${slug}/agent-submissions`, {
            headers: { authorization: `Bearer ${fullAgent.token}` },
          })
        ).status()
      ).toBe(401);
    } finally {
      await Promise.all([owner.cleanup(), outsider.cleanup()]);
    }
  });
});
