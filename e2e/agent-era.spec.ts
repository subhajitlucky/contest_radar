import { generateKeyPairSync, sign } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { canonicalJson } from "../lib/signing";
import {
  authHeaders,
  createTestAccount,
  signInContext,
  type TestAccount,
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
  token?: string,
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
  const body = await response.json();
  return {
    status: response.status(),
    isError: Boolean(body?.result?.isError),
    data: parseToolText(body?.result?.content?.[0]?.text),
    body,
  };
}

test.describe("Agent tokens, MCP actions, upsolve, teams, and export", () => {
  let account: TestAccount;

  test.beforeEach(async ({ context, baseURL }) => {
    account = await createTestAccount("agent");
    await signInContext(context, account, baseURL);
  });

  test.afterEach(async () => {
    await account?.cleanup();
  });

  test("scoped agent tokens drive MCP tools, log actions, and can be revoked", async ({
    request,
    baseURL,
  }) => {
    const created = await request.post("/api/user/agent-tokens", {
      headers: authHeaders(account, baseURL),
      data: { name: "E2E Agent", scopes: ["profile:read", "upsolve:write"] },
    });
    expect(created.status()).toBe(201);
    const createdBody = await created.json();
    const rawToken = createdBody.token as string;
    const tokenId = createdBody.record.id as string;
    expect(rawToken).toMatch(/^cr_agent_/);
    expect(createdBody.record.scopes).toEqual(["profile:read", "upsolve:write"]);

    const anonymous = await callMcp(request, "weekly_brief", {});
    expect(anonymous.isError).toBe(true);
    expect(String(anonymous.data)).toContain("Authentication required");

    const added = await callMcp(
      request,
      "upsolve_add",
      {
        problemName: "E2E MCP Problem",
        platform: "codeforces",
        contestId: "e2e",
        problemKey: "A",
        tags: ["dp", "graphs"],
        difficulty: 1300,
      },
      rawToken,
    );
    expect(added.status).toBe(200);
    expect(added.isError).toBe(false);
    const itemId = added.data.item.id as string;
    expect(added.data.item.problemName).toBe("E2E MCP Problem");
    expect(itemId).toMatch(/^\d+$/);

    const listed = await callMcp(request, "upsolve_list", { status: "todo" }, rawToken);
    expect(listed.isError).toBe(false);
    expect(listed.data.count).toBe(1);
    expect(listed.data.items[0].id).toBe(itemId);

    const brief = await callMcp(request, "weekly_brief", {}, rawToken);
    expect(brief.isError).toBe(false);
    expect(brief.data.windowDays).toBe(7);
    expect(brief.data.upsolveTodo).toBe(1);
    expect(brief.data.focusTag).toBe("dp");

    const profile = await callMcp(request, "my_profile", {}, rawToken);
    expect(profile.isError).toBe(false);
    expect(profile.data.email).toBe(account.email);
    expect(profile.data.skillGraph.linkedCount).toBe(0);
    expect(profile.data.upsolve.todo).toBe(1);

    const denied = await callMcp(
      request,
      "subscribe_email_alert",
      { platforms: ["codeforces"] },
      rawToken,
    );
    expect(denied.isError).toBe(true);
    expect(String(denied.data)).toContain("Missing scope: alerts:write");

    const tokenListResponse = await request.get("/api/user/agent-tokens", {
      headers: { cookie: account.cookieHeader },
    });
    expect(tokenListResponse.status()).toBe(200);
    const tokenList = await tokenListResponse.json();
    expect(tokenList.tokens).toHaveLength(1);
    expect(tokenList.tokens[0].id).toBe(tokenId);
    expect(tokenList.tokens[0].tokenPrefix).toBe(rawToken.slice(0, 12));
    expect(tokenList.tokens[0].scopes).toEqual(["profile:read", "upsolve:write"]);
    expect(tokenList.actions.length).toBeGreaterThanOrEqual(5);
    expect(tokenList.actions.map((action: { tool: string }) => action.tool)).toEqual(
      expect.arrayContaining(["upsolve_add", "upsolve_list", "weekly_brief", "my_profile"]),
    );
    expect(tokenList.actions.some((action: { status: string }) => action.status === "error")).toBe(
      true,
    );
    expect(JSON.stringify(tokenList)).not.toContain(rawToken);

    const revoked = await request.delete(`/api/user/agent-tokens?id=${tokenId}`, {
      headers: authHeaders(account, baseURL),
    });
    expect(revoked.status()).toBe(200);
    expect((await revoked.json()).ok).toBe(true);

    const afterRevoke = await callMcp(request, "my_profile", {}, rawToken);
    expect(afterRevoke.status).toBe(401);
    expect(afterRevoke.body.error?.message).toMatch(/Invalid or revoked agent token/i);
  });

  test("weekly brief, upsolve REST flow, skill graph, credential guard, and export", async ({
    request,
    baseURL,
  }) => {
    const briefResponse = await request.get("/api/agent/brief", {
      headers: { cookie: account.cookieHeader },
    });
    expect(briefResponse.status()).toBe(200);
    const brief = await briefResponse.json();
    expect(brief.ok).toBe(true);
    expect(brief.brief.windowDays).toBe(7);
    expect(brief.brief.linkedHandles).toBe(0);
    expect(brief.brief.advice).toContain("Link a platform handle");

    const graphResponse = await request.get("/api/user/skill-graph", {
      headers: { cookie: account.cookieHeader },
    });
    expect(graphResponse.status()).toBe(200);
    const graph = await graphResponse.json();
    expect(graph.ok).toBe(true);
    expect(graph.graph.linkedCount).toBe(0);

    const credentialResponse = await request.get("/api/user/credential", {
      headers: { cookie: account.cookieHeader },
    });
    expect(credentialResponse.status()).toBe(400);
    expect((await credentialResponse.json()).error).toContain("Link at least one platform handle");

    const addResponse = await request.post("/api/upsolve", {
      headers: authHeaders(account, baseURL),
      data: {
        action: "add",
        problemName: "E2E Manual Problem",
        platform: "leetcode",
        problemKey: "1",
        tags: "graphs, dp",
      },
    });
    expect(addResponse.status()).toBe(201);
    const added = await addResponse.json();
    const itemId = added.item.id as string;
    expect(added.item.tags).toEqual(["graphs", "dp"]);

    const completeResponse = await request.post("/api/upsolve", {
      headers: authHeaders(account, baseURL),
      data: { action: "complete", id: itemId },
    });
    expect(completeResponse.status()).toBe(200);
    expect((await completeResponse.json()).item.status).toBe("done");

    const queueResponse = await request.get("/api/upsolve?status=all", {
      headers: { cookie: account.cookieHeader },
    });
    expect(queueResponse.status()).toBe(200);
    const queue = await queueResponse.json();
    expect(queue.counts).toEqual({ todo: 0, doing: 0, done: 1 });
    expect(queue.items[0].problemName).toBe("E2E Manual Problem");

    const syncResponse = await request.post("/api/upsolve/sync", {
      headers: authHeaders(account, baseURL),
    });
    expect(syncResponse.status()).toBe(400);
    expect((await syncResponse.json()).error).toContain("Link a Codeforces handle");

    const exportResponse = await request.get("/api/user/export", {
      headers: { cookie: account.cookieHeader },
    });
    expect(exportResponse.status()).toBe(200);
    expect(exportResponse.headers()["content-disposition"]).toContain(
      "contestradar-export.json",
    );
    const exported = await exportResponse.json();
    expect(exported.ok).toBe(true);
    expect(exported.account.email).toBe(account.email);
    expect(exported.handles).toEqual([]);
    expect(exported.upsolve.some((item: { problem_name: string }) => item.problem_name === "E2E Manual Problem")).toBe(
      true,
    );
    expect(exported.agentTokens).toEqual([]);
    expect(Array.isArray(exported.pushSubscriptions)).toBe(true);
    expect(Array.isArray(exported.calendarConnections)).toBe(true);
    expect(Array.isArray(exported.apiKeys)).toBe(true);
    expect(Array.isArray(exported.webhooks)).toBe(true);
    expect(Array.isArray(exported.teamAvailability)).toBe(true);
    expect(Array.isArray(exported.communitySubmissions)).toBe(true);
    expect(Array.isArray(exported.deliveryEvents)).toBe(true);
    expect(Array.isArray(exported.watchRooms)).toBe(true);
    expect(Array.isArray(exported.agentActions)).toBe(true);
  });

  test("changing a verified handle clears its verification", async ({
    request,
    baseURL,
  }) => {
    await account.query(
      `INSERT INTO user_platform_handles
         (user_id, platform, handle, normalized_handle, rating, verified_at)
       VALUES ($1, 'codeforces', 'tourist', 'tourist', 3408, NOW())`,
      [account.userId],
    );
    const before = await request.get("/api/user/skill-graph", {
      headers: { cookie: account.cookieHeader },
    });
    const beforeGraph = await before.json();
    expect(beforeGraph.graph.platforms[0].verified).toBe(true);

    const changed = await request.post("/api/user/handles", {
      headers: authHeaders(account, baseURL),
      data: { platform: "codeforces", handle: "Petr" },
    });
    expect(changed.status()).toBe(201);

    const row = await account.query<{ handle: string; verified_at: Date | null }>(
      "SELECT handle, verified_at FROM user_platform_handles WHERE user_id = $1 AND platform = 'codeforces'",
      [account.userId],
    );
    expect(row.rows[0]?.handle.toLowerCase()).toBe("petr");
    expect(row.rows[0]?.verified_at).toBeNull();

    const after = await request.get("/api/user/skill-graph", {
      headers: { cookie: account.cookieHeader },
    });
    const afterGraph = await after.json();
    expect(afterGraph.graph.platforms[0].verified).toBe(false);
    expect(afterGraph.graph.verifiedCount).toBe(0);
  });

  test("account deletion removes the user, related rows, and session", async ({
    request,
    baseURL,
  }) => {
    const added = await request.post("/api/upsolve", {
      headers: authHeaders(account, baseURL),
      data: { action: "add", problemName: "Deletion Test Problem", platform: "codeforces" },
    });
    expect(added.status()).toBe(201);

    const wrongConfirm = await request.delete("/api/user/account", {
      headers: authHeaders(account, baseURL),
      data: { confirm: "yes" },
    });
    expect(wrongConfirm.status()).toBe(400);

    const deleted = await request.delete("/api/user/account", {
      headers: authHeaders(account, baseURL),
      data: { confirm: "DELETE" },
    });
    expect(deleted.status()).toBe(200);
    expect((await deleted.json()).deleted).toBe(true);

    const me = await request.get("/api/auth/me", {
      headers: { cookie: account.cookieHeader },
    });
    expect((await me.json()).user).toBeNull();

    const remaining = await account.query("SELECT id FROM users WHERE id = $1", [
      account.userId,
    ]);
    expect(remaining.rows).toHaveLength(0);
  });

  test("team availability saves dates, computes overlap, and suggests seeded contests", async ({
    page,
    request,
    baseURL,
  }) => {
    const created = await request.post("/api/teams", {
      headers: authHeaders(account, baseURL),
      data: { name: "E2E Availability Team" },
    });
    expect(created.status()).toBe(201);
    const teamId = (await created.json()).team.id as string;
    expect(teamId).toBeTruthy();

    const initialResponse = await request.get(`/api/teams/${teamId}/availability`, {
      headers: { cookie: account.cookieHeader },
    });
    expect(initialResponse.status()).toBe(200);
    const initial = await initialResponse.json();
    expect(initial.ok).toBe(true);
    expect(initial.nextDays).toHaveLength(7);
    expect(initial.members).toHaveLength(1);
    const days = initial.nextDays as string[];
    const chosen = [days[2], days[3]];

    const saved = await request.post(`/api/teams/${teamId}/availability`, {
      headers: authHeaders(account, baseURL),
      data: { dates: chosen },
    });
    expect(saved.status()).toBe(200);
    expect((await saved.json()).dates).toEqual([...chosen].sort());

    const updatedResponse = await request.get(`/api/teams/${teamId}/availability`, {
      headers: { cookie: account.cookieHeader },
    });
    const updated = await updatedResponse.json();
    expect(updated.commonDates).toEqual([...chosen].sort());
    expect(updated.suggestedContests.map((contest: { name: string }) => contest.name)).toContain(
      "E2E Practice Round",
    );

    await page.goto(`/teams/${teamId}`);
    const section = page.locator('section[aria-labelledby="team-availability-heading"]');
    await expect(section).toBeVisible();
    await expect(
      section.getByRole("heading", { name: "Find a common contest slot" }),
    ).toBeVisible();
    await expect(section.getByText("E2E Practice Round").first()).toBeVisible();
    await expect(section.getByRole("button", { name: /Free/ }).first()).toBeVisible();
  });
});

