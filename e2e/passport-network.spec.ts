import { expect, test, type APIRequestContext } from "@playwright/test";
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
  const body = await response.json();
  return {
    status: response.status(),
    isError: Boolean(body?.result?.isError),
    data: parseToolText(body?.result?.content?.[0]?.text),
    body,
  };
}

async function linkCodeforcesHandle(account: TestAccount, handle: string) {
  await account.query(
    `INSERT INTO user_platform_handles
       (user_id, platform, handle, normalized_handle, rating, max_rating, rank_title,
        contests_count, verified_at)
     VALUES ($1, 'codeforces', $2, $2, 1600, 1700, 'Expert', 5, NOW())
     ON CONFLICT (user_id, platform) DO UPDATE SET
       handle = EXCLUDED.handle,
       normalized_handle = EXCLUDED.normalized_handle,
       rating = EXCLUDED.rating,
       verified_at = NOW()`,
    [account.userId, handle.toLowerCase()]
  );
}

async function completeDailyRadar(
  request: APIRequestContext,
  account: TestAccount,
  headers: Record<string, string>
) {
  const dailyResponse = await request.get("/api/gym/daily?timeZone=Asia/Kolkata", { headers });
  expect(dailyResponse.status()).toBe(200);
  const daily = await dailyResponse.json();
  for (const exercise of daily.exercises as Array<{ id: string }>) {
    const answerResult = await account.query<{
      response_mode: string;
      correct_option: number | null;
      accepted_answers: string[];
    }>(
      "SELECT response_mode, correct_option, accepted_answers FROM gym_exercises WHERE id = $1",
      [exercise.id]
    );
    const answer = answerResult.rows[0];
    const response =
      answer.response_mode === "choice"
        ? String(answer.correct_option ?? 0)
        : answer.accepted_answers[0] ?? "";
    const attempt = await request.post("/api/gym/attempts", {
      headers,
      data: {
        exerciseId: exercise.id,
        response,
        hintsUsed: 0,
        elapsedSeconds: 12,
        source: "daily",
        timeZone: "Asia/Kolkata",
      },
    });
    expect(attempt.status()).toBe(200);
    const attemptBody = await attempt.json();
    expect(attemptBody.correct).toBe(true);
    expect(attemptBody.saved).toBe(true);
  }
  return daily.dayKey as string;
}

