import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dbState = vi.hoisted(() => ({
  configured: true,
  query: vi.fn(),
}));

vi.mock("./db", () => ({
  isDatabaseConfigured: () => dbState.configured,
  getPool: () => ({ query: dbState.query }),
}));

import {
  WEBHOOK_DISPATCH_CURSOR_KEY,
  WEBHOOK_MAX_DELIVERIES_PER_RUN,
  WEBHOOK_MAX_SNAPSHOTS_PER_RUN,
  WEBHOOK_TIMEOUT_MS,
  dispatchContestWebhooks,
  ensureWebhookDispatchCursor,
  getLatestContestSnapshotId,
} from "./webhookDispatch";
import { buildWebhookPayload, signWebhookPayload } from "./webhooks";

type QueryCall = { sql: string; params: unknown[] | undefined };

type SnapshotRow = {
  id: string;
  platform: string;
  contest_id: string;
  change_type: string;
  snapshot_at: string | null;
  previous: unknown;
  current: unknown;
};

type WebhookRow = {
  id: string;
  url: string;
  secret: string;
  events: string[] | null;
};

const SECRET = `whsec_${"0123456789abcdef".repeat(3)}`;

function makeSnapshot(overrides: Partial<SnapshotRow> = {}): SnapshotRow {
  return {
    id: "12",
    platform: "codeforces",
    contest_id: "2277",
    change_type: "added",
    snapshot_at: "2026-01-02T03:04:05.000Z",
    previous: null,
    current: { name: "Round 1" },
    ...overrides,
  };
}

function makeWebhook(overrides: Partial<WebhookRow> = {}): WebhookRow {
  return {
    id: "7",
    url: "https://example.com/hook",
    secret: SECRET,
    events: ["contest.added"],
    ...overrides,
  };
}

function installDatabase(options: {
  snapshots?: SnapshotRow[];
  webhooks?: WebhookRow[];
  latest?: string | null;
  cursor?: string | null;
  insertResults?: Array<{ rows: unknown[] }>;
  insertError?: Error;
}): QueryCall[] {
  const calls: QueryCall[] = [];
  let insertIndex = 0;

  dbState.query.mockImplementation(async (sql: string, params?: unknown[]) => {
    calls.push({ sql, params });

    if (sql.includes("SELECT MAX(id)")) {
      return { rows: [{ max_id: options.latest ?? null }], rowCount: 1 };
    }
    if (sql.includes("INSERT INTO contest_change_cursor")) {
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes("SELECT last_snapshot_id")) {
      return {
        rows:
          options.cursor === null || options.cursor === undefined
            ? []
            : [{ last_snapshot_id: options.cursor }],
        rowCount: options.cursor === null || options.cursor === undefined ? 0 : 1,
      };
    }
    if (sql.includes("UPDATE contest_change_cursor")) {
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes("FROM contest_snapshots")) {
      const rows = options.snapshots ?? [];
      return { rows, rowCount: rows.length };
    }
    if (sql.includes("FROM user_webhooks")) {
      const rows = options.webhooks ?? [];
      return { rows, rowCount: rows.length };
    }
    if (sql.includes("INSERT INTO webhook_deliveries")) {
      if (options.insertError) throw options.insertError;
      if (options.insertResults) {
        const result =
          options.insertResults[Math.min(insertIndex, options.insertResults.length - 1)] ?? {
            rows: [],
          };
        insertIndex += 1;
        return { ...result, rowCount: result.rows.length };
      }
      insertIndex += 1;
      return { rows: [{ id: `del-${insertIndex}` }], rowCount: 1 };
    }
    if (
      sql.includes("UPDATE webhook_deliveries") ||
      sql.includes("UPDATE user_webhooks")
    ) {
      return { rows: [], rowCount: 1 };
    }

    throw new Error(`Unexpected SQL in test: ${sql}`);
  });

  return calls;
}

function findCall(calls: QueryCall[], fragment: string): QueryCall | undefined {
  return calls.find((call) => call.sql.includes(fragment));
}

function cursorUpdates(calls: QueryCall[]): unknown[][] {
  return calls
    .filter((call) => call.sql.includes("UPDATE contest_change_cursor"))
    .map((call) => call.params ?? []);
}

