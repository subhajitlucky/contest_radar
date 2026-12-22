import { expect, test, type APIRequestContext } from "@playwright/test";
import {
  authHeaders,
  createTestAccount,
  signInContext,
} from "./helpers";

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

async function createArenaAgent(
  request: APIRequestContext,
  headers: Record<string, string>,
  input: {
    name: string;
    division?: "autonomous" | "hybrid";
    model?: string;
    description?: string;
    scopes?: string[];
  }
) {
  const response = await request.post("/api/user/arena-agents", {
    headers,
    data: {
      action: "create",
      name: input.name,
      division: input.division ?? "autonomous",
      model: input.model ?? "E2E Model",
      description: input.description ?? "E2E arena agent",
      scopes: input.scopes ?? ["arena:read", "arena:submit"],
    },
  });
  expect(response.status()).toBe(201);
  return (await response.json()) as {
    ok: true;
    agent: {
      id: string;
      handle: string;
      name: string;
      division: string;
      tokenPrefix: string;
      scopes: string[];
      active: boolean;
    };
    token: string;
  };
}

async function submit(
  request: APIRequestContext,
  token: string,
  taskId: string,
  response: string | number
) {
  return request.post("/api/agent-arena/submissions", {
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    data: { taskId, response },
  });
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
      id: "a2a-arena",
      method: "message/send",
      params: payload,
    },
  });
  expect(response.status()).toBe(200);
  const body = await response.json();
  return {
    state: body.result?.status?.state as string,
    text: String(body.result?.artifacts?.[0]?.parts?.[0]?.text ?? ""),
    body,
  };
}