test.describe("Open data, AI policies, and signed snapshots", () => {
  test("public feeds and embed badge include the seeded schedule", async ({ request }) => {
    const rss = await request.get("/feed.xml");
    expect(rss.status()).toBe(200);
    expect(rss.headers()["content-type"]).toContain("application/rss+xml");
    const rssBody = await rss.text();
    expect(rssBody).toContain("<rss");
    expect(rssBody).toContain("E2E Practice Round");

    const feed = await request.get("/api/contests/feed");
    expect(feed.status()).toBe(200);
    const feedBody = await feed.json();
    expect(feedBody.version).toBe("https://jsonfeed.org/version/1.1");
    expect(
      feedBody.items.some((item: { title: string }) => item.title === "E2E Practice Round"),
    ).toBe(true);

    const embed = await request.get("/api/embed/next?theme=light");
    expect(embed.status()).toBe(200);
    expect(embed.headers()["content-type"]).toContain("image/svg+xml");
    const svg = await embed.text();
    expect(svg).toContain("<svg");
    expect(svg).toContain("E2E Practice Round");

    const policies = await request.get("/api/contests/ai-policies");
    expect(policies.status()).toBe(200);
    const policiesBody = await policies.json();
    expect(policiesBody.success).toBe(true);
    expect(
      policiesBody.data.some(
        (row: { platform: string; contestId: string; policy: string }) =>
          row.platform === "codeforces" &&
          row.contestId === "*" &&
          row.policy === "limited-ai",
      ),
    ).toBe(true);

    const status = await request.get("/status");
    expect(status.status()).toBe(200);
    expect(await status.text()).toContain("Alert sender heartbeat");
  });

  test("AI policy upserts require moderation and render on contest detail", async ({
    request,
    page,
  }) => {
    const moderationToken = process.env.COMMUNITY_MODERATION_TOKEN;
    test.skip(!moderationToken, "COMMUNITY_MODERATION_TOKEN is not configured");

    const unauthorized = await request.post("/api/contests/ai-policies", {
      headers: { authorization: "Bearer definitely-wrong-token" },
      data: { platform: "codeforces", policy: "human-only" },
    });
    expect(unauthorized.status()).toBe(401);

    const upsert = await request.post("/api/contests/ai-policies", {
      headers: { authorization: `Bearer ${moderationToken}` },
      data: {
        platform: "codeforces",
        contestId: "e2e-practice-round",
        policy: "human-only",
        sourceUrl: "https://codeforces.com/contest/e2e",
        notes: "E2E policy fixture",
      },
    });
    expect(upsert.status()).toBe(201);
    const upserted = await upsert.json();
    expect(upserted.ok).toBe(true);
    expect(upserted.data.policy).toBe("human-only");

    const read = await request.get("/api/contests/ai-policies");
    const readBody = await read.json();
    expect(
      readBody.data.some(
        (row: { platform: string; contestId: string; policy: string }) =>
          row.platform === "codeforces" &&
          row.contestId === "e2e-practice-round" &&
          row.policy === "human-only",
      ),
    ).toBe(true);

    await page.goto("/contests/codeforces/e2e-practice-round");
    await expect(
      page.getByText("AI policy: Human-only", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Official rules source" }).first(),
    ).toBeVisible();
  });

  test("signed snapshots verify through the credentials verify endpoint", async ({
    request,
    page,
  }) => {
    test.skip(!process.env.SIGNING_PRIVATE_KEY, "SIGNING_PRIVATE_KEY is not configured");

    const snapshotResponse = await request.get("/api/contests/snapshot");
    expect(snapshotResponse.status()).toBe(200);
    const snapshot = await snapshotResponse.json();
    expect(snapshot.success).toBe(true);
    expect(snapshot.algorithm).toBe("Ed25519");
    expect(snapshot.signature).toBeTruthy();
    expect(snapshot.keyId).toBeTruthy();
    expect(snapshot.publicKey).toBeTruthy();
    expect(
      snapshot.payload.contests.some(
        (contest: { name: string; aiPolicy: string }) =>
          contest.name === "E2E Practice Round" && typeof contest.aiPolicy === "string",
      ),
    ).toBe(true);

    const keyResponse = await request.get("/api/contests/snapshot/key");
    expect(keyResponse.status()).toBe(200);
    const key = await keyResponse.json();
    expect(key.ok).toBe(true);
    expect(key.publicKey).toBe(snapshot.publicKey);
    expect(key.keyId).toBe(snapshot.keyId);

    const verifyResponse = await request.post("/api/credentials/verify", {
      data: {
        credential: snapshot.payload,
        signature: snapshot.signature,
        publicKey: snapshot.publicKey,
      },
    });
    expect(verifyResponse.status()).toBe(200);
    expect((await verifyResponse.json()).valid).toBe(true);

    const tampered = { ...snapshot.payload, count: snapshot.payload.count + 1 };
    const tamperedResponse = await request.post("/api/credentials/verify", {
      data: {
        credential: tampered,
        signature: snapshot.signature,
        publicKey: snapshot.publicKey,
      },
    });
    expect(tamperedResponse.status()).toBe(200);
    expect((await tamperedResponse.json()).valid).toBe(false);

    const attackerKeys = generateKeyPairSync("ed25519");
    const attackerPublicKey = Buffer.from(
      attackerKeys.publicKey.export({ type: "spki", format: "der" }),
    ).toString("base64");
    const forgedCredential = { ...snapshot.payload, count: 999 };
    const forgedSignature = sign(
      null,
      Buffer.from(canonicalJson(forgedCredential)),
      attackerKeys.privateKey,
    ).toString("base64");
    const forgedResponse = await request.post("/api/credentials/verify", {
      data: {
        credential: forgedCredential,
        signature: forgedSignature,
        publicKey: attackerPublicKey,
      },
    });
    expect(forgedResponse.status()).toBe(200);
    const forgedBody = await forgedResponse.json();
    expect(forgedBody.valid).toBe(false);
    expect(forgedBody.keyId).toBe(snapshot.keyId);
    expect(forgedBody.algorithm).toBe("Ed25519");

    await page.goto("/credentials");
    await expect(
      page.getByRole("heading", { name: /Verify a skill credential/i }),
    ).toBeVisible();
    const bundle = JSON.stringify({
      credential: snapshot.payload,
      signature: snapshot.signature,
      publicKey: snapshot.publicKey,
    });
    await page.getByLabel("Signed credential JSON").fill(bundle);
    await page.getByRole("button", { name: "Verify credential" }).click();
    await expect(page.getByText("Signature valid")).toBeVisible();

    const tamperedBundle = JSON.stringify({
      credential: tampered,
      signature: snapshot.signature,
      publicKey: snapshot.publicKey,
    });
    await page.getByLabel("Signed credential JSON").fill(tamperedBundle);
    await page.getByRole("button", { name: "Verify credential" }).click();
    await expect(page.getByText("Signature invalid")).toBeVisible();
  });
});
