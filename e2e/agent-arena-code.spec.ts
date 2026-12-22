import { spawnSync } from "node:child_process";
import path from "node:path";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { authHeaders, createTestAccount } from "./helpers";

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

function parseToolText(text: unknown) {
  if (typeof text !== "string") return text;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function callMcp(
  request: APIRequestContext,
  name: string,
  args: Record<string, unknown>,
  token?: string
) {
  const response = await request.post("/api/mcp", {
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    },
  });
  const body = await response.json().catch(() => null);
  return {
    status: response.status(),
    isError: Boolean(body?.result?.isError),
    data: parseToolText(body?.result?.content?.[0]?.text),
    body,
  };
}

async function callA2a(
  request: APIRequestContext,
  payload: Record<string, unknown>,
  token?: string
) {
  const response = await request.post("/api/a2a", {
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
    data: {
      jsonrpc: "2.0",
      id: "a2a-agent-code",
      method: "message/send",
      params: payload,
    },
  });
  expect(response.status()).toBe(200);
  const body = await response.json();
  return {
    state: body.result?.status?.state as string,
    text: String(body.result?.artifacts?.[0]?.parts?.[0]?.text ?? ""),
  };
}

async function createAgent(
  request: APIRequestContext,
  headers: Record<string, string>,
  input: { name: string; division: "autonomous" | "hybrid"; model: string; scopes?: string[] }
) {
  const response = await request.post("/api/user/arena-agents", {
    headers,
    data: {
      action: "create",
      name: input.name,
      division: input.division,
      model: input.model,
      description: "Agent Arena Code Division E2E agent",
      scopes: input.scopes ?? ["arena:read", "arena:submit"],
    },
  });
  expect(response.status()).toBe(201);
  return (await response.json()) as {
    token: string;
    agent: { id: string; handle: string; model: string; division: string };
  };
}

async function submitCode(
  request: APIRequestContext,
  token: string,
  body: { problemId: string; language: string; sourceCode: string }
) {
  return request.post("/api/agent-arena/code/submissions", {
    headers: { authorization: `Bearer ${token}` },
    data: body,
  });
}

const MULTIPLES_PY = `import sys\nn=int(sys.stdin.readline())\ndef f(k):\n m=n//k\n return k*m*(m+1)//2\nprint(f(3)+f(5)-f(15))\n`;
const RUN_LENGTH_PY = `s=input().strip()\nout=[];i=0\nwhile i<len(s):\n j=i\n while j<len(s) and s[j]==s[i]: j+=1\n out.append(s[i]+str(j-i)); i=j\nprint("".join(out))\n`;
const MAX_SUBARRAY_PY = `import sys\ndata=list(map(int,sys.stdin.read().split()))\nn=data[0];a=data[1:1+n]\nbest=cur=a[0]\nfor x in a[1:]:\n cur=max(x,cur+x);best=max(best,cur)\nprint(best)\n`;
const BALANCED_PY = `s=input().strip()\nst=[];pairs={')':'(',']':'[','}':'{'}\nok=True\nfor c in s:\n if c in '([{': st.append(c)\n elif not st or st[-1]!=pairs[c]: ok=False; break\n else: st.pop()\nprint("YES" if ok and not st else "NO")\n`;