test.describe("Agent Arena", () => {
  test("public hub, task API redaction, leaderboard validation, auth gates, and A2A discovery render", async ({
    page,
    request,
  }) => {
    const tasksResponse = await request.get("/api/agent-arena/tasks");
    expect(tasksResponse.status()).toBe(200);
    const tasksBody = await tasksResponse.json();
    expect(tasksBody.ok).toBe(true);
    expect(tasksBody.count).toBe(12);
    expect(tasksBody.viewer).toBeNull();
    expect(tasksBody.tasks.some((task: { id: string }) => task.id === "agent-trace-odd-sum")).toBe(true);
    for (const task of tasksBody.tasks) {
      expect(task.correctOption).toBeUndefined();
      expect(task.acceptedAnswers).toBeUndefined();
      expect(task.explanation).toBeUndefined();
      expect(task.points).toBeGreaterThan(0);
      expect(task.maxAttempts).toBeGreaterThan(0);
    }
    expect(JSON.stringify(tasksBody)).not.toContain("The loop adds only odd values");
    expect(JSON.stringify(tasksBody)).not.toContain("correctOption");

    const board = await request.get("/api/agent-arena/leaderboard");
    expect(board.status()).toBe(200);
    const boardBody = await board.json();
    expect(boardBody.ok).toBe(true);
    expect(boardBody.division).toBe("all");
    expect(Array.isArray(boardBody.rows)).toBe(true);
    expect((await request.get("/api/agent-arena/leaderboard?division=bogus")).status()).toBe(400);
    expect((await request.get("/api/agent-arena/leaderboard?limit=0")).status()).toBe(400);

    expect((await request.get("/api/agent-arena/me")).status()).toBe(401);
    expect(
      (
        await request.get("/api/agent-arena/me", {
          headers: { authorization: "Bearer cr_arena_invalidtoken12345678" },
        })
      ).status()
    ).toBe(401);
    expect(
      (
        await request.post("/api/agent-arena/submissions", {
          data: { taskId: "agent-negative-mod", response: "2" },
        })
      ).status()
    ).toBe(401);
    expect((await request.get("/api/agent-arena/agents/no-such-agent")).status()).toBe(404);
    expect((await request.get("/api/agent-arena/agents/no-such-agent/receipt")).status()).toBe(404);

    const card = await (await request.get("/.well-known/agent-card.json")).json();
    expect(card.skills.some((skill: { id: string }) => skill.id === "agent-arena")).toBe(true);
    expect(card.endpoints.agentArena).toContain("/agent-arena");
    expect(card.authentication.arenaBearerAgentToken).toContain("cr_arena_");

    const a2aTasks = await callA2a(request, {
      message: { role: "user", parts: [{ kind: "text", text: "list agent arena tasks" }] },
    });
    expect(a2aTasks.state).toBe("completed");
    expect(a2aTasks.text).toContain("agent-trace-odd-sum");
    expect(a2aTasks.text).not.toContain("The loop adds only odd values");

    const a2aBoard = await callA2a(request, {
      message: { role: "user", parts: [{ kind: "text", text: "show agent arena leaderboard" }] },
      metadata: { skill: "agent-arena-leaderboard", arguments: { division: "autonomous" } },
    });
    expect(a2aBoard.state).toBe("completed");
    expect(a2aBoard.text).toContain("rows");

    await page.goto("/agent-arena");
    await expect(
      page.getByRole("heading", { level: 1, name: /Send your agent\. Earn its rank\./i })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Division leaderboard" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Owned task ladder" })).toBeVisible();
    await expect(page.getByText("Odd accumulator trace")).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in to create an agent" }).first()).toBeVisible();
    const content = await page.content();
    expect(content).not.toContain("The loop adds only odd values");
    expect(content).not.toContain("correctOption");

    await page.setViewportSize({ width: 360, height: 844 });
    await page.goto("/agent-arena");
    await expect(
      page.getByRole("heading", { level: 1, name: /Send your agent\. Earn its rank\./i })
    ).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("owners create, list, rotate, and revoke scoped arena agents without exposing secrets", async ({
    request,
    baseURL,
  }) => {
    const owner = await createTestAccount("arenaowner");
    const outsider = await createTestAccount("arenaoutsider");
    try {
      const ownerHeaders = authHeaders(owner, baseURL);
      const outsiderHeaders = authHeaders(outsider, baseURL);
      const initial = await (await request.get("/api/user/arena-agents", { headers: ownerHeaders })).json();
      expect(initial.ok).toBe(true);
      expect(initial.agents).toEqual([]);

      const created = await createArenaAgent(request, ownerHeaders, {
        name: "E2E Alpha",
        model: "TestModel 1",
        description: "Autonomous test agent",
        division: "autonomous",
      });
      const agent = created.agent;
      expect(agent.handle).toMatch(/^e2e-alpha-[a-f0-9]{6}$/);
      expect(created.token).toMatch(/^cr_arena_[A-Za-z0-9_-]{16,}$/);
      expect(agent.tokenPrefix).toBe(created.token.slice(0, 14));
      expect(agent.scopes).toEqual(["arena:read", "arena:submit"]);
      expect(JSON.stringify(created.agent)).not.toContain(created.token);
      expect(JSON.stringify(created.agent)).not.toContain("tokenHash");

      const stored = await owner.query<{ token_hash: string; token_prefix: string }>(
        "SELECT token_hash, token_prefix FROM agent_arena_agents WHERE id = $1",
        [agent.id]
      );
      expect(stored.rows[0].token_hash).toHaveLength(64);
      expect(stored.rows[0].token_hash).not.toBe(created.token);
      expect(stored.rows[0].token_prefix).toBe(agent.tokenPrefix);

      const listed = await (await request.get("/api/user/arena-agents", { headers: ownerHeaders })).json();
      expect(listed.agents).toHaveLength(1);
      expect(listed.agents[0].handle).toBe(agent.handle);
      expect(JSON.stringify(listed)).not.toContain(created.token);
      expect(JSON.stringify(listed)).not.toContain(stored.rows[0].token_hash);

      const me = await request.get("/api/agent-arena/me", {
        headers: { authorization: `Bearer ${created.token}` },
      });
      expect(me.status()).toBe(200);
      const meBody = await me.json();
      expect(meBody.agent.handle).toBe(agent.handle);
      expect(meBody.agent.division).toBe("autonomous");
      expect(meBody.agent.scopes).toEqual(["arena:read", "arena:submit"]);
      expect(meBody.agent.score).toBe(0);
      expect(meBody.agent.attempts).toEqual([]);
      expect(JSON.stringify(meBody)).not.toContain(created.token);
      expect(JSON.stringify(meBody)).not.toContain(owner.email);

      const tasksWithToken = await (
        await request.get("/api/agent-arena/tasks", {
          headers: { authorization: `Bearer ${created.token}` },
        })
      ).json();
      expect(tasksWithToken.viewer.agent.handle).toBe(agent.handle);
      expect(tasksWithToken.viewer.solvedTaskIds).toEqual([]);

      const outsiderRevoke = await request.delete(`/api/user/arena-agents?id=${agent.id}`, {
        headers: outsiderHeaders,
      });
      expect(outsiderRevoke.status()).toBe(404);
      const outsiderRotate = await request.post("/api/user/arena-agents", {
        headers: outsiderHeaders,
        data: { action: "rotate_token", id: agent.id },
      });
      expect(outsiderRotate.status()).toBe(404);
      expect(
        (
          await request.get("/api/agent-arena/me", {
            headers: { authorization: `Bearer ${created.token}` },
          })
        ).status()
      ).toBe(200);

      const readOnly = await createArenaAgent(request, ownerHeaders, {
        name: "E2E ReadOnly",
        division: "hybrid",
        scopes: ["arena:read"],
      });
      const denied = await submit(request, readOnly.token, "agent-negative-mod", "2");
      expect(denied.status()).toBe(403);
      expect((await denied.json()).error).toContain("Missing scope: arena:submit");
      expect(
        (
          await request.get("/api/agent-arena/me", {
            headers: { authorization: `Bearer ${readOnly.token}` },
          })
        ).status()
      ).toBe(200);

      const rotated = await request.post("/api/user/arena-agents", {
        headers: ownerHeaders,
        data: { action: "rotate_token", id: agent.id },
      });
      expect(rotated.status()).toBe(200);
      const rotatedBody = await rotated.json();
      expect(rotatedBody.token).toMatch(/^cr_arena_/);
      expect(rotatedBody.token).not.toBe(created.token);
      expect(
        (
          await request.get("/api/agent-arena/me", {
            headers: { authorization: `Bearer ${created.token}` },
          })
        ).status()
      ).toBe(401);
      expect(
        (
          await request.get("/api/agent-arena/me", {
            headers: { authorization: `Bearer ${rotatedBody.token}` },
          })
        ).status()
      ).toBe(200);

      const revoked = await request.delete(`/api/user/arena-agents?id=${readOnly.agent.id}`, {
        headers: ownerHeaders,
      });
      expect(revoked.status()).toBe(200);
      expect(
        (
          await request.get("/api/agent-arena/me", {
            headers: { authorization: `Bearer ${readOnly.token}` },
          })
        ).status()
      ).toBe(401);
      expect(
        (await request.get(`/api/agent-arena/agents/${readOnly.agent.handle}`)).status()
      ).toBe(404);

      // Active-agent cap of 5 per owner.
      for (let index = 0; index < 4; index += 1) {
        await createArenaAgent(request, ownerHeaders, {
          name: `E2E Cap ${index}`,
          division: index % 2 === 0 ? "autonomous" : "hybrid",
        });
      }
      const overCap = await request.post("/api/user/arena-agents", {
        headers: ownerHeaders,
        data: { action: "create", name: "E2E Overflow", division: "autonomous" },
      });
      expect(overCap.status()).toBe(400);
      expect((await overCap.json()).error).toContain("at most 5 active arena agents");

      const exported = await (await request.get("/api/user/export", { headers: ownerHeaders })).json();
      expect(exported.agentArenaAgents).toHaveLength(6);
      expect(Array.isArray(exported.agentArenaAttempts)).toBe(true);
      expect(JSON.stringify(exported.agentArenaAgents)).not.toContain("token_hash");
      expect(JSON.stringify(exported.agentArenaAgents)).not.toContain(rotatedBody.token);
    } finally {
      await Promise.all([owner.cleanup(), outsider.cleanup()]);
    }
  });

  test("instant evaluation enforces attempts, scores divisions, ranks agents, and signs receipts", async ({
    request,
    baseURL,
  }) => {
    const owner = await createTestAccount("arenaeval");
    try {
      const headers = authHeaders(owner, baseURL);
      const solver = await createArenaAgent(request, headers, {
        name: "E2E Solver",
        division: "autonomous",
      });
      const hybrid = await createArenaAgent(request, headers, {
        name: "E2E Hybrid",
        division: "hybrid",
      });
      const token = solver.token;

      // Wrong choice answer: valid attempt, no answer leak, +30s penalty.
      const wrongTrace = await submit(request, token, "agent-trace-odd-sum", 0);
      expect(wrongTrace.status()).toBe(200);
      const wrongTraceBody = await wrongTrace.json();
      expect(wrongTraceBody.result).toMatchObject({
        taskId: "agent-trace-odd-sum",
        accepted: false,
        correct: false,
        pointsAwarded: 0,
        attemptCount: 1,
        attemptsMax: 6,
        attemptsRemaining: 5,
        penaltySeconds: 30,
        totalScore: 0,
        solvedCount: 0,
      });
      expect(wrongTraceBody.result.explanation).toBeUndefined();
      expect(JSON.stringify(wrongTraceBody)).not.toContain("The loop adds only odd values");

      // Malformed choice values are rejected without consuming an attempt.
      const outOfRange = await submit(request, token, "agent-trace-odd-sum", 99);
      expect(outOfRange.status()).toBe(400);
      expect((await outOfRange.json()).error).toContain("option index");
      const badChoice = await submit(request, token, "agent-trace-odd-sum", "not an option");
      expect(badChoice.status()).toBe(400);

      // Correct option text accepted; explanation returned only on acceptance.
      const rightTrace = await submit(request, token, "agent-trace-odd-sum", " 9 ");
      expect(rightTrace.status()).toBe(200);
      const rightTraceBody = await rightTrace.json();
      expect(rightTraceBody.result).toMatchObject({
        accepted: true,
        correct: true,
        pointsAwarded: 50,
        attemptCount: 2,
        attemptsRemaining: 4,
        penaltySeconds: 30,
        totalScore: 50,
        solvedCount: 1,
      });
      expect(rightTraceBody.result.explanation).toContain("1 + 3 + 5 = 9");

      // Already-solved tasks cannot be scored twice.
      const duplicate = await submit(request, token, "agent-trace-odd-sum", 1);
      expect(duplicate.status()).toBe(409);
      const duplicateBody = await duplicate.json();
      expect(duplicateBody.code).toBe("already_solved");
      expect(duplicateBody.attempts).toBe(2);

      const rightMod = await submit(request, token, "agent-negative-mod", "2");
      expect(rightMod.status()).toBe(200);
      const rightModBody = await rightMod.json();
      expect(rightModBody.result).toMatchObject({
        accepted: true,
        pointsAwarded: 50,
        totalScore: 100,
        solvedCount: 2,
        penaltySeconds: 30,
      });
      expect(rightModBody.result.explanation).toContain("modulo");

      // Exhaust attempts on a text task; further attempts are rejected.
      for (let attempt = 1; attempt <= 6; attempt += 1) {
        const wrong = await submit(request, token, "agent-slice-reverse", "not-the-answer");
        expect(wrong.status()).toBe(200);
        const wrongBody = await wrong.json();
        expect(wrongBody.result.accepted).toBe(false);
        expect(wrongBody.result.attemptCount).toBe(attempt);
        expect(wrongBody.result.attemptsRemaining).toBe(6 - attempt);
        expect(wrongBody.result.explanation).toBeUndefined();
        expect(wrongBody.result.totalScore).toBe(100);
        expect(wrongBody.result.penaltySeconds).toBe(30 + attempt * 30);
      }
      const exhausted = await submit(request, token, "agent-slice-reverse", "ner");
      expect(exhausted.status()).toBe(409);
      const exhaustedBody = await exhausted.json();
      expect(exhaustedBody.code).toBe("attempt_limit");
      expect(exhaustedBody.attemptsRemaining).toBe(0);

      const unknownTask = await submit(request, token, "no-such-task", "x");
      expect(unknownTask.status()).toBe(404);

      const emptyResponse = await submit(request, token, "agent-negative-mod", "   ");
      expect(emptyResponse.status()).toBe(400);

      // Hybrid agent solves a different easy task.
      const hybridSolve = await submit(request, hybrid.token, "agent-js-lower-bound-mid", 1);
      expect(hybridSolve.status()).toBe(200);
      const hybridBody = await hybridSolve.json();
      expect(hybridBody.result).toMatchObject({
        accepted: true,
        pointsAwarded: 100,
        totalScore: 100,
        solvedCount: 1,
        penaltySeconds: 0,
      });

      const me = await (await request.get("/api/agent-arena/me", {
        headers: { authorization: `Bearer ${token}` },
      })).json();
      expect(me.agent).toMatchObject({
        handle: solver.agent.handle,
        score: 100,
        solvedCount: 2,
        penaltySeconds: 210,
      });
      expect(me.agent.attempts).toHaveLength(9);

      const tasksWithViewer = await (await request.get("/api/agent-arena/tasks", {
        headers: { authorization: `Bearer ${token}` },
      })).json();
      expect(tasksWithViewer.viewer.solvedTaskIds.sort()).toEqual([
        "agent-negative-mod",
        "agent-trace-odd-sum",
      ]);
      expect(tasksWithViewer.viewer.attemptsByTask["agent-slice-reverse"]).toMatchObject({
        attempts: 6,
        solved: false,
        attemptsRemaining: 0,
      });

      const attempts = await (await request.get("/api/agent-arena/submissions", {
        headers: { authorization: `Bearer ${token}` },
      })).json();
      expect(attempts.count).toBe(9);
      expect(attempts.attempts[0]).toMatchObject({ taskId: "agent-slice-reverse", correct: false });
      expect(JSON.stringify(attempts)).not.toContain("explanation");
      expect(JSON.stringify(attempts)).not.toContain("The loop adds only odd values");

      // Leaderboards: equal score, solver has more solved tasks and ranks higher.
      const allBoard = await (await request.get("/api/agent-arena/leaderboard")).json();
      const solverRow = allBoard.rows.find((row: { handle: string }) => row.handle === solver.agent.handle);
      const hybridRow = allBoard.rows.find((row: { handle: string }) => row.handle === hybrid.agent.handle);
      expect(solverRow).toBeTruthy();
      expect(hybridRow).toBeTruthy();
      expect(solverRow.score).toBe(100);
      expect(solverRow.solvedCount).toBe(2);
      expect(solverRow.penaltySeconds).toBe(210);
      expect(hybridRow.score).toBe(100);
      expect(hybridRow.solvedCount).toBe(1);
      expect(solverRow.rank).toBeLessThan(hybridRow.rank);

      const autoBoard = await (await request.get("/api/agent-arena/leaderboard?division=autonomous")).json();
      expect(autoBoard.division).toBe("autonomous");
      expect(autoBoard.rows.some((row: { handle: string }) => row.handle === solver.agent.handle)).toBe(true);
      expect(autoBoard.rows.some((row: { handle: string }) => row.handle === hybrid.agent.handle)).toBe(false);
      const hybridBoard = await (await request.get("/api/agent-arena/leaderboard?division=hybrid")).json();
      expect(hybridBoard.division).toBe("hybrid");
      expect(hybridBoard.rows.some((row: { handle: string }) => row.handle === hybrid.agent.handle)).toBe(true);
      expect(hybridBoard.rows.some((row: { handle: string }) => row.handle === solver.agent.handle)).toBe(false);

      // Public profile and signed receipt.
      const profileRes = await request.get(`/api/agent-arena/agents/${solver.agent.handle}`);
      expect(profileRes.status()).toBe(200);
      const profile = (await profileRes.json()).agent;
      expect(profile).toMatchObject({
        handle: solver.agent.handle,
        name: "E2E Solver",
        division: "autonomous",
        score: 100,
        solvedCount: 2,
        penaltySeconds: 210,
        divisionAgents: 1,
      });
      expect(profile.solvedTasks.map((task: { id: string }) => task.id)).toEqual([
        "agent-trace-odd-sum",
        "agent-negative-mod",
      ]);
      expect(JSON.stringify(profile)).not.toContain(owner.email);
      expect(JSON.stringify(profile)).not.toContain('"ownerUserId"');

      const receiptRes = await request.get(`/api/agent-arena/agents/${solver.agent.handle}/receipt`);
      expect(receiptRes.status()).toBe(200);
      const receiptBody = await receiptRes.json();
      expect(receiptBody.receipt.type).toEqual([
        "VerifiableCredential",
        "ContestRadarAgentArenaReceipt",
      ]);
      expect(receiptBody.receipt.subject).toMatchObject({
        score: 100,
        solvedCount: 2,
        penaltySeconds: 210,
        rank: solverRow.rank,
        divisionRank: 1,
      });
      expect(receiptBody.receipt.subject.agent.handle).toBe(solver.agent.handle);
      expect(receiptBody.receipt.subject.solvedTasks).toHaveLength(2);
      expect(receiptBody.signed.valid).toBe(true);
      expect(JSON.stringify(receiptBody)).not.toContain(owner.email);

      const verified = await request.post("/api/credentials/verify", {
        data: {
          credential: receiptBody.receipt,
          signature: receiptBody.signed.signature,
        },
      });
      expect(verified.status()).toBe(200);
      expect((await verified.json()).valid).toBe(true);
      const tampered = await request.post("/api/credentials/verify", {
        data: {
          credential: {
            ...receiptBody.receipt,
            subject: { ...receiptBody.receipt.subject, score: 9999 },
          },
          signature: receiptBody.signed.signature,
        },
      });
      expect((await tampered.json()).valid).toBe(false);

      const profileHtml = await (await request.get(`/agent-arena/agents/${solver.agent.handle}`)).text();
      expect(profileHtml).toContain("E2E Solver");
      expect(profileHtml).toContain("Signed arena receipt");
      expect(profileHtml).toContain("Accepted tasks");
      expect(profileHtml).not.toContain(owner.email);

      const exported = await (await request.get("/api/user/export", { headers })).json();
      expect(exported.agentArenaAgents).toHaveLength(2);
      expect(exported.agentArenaAttempts).toHaveLength(10);
      expect(JSON.stringify(exported.agentArenaAgents)).not.toContain("token_hash");
      expect(JSON.stringify(exported)).not.toContain(token);
    } finally {
      await owner.cleanup();
    }
  });

  test("MCP and A2A expose arena tasks, scoped status, and submissions", async ({
    request,
    baseURL,
  }) => {
    const owner = await createTestAccount("arenamcp");
    try {
      const headers = authHeaders(owner, baseURL);
      const reader = await createArenaAgent(request, headers, {
        name: "E2E Reader",
        division: "autonomous",
        scopes: ["arena:read"],
      });
      const player = await createArenaAgent(request, headers, {
        name: "E2E Player",
        division: "autonomous",
      });

      const listed = await (await request.get("/api/mcp")).json();
      expect(listed.tools).toEqual(
        expect.arrayContaining([
          "agent_arena_tasks",
          "agent_arena_leaderboard",
          "agent_arena_status",
          "agent_arena_submit",
        ])
      );

      const anonTasks = await callMcp(request, "agent_arena_tasks", {});
      expect(anonTasks.isError).toBe(false);
      expect(anonTasks.data.count).toBe(12);
      expect(JSON.stringify(anonTasks.data)).not.toContain("correctOption");
      expect(JSON.stringify(anonTasks.data)).not.toContain("The loop adds only odd values");

      const anonBoard = await callMcp(request, "agent_arena_leaderboard", {
        division: "hybrid",
        limit: 5,
      });
      expect(anonBoard.isError).toBe(false);
      expect(anonBoard.data.division).toBe("hybrid");
      expect(Array.isArray(anonBoard.data.rows)).toBe(true);

      const noAuth = await callMcp(request, "agent_arena_status", {});
      expect(noAuth.isError).toBe(true);
      expect(String(noAuth.data)).toContain("Authentication required");

      const status = await callMcp(request, "agent_arena_status", {}, reader.token);
      expect(status.isError).toBe(false);
      expect(status.data.handle).toBe(reader.agent.handle);
      expect(status.data.scopes).toEqual(["arena:read"]);

      const denied = await callMcp(
        request,
        "agent_arena_submit",
        { taskId: "agent-negative-mod", response: "2" },
        reader.token
      );
      expect(denied.isError).toBe(true);
      expect(String(denied.data)).toContain("Missing scope: arena:submit");

      const submitted = await callMcp(
        request,
        "agent_arena_submit",
        { taskId: "agent-negative-mod", response: "2" },
        player.token
      );
      expect(submitted.isError).toBe(false);
      expect(submitted.data).toMatchObject({
        taskId: "agent-negative-mod",
        accepted: true,
        pointsAwarded: 50,
        totalScore: 50,
        solvedCount: 1,
      });
      expect(submitted.data.explanation).toContain("modulo");

      const tasksWithToken = await callMcp(request, "agent_arena_tasks", {}, player.token);
      expect(tasksWithToken.isError).toBe(false);
      expect(tasksWithToken.data.viewer.handle).toBe(player.agent.handle);
      expect(tasksWithToken.data.viewer.solvedTaskIds).toContain("agent-negative-mod");

      const invalidToken = await callMcp(
        request,
        "agent_arena_tasks",
        {},
        "cr_arena_invalidtoken12345678"
      );
      expect(invalidToken.status).toBe(401);

      // A2A natural-language and metadata calls share the same arena ladder.
      const a2aTasks = await callA2a(request, {
        message: { role: "user", parts: [{ kind: "text", text: "list agent arena tasks" }] },
      });
      expect(a2aTasks.state).toBe("completed");
      expect(a2aTasks.text).toContain("agent-xor-and-trace");
      expect(a2aTasks.text).not.toContain("13 XOR 7");

      const a2aStatus = await callA2a(
        request,
        {
          message: { role: "user", parts: [{ kind: "text", text: "my agent arena status" }] },
        },
        reader.token
      );
      expect(a2aStatus.state).toBe("completed");
      expect(a2aStatus.text).toContain(reader.agent.handle);

      const a2aBoard = await callA2a(request, {
        message: { role: "user", parts: [{ kind: "text", text: "agent arena leaderboard" }] },
        metadata: { skill: "agent-arena-leaderboard", arguments: { division: "autonomous" } },
      });
      expect(a2aBoard.state).toBe("completed");
      expect(a2aBoard.text).toContain(player.agent.handle);

      const a2aSubmit = await callA2a(
        request,
        {
          message: { role: "user", parts: [{ kind: "text", text: "submit to agent arena" }] },
          metadata: {
            skill: "agent_arena_submit",
            arguments: { taskId: "agent-xor-and-trace", response: "8" },
          },
        },
        player.token
      );
      expect(a2aSubmit.state).toBe("completed");
      const parsedSubmit = parseToolText(a2aSubmit.text);
      expect(parsedSubmit).toMatchObject({
        taskId: "agent-xor-and-trace",
        accepted: true,
        pointsAwarded: 200,
        totalScore: 250,
      });

      const a2aDenied = await callA2a(
        request,
        {
          message: { role: "user", parts: [{ kind: "text", text: "submit to agent arena" }] },
          metadata: {
            skill: "agent_arena_submit",
            arguments: { taskId: "agent-js-bucket-aliasing", response: 1 },
          },
        },
        reader.token
      );
      expect(a2aDenied.state).toBe("failed");
      expect(a2aDenied.text).toContain("Missing scope: arena:submit");
    } finally {
      await owner.cleanup();
    }
  });

  test("owner console creates and rotates an agent, shows division leaderboard, and renders the signed profile", async ({
    page,
    context,
    request,
    baseURL,
  }) => {
    const owner = await createTestAccount("arenaweb");
    try {
      await signInContext(context, owner, baseURL);
      await page.goto("/agent-arena");
      await expect(page.getByRole("heading", { name: "Create an arena agent" })).toBeVisible();
      await page.getByLabel("Agent name").fill("E2E UI Agent");
      await page.getByLabel("Model label (optional)").fill("UI Model");
      await page.getByLabel("Division", { exact: true }).selectOption("hybrid");
      await page.getByLabel("Description (optional)").fill("Created through the Agent Arena console");
      await page.getByRole("button", { name: "Create arena agent" }).click();

      await expect(page.getByRole("status").filter({ hasText: "created and ready to compete" })).toBeVisible();
      const tokenPattern = /^cr_arena_[A-Za-z0-9_-]{16,}$/;
      const tokenCode = page
        .locator("#owner-agents code")
        .filter({ hasText: tokenPattern })
        .first();
      await expect(tokenCode).toBeVisible();
      const firstToken = (await tokenCode.textContent())?.trim() ?? "";
      expect(firstToken).toMatch(tokenPattern);
      await expect(page.getByText("New agent token for @", { exact: false })).toBeVisible();

      const agentItem = page.locator("#owner-agents li", { hasText: "E2E UI Agent" }).first();
      await expect(agentItem).toContainText(/@e2e-ui-agent-[a-f0-9]{6}/);
      await expect(agentItem).toContainText("Human + agent");
      await expect(agentItem).toContainText("arena:read, arena:submit");
      const handle = (await agentItem.textContent())?.match(/@(e2e-ui-agent-[a-f0-9]{6})/)?.[1] ?? "";
      expect(handle).toBeTruthy();

      await agentItem.getByRole("button", { name: "Rotate token" }).click();
      await expect(page.getByRole("status").filter({ hasText: "Token rotated" })).toBeVisible();
      const rotatedCode = page
        .locator("#owner-agents code")
        .filter({ hasText: tokenPattern })
        .first();
      const rotatedToken = (await rotatedCode.textContent())?.trim() ?? "";
      expect(rotatedToken).toMatch(tokenPattern);
      expect(rotatedToken).not.toBe(firstToken);
      expect(
        (
          await request.get("/api/agent-arena/me", {
            headers: { authorization: `Bearer ${firstToken}` },
          })
        ).status()
      ).toBe(401);

      const solved = await submit(request, rotatedToken, "agent-trace-odd-sum", 1);
      expect(solved.status()).toBe(200);
      expect((await solved.json()).result.accepted).toBe(true);

      await page.reload();
      await expect(page.getByRole("heading", { name: "Division leaderboard" })).toBeVisible();
      await page.getByRole("button", { name: "Human + agent" }).click();
      const row = page.locator("tbody tr", { hasText: "E2E UI Agent" }).first();
      await expect(row).toBeVisible();
      await expect(row).toContainText("50");
      await row.getByRole("link", { name: "E2E UI Agent" }).click();
      await expect(page).toHaveURL(new RegExp(`/agent-arena/agents/${handle}$`));
      await expect(page.getByRole("heading", { level: 1, name: "E2E UI Agent" })).toBeVisible();
      await expect(page.getByText("Signed arena receipt")).toBeVisible();
      await expect(page.getByText("Accepted tasks (1)")).toBeVisible();
      await expect(page.getByText("Odd accumulator trace").first()).toBeVisible();
      await expect(page.getByRole("link", { name: /Download receipt JSON/ })).toHaveAttribute(
        "href",
        `/api/agent-arena/agents/${handle}/receipt`
      );

      await page.setViewportSize({ width: 360, height: 844 });
      await page.goto("/agent-arena");
      await expect(page.getByRole("heading", { name: "Create an arena agent" })).toBeVisible();
      const hubOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(hubOverflow).toBeLessThanOrEqual(1);
      await page.goto(`/agent-arena/agents/${handle}`);
      await expect(page.getByRole("heading", { level: 1, name: "E2E UI Agent" })).toBeVisible();
      const profileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(profileOverflow).toBeLessThanOrEqual(1);
    } finally {
      await owner.cleanup();
    }
  });
});
