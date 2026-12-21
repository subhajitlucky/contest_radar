import { expect, test } from "@playwright/test";
import {
  authHeaders,
  createTestAccount,
  type TestAccount,
} from "./helpers";

test.describe("Unified Codeforces handle linking", () => {
  let account: TestAccount;

  test.beforeEach(async () => {
    account = await createTestAccount("cflink");
  });

  test.afterEach(async () => {
    await account?.cleanup();
  });

  test("linking through /api/user/handles mirrors into legacy users columns and history", async ({
    request,
    baseURL,
  }) => {
    const headers = authHeaders(account, baseURL);
    const linked = await request.post("/api/user/handles", {
      headers,
      data: { platform: "codeforces", handle: "tourist" },
    });
    expect(linked.status()).toBe(201);
    const linkedBody = await linked.json();
    expect(linkedBody.ok).toBe(true);

    const handles = await account.query<{
      handle: string;
      rating: number | null;
      last_error: string | null;
      last_synced_at: Date | null;
    }>(
      "SELECT handle, rating, last_error, last_synced_at FROM user_platform_handles WHERE user_id = $1 AND platform = 'codeforces'",
      [account.userId],
    );
    expect(handles.rows).toHaveLength(1);
    const unified = handles.rows[0];
    expect(unified.handle.toLowerCase()).toBe("tourist");

    const legacy = await account.query<{
      cf_handle: string | null;
      cf_rating: number | null;
      cf_synced_at: Date | null;
    }>(
      "SELECT cf_handle, cf_rating, cf_synced_at FROM users WHERE id = $1",
      [account.userId],
    );
    expect(legacy.rows[0].cf_handle?.toLowerCase()).toBe("tourist");
    expect(legacy.rows[0].cf_rating).toBe(unified.rating);
    expect(legacy.rows[0].cf_synced_at).not.toBeNull();

    const history = await account.query<{ count: string; first_contest_id: string | null }>(
      "SELECT COUNT(*)::text AS count, MIN(contest_id)::text AS first_contest_id FROM user_contest_history WHERE user_id = $1",
      [account.userId],
    ).catch(() => ({ rows: [{ count: "0", first_contest_id: null }] }));
    if (unified.last_error === null) {
      expect(Number(history.rows[0].count)).toBeGreaterThan(0);
      expect(history.rows[0].first_contest_id).not.toBeNull();
    }

    const graph = await request.get("/api/user/skill-graph", {
      headers: { cookie: account.cookieHeader },
    });
    expect(graph.status()).toBe(200);
    const graphBody = await graph.json();
    expect(
      graphBody.graph.platforms.some(
        (entry: { platform: string; handle: string }) =>
          entry.platform === "codeforces" && entry.handle.toLowerCase() === "tourist",
      ),
    ).toBe(true);
  });

  test("legacy /api/user/codeforces saves the unified handle row too when upstream works", async ({
    request,
    baseURL,
  }) => {
    const response = await request.post("/api/user/codeforces", {
      headers: authHeaders(account, baseURL),
      data: { handle: "tourist" },
    });
    // Codeforces can rate-limit CI runners; 502 is an honest upstream failure.
    expect([200, 502]).toContain(response.status());
    if (response.status() !== 200) return;

    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(String(body.handle).toLowerCase()).toBe("tourist");

    const handles = await account.query<{ handle: string; rating: number | null }>(
      "SELECT handle, rating FROM user_platform_handles WHERE user_id = $1 AND platform = 'codeforces'",
      [account.userId],
    );
    expect(handles.rows).toHaveLength(1);
    expect(handles.rows[0].handle.toLowerCase()).toBe("tourist");

    const legacy = await account.query<{ cf_handle: string | null; cf_rating: number | null }>(
      "SELECT cf_handle, cf_rating FROM users WHERE id = $1",
      [account.userId],
    );
    expect(legacy.rows[0].cf_handle?.toLowerCase()).toBe("tourist");
    expect(legacy.rows[0].cf_rating).toBe(handles.rows[0].rating);

    const history = await account.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM user_contest_history WHERE user_id = $1",
      [account.userId],
    );
    expect(Number(history.rows[0].count)).toBeGreaterThan(0);
  });

  test("unlinking Codeforces clears both unified and legacy storage", async ({
    request,
    baseURL,
  }) => {
    const headers = authHeaders(account, baseURL);
    const linked = await request.post("/api/user/handles", {
      headers,
      data: { platform: "codeforces", handle: "tourist" },
    });
    expect(linked.status()).toBe(201);

    const removed = await request.delete("/api/user/handles/codeforces", { headers });
    expect(removed.status()).toBe(200);
    expect((await removed.json()).removed).toBe(true);

    const handles = await account.query(
      "SELECT 1 FROM user_platform_handles WHERE user_id = $1 AND platform = 'codeforces'",
      [account.userId],
    );
    expect(handles.rows).toHaveLength(0);
    const legacy = await account.query<{ cf_handle: string | null; cf_rating: number | null }>(
      "SELECT cf_handle, cf_rating FROM users WHERE id = $1",
      [account.userId],
    );
    expect(legacy.rows[0].cf_handle).toBeNull();
    expect(legacy.rows[0].cf_rating).toBeNull();
    const history = await account.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM user_contest_history WHERE user_id = $1",
      [account.userId],
    );
    expect(Number(history.rows[0].count)).toBe(0);
  });
});
