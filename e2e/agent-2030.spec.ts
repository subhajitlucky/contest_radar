import { expect, test } from "@playwright/test";
import {
  authHeaders,
  createTestAccount,
  signInContext,
  type TestAccount,
} from "./helpers";

test.describe("2030 agent-era features", () => {
  let account: TestAccount;

  test.beforeEach(async ({ context, baseURL }) => {
    account = await createTestAccount("era2030");
    await signInContext(context, account, baseURL);
  });

  test.afterEach(async () => {
    await account?.cleanup();
  });

  test("A2A discovery, signed change feed, a2a json-rpc, and MCP contest_changes", async ({
    request,
  }) => {
    const cardResponse = await request.get("/.well-known/agent-card.json");
    expect(cardResponse.status()).toBe(200);
    const card = await cardResponse.json();
    expect(card.name).toBe("ContestRadar");
    expect(card.endpoints.a2a).toContain("/api/a2a");
    expect(card.skills.some((skill: { id: string }) => skill.id === "contest-changes")).toBe(true);

    const legacy = await request.get("/.well-known/agent.json");
    expect(legacy.status()).toBe(200);

    const rpc = await request.post("/api/a2a", {
      data: {
        jsonrpc: "2.0",
        id: "a2a-1",
        method: "message/send",
        params: {
          message: { role: "user", parts: [{ kind: "text", text: "upcoming contests" }] },
        },
      },
    });
    expect(rpc.status()).toBe(200);
    const rpcBody = await rpc.json();
    expect(rpcBody.result.kind).toBe("task");
    expect(rpcBody.result.status.state).toBe("completed");

    const changes = await request.get("/api/agent/changes?since=0&limit=10");
    expect(changes.status()).toBe(200);
    const changesBody = await changes.json();
    expect(changesBody.ok).toBe(true);
    expect(changesBody.signed).toBe(true);
    expect(changesBody.algorithm).toBe("Ed25519");
    expect(typeof changesBody.cursor).toBe("string");

    const tools = await request.get("/api/mcp");
    const toolsBody = await tools.json();
    expect(toolsBody.tools).toContain("contest_changes");

    const mcp = await request.post("/api/mcp", {
      data: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "contest_changes", arguments: { limit: 5 } },
      },
    });
    expect(mcp.status()).toBe(200);
    const mcpBody = await mcp.json();
    expect(mcpBody.result.isError).not.toBe(true);
    const payload = JSON.parse(mcpBody.result.content[0].text);
    expect(Array.isArray(payload.changes)).toBe(true);
  });

  test("agent core saves profile + memory, proposes a plan, and approves favorites", async ({
    request,
    baseURL,
  }) => {
    const headers = authHeaders(account, baseURL);
    const profile = await request.post("/api/agent/core", {
      headers,
      data: {
        action: "save_profile",
        profile: {
          goals: ["Reach Expert", "Upsolve daily"],
          dailyMinutes: 240,
          weeklyCap: 3,
          sleepGuard: false,
          sleepStart: 23,
          sleepEnd: 7,
          restDay: 7,
        },
      },
    });
    expect(profile.status()).toBe(200);
    const profileBody = await profile.json();
    expect(profileBody.profile.goals).toEqual(["Reach Expert", "Upsolve daily"]);
    expect(profileBody.profile.restDay).toBe(7);

    const memory = await request.post("/api/agent/core", {
      headers,
      data: { action: "add_memory", kind: "goal", content: "Practice DP every weekend" },
    });
    expect(memory.status()).toBe(201);

    const generated = await request.post("/api/agent/core", {
      headers,
      data: { action: "generate_plan" },
    });
    expect(generated.status()).toBe(201);
    const generatedBody = await generated.json();
    const runId = generatedBody.run.id as string;
    expect(runId).toMatch(/^[0-9a-f-]{36}$/);
    expect(generatedBody.run.status).toBe("proposed");
    expect(Array.isArray(generatedBody.run.plan.selected)).toBe(true);
    expect(generatedBody.run.plan.favoriteKeys).toContain("codeforces:e2e-practice-round");

    const approved = await request.post("/api/agent/core", {
      headers,
      data: { action: "decide_run", runId, decision: "approve" },
    });
    expect(approved.status()).toBe(200);
    const approvedBody = await approved.json();
    expect(approvedBody.status).toBe("approved");
    expect(approvedBody.favoritesAdded).toBeGreaterThanOrEqual(1);

    const favorites = await request.get("/api/user/favorites", { headers });
    const favoritesBody = await favorites.json();
    expect(favoritesBody.favorites).toContain("codeforces:e2e-practice-round");

    const state = await request.get("/api/agent/core", { headers });
    const stateBody = await state.json();
    expect(stateBody.profile.goals).toContain("Reach Expert");
    expect(stateBody.memories.some((item: { content: string }) => item.content.includes("Practice DP"))).toBe(
      true
    );
    expect(stateBody.runs.some((run: { id: string; status: string }) => run.id === runId && run.status === "approved")).toBe(
      true
    );

    const repeat = await request.post("/api/agent/core", {
      headers,
      data: { action: "decide_run", runId, decision: "reject" },
    });
    expect(repeat.status()).toBe(409);
  });

  test("integrity attestations validate policy, sign credentials, verify publicly, and revoke", async ({
    request,
    baseURL,
  }) => {
    const headers = authHeaders(account, baseURL);
    await account.query(
      `INSERT INTO contest_ai_policies (platform, contest_id, policy, source_url, notes)
       VALUES ('codeforces', 'e2e-ai-allowed', 'ai-allowed', 'https://codeforces.com/ai', 'e2e fixture')
       ON CONFLICT (platform, contest_id) DO UPDATE SET policy = EXCLUDED.policy`,
    );
    await account.query(
      `INSERT INTO contest_ai_policies (platform, contest_id, policy, source_url, notes)
       VALUES ('codeforces', 'e2e-human-only', 'human-only', 'https://codeforces.com/ai', 'e2e fixture')
       ON CONFLICT (platform, contest_id) DO UPDATE SET policy = EXCLUDED.policy`,
    );

    const blocked = await request.post("/api/integrity/attestations", {
      headers,
      data: {
        platform: "codeforces",
        contestId: "e2e-human-only",
        contestName: "Human Only Round",
        aiUse: "assisted",
        toolsUsed: ["Copilot"],
        declaration: "I used AI assistance during this round.",
      },
    });
    expect(blocked.status()).toBe(400);
    expect((await blocked.json()).error).toContain("human-only");

    const created = await request.post("/api/integrity/attestations", {
      headers,
      data: {
        platform: "codeforces",
        contestId: "e2e-ai-allowed",
        contestName: "AI Allowed Round",
        aiUse: "assisted",
        toolsUsed: ["ContestRadar Copilot"],
        declaration: "I used AI assistance and disclose it here.",
      },
    });
    expect(created.status()).toBe(201);
    const createdBody = await created.json();
    const attestation = createdBody.attestation;
    expect(attestation.policy).toBe("ai-allowed");
    expect(attestation.signed.valid).toBe(true);
    expect(attestation.credential.type).toContain("ContestRadarIntegrityAttestation");

    const verified = await request.get(`/api/integrity/verify?id=${attestation.id}`);
    expect(verified.status()).toBe(200);
    const verifiedBody = await verified.json();
    expect(verifiedBody.valid).toBe(true);
    expect(verifiedBody.attestation.contestId).toBe("e2e-ai-allowed");

    const proof = await request.post("/api/integrity/verify", {
      data: {
        credential: attestation.credential,
        signature: attestation.signed.signature,
        publicKey: attestation.signed.publicKey,
      },
    });
    expect((await proof.json()).valid).toBe(true);
    const tampered = await request.post("/api/integrity/verify", {
      data: {
        credential: { ...attestation.credential, issuer: "https://evil.test" },
        signature: attestation.signed.signature,
        publicKey: attestation.signed.publicKey,
      },
    });
    expect((await tampered.json()).valid).toBe(false);

    const duplicate = await request.post("/api/integrity/attestations", {
      headers,
      data: {
        platform: "codeforces",
        contestId: "e2e-ai-allowed",
        contestName: "AI Allowed Round",
        aiUse: "none",
        declaration: "I used no AI during this round at all.",
      },
    });
    expect(duplicate.status()).toBe(409);

    const list = await request.get("/api/integrity/attestations", { headers });
    const listBody = await list.json();
    expect(listBody.attestations).toHaveLength(1);

    const revoked = await request.delete(`/api/integrity/attestations?id=${attestation.id}`, {
      headers,
    });
    expect(revoked.status()).toBe(200);
    const missing = await request.get(`/api/integrity/verify?id=${attestation.id}`);
    expect(missing.status()).toBe(404);
  });

  test("calendar autopilot builds blocks, exports ics, and applies favorites", async ({
    request,
    baseURL,
  }) => {
    const headers = authHeaders(account, baseURL);
    const planResponse = await request.get("/api/calendar/autopilot?weeklyCap=2&dailyMinutes=240&sleepGuard=0", {
      headers,
    });
    expect(planResponse.status()).toBe(200);
    const planBody = await planResponse.json();
    expect(planBody.plan.blocks.some((block: { kind: string }) => block.kind === "contest")).toBe(true);
    expect(planBody.plan.blocks.some((block: { kind: string }) => block.kind === "prep")).toBe(true);
    expect(planBody.plan.blocks.some((block: { kind: string }) => block.kind === "upsolve")).toBe(true);
    expect(planBody.plan.selectedContests[0].key).toBe("codeforces:e2e-practice-round");

    const ics = await request.get("/api/calendar/autopilot.ics?weeklyCap=2&sleepGuard=0", { headers });
    expect(ics.status()).toBe(200);
    expect(ics.headers()["content-type"]).toContain("text/calendar");
    const icsText = await ics.text();
    expect(icsText).toContain("BEGIN:VEVENT");
    expect(icsText).toContain("X-WR-CALNAME:ContestRadar Autopilot");

    const applied = await request.post("/api/calendar/autopilot/apply?sleepGuard=0", {
      headers,
      data: { options: { weeklyCap: 2, dailyMinutes: 240, maxPerDay: 1, upsolveMinutes: 30 } },
    });
    expect(applied.status()).toBe(200);
    const appliedBody = await applied.json();
    expect(appliedBody.favoritesAdded).toBe(1);
    const runs = await account.query("SELECT COUNT(*)::int AS count FROM calendar_autopilot_runs WHERE user_id = $1", [
      account.userId,
    ]);
    expect(runs.rows[0].count).toBe(1);
  });

  test("curriculum endpoint returns an adaptive 7-day plan using local completed ids", async ({
    request,
    baseURL,
  }) => {
    const headers = authHeaders(account, baseURL);
    const response = await request.post("/api/curriculum", {
      headers,
      data: { completedProblemIds: ["cses-1633", "cf-4-A", "invalid-id"] },
    });
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.plan.days).toHaveLength(7);
    expect(body.plan.recommendedSet).not.toBeNull();
    expect(body.plan.recommendedSet.nextProblems.every((problem: { id: string }) => problem.id !== "cses-1633")).toBe(
      true
    );
    expect(body.plan.focusTags.length).toBeGreaterThan(0);
    expect(body.plan.readiness.score).toBeGreaterThanOrEqual(0);
  });

  test("copilot guardrails block solution help for human-only and unknown policies", async ({
    request,
  }) => {
    const guardrails = await request.get(
      "/api/copilot/guardrails?platform=codeforces&contestId=e2e-practice-round"
    );
    expect(guardrails.status()).toBe(200);
    const guardrailsBody = await guardrails.json();
    expect(guardrailsBody.guardrails.policy).toBe("human-only");
    expect(guardrailsBody.guardrails.allowedActions).not.toContain("solution_help");
    expect(guardrailsBody.guardrails.blockedActions).toContain("solution_help");

    const blocked = await request.post("/api/copilot/ambient", {
      data: {
        platform: "codeforces",
        contestId: "e2e-practice-round",
        action: "solution_help",
      },
    });
    expect(blocked.status()).toBe(403);
    const blockedBody = await blocked.json();
    expect(blockedBody.blocked).toBe(true);

    const allowed = await request.post("/api/copilot/ambient", {
      data: {
        platform: "codeforces",
        contestId: "e2e-practice-round",
        action: "ambient_brief",
      },
    });
    expect(allowed.status()).toBe(200);
    const allowedBody = await allowed.json();
    expect(allowedBody.brief.noSpoilers).toBe(true);
    expect(allowedBody.guidance.join(" ")).toContain("Human-only");

    const unknown = await request.get("/api/copilot/guardrails?platform=codeforces&contestId=unlisted");
    const unknownBody = await unknown.json();
    expect(unknownBody.guardrails.policy).toBe("limited-ai");
    const unknownBlocked = await request.post("/api/copilot/ambient", {
      data: { platform: "codeforces", contestId: "unlisted", action: "solution_help" },
    });
    expect(unknownBlocked.status()).toBe(403);

    const ghostValidation = await request.get("/api/ghost-coach");
    expect(ghostValidation.status()).toBe(400);
  });

  test("team agent room exposes coach summary, notes, and delete permissions", async ({
    request,
    baseURL,
  }) => {
    const headers = authHeaders(account, baseURL);
    const created = await request.post("/api/teams", {
      headers,
      data: { name: "E2E Agent Room Team", description: "Strategy room" },
    });
    expect(created.status()).toBe(201);
    const team = (await created.json()).team;
    expect(team.id).toBeTruthy();

    const room = await request.get(`/api/teams/${team.id}/agent`, { headers });
    expect(room.status()).toBe(200);
    const roomBody = await room.json();
    expect(roomBody.summary.rosterCount).toBe(1);
    expect(roomBody.notes).toEqual([]);
    expect(roomBody.viewerRole).toBe("owner");

    const note = await request.post(`/api/teams/${team.id}/agent`, {
      headers,
      data: { kind: "strategy", content: "Anchor takes problem B after scanning all tasks." },
    });
    expect(note.status()).toBe(201);
    const noteBody = await note.json();
    expect(noteBody.note.kind).toBe("strategy");

    const reloaded = await request.get(`/api/teams/${team.id}/agent`, { headers });
    const reloadedBody = await reloaded.json();
    expect(reloadedBody.notes).toHaveLength(1);

    const badOrigin = await request.post(`/api/teams/${team.id}/agent`, {
      headers: { cookie: account.cookieHeader, origin: "https://evil.example" },
      data: { kind: "note", content: "CSRF attempt" },
    });
    expect(badOrigin.status()).toBe(403);

    const deleted = await request.delete(`/api/teams/${team.id}/agent?noteId=${noteBody.note.id}`, {
      headers,
    });
    expect(deleted.status()).toBe(200);

    const outsider = await createTestAccount("era2030-out");
    try {
      const denied = await request.get(`/api/teams/${team.id}/agent`, {
        headers: authHeaders(outsider, baseURL),
      });
      expect(denied.status()).toBe(404);
    } finally {
      await outsider.cleanup();
    }
  });

  test("registration mandates, fee eligibility, and status transitions never fake payment", async ({
    request,
    baseURL,
  }) => {
    const headers = authHeaders(account, baseURL);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const mandate = await request.post("/api/agent/mandates", {
      headers,
      data: {
        name: "Monthly fees",
        maxAmount: 20,
        currency: "USD",
        allowedPlatforms: ["codeforces"],
        expiresAt,
      },
    });
    expect(mandate.status()).toBe(201);
    const mandateBody = await mandate.json();
    expect(mandateBody.mandate.signed.valid).toBe(true);
    expect(mandateBody.mandate.maxAmountCents).toBe(2000);

    const free = await request.post("/api/agent/registrations", {
      headers,
      data: {
        platform: "codeforces",
        contestId: "e2e-free",
        contestName: "Free Round",
        contestUrl: "https://codeforces.com/contests",
        feeAmount: 0,
        currency: "USD",
      },
    });
    expect(free.status()).toBe(201);
    const freeBody = await free.json();
    expect(freeBody.registration.status).toBe("ready");

    const covered = await request.post("/api/agent/registrations", {
      headers,
      data: {
        platform: "codeforces",
        contestId: "e2e-covered",
        contestName: "Covered Paid Round",
        contestUrl: "https://codeforces.com/contests",
        feeAmount: 15,
        currency: "USD",
      },
    });
    expect(covered.status()).toBe(201);
    const coveredBody = await covered.json();
    expect(coveredBody.registration.status).toBe("ready");
    expect(coveredBody.registration.mandateId).toBe(mandateBody.mandate.id);

    const uncovered = await request.post("/api/agent/registrations", {
      headers,
      data: {
        platform: "codeforces",
        contestId: "e2e-uncovered",
        contestName: "Expensive Paid Round",
        contestUrl: "https://codeforces.com/contests",
        feeAmount: 99,
        currency: "USD",
      },
    });
    expect(uncovered.status()).toBe(201);
    const uncoveredBody = await uncovered.json();
    expect(uncoveredBody.registration.status).toBe("awaiting_approval");
    expect(uncoveredBody.coverage.covered).toBe(false);

    const earlyRegister = await request.patch("/api/agent/registrations", {
      headers,
      data: { id: uncoveredBody.registration.id, status: "registered" },
    });
    expect(earlyRegister.status()).toBe(400);

    const ready = await request.patch("/api/agent/registrations", {
      headers,
      data: { id: freeBody.registration.id, status: "registered" },
    });
    expect(ready.status()).toBe(200);
    expect((await ready.json()).registration.status).toBe("registered");

    const cancelled = await request.patch("/api/agent/registrations", {
      headers,
      data: { id: coveredBody.registration.id, status: "cancelled", notes: "Skipping this one" },
    });
    expect(cancelled.status()).toBe(200);
    expect((await cancelled.json()).registration.status).toBe("cancelled");

    const revoked = await request.delete(`/api/agent/mandates?id=${mandateBody.mandate.id}`, {
      headers,
    });
    expect(revoked.status()).toBe(200);

    const list = await request.get("/api/agent/registrations", { headers });
    const listBody = await list.json();
    expect(listBody.registrations).toHaveLength(3);
    const exports = await request.get("/api/user/export", { headers });
    const exportBody = await exports.json();
    expect(exportBody.contestRegistrations).toHaveLength(3);
    expect(exportBody.agentMandates).toHaveLength(1);
  });

  test("portable passport shares selective fields, verifies publicly, and revokes cleanly", async ({
    request,
    baseURL,
  }) => {
    const headers = authHeaders(account, baseURL);
    const created = await request.post("/api/user/passport", {
      headers,
      data: {
        action: "create_share",
        fields: ["handles", "achievements", "integrity"],
        label: "Coach review link",
        expiresInDays: 7,
      },
    });
    expect(created.status()).toBe(201);
    const createdBody = await created.json();
    const share = createdBody.share;
    expect(share.token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(share.urlPath).toBe(`/passport/${share.token}`);

    const publicApi = await request.get(`/api/passport/${share.token}`);
    expect(publicApi.status()).toBe(200);
    const bundle = await publicApi.json();
    expect(bundle.passport.valid).toBe(true);
    expect(bundle.passport.credential.disclosure).toEqual(["handles", "achievements", "integrity"]);
    expect(bundle.passport.credential.subject.teams).toBeUndefined();
    expect(bundle.passport.credential.subject.activity).toBeUndefined();
    expect(bundle.passport.signature.length).toBeGreaterThan(20);

    const page = await request.get(`/passport/${share.token}`);
    expect(page.status()).toBe(200);
    const html = await page.text();
    expect(html).toContain("Coach review link");
    expect(html).toContain("Signature valid");

    const owner = await request.get("/api/user/passport", { headers });
    const ownerBody = await owner.json();
    expect(ownerBody.passport.signed.valid).toBe(true);
    expect(ownerBody.shares).toHaveLength(1);

    const revoked = await request.post("/api/user/passport", {
      headers,
      data: { action: "revoke_share", id: share.shareId },
    });
    expect(revoked.status()).toBe(200);
    const afterRevoke = await request.get(`/api/passport/${share.token}`);
    expect(afterRevoke.status()).toBe(404);

    const exported = await request.get("/api/user/export", { headers });
    const exportedBody = await exported.json();
    expect(exportedBody.passportShares).toHaveLength(1);
  });

  test("new app routes render under the signed-in shell with sidebar links", async ({
    page,
  }) => {
    await page.goto("/agent");
    await expect(page.getByRole("heading", { name: /Your agent plans/i })).toBeVisible();
    await expect(page.getByRole("link", { name: "Agent Core" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Autopilot" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Daily curriculum" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Registrations" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Integrity Passport" })).toBeVisible();

    await page.goto("/autopilot");
    await expect(page.getByText("Negotiation rules")).toBeVisible();
    await expect(page.getByText("Negotiated calendar blocks")).toBeVisible();

    await page.goto("/curriculum");
    await expect(page.getByRole("heading", { name: /7-day adaptive plan/i })).toBeVisible();

    await page.goto("/registrations");
    await expect(page.getByRole("heading", { name: /Scoped fee mandates/i })).toBeVisible();

    await page.goto("/integrity");
    await expect(page.getByText("Issue an AI-use attestation")).toBeVisible();

    await page.goto("/copilot");
    await expect(page.getByText(/Policy-aware Copilot guardrails/i)).toBeVisible();

    await page.goto("/profile");
    await expect(page.getByText(/Portable skill & reputation passport/i)).toBeVisible();
  });
});