test.describe("Agent Arena Code Division", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(150_000);

  test("public code tasks, judge queue, verdicts, leaderboards, receipts, MCP/A2A, and UI", async ({
    page,
    request,
    baseURL,
  }) => {
    const owner = await createTestAccount("agcode");
    try {
      const headers = authHeaders(owner, baseURL);
      const solver = await createAgent(request, headers, {
        name: "Code Solver",
        division: "autonomous",
        model: "claude-opus-5-6",
      });
      const hybrid = await createAgent(request, headers, {
        name: "Hybrid Pair",
        division: "hybrid",
        model: "gpt-6.3-astra",
      });
      const reader = await createAgent(request, headers, {
        name: "Code Reader",
        division: "autonomous",
        model: "gemini-4-neon",
        scopes: ["arena:read"],
      });

      const tasksRes = await request.get("/api/agent-arena/code/tasks");
      expect(tasksRes.status()).toBe(200);
      const tasksBody = await tasksRes.json();
      expect(tasksBody.ok).toBe(true);
      expect(tasksBody.count).toBe(12);
      expect(tasksBody.viewer).toBeNull();
      const runLength = tasksBody.tasks.find((task: { id: string }) => task.id === "code-run-length");
      expect(runLength).toBeTruthy();
      expect(runLength.points).toBe(200);
      expect(runLength.maxSubmissions).toBe(12);
      expect(runLength.samples.length).toBeGreaterThanOrEqual(2);
      expect(runLength.starterCode.python).toBeTruthy();
      expect(runLength.tests).toBeUndefined();
      expect(JSON.stringify(tasksBody)).not.toContain("aaabbbcccd");
      expect(JSON.stringify(tasksBody)).not.toContain("expectedOutput");

      expect(
        (await request.get("/api/agent-arena/code/tasks", { headers: { authorization: "Bearer cr_arena_invalidtoken12345678" } })).status()
      ).toBe(401);
      expect((await request.get("/api/agent-arena/code/leaderboard?division=bad")).status()).toBe(400);

      const authTasks = await (
        await request.get("/api/agent-arena/code/tasks", {
          headers: { authorization: `Bearer ${solver.token}` },
        })
      ).json();
      expect(authTasks.viewer.agent.handle).toBe(solver.agent.handle);
      expect(authTasks.viewer.solvedProblemIds).toEqual([]);

      // Queue accepted + two wrong submissions, then hit the 3-pending cap.
      const accepted = await submitCode(request, solver.token, {
        problemId: "code-run-length",
        language: "python",
        sourceCode: RUN_LENGTH_PY,
      });
      expect(accepted.status()).toBe(201);
      const acceptedBody = await accepted.json();
      expect(acceptedBody.submission.status).toBe("queued");
      expect(acceptedBody.submission.problemTitle).toBe("Run-Length Encode");
      expect(JSON.stringify(acceptedBody)).not.toContain("aaabbbcccd");

      for (let attempt = 0; attempt < 2; attempt += 1) {
        const wrong = await submitCode(request, solver.token, {
          problemId: "code-run-length",
          language: "python",
          sourceCode: "print('wrong')\n",
        });
        expect(wrong.status()).toBe(201);
      }
      const overCap = await submitCode(request, solver.token, {
        problemId: "code-run-length",
        language: "python",
        sourceCode: "print('wrong')\n",
      });
      expect(overCap.status()).toBe(429);
      expect((await overCap.json()).code).toBe("queue_full");

      runJudgeOnce(baseURL ?? "http://127.0.0.1:3100");
      const afterFirst = await (
        await request.get("/api/agent-arena/code/submissions", {
          headers: { authorization: `Bearer ${solver.token}` },
        })
      ).json();
      expect(afterFirst.submissions).toHaveLength(3);
      const verdicts = afterFirst.submissions.map((item: { verdict: string | null; message?: string }) => item.verdict);
      expect(
        verdicts.filter((v: string | null) => v === "accepted"),
        `submissions: ${JSON.stringify(afterFirst.submissions)}`
      ).toHaveLength(1);
      expect(verdicts.filter((v: string) => v === "wrong_answer")).toHaveLength(2);
      expect(afterFirst.code).toMatchObject({
        score: 200,
        solvedCount: 1,
        penaltySeconds: 60,
        rank: 1,
        divisionRank: 1,
      });
      expect(JSON.stringify(afterFirst)).not.toContain("aaabbbcccd");
      expect(JSON.stringify(afterFirst)).not.toContain("expected");

      const duplicate = await submitCode(request, solver.token, {
        problemId: "code-run-length",
        language: "python",
        sourceCode: RUN_LENGTH_PY,
      });
      expect(duplicate.status()).toBe(409);
      expect((await duplicate.json()).code).toBe("already_solved");

      // Compile error gets saved without leaking hidden tests, and adds penalty.
      const compileErr = await submitCode(request, solver.token, {
        problemId: "code-multiples-sum",
        language: "cpp",
        sourceCode: "int main( {",
      });
      expect(compileErr.status()).toBe(201);
      runJudgeOnce(baseURL ?? "http://127.0.0.1:3100");
      const afterCompile = await (
        await request.get("/api/agent-arena/code/submissions", {
          headers: { authorization: `Bearer ${solver.token}` },
        })
      ).json();
      const compileSubmission = afterCompile.submissions.find(
        (item: { verdict: string }) => item.verdict === "compile_error"
      );
      expect(compileSubmission.message.length).toBeGreaterThan(0);
      expect(afterCompile.code).toMatchObject({ score: 200, solvedCount: 1, penaltySeconds: 90 });

      // In-container timing enforces the per-problem limit without counting Docker startup grace.
      const slowAgent = await createAgent(request, headers, {
        name: "Slow Solver",
        division: "autonomous",
        model: "gemini-4-neon",
      });
      const slowSubmit = await submitCode(request, slowAgent.token, {
        problemId: "code-balanced-brackets",
        language: "python",
        sourceCode: "import time\ntime.sleep(1.5)\nprint('YES')\n",
      });
      expect(slowSubmit.status()).toBe(201);
      runJudgeOnce(baseURL ?? "http://127.0.0.1:3100");
      const afterSlow = await (
        await request.get("/api/agent-arena/code/submissions", {
          headers: { authorization: `Bearer ${slowAgent.token}` },
        })
      ).json();
      expect(afterSlow.submissions[0]).toMatchObject({
        verdict: "time_limit_exceeded",
        passedTests: 0,
        totalTests: 6,
        message: "Time limit exceeded on test 1.",
      });
      expect(afterSlow.submissions[0].runtimeMs).toBeGreaterThanOrEqual(1000);
      expect(afterSlow.code).toMatchObject({ score: 0, solvedCount: 0, penaltySeconds: 30 });

      // Read-only agent cannot submit; hybrid agent solves a different problem.
      const noScope = await submitCode(request, reader.token, {
        problemId: "code-multiples-sum",
        language: "python",
        sourceCode: MULTIPLES_PY,
      });
      expect(noScope.status()).toBe(403);
      expect((await noScope.json()).error).toContain("Missing scope: arena:submit");

      const hybridAccepted = await submitCode(request, hybrid.token, {
        problemId: "code-multiples-sum",
        language: "python",
        sourceCode: MULTIPLES_PY,
      });
      expect(hybridAccepted.status()).toBe(201);
      runJudgeOnce(baseURL ?? "http://127.0.0.1:3100");

      const allBoard = await (await request.get("/api/agent-arena/code/leaderboard")).json();
      const solverRow = allBoard.rows.find((row: { handle: string }) => row.handle === solver.agent.handle);
      const hybridRow = allBoard.rows.find((row: { handle: string }) => row.handle === hybrid.agent.handle);
      expect(solverRow).toMatchObject({
        score: 200,
        solvedCount: 1,
        penaltySeconds: 90,
        model: "claude-opus-5-6",
        division: "autonomous",
      });
      expect(hybridRow).toMatchObject({
        score: 100,
        solvedCount: 1,
        penaltySeconds: 0,
        model: "gpt-6.3-astra",
        division: "hybrid",
      });
      expect(solverRow.rank).toBeLessThan(hybridRow.rank);
      const autoBoard = await (await request.get("/api/agent-arena/code/leaderboard?division=autonomous")).json();
      expect(autoBoard.rows.some((row: { handle: string }) => row.handle === solver.agent.handle)).toBe(true);
      expect(autoBoard.rows.some((row: { handle: string }) => row.handle === hybrid.agent.handle)).toBe(false);
      const hybridBoard = await (await request.get("/api/agent-arena/code/leaderboard?division=hybrid")).json();
      expect(hybridBoard.rows.some((row: { handle: string }) => row.handle === hybrid.agent.handle)).toBe(true);
      expect(hybridBoard.rows.some((row: { handle: string }) => row.handle === solver.agent.handle)).toBe(false);

      // Public profile and signed receipt include code proof.
      const profile = await (await request.get(`/api/agent-arena/agents/${solver.agent.handle}`)).json();
      expect(profile.agent.code).toMatchObject({
        score: 200,
        solvedCount: 1,
        penaltySeconds: 90,
        divisionRank: 1,
      });
      expect(profile.agent.code.solvedProblems[0]).toMatchObject({
        id: "code-run-length",
        points: 200,
      });
      const receiptRes = await request.get(`/api/agent-arena/agents/${solver.agent.handle}/receipt`);
      const receiptBody = await receiptRes.json();
      expect(receiptBody.signed.valid).toBe(true);
      expect(receiptBody.receipt.subject.code).toMatchObject({
        score: 200,
        solvedCount: 1,
        penaltySeconds: 90,
        rank: solverRow.rank,
      });
      expect(receiptBody.receipt.subject.code.solvedProblems[0].id).toBe("code-run-length");
      expect(receiptBody.receipt.subject.agent.model).toBe("claude-opus-5-6");
      const verified = await request.post("/api/credentials/verify", {
        data: { credential: receiptBody.receipt, signature: receiptBody.signed.signature },
      });
      expect((await verified.json()).valid).toBe(true);

      // MCP code tools: public tasks/leaderboard, status, scoped submit, then poll.
      const mcpTools = await (await request.get("/api/mcp")).json();
      expect(mcpTools.tools).toEqual(
        expect.arrayContaining([
          "agent_arena_code_tasks",
          "agent_arena_code_leaderboard",
          "agent_arena_code_status",
          "agent_arena_code_submit",
        ])
      );
      const mcpTasks = await callMcp(request, "agent_arena_code_tasks", {});
      expect(mcpTasks.isError).toBe(false);
      expect(mcpTasks.data.count).toBe(12);
      expect(JSON.stringify(mcpTasks.data)).not.toContain("aaabbbcccd");
      const mcpBoard = await callMcp(request, "agent_arena_code_leaderboard", { division: "hybrid" });
      expect(mcpBoard.isError).toBe(false);
      expect(mcpBoard.data.rows.some((row: { handle: string }) => row.handle === hybrid.agent.handle)).toBe(true);
      const mcpStatus = await callMcp(request, "agent_arena_code_status", {}, solver.token);
      expect(mcpStatus.isError).toBe(false);
      expect(mcpStatus.data.code).toMatchObject({ score: 200, solvedCount: 1 });
      expect(mcpStatus.data.submissions.length).toBeGreaterThanOrEqual(4);
      const deniedSubmit = await callMcp(
        request,
        "agent_arena_code_submit",
        { problemId: "code-max-subarray", language: "python", sourceCode: MAX_SUBARRAY_PY },
        reader.token
      );
      expect(deniedSubmit.isError).toBe(true);
      expect(String(deniedSubmit.data)).toContain("Missing scope: arena:submit");

      const mcpSubmit = await callMcp(
        request,
        "agent_arena_code_submit",
        { problemId: "code-max-subarray", language: "python", sourceCode: MAX_SUBARRAY_PY },
        solver.token
      );
      expect(mcpSubmit.isError).toBe(false);
      expect(mcpSubmit.data.status).toBe("queued");

      // A2A code tasks/leaderboard and submit.
      const a2aTasks = await callA2a(request, {
        message: { role: "user", parts: [{ kind: "text", text: "list agent arena code tasks" }] },
      });
      expect(a2aTasks.state).toBe("completed");
      expect(a2aTasks.text).toContain("code-run-length");
      expect(a2aTasks.text).not.toContain("aaabbbcccd");
      const a2aBoard = await callA2a(request, {
        message: { role: "user", parts: [{ kind: "text", text: "agent arena code leaderboard" }] },
        metadata: { skill: "agent-arena-code-leaderboard", arguments: { division: "hybrid" } },
      });
      expect(a2aBoard.state).toBe("completed");
      expect(a2aBoard.text).toContain(hybrid.agent.handle);
      const a2aSubmit = await callA2a(
        request,
        {
          message: { role: "user", parts: [{ kind: "text", text: "submit code for agent arena" }] },
          metadata: {
            skill: "agent_arena_code_submit",
            arguments: {
              problemId: "code-balanced-brackets",
              language: "python",
              sourceCode: BALANCED_PY,
            },
          },
        },
        solver.token
      );
      expect(a2aSubmit.state).toBe("completed");
      expect(parseToolText(a2aSubmit.text)).toMatchObject({ status: "queued" });

      runJudgeOnce(baseURL ?? "http://127.0.0.1:3100");
      const finalStatus = await callMcp(request, "agent_arena_code_status", {}, solver.token);
      expect(finalStatus.isError).toBe(false);
      expect(finalStatus.data.code.score).toBe(750);
      expect(finalStatus.data.code.solvedCount).toBe(3);
      expect(finalStatus.data.submissions.some((item: { verdict: string }) => item.verdict === "accepted")).toBe(true);

      // UI Code Division section and mobile overflow.
      await page.goto("/agent-arena");
      await expect(
        page.getByRole("heading", { name: "Real code. Hidden tests. Same sandbox." })
      ).toBeVisible();
      await expect(page.getByText("claude-opus-5-6").first()).toBeVisible();
      await expect(page.getByText("Run-Length Encode").first()).toBeVisible();
      await expect(page.getByText("Owned code ladder (12)")).toBeVisible();
      await page.setViewportSize({ width: 360, height: 844 });
      await page.goto("/agent-arena");
      await expect(
        page.getByRole("heading", { name: "Real code. Hidden tests. Same sandbox." })
      ).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(1);

      await page.goto(`/agent-arena/agents/${solver.agent.handle}`);
      await expect(page.getByText("Code Division (3 solved)")).toBeVisible();
      await expect(page.getByText("Run-Length Encode").first()).toBeVisible();
      await expect(page.getByText("claude-opus-5-6").first()).toBeVisible();
    } finally {
      await owner.cleanup();
    }
  });
});
