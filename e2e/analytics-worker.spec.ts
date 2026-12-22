import { expect, test } from "@playwright/test";
import { authHeaders, createTestAccount } from "./helpers";

const MODERATION_TOKEN = process.env.COMMUNITY_MODERATION_TOKEN ?? "e2e-moderation-token";
const WORKER_TOKEN = process.env.JUDGE_WORKER_TOKEN ?? "e2e-judge-worker-token";

test.describe("First-party analytics and worker heartbeats", () => {
  test("privacy-safe page events power the admin analytics API and dashboard", async ({
    page,
    request,
    baseURL,
  }) => {
    const account = await createTestAccount("analytics");
    const sessionId = `e2e_analytics_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    try {
      const before = await (
        await request.get("/api/admin/analytics?days=7", {
          headers: { authorization: `Bearer ${MODERATION_TOKEN}` },
        })
      ).json();
      expect(before.ok).toBe(true);
      expect(before.timezone).toBe("Asia/Kolkata");

      expect((await request.get("/api/admin/analytics")).status()).toBe(401);
      expect(
        (
          await request.get("/api/admin/analytics?days=0", {
            headers: { authorization: `Bearer ${MODERATION_TOKEN}` },
          })
        ).status()
      ).toBe(400);
      expect(
        (
          await request.post("/api/analytics/collect", {
            headers: { origin: "https://evil.test" },
            data: { path: "/guide" },
          })
        ).status()
      ).toBe(403);
      expect(
        (
          await request.post("/api/analytics/collect", {
            headers: { origin: baseURL ?? "http://127.0.0.1:3100" },
            data: { path: "https://evil.test/x", eventType: "page_view" },
          })
        ).status()
      ).toBe(400);
      expect(
        (
          await request.post("/api/analytics/collect", {
            headers: { origin: baseURL ?? "http://127.0.0.1:3100" },
            data: { path: "/verify/request/secret-token-value-123456", eventType: "click" },
          })
        ).status()
      ).toBe(400);

      const collected = await request.post("/api/analytics/collect", {
        headers: {
          origin: baseURL ?? "http://127.0.0.1:3100",
          cookie: account.cookieHeader,
          "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile",
          "x-vercel-ip-country": "in",
        },
        data: {
          eventType: "page_view",
          path: "/verify/request/secret-token-value-123456?utm=1",
          sessionId,
          referrer: "https://news.ycombinator.com/item?id=42",
        },
      });
      expect(collected.status()).toBe(204);

      const after = await (
        await request.get("/api/admin/analytics?days=7", {
          headers: { authorization: `Bearer ${MODERATION_TOKEN}` },
        })
      ).json();
      expect(after.today.pageViews).toBeGreaterThan(before.today.pageViews);
      expect(after.period.uniqueSessions).toBeGreaterThan(before.period.uniqueSessions);
      expect(after.today.signedInViews).toBeGreaterThanOrEqual(1);
      expect(after.topPages.some((row: { path: string }) => row.path === "/verify/request/[token]")).toBe(true);
      expect(JSON.stringify(after)).not.toContain("secret-token-value");
      expect(after.topReferrers.some((row: { host: string }) => row.host === "news.ycombinator.com")).toBe(true);
      expect(after.countries.some((row: { country: string }) => row.country === "IN")).toBe(true);
      expect(after.devices.some((row: { device: string }) => row.device === "mobile")).toBe(true);
      expect(after.funnel.visitors).toBeGreaterThanOrEqual(1);
      expect(after.funnel.signups).toBeGreaterThanOrEqual(1);
      expect(after.funnel.linkedHandles).toBeGreaterThanOrEqual(0);
      expect(after.allTime.users).toBeGreaterThanOrEqual(1);

      // Browser tracker records real page views with route-pattern sanitization.
      const beforeTracker = after.today.pageViews;
      await page.goto("/guide");
      await expect.poll(async () => {
        const current = await (
          await request.get("/api/admin/analytics?days=1", {
            headers: { authorization: `Bearer ${MODERATION_TOKEN}` },
          })
        ).json();
        return current.today.pageViews;
      }, { timeout: 8_000 }).toBeGreaterThan(beforeTracker);
      const tracked = await (
        await request.get("/api/admin/analytics?days=1", {
          headers: { authorization: `Bearer ${MODERATION_TOKEN}` },
        })
      ).json();
      expect(tracked.topPages.some((row: { path: string }) => row.path === "/guide")).toBe(true);

      // Private dashboard renders summary after token entry.
      await page.goto("/admin/analytics");
      await expect(page.getByRole("heading", { name: "Visitor & funnel analytics" })).toBeVisible();
      await page.getByLabel("Moderation token").fill(MODERATION_TOKEN);
      await page.getByRole("button", { name: "Load analytics" }).click();
      await expect(page.getByText("Funnel · last 7 days")).toBeVisible();
      await expect(page.getByText("/verify/request/[token]")).toBeVisible();

      // Missing auth/validation on collect remains best-effort safe.
      expect(
        (
          await request.post("/api/analytics/collect", {
            headers: { origin: baseURL ?? "http://127.0.0.1:3100" },
            data: { path: "/guide", sessionId: "too-short" },
          })
        ).status()
      ).toBe(204);
      void authHeaders;
    } finally {
      await account.cleanup();
    }
  });

  test("worker heartbeats authenticate and drive judge online status", async ({ request }) => {
    expect(
      (
        await request.post("/api/judge/heartbeat", {
          data: { workerId: "e2e-heartbeat-worker" },
        })
      ).status()
    ).toBe(401);
    expect(
      (
        await request.post("/api/judge/heartbeat", {
          headers: { authorization: `Bearer ${WORKER_TOKEN}` },
          data: {},
        })
      ).status()
    ).toBe(400);
    const heartbeat = await request.post("/api/judge/heartbeat", {
      headers: { authorization: `Bearer ${WORKER_TOKEN}` },
      data: {
        workerId: "e2e-heartbeat-worker",
        version: "e2e-1.2.0",
        sandboxImage: "contestradar-judge-sandbox:latest",
        processedCount: 4,
        currentJob: null,
      },
    });
    expect(heartbeat.status()).toBe(200);
    expect((await heartbeat.json()).ok).toBe(true);

    const status = await (await request.get("/api/arena/judge-status")).json();
    expect(status.ok).toBe(true);
    expect(status.workersOnline).toBeGreaterThanOrEqual(1);
    expect(status.online).toBe(true);
    expect(typeof status.lastHeartbeatAt).toBe("string");
    expect(status.workersActiveJobs).toBeGreaterThanOrEqual(0);
  });
});