describe("webhook dispatch", () => {
  beforeEach(() => {
    dbState.query.mockReset();
    dbState.configured = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("posts signed payloads, records deliveries, and advances the cursor", async () => {
    const calls = installDatabase({
      snapshots: [makeSnapshot()],
      webhooks: [makeWebhook()],
    });
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));

    const summary = await dispatchContestWebhooks({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cursorOverride: "10",
    });

    expect(summary).toEqual({
      snapshots: 1,
      deliveries: 1,
      succeeded: 1,
      failed: 0,
      skipped: 0,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const [calledUrl, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(calledUrl).toBe("https://example.com/hook");
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);

    const headers = init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["User-Agent"]).toBe("ContestRadar-Webhooks/1.0");
    expect(headers["X-ContestRadar-Event"]).toBe("contest.added");
    expect(headers["X-ContestRadar-Delivery"]).toBe("del-1");

    const body = init.body as string;
    const expectedPayload = buildWebhookPayload("contest.added", {
      id: "12",
      platform: "codeforces",
      contestId: "2277",
      snapshotAt: "2026-01-02T03:04:05.000Z",
      previous: null,
      current: { name: "Round 1" },
    });
    expect(JSON.parse(body)).toEqual(expectedPayload);
    expect(headers["X-ContestRadar-Signature"]).toBe(
      `sha256=${signWebhookPayload(SECRET, body)}`,
    );
    expect(headers["X-ContestRadar-Signature"]).not.toContain(SECRET);

    expect(findCall(calls, "FROM contest_snapshots")?.params).toEqual([
      "10",
      WEBHOOK_MAX_SNAPSHOTS_PER_RUN,
    ]);
    expect(findCall(calls, "FROM user_webhooks")?.params).toEqual([
      ["contest.added"],
    ]);
    expect(findCall(calls, "INSERT INTO webhook_deliveries")?.params).toEqual([
      "7",
      "12",
      "contest.added",
      "codeforces:2277",
    ]);
    expect(findCall(calls, "UPDATE webhook_deliveries")?.params).toEqual([
      204,
      true,
      null,
      "del-1",
    ]);
    expect(findCall(calls, "UPDATE user_webhooks")?.params).toEqual(["7", null]);
    expect(cursorUpdates(calls)).toEqual([
      [WEBHOOK_DISPATCH_CURSOR_KEY, "12"],
    ]);
    expect(WEBHOOK_TIMEOUT_MS).toBe(8000);
    expect(WEBHOOK_MAX_DELIVERIES_PER_RUN).toBeGreaterThan(0);
  });

  it("records failed HTTP responses without throwing", async () => {
    const calls = installDatabase({
      snapshots: [makeSnapshot()],
      webhooks: [makeWebhook()],
    });
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 500 }));

    const summary = await dispatchContestWebhooks({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cursorOverride: "10",
    });

    expect(summary).toMatchObject({ deliveries: 1, succeeded: 0, failed: 1 });
    expect(findCall(calls, "UPDATE webhook_deliveries")?.params).toEqual([
      500,
      false,
      "Endpoint responded with HTTP 500.",
      "del-1",
    ]);
    expect(findCall(calls, "UPDATE user_webhooks")?.params).toEqual([
      "7",
      "Endpoint responded with HTTP 500.",
    ]);
    expect(cursorUpdates(calls)).toHaveLength(1);
  });

  it("sanitizes network errors and stores the failure", async () => {
    const calls = installDatabase({
      snapshots: [makeSnapshot()],
      webhooks: [makeWebhook()],
    });
    const fetchImpl = vi.fn(async () => {
      throw new Error(
        "connect ECONNREFUSED Bearer secret123 whsec_abcdef ?token=xyz",
      );
    });

    const summary = await dispatchContestWebhooks({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cursorOverride: "10",
    });

    expect(summary).toMatchObject({ deliveries: 1, succeeded: 0, failed: 1 });
    const update = findCall(calls, "UPDATE webhook_deliveries");
    expect(update?.params?.[0]).toBeNull();
    expect(update?.params?.[1]).toBe(false);
    const storedError = String(update?.params?.[2]);
    expect(storedError).toContain("Bearer [redacted]");
    expect(storedError).toContain("whsec_[redacted]");
    expect(storedError).toContain("?token=[redacted]");
    expect(storedError).not.toContain("secret123");
    expect(storedError).not.toContain("abcdef");
    expect(storedError).not.toContain("xyz");
    expect(findCall(calls, "UPDATE user_webhooks")?.params).toEqual([
      "7",
      storedError,
    ]);
  });

  it("dedupes snapshots already recorded for a webhook and still advances", async () => {
    const calls = installDatabase({
      snapshots: [makeSnapshot()],
      webhooks: [makeWebhook()],
      insertResults: [{ rows: [] }],
    });
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));

    const summary = await dispatchContestWebhooks({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cursorOverride: "10",
    });

    expect(summary).toEqual({
      snapshots: 1,
      deliveries: 0,
      succeeded: 0,
      failed: 0,
      skipped: 1,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(findCall(calls, "UPDATE webhook_deliveries")).toBeUndefined();
    expect(cursorUpdates(calls)).toEqual([
      [WEBHOOK_DISPATCH_CURSOR_KEY, "12"],
    ]);
  });

  it("skips webhooks not subscribed to the snapshot event and advances", async () => {
    const calls = installDatabase({
      snapshots: [makeSnapshot({ change_type: "updated" })],
      webhooks: [makeWebhook({ events: ["contest.added"] })],
    });
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));

    const summary = await dispatchContestWebhooks({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cursorOverride: "10",
    });

    expect(summary).toEqual({
      snapshots: 1,
      deliveries: 0,
      succeeded: 0,
      failed: 0,
      skipped: 0,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(findCall(calls, "FROM user_webhooks")?.params).toEqual([
      ["contest.updated"],
    ]);
    expect(cursorUpdates(calls)).toEqual([
      [WEBHOOK_DISPATCH_CURSOR_KEY, "12"],
    ]);
  });

  it("stops at the delivery cap without advancing past an incomplete snapshot", async () => {
    const calls = installDatabase({
      snapshots: [
        makeSnapshot({ id: "11" }),
        makeSnapshot({ id: "12" }),
        makeSnapshot({ id: "13" }),
      ],
      webhooks: [
        makeWebhook({ id: "7" }),
        makeWebhook({ id: "8", url: "https://example.org/hook" }),
      ],
    });
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }));

    const summary = await dispatchContestWebhooks({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cursorOverride: "10",
      maxDeliveries: 2,
      concurrency: 2,
    });

    expect(summary).toEqual({
      snapshots: 3,
      deliveries: 2,
      succeeded: 2,
      failed: 0,
      skipped: 0,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    // Snapshot 11 was fully delivered; snapshot 12 was not, so the cursor must
    // stop at 11 and resume from 12 on the next run without losing events.
    expect(cursorUpdates(calls)).toEqual([
      [WEBHOOK_DISPATCH_CURSOR_KEY, "11"],
    ]);
  });

  it("times out slow endpoints with an AbortController", async () => {
    const calls = installDatabase({
      snapshots: [makeSnapshot()],
      webhooks: [makeWebhook()],
    });
    const fetchImpl = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );

    const summary = await dispatchContestWebhooks({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cursorOverride: "10",
      timeoutMs: 15,
    });

    expect(summary).toMatchObject({ deliveries: 1, succeeded: 0, failed: 1 });
    const update = findCall(calls, "UPDATE webhook_deliveries");
    expect(update?.params?.[0]).toBeNull();
    expect(update?.params?.[1]).toBe(false);
    expect(String(update?.params?.[2])).toContain("timed out after 15ms");
  });

  it("does not throw when recording a delivery fails", async () => {
    const calls = installDatabase({
      snapshots: [makeSnapshot()],
      webhooks: [makeWebhook()],
      insertError: new Error("database offline"),
    });
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));

    const summary = await dispatchContestWebhooks({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cursorOverride: "10",
    });

    expect(summary).toEqual({
      snapshots: 1,
      deliveries: 0,
      succeeded: 0,
      failed: 0,
      skipped: 1,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(cursorUpdates(calls)).toEqual([
      [WEBHOOK_DISPATCH_CURSOR_KEY, "12"],
    ]);
  });

  it("returns early without a database or matching snapshots", async () => {
    dbState.configured = false;
    const fetchImpl = vi.fn();
    const disabled = await dispatchContestWebhooks({
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(disabled).toEqual({
      snapshots: 0,
      deliveries: 0,
      succeeded: 0,
      failed: 0,
      skipped: 0,
    });
    expect(dbState.query).not.toHaveBeenCalled();
    await expect(getLatestContestSnapshotId()).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();

    dbState.configured = true;
    installDatabase({ snapshots: [], webhooks: [makeWebhook()] });
    const empty = await dispatchContestWebhooks({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      cursorOverride: "10",
    });
    expect(empty).toEqual({
      snapshots: 0,
      deliveries: 0,
      succeeded: 0,
      failed: 0,
      skipped: 0,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reads the latest snapshot id and initializes the persistent cursor", async () => {
    const calls = installDatabase({ latest: "42", cursor: "42" });
    await expect(getLatestContestSnapshotId()).resolves.toBe("42");
    expect(calls[0]?.sql).toContain("SELECT MAX(id)");

    await expect(ensureWebhookDispatchCursor("42")).resolves.toBe("42");
    const insert = findCall(calls, "INSERT INTO contest_change_cursor");
    expect(insert?.params).toEqual([WEBHOOK_DISPATCH_CURSOR_KEY, "42"]);
  });

  it("reads the persisted cursor when no override is passed", async () => {
    const calls = installDatabase({
      snapshots: [makeSnapshot()],
      webhooks: [],
      cursor: "41",
    });
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));

    await dispatchContestWebhooks({
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(findCall(calls, "FROM contest_snapshots")?.params).toEqual([
      "41",
      WEBHOOK_MAX_SNAPSHOTS_PER_RUN,
    ]);
  });
});