test.describe("Verified Skill Passport Network", () => {
  test("public hub, lookup, not-found handling, badges, and request fallback render", async ({
    page,
    request,
  }) => {
    const missingId = "00000000-0000-4000-8000-000000000000";
    const missingApi = await request.get(`/api/verify/${missingId}`);
    expect(missingApi.status()).toBe(404);
    expect(await missingApi.json()).toMatchObject({ ok: false, valid: false, status: "not_found" });

    const badApi = await request.get("/api/verify/not-a-uuid");
    expect(badApi.status()).toBe(404);
    const badge = await request.get(`/api/verify/${missingId}/badge`);
    expect(badge.status()).toBe(200);
    expect(badge.headers()["content-type"]).toContain("image/svg+xml");
    expect(await badge.text()).toContain("Not found");

    const requestHtml = await request.get(`/verify/request/${"a".repeat(24)}`);
    expect(requestHtml.status()).toBe(200);
    expect(await requestHtml.text()).toContain("Verification request unavailable");

    await page.goto("/verify");
    await expect(
      page.getByRole("heading", { level: 1, name: /Proof that travels with you/i })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Verify a published credential" })).toBeVisible();
    await expect(page.getByText("Sign in to create a request")).toBeVisible();

    await page.getByLabel("Credential ID or verify URL").fill("not-a-credential");
    await page.getByRole("button", { name: "Open verification" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Enter a credential ID" })).toBeVisible();

    await page.getByLabel("Credential ID or verify URL").fill(missingId);
    await page.getByRole("button", { name: "Open verification" }).click();
    await expect(page).toHaveURL(new RegExp(`/verify/${missingId}$`));
    await expect(page.getByRole("heading", { name: "Credential not found." })).toBeVisible();

    await page.setViewportSize({ width: 360, height: 844 });
    await page.goto("/verify");
    await expect(
      page.getByRole("heading", { level: 1, name: /Proof that travels with you/i })
    ).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
  });

  test("candidate publishes skill, Daily Radar, Arena, and integrity credentials with live verification and revocation", async ({
    request,
    baseURL,
  }) => {
    const candidate = await createTestAccount("passport");
    let arenaSlug: string | null = null;
    const contestId = `e2e-passport-${candidate.userId}`;
    try {
      const headers = authHeaders(candidate, baseURL);
      await linkCodeforcesHandle(candidate, "passportcandidate");

      const initial = await request.get("/api/user/credentials", { headers });
      expect(initial.status()).toBe(200);
      const initialBody = await initial.json();
      expect(initialBody.eligible.some((item: { credentialType: string }) => item.credentialType === "skill")).toBe(true);

      const skillRes = await request.post("/api/user/credentials", {
        headers,
        data: { credentialType: "skill", sourceKey: "skill" },
      });
      expect(skillRes.status()).toBe(201);
      const skillBody = await skillRes.json();
      expect(skillBody.created).toBe(true);
      const skill = skillBody.credential;
      expect(skill.status).toBe("valid");
      expect(skill.verifyPath).toBe(`/verify/${skill.id}`);

      const repeatRes = await request.post("/api/user/credentials", {
        headers,
        data: { credentialType: "skill" },
      });
      expect(repeatRes.status()).toBe(200);
      const repeatBody = await repeatRes.json();
      expect(repeatBody.created).toBe(false);
      expect(repeatBody.credential.id).toBe(skill.id);

      const verifySkill = await request.get(`/api/verify/${skill.id}`);
      expect(verifySkill.status()).toBe(200);
      const verifySkillBody = await verifySkill.json();
      expect(verifySkillBody.valid).toBe(true);
      expect(verifySkillBody.status).toBe("valid");
      expect(verifySkillBody.credential.typeLabel).toBe("Skill credential");
      expect(verifySkillBody.credential.credential.subject.userIdHash).toHaveLength(24);
      expect(verifySkillBody.credential.credential.subject.handles[0].handle).toBe("passportcandidate");
      expect(verifySkillBody.credential.proof.algorithm).toBe("Ed25519");
      expect(verifySkillBody.credential.proof.signature.length).toBeGreaterThan(20);
      expect(JSON.stringify(verifySkillBody)).not.toContain(candidate.email);
      expect(JSON.stringify(verifySkillBody)).not.toContain('"userId"');

      const badge = await request.get(`/api/verify/${skill.id}/badge`);
      expect(badge.status()).toBe(200);
      const badgeText = await badge.text();
      expect(badgeText).toContain("ContestRadar Skill");
      expect(badgeText).toContain("Verified");

      const page = await request.get(`/verify/${skill.id}`);
      expect(page.status()).toBe(200);
      const pageHtml = await page.text();
      expect(pageHtml).toContain("Valid credential");
      expect(pageHtml).toContain("Signed credential JSON");
      expect(pageHtml).not.toContain(candidate.email);

      // Expiry flips verification and badge; re-publishing issues a new immutable id.
      await candidate.query(
        "UPDATE verifiable_credentials SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = $1",
        [skill.id]
      );
      const expired = await request.get(`/api/verify/${skill.id}`);
      expect(expired.status()).toBe(200);
      expect(await expired.json()).toMatchObject({ ok: true, valid: false, status: "expired" });
      expect(await (await request.get(`/api/verify/${skill.id}/badge`)).text()).toContain("Expired");
      expect(await (await request.get(`/verify/${skill.id}`)).text()).toContain("Expired credential");

      const republishedRes = await request.post("/api/user/credentials", {
        headers,
        data: { credentialType: "skill" },
      });
      expect(republishedRes.status()).toBe(201);
      const republished = (await republishedRes.json()).credential;
      expect(republished.id).not.toBe(skill.id);
      expect(republished.status).toBe("valid");

      // Daily Radar
      const dailyInfo = await request.get("/api/gym/daily?timeZone=Asia/Kolkata", { headers });
      expect(dailyInfo.status()).toBe(200);
      const dayKey = (await dailyInfo.json()).dayKey as string;
      const premature = await request.post("/api/user/credentials", {
        headers,
        data: { credentialType: "daily_radar", sourceKey: dayKey, timeZone: "Asia/Kolkata" },
      });
      expect(premature.status()).toBe(400);
      expect((await premature.json()).error).toContain("Complete the Daily Radar");

      const completedDay = await completeDailyRadar(request, candidate, headers);
      expect(completedDay).toBe(dayKey);
      const dailyRes = await request.post("/api/user/credentials", {
        headers,
        data: { credentialType: "daily_radar", sourceKey: dayKey, timeZone: "Asia/Kolkata" },
      });
      expect(dailyRes.status()).toBe(201);
      const dailyCredential = (await dailyRes.json()).credential;
      const dailyVerify = await request.get(`/api/verify/${dailyCredential.id}`);
      const dailyVerifyBody = await dailyVerify.json();
      expect(dailyVerifyBody.valid).toBe(true);
      expect(dailyVerifyBody.credential.credential.subject.dayKey).toBe(dayKey);
      const dailyBadge = await (await request.get(`/api/verify/${dailyCredential.id}/badge`)).text();
      expect(dailyBadge).toContain("ContestRadar Daily");
      expect(dailyBadge).toContain("Verified");

      // Arena result
      const now = Date.now();
      const contestRes = await request.post("/api/arena/contests", {
        headers,
        data: {
          title: `E2E Passport Arena ${now}`,
          description: "Passport network arena result fixture",
          startsAt: new Date(now - 60_000).toISOString(),
          endsAt: new Date(now + 30 * 60_000).toISOString(),
          policy: "ai-assisted",
          mix: "balanced",
          count: 3,
        },
      });
      expect(contestRes.status()).toBe(201);
      const contestBody = await contestRes.json();
      arenaSlug = contestBody.contest.slug;
      await candidate.query(
        `UPDATE arena_contests
            SET starts_at = NOW() - INTERVAL '10 minutes', ends_at = NOW() - INTERVAL '1 minute'
          WHERE slug = $1`,
        [arenaSlug]
      );
      const arenaRes = await request.post("/api/user/credentials", {
        headers,
        data: { credentialType: "arena_result", sourceKey: arenaSlug },
      });
      expect(arenaRes.status()).toBe(201);
      const arenaCredential = (await arenaRes.json()).credential;
      const arenaVerify = await (await request.get(`/api/verify/${arenaCredential.id}`)).json();
      expect(arenaVerify.valid).toBe(true);
      expect(arenaVerify.credential.credential.subject.contest.slug).toBe(arenaSlug);
      const arenaBadge = await (await request.get(`/api/verify/${arenaCredential.id}/badge`)).text();
      expect(arenaBadge).toContain("ContestRadar Arena");
      expect(arenaBadge).toContain("Verified");

      // Integrity attestation + revocation cascade
      await candidate.query(
        `INSERT INTO contest_ai_policies (platform, contest_id, policy, source_url, notes)
         VALUES ('codeforces', $1, 'ai-allowed', 'https://codeforces.com/ai', 'e2e fixture')
         ON CONFLICT (platform, contest_id) DO UPDATE SET policy = EXCLUDED.policy`,
        [contestId]
      );
      const attestationRes = await request.post("/api/integrity/attestations", {
        headers,
        data: {
          platform: "codeforces",
          contestId,
          contestName: "Passport Network Round",
          aiUse: "assisted",
          toolsUsed: ["ContestRadar Copilot"],
          declaration: "I used AI assistance and disclose it here.",
        },
      });
      expect(attestationRes.status()).toBe(201);
      const attestationId = (await attestationRes.json()).attestation.id as string;
      const integrityRes = await request.post("/api/user/credentials", {
        headers,
        data: { credentialType: "integrity_attestation", sourceKey: attestationId },
      });
      expect(integrityRes.status()).toBe(201);
      const integrityCredential = (await integrityRes.json()).credential;
      const integrityVerify = await (await request.get(`/api/verify/${integrityCredential.id}`)).json();
      expect(integrityVerify.valid).toBe(true);
      expect(integrityVerify.credential.credential.subject.aiUse).toBe("assisted");
      const integrityBadge = await (await request.get(`/api/verify/${integrityCredential.id}/badge`)).text();
      expect(integrityBadge).toContain("ContestRadar Integrity");
      expect(integrityBadge).toContain("Verified");

      const revokedAttestation = await request.delete(`/api/integrity/attestations?id=${attestationId}`, {
        headers,
      });
      expect(revokedAttestation.status()).toBe(200);
      const afterAttestationRevoke = await request.get(`/api/verify/${integrityCredential.id}`);
      expect(afterAttestationRevoke.status()).toBe(200);
      expect(await afterAttestationRevoke.json()).toMatchObject({
        ok: true,
        valid: false,
        status: "revoked",
      });
      expect(await (await request.get(`/api/verify/${integrityCredential.id}/badge`)).text()).toContain(
        "Revoked"
      );
      const republishRevoked = await request.post("/api/user/credentials", {
        headers,
        data: { credentialType: "integrity_attestation", sourceKey: attestationId },
      });
      expect(republishRevoked.status()).toBe(400);

      // Passport share can disclose published credentials, and export includes network data.
      const shareRes = await request.post("/api/user/passport", {
        headers,
        data: {
          action: "create_share",
          fields: ["handles", "credentials"],
          label: "Network share",
          expiresInDays: 5,
        },
      });
      expect(shareRes.status()).toBe(201);
      const share = (await shareRes.json()).share;
      const bundleRes = await request.get(`/api/passport/${share.token}`);
      expect(bundleRes.status()).toBe(200);
      const bundle = await bundleRes.json();
      expect(bundle.passport.valid).toBe(true);
      expect(bundle.passport.credential.disclosure).toEqual(["handles", "credentials"]);
      expect(bundle.passport.credential.subject.achievements).toBeUndefined();
      expect(bundle.passport.credential.subject.credentials.length).toBeGreaterThanOrEqual(3);
      expect(bundle.passport.credential.subject.credentials[0].verifyPath).toMatch(/^\/verify\//);
      const sharedPage = await request.get(`/passport/${share.token}`);
      const sharedHtml = await sharedPage.text();
      expect(sharedHtml).toContain("Published credentials");
      expect(sharedHtml).toContain("Network share");

      const exported = await (await request.get("/api/user/export", { headers })).json();
      expect(exported.verifiableCredentials.length).toBeGreaterThanOrEqual(5);
      expect(Array.isArray(exported.verificationRequests)).toBe(true);
    } finally {
      if (arenaSlug) {
        await candidate.query("DELETE FROM arena_contests WHERE slug = $1", [arenaSlug]).catch(() => {});
      }
      await candidate.query("DELETE FROM contest_ai_policies WHERE platform = 'codeforces' AND contest_id = $1", [contestId]).catch(() => {});
      await candidate.cleanup();
    }
  });

  test("verifier requests scope candidate disclosure, enforce subsets, and revoke cascades to response shares", async ({
    request,
    baseURL,
  }) => {
    const candidate = await createTestAccount("reqcand");
    const verifier = await createTestAccount("reqverify");
    const outsider = await createTestAccount("reqout");
    try {
      const candidateHeaders = authHeaders(candidate, baseURL);
      const verifierHeaders = authHeaders(verifier, baseURL);
      const outsiderHeaders = authHeaders(outsider, baseURL);
      await linkCodeforcesHandle(candidate, "requestcandidate");
      const skillRes = await request.post("/api/user/credentials", {
        headers: candidateHeaders,
        data: { credentialType: "skill" },
      });
      expect(skillRes.status()).toBe(201);

      const invalidCreate = await request.post("/api/passport/requests", {
        headers: verifierHeaders,
        data: {
          verifierName: "Bad Request",
          verifierType: "company",
          requestedFields: [],
          expiresInDays: 0,
        },
      });
      expect(invalidCreate.status()).toBe(400);

      const createdRes = await request.post("/api/passport/requests", {
        headers: verifierHeaders,
        data: {
          verifierName: "Acme Recruiting",
          verifierType: "company",
          note: "Please share verified credentials and handles.",
          requestedFields: ["handles", "achievements", "credentials"],
          expiresInDays: 7,
        },
      });
      expect(createdRes.status()).toBe(201);
      const created = (await createdRes.json()).request;
      expect(created.token).toMatch(/^[A-Za-z0-9_-]{16,160}$/);
      expect(created.urlPath).toBe(`/verify/request/${created.token}`);
      expect(created.requestedFields).toEqual(["handles", "achievements", "credentials"]);

      const list = await (await request.get("/api/passport/requests", { headers: verifierHeaders })).json();
      expect(list.requests).toHaveLength(1);
      expect(list.requests[0].id).toBe(created.id);
      expect(list.requests[0].status).toBe("active");
      expect(JSON.stringify(list)).not.toContain(created.token);

      await linkCodeforcesHandle(candidate, "requestcandidate");
      const requestPageHtml = await (await request.get(`/verify/request/${created.token}`)).text();
      expect(requestPageHtml).toContain("Acme Recruiting");
      expect(requestPageHtml).toContain("Please share verified credentials and handles.");
      expect(requestPageHtml).toContain("Sign in to respond");
      expect(requestPageHtml).not.toContain(verifier.email);

      const tooBroad = await request.post("/api/passport/requests/respond", {
        headers: candidateHeaders,
        data: { token: created.token, fields: ["teams"], label: "Too broad" },
      });
      expect(tooBroad.status()).toBe(400);
      expect((await tooBroad.json()).error).toContain("Only fields requested");

      const selfRespond = await request.post("/api/passport/requests/respond", {
        headers: verifierHeaders,
        data: { token: created.token, fields: ["handles"], label: "Self" },
      });
      expect(selfRespond.status()).toBe(400);
      expect((await selfRespond.json()).error).toContain("own verification request");

      const respondRes = await request.post("/api/passport/requests/respond", {
        headers: candidateHeaders,
        data: {
          token: created.token,
          fields: ["credentials", "handles"],
          label: "Scoped response",
        },
      });
      expect(respondRes.status()).toBe(201);
      const respondBody = await respondRes.json();
      const responseShare = respondBody.share;
      expect(responseShare.urlPath).toBe(`/passport/${responseShare.token}`);
      expect(responseShare.fields).toEqual(["handles", "credentials"]);
      expect(respondBody.request.verifierName).toBe("Acme Recruiting");

      const sharedBundle = await (
        await request.get(`/api/passport/${responseShare.token}`)
      ).json();
      expect(sharedBundle.passport.valid).toBe(true);
      expect(sharedBundle.passport.credential.disclosure).toEqual(["handles", "credentials"]);
      expect(sharedBundle.passport.credential.subject.achievements).toBeUndefined();
      expect(sharedBundle.passport.credential.subject.credentials).toHaveLength(1);
      expect(sharedBundle.passport.request.verifierName).toBe("Acme Recruiting");
      expect(sharedBundle.passport.request.requestedFields).toEqual([
        "handles",
        "achievements",
        "credentials",
      ]);
      const sharedHtml = await (await request.get(responseShare.urlPath)).text();
      expect(sharedHtml).toContain("Prepared for");
      expect(sharedHtml).toContain("Acme Recruiting");

      const afterResponse = await (
        await request.get("/api/passport/requests", { headers: verifierHeaders })
      ).json();
      expect(afterResponse.requests[0].responseCount).toBe(1);
      expect(afterResponse.requests[0].responses[0].label).toBe("Scoped response");
      expect(afterResponse.requests[0].responses[0].fields).toEqual(["handles", "credentials"]);
      expect(afterResponse.requests[0].responses[0].status).toBe("active");

      const outsiderRevoke = await request.delete(
        `/api/passport/requests?id=${created.id}`,
        { headers: outsiderHeaders }
      );
      expect(outsiderRevoke.status()).toBe(404);
      expect((await request.get(`/api/passport/${responseShare.token}`)).status()).toBe(200);

      const verifierRevoke = await request.delete(
        `/api/passport/requests?id=${created.id}`,
        { headers: verifierHeaders }
      );
      expect(verifierRevoke.status()).toBe(200);
      expect((await request.get(`/api/passport/${responseShare.token}`)).status()).toBe(404);
      const revokedPageHtml = await (await request.get(`/verify/request/${created.token}`)).text();
      expect(revokedPageHtml).toContain("The verifier withdrew this request");
      const afterRevokeList = await (
        await request.get("/api/passport/requests", { headers: verifierHeaders })
      ).json();
      expect(afterRevokeList.requests[0].status).toBe("revoked");
      expect(afterRevokeList.requests[0].responses[0].status).toBe("revoked");

      // Expired requests reject responses and show the expired state publicly.
      const expiredCreate = await request.post("/api/passport/requests", {
        headers: verifierHeaders,
        data: {
          verifierName: "Expired Verifier",
          verifierType: "coach",
          requestedFields: ["handles"],
          expiresInDays: 1,
        },
      });
      expect(expiredCreate.status()).toBe(201);
      const expiredRequest = (await expiredCreate.json()).request;
      await verifier.query(
        "UPDATE passport_verification_requests SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = $1",
        [expiredRequest.id]
      );
      const expiredRespond = await request.post("/api/passport/requests/respond", {
        headers: candidateHeaders,
        data: { token: expiredRequest.token, fields: ["handles"] },
      });
      expect(expiredRespond.status()).toBe(404);
      expect(await (await request.get(`/verify/request/${expiredRequest.token}`)).text()).toContain(
        "The response window closed"
      );
    } finally {
      await Promise.all([candidate.cleanup(), verifier.cleanup(), outsider.cleanup()]);
    }
  });

  test("agent tokens gate passport sharing with the passport:share scope and audit actions", async ({
    request,
    baseURL,
  }) => {
    const account = await createTestAccount("passagent");
    try {
      const headers = authHeaders(account, baseURL);
      await linkCodeforcesHandle(account, "agentpassport");
      const skill = await request.post("/api/user/credentials", {
        headers,
        data: { credentialType: "skill" },
      });
      expect(skill.status()).toBe(201);

      const profileTokenRes = await request.post("/api/user/agent-tokens", {
        headers,
        data: { name: "Profile reader", scopes: ["profile:read"] },
      });
      expect(profileTokenRes.status()).toBe(201);
      const profileToken = (await profileTokenRes.json()).token as string;

      const shareTokenRes = await request.post("/api/user/agent-tokens", {
        headers,
        data: { name: "Passport agent", scopes: ["profile:read", "passport:share"] },
      });
      expect(shareTokenRes.status()).toBe(201);
      const shareToken = (await shareTokenRes.json()).token as string;

      const denied = await callMcp(
        request,
        "share_passport",
        { fields: ["handles"], expiresInDays: 5 },
        profileToken
      );
      expect(denied.isError).toBe(true);
      expect(String(denied.data)).toContain("Missing scope: passport:share");

      const mine = await callMcp(request, "my_credentials", {}, profileToken);
      expect(mine.isError).toBe(false);
      expect(mine.data.credentials).toHaveLength(1);
      expect(Array.isArray(mine.data.eligible)).toBe(true);

      const shared = await callMcp(
        request,
        "share_passport",
        { fields: ["handles", "credentials"], label: "Agent share", expiresInDays: 5 },
        shareToken
      );
      expect(shared.isError).toBe(false);
      const share = shared.data.share;
      expect(share.urlPath).toBe(`/passport/${share.token}`);
      expect(share.fields).toEqual(["handles", "credentials"]);
      expect(shared.data.note).toContain("Revoke with revoke_passport_share");

      const bundle = await (await request.get(`/api/passport/${share.token}`)).json();
      expect(bundle.passport.valid).toBe(true);
      expect(bundle.passport.label).toBe("Agent share");
      expect(bundle.passport.credential.disclosure).toEqual(["handles", "credentials"]);
      expect(bundle.passport.credential.subject.credentials).toHaveLength(1);

      const revoked = await callMcp(
        request,
        "revoke_passport_share",
        { id: share.shareId },
        shareToken
      );
      expect(revoked.isError).toBe(false);
      expect(revoked.data.revoked).toBe(share.shareId);
      expect((await request.get(`/api/passport/${share.token}`)).status()).toBe(404);

      const tokenList = await (await request.get("/api/user/agent-tokens", { headers })).json();
      const tools = tokenList.actions.map((action: { tool: string }) => action.tool);
      expect(tools).toEqual(
        expect.arrayContaining(["share_passport", "revoke_passport_share", "my_credentials"])
      );
      expect(JSON.stringify(tokenList)).not.toContain(shareToken);
    } finally {
      await account.cleanup();
    }
  });

  test("verifier UI creates a scoped request, sees response metadata, and revokes it", async ({
    page,
    context,
    request,
    baseURL,
  }) => {
    const verifier = await createTestAccount("uiverify");
    const candidate = await createTestAccount("uicand");
    try {
      await signInContext(context, verifier, baseURL);
      await page.goto("/verify");
      await expect(page.getByRole("heading", { name: "New verification request" })).toBeVisible();

      await page.getByLabel("Verifier or organization name").fill("E2E Recruiting Co");
      await page.getByLabel("Verifier type").selectOption("company");
      await page.getByLabel("Note to candidate (optional)").fill("Portfolio review for campus hiring");
      await page.getByRole("checkbox", { name: /Achievements/ }).uncheck();
      await page.getByRole("button", { name: "Create request link" }).click();

      await expect(page.getByRole("status")).toContainText("Verification request created.");
      const linkCode = page.locator("code", { hasText: "/verify/request/" }).first();
      await expect(linkCode).toBeVisible();
      const createdLink = (await linkCode.textContent())?.trim() ?? "";
      const token = createdLink.split("/verify/request/")[1];
      expect(token).toMatch(/^[A-Za-z0-9_-]{16,160}$/);

      const listItem = page.locator("li", { hasText: "E2E Recruiting Co" }).first();
      await expect(listItem).toContainText("Requested: handles, credentials");
      await expect(listItem).toContainText("0 responses submitted");

      const candidateHeaders = authHeaders(candidate, baseURL);
      const responded = await request.post("/api/passport/requests/respond", {
        headers: candidateHeaders,
        data: {
          token,
          fields: ["handles", "credentials"],
          label: "Browser response",
        },
      });
      expect(responded.status()).toBe(201);
      const shareToken = (await responded.json()).share.token as string;

      await page.reload();
      const updatedItem = page.locator("li", { hasText: "E2E Recruiting Co" }).first();
      await expect(updatedItem).toContainText("1 response submitted");
      await expect(updatedItem).toContainText("Browser response");
      await updatedItem.getByRole("button", { name: "Revoke request" }).click();
      await expect(page.getByRole("status")).toContainText("linked response shares were revoked");
      await expect(updatedItem).toContainText("revoked");
      expect((await request.get(`/api/passport/${shareToken}`)).status()).toBe(404);

      await page.setViewportSize({ width: 360, height: 844 });
      await page.goto("/verify");
      await expect(page.getByRole("heading", { name: "New verification request" })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(1);
    } finally {
      await Promise.all([verifier.cleanup(), candidate.cleanup()]);
    }
  });

  test("candidate UI responds to a request, publishes from Profile, and publishes from Gym", async ({
    browser,
    request,
    baseURL,
  }) => {
    const verifier = await createTestAccount("uicandverify");
    const candidate = await createTestAccount("uicandidate");
    let candidateContext: Awaited<ReturnType<typeof browser.newContext>> | null = null;
    try {
      await linkCodeforcesHandle(candidate, "uicandidate");
      const verifierHeaders = authHeaders(verifier, baseURL);
      const requestRes = await request.post("/api/passport/requests", {
        headers: verifierHeaders,
        data: {
          verifierName: "Northstar Labs",
          verifierType: "company",
          note: "Share your verified credentials and handles.",
          requestedFields: ["handles", "achievements", "credentials"],
          expiresInDays: 7,
        },
      });
      expect(requestRes.status()).toBe(201);
      const requestToken = (await requestRes.json()).request.token as string;

      candidateContext = await browser.newContext();
      const candidatePage = await candidateContext.newPage();
      await signInContext(candidateContext, candidate, baseURL);

      await candidatePage.goto(`/verify/request/${requestToken}`);
      await expect(
        candidatePage.getByRole("heading", { name: /Northstar Labs wants to verify your skills/i })
      ).toBeVisible();
      await candidatePage.getByRole("checkbox", { name: /Achievements/ }).uncheck();
      await candidatePage.getByRole("button", { name: "Create signed share link" }).click();
      await expect(candidatePage.getByText("Signed response ready")).toBeVisible();
      const shareCode = candidatePage.locator("code", { hasText: "/passport/" }).first();
      const shareLink = (await shareCode.textContent())?.trim() ?? "";
      const sharePath = new URL(shareLink).pathname;
      await candidatePage.goto(sharePath);
      await expect(candidatePage.getByText("Signature valid")).toBeVisible();
      await expect(candidatePage.getByText("Prepared for")).toBeVisible();
      await expect(candidatePage.getByText("Northstar Labs").first()).toBeVisible();

      await candidatePage.goto("/profile#published-credentials");
      const panel = candidatePage.locator("#published-credentials");
      await expect(panel.getByRole("heading", { name: "Published credentials" })).toBeVisible();
      await expect(panel.getByText("Skill credential ·")).toBeVisible();
      await panel.getByRole("button", { name: "Publish", exact: true }).click();
      await expect(panel.getByRole("status")).toContainText("Credential published.");
      await expect(panel.getByRole("link", { name: "Verify page" })).toBeVisible();
      await panel.getByRole("link", { name: "Verify page" }).click();
      await expect(candidatePage).toHaveURL(/\/verify\/[0-9a-f-]{36}$/);
      await expect(candidatePage.getByText("Valid credential")).toBeVisible();

      const headers = authHeaders(candidate, baseURL);
      await completeDailyRadar(request, candidate, headers);
      await candidatePage.goto("/gym");
      await expect(candidatePage.getByRole("heading", { name: "Today's three exercises." })).toBeVisible();
      const publishButton = candidatePage.getByRole("button", { name: "Publish to Passport Network" });
      await expect(publishButton).toBeVisible();
      await publishButton.click();
      await expect(candidatePage.getByRole("link", { name: /Published · verify/ })).toBeVisible();

      await candidatePage.setViewportSize({ width: 360, height: 844 });
      await candidatePage.goto("/profile#published-credentials");
      await expect(candidatePage.locator("#published-credentials")).toBeVisible();
      const overflow = await candidatePage.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(1);
    } finally {
      if (candidateContext) await candidateContext.close();
      await Promise.all([verifier.cleanup(), candidate.cleanup()]);
    }
  });
});
