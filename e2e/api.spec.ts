import { expect, test } from "@playwright/test";

test.describe("API and auth gates", () => {
  test("health is operational", async ({ request }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.status).toBe("ok");
    expect(body.sources).toHaveLength(5);
    expect(body.alertsCron.paused).toBe(true);
    expect(body.scheduler).toEqual({ lowCompute: true, contestRefreshMinutes: 60 });
  });

  test("automatic low-compute jobs skip after authentication", async ({ request }) => {
    const headers = { authorization: "Bearer e2e-cron-secret" };
    for (const path of ["/api/alerts/cron", "/api/cron/calendar-sync"]) {
      const blocked = await request.get(path, { headers: { "x-contestradar-run-mode": "manual" } });
      expect(blocked.status()).toBe(401);
      const skipped = await request.get(path, { headers });
      expect(skipped.status()).toBe(200);
      expect(await skipped.json()).toMatchObject({ ok: true, skipped: true });
    }
    for (const path of ["/api/cron/refresh-contests", "/api/ratings/refresh", "/api/alerts/digest"]) {
      const skipped = await request.get(path, {
        headers: { ...headers, "User-Agent": "ContestRadar-Scheduler/1.0" },
      });
      expect(skipped.status()).toBe(200);
      expect(await skipped.json()).toMatchObject({ ok: true, skipped: true });
    }
  });

  test("serves the seeded schedule", async ({ request }) => {
    const response = await request.get("/api/contests");
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(body.data.map((contest: { name: string }) => contest.name)).toContain(
      "E2E Practice Round",
    );
  });

  test("rejects cross-origin mutations", async ({ request }) => {
    const response = await request.post("/api/auth/request", {
      headers: {
        origin: "https://evil.example",
        "content-type": "application/json",
      },
      data: { email: "e2e@example.com" },
    });

    expect(response.status()).toBe(403);
  });

  test("rate limits repeated auth requests", async ({ request }) => {
    const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
    const headers = {
      "x-forwarded-for": ip,
      "content-type": "application/json",
    };

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await request.post("/api/auth/request", {
        headers,
        data: { email: `e2e-rate-${attempt}-${Date.now()}@example.com` },
      });
      expect([200, 503]).toContain(response.status());
    }

    const limited = await request.post("/api/auth/request", {
      headers,
      data: { email: `e2e-rate-limited-${Date.now()}@example.com` },
    });

    expect(limited.status()).toBe(429);
    expect(limited.headers()["retry-after"]).toBeTruthy();
  });

  test("dashboard is auth-gated", async ({ request }) => {
    const response = await request.get("/dashboard", { maxRedirects: 0 });
    expect([302, 307]).toContain(response.status());
    expect(response.headers()["location"]).toContain("/login");
  });
});
