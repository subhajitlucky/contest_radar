import { describe, expect, it } from "vitest";
import {
  buildCalendarAuthorizationUrl,
  buildCalendarEventIcs,
  buildCalendarRedirectUri,
  buildCalDavEventUid,
  buildDesiredCalendarEvents,
  buildGoogleCalendarEventsUrl,
  buildGoogleEventPayload,
  buildMicrosoftCalendarEventsUrl,
  buildMicrosoftEventPayload,
  CalendarConfigError,
  CalendarCryptoError,
  clampCalendarSyncDays,
  computeSyncEventFingerprint,
  createOAuthStateToken,
  decryptCalendarCredentials,
  decryptCalendarValue,
  encryptCalendarCredentials,
  encryptCalendarValue,
  exchangeCalendarOAuthCode,
  fetchCalendarAccountProfile,
  fetchWithCalendarTimeout,
  formatMicrosoftGraphDateTime,
  formatUtcIcsDate,
  getCalendarProviderConfig,
  GOOGLE_TOKEN_URL,
  isAccessTokenExpired,
  isCalendarConnectionId,
  isCalendarProvider,
  isCalDavEventUrlForCalendar,
  isMissingCalendarSyncSchemaError,
  MICROSOFT_TOKEN_URL,
  normalizeCalendarLabel,
  normalizeCalendarSyncDays,
  normalizeCalendarSyncPlatforms,
  OAUTH_STATE_COOKIE,
  planCalendarSync,
  refreshCalendarOAuthToken,
  removeTrackedCalendarEvents,
  requireCalendarTokenSecret,
  resolveCalDavEventUrl,
  resolveCalendarBaseUrl,
  runWithConcurrency,
  sanitizeCalendarError,
  serializeCalendarConnection,
  syncConnection,
  testCalDavConnection,
  validateCalDavUrl,
  validateCalDavUrlAsync,
  verifyOAuthStateToken,
  type CalendarConnection,
  type CalendarCredentials,
  type CalendarSyncStore,
  type FetchLike,
  type SyncedEventRow,
  type SyncEvent,
} from "./calendarSync";
import { PLATFORM_META, type Contest, type PlatformKey } from "./contestTypes";

const SECRET = "test-calendar-secret-0123456789abcdef";
const NOW = new Date("2026-03-01T00:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const CONNECTION_ID = "11111111-1111-4111-8111-111111111111";

const ENV = {
  CALENDAR_TOKEN_SECRET: SECRET,
  GOOGLE_CLIENT_ID: "google-client-id",
  GOOGLE_CLIENT_SECRET: "google-client-secret",
  MICROSOFT_CLIENT_ID: "ms-client-id",
  MICROSOFT_CLIENT_SECRET: "ms-client-secret",
  NEXT_PUBLIC_SITE_URL: "https://contestradar.test",
};

type FetchCall = { url: string; init: RequestInit };

function mockFetch(
  handler: (
    url: string,
    init: RequestInit,
  ) => Promise<Response> | Response,
): { fn: FetchLike; calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  const fn: FetchLike = async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const requestInit = init ?? {};
    calls.push({ url, init: requestInit });
    return await handler(url, requestInit);
  };
  return { fn, calls };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeContest(
  id: string,
  platformKey: PlatformKey,
  startOffsetMs: number,
  endOffsetMs = startOffsetMs + 2 * HOUR,
  extra: Partial<Contest> = {},
): Contest {
  const meta = PLATFORM_META[platformKey];
  const start = new Date(NOW.getTime() + startOffsetMs);
  const end = new Date(NOW.getTime() + endOffsetMs);
  return {
    id,
    name: `${meta.name} ${id}`,
    platform: meta.name,
    platformKey,
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    duration: Math.round((end.getTime() - start.getTime()) / 60_000),
    type: "Contest",
    description: `${id} description`,
    url: `https://contests.example/${id}`,
    phase: "BEFORE",
    isRegistrationOpen: true,
    ...extra,
  };
}

function makeConnection(
  overrides: Partial<CalendarConnection> = {},
): CalendarConnection {
  return {
    id: CONNECTION_ID,
    user_id: 1,
    provider: "google",
    label: "Google Calendar",
    account_email: "alice@example.com",
    encrypted_credentials: encryptCalendarCredentials(
      {
        accessToken: "google-access-token",
        refreshToken: "google-refresh-token",
        expiresAt: new Date(NOW.getTime() + HOUR).toISOString(),
      },
      { secret: SECRET },
    ),
    calendar_id: "primary",
    calendar_url: null,
    sync_platforms: [],
    sync_days: 30,
    active: true,
    ...overrides,
  };
}

function makeEvent(
  contestKeyValue = "codeforces:c1",
  overrides: Partial<SyncEvent> = {},
): SyncEvent {
  const content = {
    contestKey: contestKeyValue,
    title: "Round One (Codeforces)",
    description: "Codeforces contest\nDuration: 120 minutes",
    location: "https://contests.example/c1",
    startIso: new Date(NOW.getTime() + DAY).toISOString(),
    endIso: new Date(NOW.getTime() + DAY + 2 * HOUR).toISOString(),
    url: "https://contests.example/c1",
    ...overrides,
  };
  return {
    ...content,
    fingerprint:
      overrides.fingerprint ?? computeSyncEventFingerprint(content),
  };
}

function createTestStore(initialRows: Record<string, SyncedEventRow[]> = {}) {
  const rowsByConnection = new Map<string, Map<string, SyncedEventRow>>();
  for (const [connectionId, rows] of Object.entries(initialRows)) {
    const map = new Map<string, SyncedEventRow>();
    for (const row of rows) map.set(row.contest_key, { ...row });
    rowsByConnection.set(connectionId, map);
  }
  const encrypted = new Map<string, string>();
  const synced = new Map<string, { at: Date; error: string | null }>();
  const errors = new Map<string, string>();
  const ops: string[] = [];

  const store: CalendarSyncStore = {
    async loadSyncedEvents(connectionId) {
      ops.push(`load:${connectionId}`);
      return [...(rowsByConnection.get(connectionId)?.values() ?? [])].map(
        (row) => ({ ...row }),
      );
    },
    async upsertSyncedEvent(input) {
      ops.push(`upsert:${input.contestKey}`);
      const map =
        rowsByConnection.get(input.connectionId) ??
        new Map<string, SyncedEventRow>();
      map.set(input.contestKey, {
        contest_key: input.contestKey,
        provider_event_id: input.providerEventId,
        fingerprint: input.fingerprint,
        last_synced_at: input.syncedAt,
      });
      rowsByConnection.set(input.connectionId, map);
    },
    async deleteSyncedEvent(connectionId, contestKeyValue) {
      ops.push(`delete:${contestKeyValue}`);
      rowsByConnection.get(connectionId)?.delete(contestKeyValue);
    },
    async saveEncryptedCredentials(connectionId, value) {
      ops.push(`creds:${connectionId}`);
      encrypted.set(connectionId, value);
    },
    async markConnectionSynced(connectionId, syncedAt, lastError) {
      ops.push(`synced:${connectionId}`);
      synced.set(connectionId, { at: syncedAt, error: lastError });
    },
    async markConnectionError(connectionId, lastError) {
      ops.push(`error:${connectionId}`);
      errors.set(connectionId, lastError);
    },
  };

  return {
    store,
    rowsByConnection,
    encrypted,
    synced,
    errors,
    ops,
    rows(connectionId: string): SyncedEventRow[] {
      return [...(rowsByConnection.get(connectionId)?.values() ?? [])];
    },
  };
}

// ---------------------------------------------------------------------------
// Encryption and configuration
// ---------------------------------------------------------------------------

describe("calendar credential encryption", () => {
  it("round-trips credentials with a versioned AES-256-GCM string", () => {
    const credentials: CalendarCredentials = {
      accessToken: "access-token-secret",
      refreshToken: "refresh-token-secret",
      expiresAt: "2026-03-02T00:00:00.000Z",
      username: "alice",
      password: "app-password",
    };
    const encrypted = encryptCalendarCredentials(credentials, {
      secret: SECRET,
    });
    const parts = encrypted.split(":");
    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe("v1");
    expect(encrypted).not.toContain("access-token-secret");
    expect(encrypted).not.toContain("app-password");
    expect(decryptCalendarCredentials(encrypted, { secret: SECRET })).toEqual(
      credentials,
    );
  });

  it("uses a fresh random IV for each encryption", () => {
    const first = encryptCalendarValue("same value", { secret: SECRET });
    const second = encryptCalendarValue("same value", { secret: SECRET });
    expect(first).not.toBe(second);
    expect(first.split(":")[1]).not.toBe(second.split(":")[1]);
    expect(decryptCalendarValue(first, { secret: SECRET })).toBe("same value");
    expect(decryptCalendarValue(second, { secret: SECRET })).toBe("same value");
  });

  it("detects tampered ciphertext", () => {
    const encrypted = encryptCalendarValue("sensitive", { secret: SECRET });
    const parts = encrypted.split(":");
    const ciphertext = Buffer.from(parts[3], "base64");
    ciphertext[0] ^= 0xff;
    parts[3] = ciphertext.toString("base64");
    expect(() =>
      decryptCalendarValue(parts.join(":"), { secret: SECRET }),
    ).toThrow(CalendarCryptoError);
  });

  it("detects a tampered authentication tag", () => {
    const encrypted = encryptCalendarValue("sensitive", { secret: SECRET });
    const parts = encrypted.split(":");
    const tag = Buffer.from(parts[2], "base64");
    tag[0] ^= 0x01;
    parts[2] = tag.toString("base64");
    expect(() =>
      decryptCalendarValue(parts.join(":"), { secret: SECRET }),
    ).toThrow(/Could not decrypt/);
  });

  it("fails decryption with a different secret", () => {
    const encrypted = encryptCalendarValue("sensitive", { secret: SECRET });
    expect(() =>
      decryptCalendarValue(encrypted, { secret: `${SECRET}-other` }),
    ).toThrow(CalendarCryptoError);
  });

  it("rejects malformed and unsupported-version payloads", () => {
    expect(() =>
      decryptCalendarValue("not-a-payload", { secret: SECRET }),
    ).toThrow(/Invalid encrypted/);
    expect(() =>
      decryptCalendarValue("v1:a:b", { secret: SECRET }),
    ).toThrow(/Invalid encrypted/);
    expect(() =>
      decryptCalendarValue("v2:aaaa:bbbb:cccc", { secret: SECRET }),
    ).toThrow(/Unsupported/);
  });

  it("throws a clear config error when CALENDAR_TOKEN_SECRET is missing or short", () => {
    expect(() => requireCalendarTokenSecret({})).toThrow(CalendarConfigError);
    expect(() => requireCalendarTokenSecret({})).toThrow(
      /CALENDAR_TOKEN_SECRET/,
    );
    expect(() =>
      requireCalendarTokenSecret({ CALENDAR_TOKEN_SECRET: "too-short" }),
    ).toThrow(/at least 32/);
    expect(() =>
      encryptCalendarValue("x", { env: {} }),
    ).toThrow(CalendarConfigError);
    expect(() =>
      encryptCalendarValue("x", { secret: "short" }),
    ).toThrow(CalendarConfigError);
  });

  it("uses process.env when no explicit env is provided", () => {
    const previous = process.env.CALENDAR_TOKEN_SECRET;
    delete process.env.CALENDAR_TOKEN_SECRET;
    try {
      expect(() => encryptCalendarValue("x")).toThrow(CalendarConfigError);
      process.env.CALENDAR_TOKEN_SECRET = SECRET;
      const encrypted = encryptCalendarValue("from-process-env");
      expect(decryptCalendarValue(encrypted)).toBe("from-process-env");
    } finally {
      if (previous === undefined) delete process.env.CALENDAR_TOKEN_SECRET;
      else process.env.CALENDAR_TOKEN_SECRET = previous;
    }
  });

  it("rejects invalid decrypted credential shapes", () => {
    const notObject = encryptCalendarValue("[]", { secret: SECRET });
    expect(() =>
      decryptCalendarCredentials(notObject, { secret: SECRET }),
    ).toThrow(/Stored calendar credentials are invalid/);

    const badValue = encryptCalendarValue(
      JSON.stringify({ accessToken: 42 }),
      { secret: SECRET },
    );
    expect(() =>
      decryptCalendarCredentials(badValue, { secret: SECRET }),
    ).toThrow(/Stored calendar credentials are invalid/);

    const badJson = encryptCalendarValue("{not json", { secret: SECRET });
    expect(() =>
      decryptCalendarCredentials(badJson, { secret: SECRET }),
    ).toThrow(/Stored calendar credentials are invalid/);
  });
});

describe("calendar provider config and OAuth URLs", () => {
  it("reports all providers unconfigured for an empty environment", () => {
    expect(getCalendarProviderConfig({})).toEqual({
      google: false,
      microsoft: false,
      caldav: false,
    });
  });

  it("requires client credentials and a token secret for OAuth providers", () => {
    expect(
      getCalendarProviderConfig({
        GOOGLE_CLIENT_ID: "id",
        GOOGLE_CLIENT_SECRET: "secret",
        MICROSOFT_CLIENT_ID: "mid",
        MICROSOFT_CLIENT_SECRET: "msecret",
      }),
    ).toEqual({ google: false, microsoft: false, caldav: false });

    expect(getCalendarProviderConfig(ENV)).toEqual({
      google: true,
      microsoft: true,
      caldav: true,
    });

    expect(
      getCalendarProviderConfig({
        CALENDAR_TOKEN_SECRET: SECRET,
        GOOGLE_CLIENT_ID: "id",
      }),
    ).toEqual({ google: false, microsoft: false, caldav: true });
  });

  it("prefers NEXT_PUBLIC_SITE_URL for redirect URIs and falls back to the canonical origin", () => {
    expect(
      buildCalendarRedirectUri("google", "http://localhost:3000/x", ENV),
    ).toBe(
      "https://contestradar.test/api/calendar/oauth/google/callback",
    );
    expect(
      buildCalendarRedirectUri(
        "microsoft",
        "http://localhost:3000/calendar",
        {},
      ),
    ).toBe(
      "https://contestradar.vercel.app/api/calendar/oauth/microsoft/callback",
    );
    expect(resolveCalendarBaseUrl("https://proxy.example/app", {})).toBe(
      "https://contestradar.vercel.app",
    );
    expect(() => resolveCalendarBaseUrl(null, {})).not.toThrow();
  });

  it("builds the Google authorization URL with offline access and consent", () => {
    const url = new URL(
      buildCalendarAuthorizationUrl("google", {
        state: "state-token",
        redirectUri: "https://contestradar.test/api/calendar/oauth/google/callback",
        env: ENV,
      }),
    );
    expect(url.origin + url.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(url.searchParams.get("client_id")).toBe("google-client-id");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe(
      "https://www.googleapis.com/auth/calendar.events",
    );
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
    expect(url.searchParams.get("state")).toBe("state-token");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "https://contestradar.test/api/calendar/oauth/google/callback",
    );
  });

  it("builds the Microsoft authorization URL with Calendars.ReadWrite and User.Read", () => {
    const url = new URL(
      buildCalendarAuthorizationUrl("microsoft", {
        state: "state-token",
        redirectUri: "https://contestradar.test/api/calendar/oauth/microsoft/callback",
        env: ENV,
      }),
    );
    expect(url.origin + url.pathname).toBe(
      "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    );
    expect(url.searchParams.get("client_id")).toBe("ms-client-id");
    expect(url.searchParams.get("response_mode")).toBe("query");
    expect(url.searchParams.get("scope")).toBe(
      "offline_access Calendars.ReadWrite User.Read",
    );
    expect(url.searchParams.get("state")).toBe("state-token");
  });

  it("throws when OAuth client credentials are missing", () => {
    expect(() =>
      buildCalendarAuthorizationUrl("google", {
        state: "s",
        redirectUri: "https://example.com/cb",
        env: {},
      }),
    ).toThrow(/not configured/);
  });
});

describe("calendar OAuth state tokens", () => {
  it("signs and verifies userId, provider, nonce and expiry", () => {
    const token = createOAuthStateToken(
      { userId: 42, provider: "google", now: NOW, ttlSeconds: 600 },
      { secret: SECRET },
    );
    expect(token.split(".")).toHaveLength(3);
    const verified = verifyOAuthStateToken(token, {
      secret: SECRET,
      expectedProvider: "google",
      expectedUserId: 42,
      now: NOW.getTime() + 1000,
    });
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.payload.userId).toBe("42");
      expect(verified.payload.provider).toBe("google");
      expect(verified.payload.nonce.length).toBeGreaterThanOrEqual(16);
      expect(verified.payload.exp).toBe(Math.floor(NOW.getTime() / 1000) + 600);
    }
  });

  it("generates a unique nonce per state token", () => {
    const first = createOAuthStateToken(
      { userId: "1", provider: "google", now: NOW },
      { secret: SECRET },
    );
    const second = createOAuthStateToken(
      { userId: "1", provider: "google", now: NOW },
      { secret: SECRET },
    );
    expect(first).not.toBe(second);
  });

  it("rejects tampered state tokens", () => {
    const token = createOAuthStateToken(
      { userId: "1", provider: "google", now: NOW },
      { secret: SECRET },
    );
    const parts = token.split(".");
    const replacement = parts[2].endsWith("A") ? "B" : "A";
    const tamperedSignature = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -1)}${replacement}`;
    expect(
      verifyOAuthStateToken(tamperedSignature, {
        secret: SECRET,
        now: NOW,
      }),
    ).toEqual({ ok: false, reason: "invalid" });

    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    ) as Record<string, unknown>;
    payload.userId = "999";
    const tamperedPayload = Buffer.from(JSON.stringify(payload)).toString(
      "base64url",
    );
    expect(
      verifyOAuthStateToken(`${parts[0]}.${tamperedPayload}.${parts[2]}`, {
        secret: SECRET,
        now: NOW,
      }),
    ).toEqual({ ok: false, reason: "invalid" });
  });

  it("rejects expired state tokens", () => {
    const token = createOAuthStateToken(
      { userId: "1", provider: "google", now: NOW, ttlSeconds: 60 },
      { secret: SECRET },
    );
    expect(
      verifyOAuthStateToken(token, {
        secret: SECRET,
        now: new Date(NOW.getTime() + 61 * 1000),
      }),
    ).toEqual({ ok: false, reason: "expired" });
  });

  it("rejects mismatched provider or user bindings", () => {
    const token = createOAuthStateToken(
      { userId: "1", provider: "google", now: NOW },
      { secret: SECRET },
    );
    expect(
      verifyOAuthStateToken(token, {
        secret: SECRET,
        expectedProvider: "microsoft",
        now: NOW,
      }),
    ).toEqual({ ok: false, reason: "provider_mismatch" });
    expect(
      verifyOAuthStateToken(token, {
        secret: SECRET,
        expectedUserId: "2",
        now: NOW,
      }),
    ).toEqual({ ok: false, reason: "user_mismatch" });
  });

  it("rejects malformed tokens and wrong signing secrets", () => {
    expect(
      verifyOAuthStateToken("garbage", { secret: SECRET, now: NOW }),
    ).toEqual({ ok: false, reason: "malformed" });
    const token = createOAuthStateToken(
      { userId: "1", provider: "google", now: NOW },
      { secret: SECRET },
    );
    expect(
      verifyOAuthStateToken(token, {
        secret: `${SECRET}-different`,
        now: NOW,
      }),
    ).toEqual({ ok: false, reason: "invalid" });
    expect(OAUTH_STATE_COOKIE).toBe("cr_cal_oauth_state");
  });
});

describe("calendar OAuth token exchange and refresh", () => {
  it("exchanges a Google authorization code and computes the expiry", async () => {
    const { fn, calls } = mockFetch(() =>
      jsonResponse({
        access_token: "google-access",
        refresh_token: "google-refresh",
        expires_in: 3600,
        token_type: "Bearer",
        scope: "calendar.events",
      }),
    );
    const tokens = await exchangeCalendarOAuthCode("google", {
      code: "auth-code",
      redirectUri: "https://contestradar.test/api/calendar/oauth/google/callback",
      env: ENV,
      fetchImpl: fn,
      now: NOW,
    });
    expect(tokens).toEqual({
      accessToken: "google-access",
      refreshToken: "google-refresh",
      expiresAt: new Date(NOW.getTime() + 3600 * 1000).toISOString(),
      tokenType: "Bearer",
      scope: "calendar.events",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(GOOGLE_TOKEN_URL);
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.redirect).toBe("error");
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
    expect(
      new Headers(calls[0].init.headers).get("Content-Type"),
    ).toContain("application/x-www-form-urlencoded");
    const body = new URLSearchParams(String(calls[0].init.body));
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("auth-code");
    expect(body.get("client_id")).toBe("google-client-id");
    expect(body.get("client_secret")).toBe("google-client-secret");
    expect(body.get("redirect_uri")).toBe(
      "https://contestradar.test/api/calendar/oauth/google/callback",
    );
  });

  it("exchanges a Microsoft authorization code with the offline scope", async () => {
    const { fn, calls } = mockFetch(() =>
      jsonResponse({
        access_token: "ms-access",
        refresh_token: "ms-refresh",
        expires_in: "1800",
      }),
    );
    const tokens = await exchangeCalendarOAuthCode("microsoft", {
      code: "ms-code",
      redirectUri: "https://contestradar.test/api/calendar/oauth/microsoft/callback",
      env: ENV,
      fetchImpl: fn,
      now: NOW,
    });
    expect(tokens.accessToken).toBe("ms-access");
    expect(tokens.refreshToken).toBe("ms-refresh");
    expect(tokens.expiresAt).toBe(
      new Date(NOW.getTime() + 1800 * 1000).toISOString(),
    );
    expect(calls[0].url).toBe(MICROSOFT_TOKEN_URL);
    const body = new URLSearchParams(String(calls[0].init.body));
    expect(body.get("scope")).toBe(
      "offline_access Calendars.ReadWrite User.Read",
    );
  });

  it("sanitizes token exchange failures and never includes response secrets", async () => {
    const { fn } = mockFetch(() =>
      jsonResponse(
        {
          error: "invalid_grant",
          error_description: "bad code",
          access_token: "leaky-token-value",
        },
        400,
      ),
    );
    await expect(
      exchangeCalendarOAuthCode("google", {
        code: "auth-code",
        redirectUri: "https://contestradar.test/cb",
        env: ENV,
        fetchImpl: fn,
        now: NOW,
      }),
    ).rejects.toThrow(/authorization failed \(status 400\)/);
    try {
      await exchangeCalendarOAuthCode("google", {
        code: "auth-code",
        redirectUri: "https://contestradar.test/cb",
        env: ENV,
        fetchImpl: fn,
        now: NOW,
      });
    } catch (error) {
      const message = sanitizeCalendarError(error);
      expect(message).not.toContain("leaky-token-value");
      expect(message).not.toContain("google-client-secret");
    }
  });

  it("rejects a token response without an access token", async () => {
    const { fn } = mockFetch(() => jsonResponse({ token_type: "Bearer" }));
    await expect(
      exchangeCalendarOAuthCode("google", {
        code: "auth-code",
        redirectUri: "https://contestradar.test/cb",
        env: ENV,
        fetchImpl: fn,
        now: NOW,
      }),
    ).rejects.toThrow(/did not return an access token/);
  });

  it("refreshes a Google token and preserves the refresh token when omitted", async () => {
    const { fn, calls } = mockFetch(() =>
      jsonResponse({ access_token: "new-google-access", expires_in: 3600 }),
    );
    const tokens = await refreshCalendarOAuthToken("google", {
      refreshToken: "existing-refresh",
      env: ENV,
      fetchImpl: fn,
      now: NOW,
    });
    expect(tokens.accessToken).toBe("new-google-access");
    expect(tokens.refreshToken).toBe("existing-refresh");
    expect(tokens.expiresAt).toBe(
      new Date(NOW.getTime() + 3600 * 1000).toISOString(),
    );
    const body = new URLSearchParams(String(calls[0].init.body));
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("existing-refresh");
    expect(calls[0].url).toBe(GOOGLE_TOKEN_URL);
  });

  it("rotates a Microsoft refresh token and rejects missing refresh tokens", async () => {
    const { fn, calls } = mockFetch(() =>
      jsonResponse({
        access_token: "new-ms-access",
        refresh_token: "rotated-refresh",
        expires_in: 3600,
      }),
    );
    const tokens = await refreshCalendarOAuthToken("microsoft", {
      refreshToken: "old-refresh",
      env: ENV,
      fetchImpl: fn,
      now: NOW,
    });
    expect(tokens.refreshToken).toBe("rotated-refresh");
    const body = new URLSearchParams(String(calls[0].init.body));
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("old-refresh");
    expect(calls[0].url).toBe(MICROSOFT_TOKEN_URL);

    await expect(
      refreshCalendarOAuthToken("google", {
        env: ENV,
        fetchImpl: fn,
        now: NOW,
      }),
    ).rejects.toThrow(/No refresh token/);
  });

  it("throws sanitized errors on refresh failure", async () => {
    const { fn } = mockFetch(() =>
      jsonResponse({ error: "invalid_grant" }, 400),
    );
    await expect(
      refreshCalendarOAuthToken("microsoft", {
        refreshToken: "bad-refresh",
        env: ENV,
        fetchImpl: fn,
        now: NOW,
      }),
    ).rejects.toThrow(/token refresh failed \(status 400\)/);
  });

  it("sanitizes secrets in error text and truncates long messages", () => {
    const message = sanitizeCalendarError(
      new Error(
        'Bearer abc.def password=hunter2 {"refresh_token":"r123"} ?access_token=tokvalue&state=st client_secret=sec https://user:pass@example.com x',
      ),
      120,
    );
    expect(message).not.toContain("abc.def");
    expect(message).not.toContain("hunter2");
    expect(message).not.toContain("r123");
    expect(message).not.toContain("tokvalue");
    expect(message).not.toContain("client_secret=sec");
    expect(message).not.toContain("user:pass");
    expect(message.length).toBeLessThanOrEqual(120);
    expect(sanitizeCalendarError(null)).toBe("Calendar sync failed");
  });

  it("detects expired access tokens with a refresh skew", () => {
    expect(isAccessTokenExpired({}, NOW)).toBe(false);
    expect(
      isAccessTokenExpired(
        { expiresAt: new Date(NOW.getTime() + 30_000).toISOString() },
        NOW,
      ),
    ).toBe(true);
    expect(
      isAccessTokenExpired(
        { expiresAt: new Date(NOW.getTime() + 120_000).toISOString() },
        NOW,
      ),
    ).toBe(false);
    expect(
      isAccessTokenExpired({ expiresAt: "not-a-date" }, NOW),
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Event builders and formatting
// ---------------------------------------------------------------------------

describe("desired calendar events", () => {
  it("normalizes contests within the rolling window and all platforms", () => {
    const contests = [
      makeContest("soon", "codeforces", 2 * HOUR, 4 * HOUR),
      makeContest("live", "leetcode", -HOUR, HOUR),
      makeContest("far", "atcoder", 40 * DAY, 40 * DAY + 2 * HOUR),
      makeContest("ended", "codechef", -3 * DAY, -2 * DAY),
    ];
    const events = buildDesiredCalendarEvents(contests, {
      syncPlatforms: [],
      syncDays: 30,
      now: NOW,
    });
    expect(events.map((event) => event.contestKey)).toEqual([
      "leetcode:live",
      "codeforces:soon",
    ]);
    const first = events[1];
    expect(first.title).toBe("Codeforces soon (Codeforces)");
    expect(first.description).toContain("Codeforces · Contest");
    expect(first.description).toContain("Duration: 120 minutes");
    expect(first.location).toBe("https://contests.example/soon");
    expect(first.url).toBe("https://contests.example/soon");
    expect(first.startIso).toBe(contests[0].startTime);
    expect(first.endIso).toBe(contests[0].endTime);
    expect(first.fingerprint).toHaveLength(64);
  });

  it("filters by sync_platforms and ignores unknown platform keys", () => {
    const contests = [
      makeContest("a", "codeforces", 2 * HOUR),
      makeContest("b", "leetcode", 3 * HOUR),
      makeContest("c", "atcoder", 4 * HOUR),
    ];
    expect(
      buildDesiredCalendarEvents(contests, {
        syncPlatforms: ["leetcode", "atcoder"],
        now: NOW,
      }).map((event) => event.contestKey),
    ).toEqual(["leetcode:b", "atcoder:c"]);

    expect(
      buildDesiredCalendarEvents(contests, {
        syncPlatforms: ["bogus"],
        now: NOW,
      }),
    ).toEqual([]);
  });

  it("applies sync_days relative to now and keeps live contests", () => {
    const contests = [
      makeContest("day5", "codeforces", 5 * DAY, 5 * DAY + HOUR),
      makeContest("day20", "codeforces", 20 * DAY, 20 * DAY + HOUR),
      makeContest("boundary", "codeforces", 7 * DAY, 7 * DAY + HOUR),
      makeContest("live", "codeforces", -HOUR, 0),
    ];
    expect(
      buildDesiredCalendarEvents(contests, {
        syncDays: 7,
        now: NOW,
      }).map((event) => event.contestKey),
    ).toEqual(["codeforces:live", "codeforces:day5", "codeforces:boundary"]);
    expect(
      buildDesiredCalendarEvents(contests, {
        syncDays: 30,
        now: NOW,
      }).map((event) => event.contestKey),
    ).toEqual([
      "codeforces:live",
      "codeforces:day5",
      "codeforces:boundary",
      "codeforces:day20",
    ]);
  });

  it("normalizes offset timestamps to UTC ISO strings", () => {
    const contest = makeContest("offset", "codeforces", 0, HOUR, {
      startTime: "2026-03-02T12:30:00+05:30",
      endTime: "2026-03-02T14:30:00+05:30",
    });
    const [event] = buildDesiredCalendarEvents([contest], { now: NOW });
    expect(event.startIso).toBe("2026-03-02T07:00:00.000Z");
    expect(event.endIso).toBe("2026-03-02T09:00:00.000Z");
  });

  it("produces stable fingerprints that change with event content", () => {
    const base = {
      contestKey: "codeforces:c1",
      title: "Title",
      description: "Desc",
      location: "https://example.com",
      startIso: "2026-03-02T00:00:00.000Z",
      endIso: "2026-03-02T02:00:00.000Z",
      url: "https://example.com",
    };
    const first = computeSyncEventFingerprint(base);
    expect(computeSyncEventFingerprint({ ...base })).toBe(first);
    expect(
      computeSyncEventFingerprint({ ...base, title: "Other" }),
    ).not.toBe(first);
    expect(
      computeSyncEventFingerprint({
        ...base,
        startIso: "2026-03-02T01:00:00.000Z",
      }),
    ).not.toBe(first);
    expect(
      computeSyncEventFingerprint({ ...base, location: undefined }),
    ).not.toBe(first);
  });

  it("clamps sync day values for internal calculations", () => {
    expect(clampCalendarSyncDays(undefined)).toBe(30);
    expect(clampCalendarSyncDays(0)).toBe(1);
    expect(clampCalendarSyncDays(999)).toBe(90);
    expect(clampCalendarSyncDays("15")).toBe(15);
  });
});

describe("provider payload and ICS builders", () => {
  it("builds the Google Calendar event payload with UTC times", () => {
    const event = makeEvent("codeforces:c1", {
      startIso: "2026-03-02T07:00:00.000Z",
      endIso: "2026-03-02T09:00:00.000Z",
    });
    expect(buildGoogleEventPayload(event)).toEqual({
      summary: event.title,
      description: event.description,
      location: event.location,
      start: { dateTime: "2026-03-02T07:00:00.000Z", timeZone: "UTC" },
      end: { dateTime: "2026-03-02T09:00:00.000Z", timeZone: "UTC" },
    });
    const withoutLocation = buildGoogleEventPayload({
      ...event,
      location: undefined,
    });
    expect(withoutLocation).not.toHaveProperty("location");
  });

  it("builds the Microsoft Graph event payload with UTC times", () => {
    const event = makeEvent("codeforces:c1", {
      startIso: "2026-03-02T07:00:00.123Z",
      endIso: "2026-03-02T09:00:00.000Z",
    });
    expect(buildMicrosoftEventPayload(event)).toEqual({
      subject: event.title,
      body: { contentType: "text", content: event.description },
      start: { dateTime: "2026-03-02T07:00:00.1230000", timeZone: "UTC" },
      end: { dateTime: "2026-03-02T09:00:00.0000000", timeZone: "UTC" },
      location: { displayName: event.location },
    });
    expect(
      buildMicrosoftEventPayload({ ...event, location: undefined }),
    ).not.toHaveProperty("location");
  });

  it("formats UTC ICS and Graph date strings", () => {
    expect(formatUtcIcsDate("2026-03-05T07:08:09.123Z")).toBe(
      "20260305T070809Z",
    );
    expect(formatUtcIcsDate("2026-03-05T12:34:56+05:30")).toBe(
      "20260305T070456Z",
    );
    expect(formatMicrosoftGraphDateTime("2026-03-05T12:34:56+05:30")).toBe(
      "2026-03-05T07:04:56.0000000",
    );
    expect(() => formatUtcIcsDate("nope")).toThrow();
  });

  it("builds a single-event CalDAV VCALENDAR with stable UID and escaped fields", () => {
    const event = makeEvent("codeforces:c1", {
      title: "Round, One; Special\nEdition",
      description: "Line one\nLine two; with, commas \\ slash",
      location: "https://contests.example/a,b;c",
      startIso: "2026-03-02T07:00:00.000Z",
      endIso: "2026-03-02T09:30:00.000Z",
    });
    const expectedUid = buildCalDavEventUid("codeforces:c1");
    expect(expectedUid).toMatch(/^contestradar-[0-9a-f]{32}@contestradar$/);
    expect(buildCalDavEventUid("codeforces:c2")).not.toBe(expectedUid);

    const ics = buildCalendarEventIcs(
      { ...event, endIso: "2026-03-02T09:30:00.000Z" },
      { stamp: "2026-03-01T00:00:00.000Z" },
    );
    expect(ics).toContain("\r\n");
    expect(ics.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("END:VCALENDAR");
    expect(ics).toContain(`UID:${expectedUid}`);
    expect(ics).toContain("DTSTAMP:20260301T000000Z");
    expect(ics).toContain("DTSTART:20260302T070000Z");
    expect(ics).toContain("DTEND:20260302T093000Z");
    expect(ics).toContain(
      "SUMMARY:Round\\, One\\; Special\\nEdition",
    );
    expect(ics).toContain("Line one\\nLine two\\; with\\, commas \\\\ slash");
    expect(ics).toContain("LOCATION:https://contests.example/a\\,b\\;c");
    expect(ics).toContain("URL:https://contests.example/c1");
  });
});

// ---------------------------------------------------------------------------
// Diff planner
// ---------------------------------------------------------------------------

describe("planCalendarSync", () => {
  it("creates every desired event when nothing is tracked yet", () => {
    const events = [makeEvent("codeforces:a"), makeEvent("leetcode:b")];
    const plan = planCalendarSync(events, []);
    expect(plan.creates).toHaveLength(2);
    expect(plan.updates).toEqual([]);
    expect(plan.deletes).toEqual([]);
    expect(plan.unchanged).toBe(0);
  });

  it("produces no operations when fingerprints match", () => {
    const events = [makeEvent("codeforces:a")];
    const plan = planCalendarSync(events, [
      {
        contest_key: "codeforces:a",
        provider_event_id: "remote-1",
        fingerprint: events[0].fingerprint,
      },
    ]);
    expect(plan).toEqual({ creates: [], updates: [], deletes: [], unchanged: 1 });
  });

  it("updates events whose fingerprint changed", () => {
    const event = makeEvent("codeforces:a", { title: "New title" });
    const plan = planCalendarSync([event], [
      {
        contest_key: "codeforces:a",
        provider_event_id: "remote-1",
        fingerprint: "old-fingerprint",
      },
    ]);
    expect(plan.updates).toHaveLength(1);
    expect(plan.updates[0]).toMatchObject({
      event,
      providerEventId: "remote-1",
      previousFingerprint: "old-fingerprint",
    });
    expect(plan.creates).toEqual([]);
    expect(plan.deletes).toEqual([]);
  });

  it("deletes tracked rows that are no longer desired", () => {
    const plan = planCalendarSync([makeEvent("codeforces:keep")], [
      {
        contest_key: "codeforces:keep",
        provider_event_id: "r-keep",
        fingerprint: makeEvent("codeforces:keep").fingerprint,
      },
      {
        contest_key: "codeforces:moved-out",
        provider_event_id: "r-old",
        fingerprint: "fp-old",
      },
      {
        contest_key: "leetcode:canceled",
        provider_event_id: "r-cancel",
        fingerprint: "fp-cancel",
      },
    ]);
    expect(plan.deletes.map((item) => item.contestKey)).toEqual([
      "codeforces:moved-out",
      "leetcode:canceled",
    ]);
    expect(plan.deletes[0].providerEventId).toBe("r-old");
    expect(plan.unchanged).toBe(1);
  });

  it("handles mixed creates, updates, deletes and unchanged rows", () => {
    const keep = makeEvent("codeforces:keep");
    const changed = makeEvent("codeforces:changed", { title: "Changed" });
    const created = makeEvent("codeforces:new");
    const plan = planCalendarSync([keep, changed, created], [
      {
        contest_key: "codeforces:keep",
        provider_event_id: "r-keep",
        fingerprint: keep.fingerprint,
      },
      {
        contest_key: "codeforces:changed",
        provider_event_id: "r-changed",
        fingerprint: "fp-old",
      },
      {
        contest_key: "codeforces:gone",
        provider_event_id: "r-gone",
        fingerprint: "fp-gone",
      },
    ]);
    expect(plan.creates.map((event) => event.contestKey)).toEqual([
      "codeforces:new",
    ]);
    expect(plan.updates.map((item) => item.providerEventId)).toEqual([
      "r-changed",
    ]);
    expect(plan.deletes.map((item) => item.contestKey)).toEqual([
      "codeforces:gone",
    ]);
    expect(plan.unchanged).toBe(1);
  });

  it("treats tracked rows without a provider event id as creates", () => {
    const event = makeEvent("codeforces:a");
    const plan = planCalendarSync([event], [
      {
        contest_key: "codeforces:a",
        provider_event_id: "",
        fingerprint: event.fingerprint,
      },
    ]);
    expect(plan.creates).toHaveLength(1);
    expect(plan.updates).toEqual([]);
    expect(plan.deletes).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// CalDAV validation and connectivity
// ---------------------------------------------------------------------------

describe("CalDAV URL validation and connectivity", () => {
  it("accepts HTTPS public CalDAV URLs and rejects unsafe forms", () => {
    expect(validateCalDavUrl("https://caldav.fastmail.com/dav/")).toEqual({
      ok: true,
      value: "https://caldav.fastmail.com/dav/",
    });
    expect(validateCalDavUrl("http://caldav.fastmail.com/dav/")).toEqual({
      ok: false,
      error: "Calendar URL must use HTTPS.",
    });
    expect(
      validateCalDavUrl("https://alice:secret@caldav.fastmail.com/dav/"),
    ).toEqual({
      ok: false,
      error: "Calendar URL cannot include credentials.",
    });
    expect(validateCalDavUrl("not a url").ok).toBe(false);
    expect(validateCalDavUrl("").ok).toBe(false);
    expect(
      validateCalDavUrl(`https://caldav.fastmail.com/${"a".repeat(2100)}`).ok,
    ).toBe(false);
  });

  it("rejects localhost, private IPs, reserved hosts and single-label names", () => {
    for (const url of [
      "https://localhost/dav/",
      "https://app.localhost/dav/",
      "https://127.0.0.1/dav/",
      "https://10.0.0.5/dav/",
      "https://172.16.1.5/dav/",
      "https://192.168.1.20/dav/",
      "https://169.254.169.254/latest/",
      "https://[::1]/dav/",
      "https://[fd00::1]/dav/",
      "https://nas.local/dav/",
      "https://calendar.internal/dav/",
      "https://intranet/dav/",
    ]) {
      expect(validateCalDavUrl(url).ok, url).toBe(false);
    }
    expect(validateCalDavUrl("https://93.184.216.34/dav/").ok).toBe(true);
  });

  it("resolves DNS and accepts hosts whose every address is public", async () => {
    const result = await validateCalDavUrlAsync(
      "https://caldav.fastmail.com/dav/",
      async () => [
        { address: "93.184.216.34", family: 4 },
        { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 },
      ],
    );
    expect(result).toEqual({
      ok: true,
      value: "https://caldav.fastmail.com/dav/",
    });
  });

  it("rejects DNS answers pointing at private or reserved addresses", async () => {
    const result = await validateCalDavUrlAsync(
      "https://caldav.fastmail.com/dav/",
      async () => [
        { address: "93.184.216.34", family: 4 },
        { address: "10.0.0.4", family: 4 },
      ],
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/could not be resolved to a public address/);
    }
  });

  it("rejects DNS failures and empty answers without throwing", async () => {
    const failing = await validateCalDavUrlAsync(
      "https://caldav.fastmail.com/dav/",
      async () => {
        throw new Error("ENOTFOUND");
      },
    );
    expect(failing.ok).toBe(false);

    const empty = await validateCalDavUrlAsync(
      "https://caldav.fastmail.com/dav/",
      async () => [],
    );
    expect(empty.ok).toBe(false);
  });

  it("tests CalDAV connectivity with PROPFIND, Depth 0 and Basic auth", async () => {
    const { fn, calls } = mockFetch(
      () => new Response(null, { status: 207 }),
    );
    const result = await testCalDavConnection({
      calendarUrl: "https://caldav.fastmail.com/dav/calendars/alice/",
      username: "alice@example.com",
      password: "app-password",
      fetchImpl: fn,
    });
    expect(result).toEqual({ ok: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      "https://caldav.fastmail.com/dav/calendars/alice/",
    );
    expect(calls[0].init.method).toBe("PROPFIND");
    expect(calls[0].init.redirect).toBe("error");
    const headers = new Headers(calls[0].init.headers);
    expect(headers.get("Depth")).toBe("0");
    expect(headers.get("Authorization")).toBe(
      `Basic ${Buffer.from("alice@example.com:app-password").toString("base64")}`,
    );
  });

  it("returns friendly 401 and status errors without leaking credentials", async () => {
    const unauthorized = mockFetch(
      () => new Response(null, { status: 401 }),
    );
    const result = await testCalDavConnection({
      calendarUrl: "https://caldav.fastmail.com/dav/",
      username: "alice",
      password: "super-secret-password",
      fetchImpl: unauthorized.fn,
    });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/rejected those credentials/);
    expect(result.error).not.toContain("super-secret-password");

    const notFound = mockFetch(() => new Response(null, { status: 404 }));
    const missing = await testCalDavConnection({
      calendarUrl: "https://caldav.fastmail.com/dav/",
      username: "alice",
      password: "pw",
      fetchImpl: notFound.fn,
    });
    expect(missing.error).toMatch(/No CalDAV calendar/);

    const other = mockFetch(() => new Response(null, { status: 500 }));
    const failed = await testCalDavConnection({
      calendarUrl: "https://caldav.fastmail.com/dav/",
      username: "alice",
      password: "pw",
      fetchImpl: other.fn,
    });
    expect(failed.error).toMatch(/status 500/);
  });

  it("handles CalDAV connection network failures and timeouts", async () => {
    const network = mockFetch(() => {
      throw new Error("ECONNREFUSED");
    });
    const offline = await testCalDavConnection({
      calendarUrl: "https://caldav.fastmail.com/dav/",
      username: "alice",
      password: "pw",
      fetchImpl: network.fn,
    });
    expect(offline.error).toMatch(/Could not reach the CalDAV server/);

    const slow: FetchLike = (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      });
    const timedOut = await testCalDavConnection({
      calendarUrl: "https://caldav.fastmail.com/dav/",
      username: "alice",
      password: "pw",
      fetchImpl: slow,
      timeoutMs: 10,
    });
    expect(timedOut.error).toMatch(/took too long/);
  });

  it("derives stable same-calendar event URLs and rejects cross-origin URLs", () => {
    const calendarUrl = "https://caldav.fastmail.com/dav/calendars/alice/";
    const eventUrl = resolveCalDavEventUrl(calendarUrl, "codeforces:c1");
    expect(eventUrl).toMatch(
      /^https:\/\/caldav\.fastmail\.com\/dav\/calendars\/alice\/contestradar-[0-9a-f]{32}\.ics$/,
    );
    expect(resolveCalDavEventUrl(calendarUrl, "codeforces:c1")).toBe(eventUrl);
    expect(isCalDavEventUrlForCalendar(eventUrl, calendarUrl)).toBe(true);
    expect(
      isCalDavEventUrlForCalendar(
        "https://evil.example/contestradar-x.ics",
        calendarUrl,
      ),
    ).toBe(false);
    expect(
      isCalDavEventUrlForCalendar(
        "http://caldav.fastmail.com/dav/calendars/alice/x.ics",
        calendarUrl,
      ),
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Sync executor
// ---------------------------------------------------------------------------

describe("syncConnection with Google Calendar", () => {
  it("creates events, stores tracking rows and updates connection state", async () => {
    const store = createTestStore();
    const contest = makeContest("round1", "codeforces", 2 * HOUR);
    const { fn, calls } = mockFetch((_url, init) => {
      expect(init.method).toBe("POST");
      return jsonResponse({ id: "google-event-1" });
    });
    const connection = makeConnection();
    const result = await syncConnection(connection, {
      fetch: fn,
      store: store.store,
      now: NOW,
      getContests: async () => [contest],
      env: ENV,
    });
    expect(result).toEqual({ created: 1, updated: 0, deleted: 0, failed: 0 });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    );
    expect(calls[0].init.redirect).toBe("error");
    expect(new Headers(calls[0].init.headers).get("Authorization")).toBe(
      "Bearer google-access-token",
    );
    const body = JSON.parse(String(calls[0].init.body)) as Record<
      string,
      unknown
    >;
    expect(body.summary).toBe("Codeforces round1 (Codeforces)");
    expect(body.start).toEqual({
      dateTime: contest.startTime,
      timeZone: "UTC",
    });
    const rows = store.rows(connection.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      contest_key: "codeforces:round1",
      provider_event_id: "google-event-1",
      fingerprint: buildDesiredCalendarEvents([contest], { now: NOW })[0]
        .fingerprint,
    });
    expect(store.synced.get(connection.id)).toEqual({
      at: NOW,
      error: null,
    });
  });

  it("encodes custom Google calendar ids in event URLs", async () => {
    const store = createTestStore();
    const contest = makeContest("round2", "codeforces", 2 * HOUR);
    const { fn, calls } = mockFetch(() => jsonResponse({ id: "g-2" }));
    const connection = makeConnection({ calendar_id: "team/cal" });
    const result = await syncConnection(connection, {
      fetch: fn,
      store: store.store,
      now: NOW,
      getContests: async () => [contest],
      env: ENV,
    });
    expect(result.created).toBe(1);
    expect(calls[0].url).toBe(
      "https://www.googleapis.com/calendar/v3/calendars/team%2Fcal/events",
    );
  });

  it("runs update and delete operations for changed and removed events", async () => {
    const current = makeEvent("codeforces:current", { title: "Updated" });
    const oldSameKey = makeEvent("codeforces:current", {
      title: "Old title",
      fingerprint: "old-fp",
    });
    const stale = makeEvent("codeforces:stale");
    const store = createTestStore({
      [CONNECTION_ID]: [
        {
          contest_key: current.contestKey,
          provider_event_id: "g-current",
          fingerprint: oldSameKey.fingerprint,
        },
        {
          contest_key: stale.contestKey,
          provider_event_id: "g-stale",
          fingerprint: stale.fingerprint,
        },
      ],
    });
    const contest = makeContest("current", "codeforces", DAY, DAY + 2 * HOUR, {
      name: "Codeforces current",
    });
    const { fn, calls } = mockFetch((_url, init) => {
      if (init.method === "PATCH") {
        return jsonResponse({ id: "g-current" });
      }
      if (init.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return jsonResponse({ id: "unexpected" });
    });
    const result = await syncConnection(makeConnection(), {
      fetch: fn,
      store: store.store,
      now: NOW,
      getContests: async () => [contest],
      env: ENV,
    });
    expect(result.created).toBe(0);
    expect(result.updated).toBe(1);
    expect(result.deleted).toBe(1);
    expect(result.failed).toBe(0);
    const patch = calls.find((call) => call.init.method === "PATCH");
    const del = calls.find((call) => call.init.method === "DELETE");
    expect(patch?.url).toBe(
      "https://www.googleapis.com/calendar/v3/calendars/primary/events/g-current",
    );
    expect(del?.url).toBe(
      "https://www.googleapis.com/calendar/v3/calendars/primary/events/g-stale",
    );
    expect(store.rows(CONNECTION_ID)).toHaveLength(1);
    const desired = buildDesiredCalendarEvents([contest], { now: NOW })[0];
    expect(store.rows(CONNECTION_ID)[0].fingerprint).toBe(
      desired.fingerprint,
    );
  });

  it("refreshes expired Google tokens and persists encrypted credentials", async () => {
    const store = createTestStore();
    const contest = makeContest("round3", "codeforces", 2 * HOUR);
    const connection = makeConnection({
      encrypted_credentials: encryptCalendarCredentials(
        {
          accessToken: "old-access",
          refreshToken: "refresh-1",
          expiresAt: new Date(NOW.getTime() - HOUR).toISOString(),
        },
        { secret: SECRET },
      ),
    });
    const { fn, calls } = mockFetch((url) => {
      if (url === GOOGLE_TOKEN_URL) {
        return jsonResponse({
          access_token: "fresh-access",
          expires_in: 3600,
          token_type: "Bearer",
        });
      }
      return jsonResponse({ id: "google-fresh" });
    });
    const result = await syncConnection(connection, {
      fetch: fn,
      store: store.store,
      now: NOW,
      getContests: async () => [contest],
      env: ENV,
    });
    expect(result).toEqual({ created: 1, updated: 0, deleted: 0, failed: 0 });
    expect(calls[0].url).toBe(GOOGLE_TOKEN_URL);
    expect(calls[1].url).toContain("/calendar/v3/calendars/primary/events");
    expect(new Headers(calls[1].init.headers).get("Authorization")).toBe(
      "Bearer fresh-access",
    );
    const savedEncrypted = store.encrypted.get(connection.id);
    expect(savedEncrypted).toBeTruthy();
    const saved = decryptCalendarCredentials(savedEncrypted ?? "", {
      secret: SECRET,
    });
    expect(saved.accessToken).toBe("fresh-access");
    expect(saved.refreshToken).toBe("refresh-1");
    expect(saved.expiresAt).toBe(
      new Date(NOW.getTime() + 3600 * 1000).toISOString(),
    );
    expect(store.ops.indexOf(`creds:${connection.id}`)).toBeLessThan(
      store.ops.indexOf("upsert:codeforces:round3"),
    );
    expect(JSON.stringify(result)).not.toContain("fresh-access");
  });

  it("marks failures, continues other creates and sanitizes errors", async () => {
    const store = createTestStore();
    const contests = [
      makeContest("good", "codeforces", 2 * HOUR),
      makeContest("bad", "codeforces", 3 * HOUR),
    ];
    const { fn } = mockFetch((_url, init) => {
      const body = JSON.parse(String(init.body)) as { summary?: string };
      if (body.summary?.includes("bad")) {
        return jsonResponse({ error: "boom", access_token: "leak" }, 500);
      }
      return jsonResponse({ id: "event-good" });
    });
    const result = await syncConnection(makeConnection(), {
      fetch: fn,
      store: store.store,
      now: NOW,
      getContests: async () => contests,
      env: ENV,
    });
    expect(result.created).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors?.[0]).toContain("status 500");
    expect(result.errors?.[0]).not.toContain("leak");
    expect(store.rows(CONNECTION_ID).map((row) => row.contest_key)).toEqual([
      "codeforces:good",
    ]);
    expect(store.synced.get(CONNECTION_ID)?.error).toContain("status 500");
  });

  it("does not throw on missing decryption config or missing refresh tokens", async () => {
    const store = createTestStore();
    const missingSecret = await syncConnection(makeConnection(), {
      fetch: mockFetch(() => jsonResponse({})).fn,
      store: store.store,
      now: NOW,
      getContests: async () => [],
      env: {},
    });
    expect(missingSecret).toMatchObject({ created: 0, failed: 1 });
    expect(missingSecret.errors?.[0]).toMatch(/CALENDAR_TOKEN_SECRET/);
    expect(store.errors.get(CONNECTION_ID)).toMatch(/CALENDAR_TOKEN_SECRET/);

    const expiredConnection = makeConnection({
      encrypted_credentials: encryptCalendarCredentials(
        {
          accessToken: "expired",
          expiresAt: new Date(NOW.getTime() - HOUR).toISOString(),
        },
        { secret: SECRET },
      ),
    });
    const fetchMock = mockFetch(() => jsonResponse({}));
    const expired = await syncConnection(expiredConnection, {
      fetch: fetchMock.fn,
      store: createTestStore().store,
      now: NOW,
      getContests: async () => [],
      env: ENV,
    });
    expect(expired.failed).toBe(1);
    expect(expired.errors?.[0]).toMatch(/no refresh token/i);
    expect(fetchMock.calls).toHaveLength(0);
  });

  it("caps creates and deletes per run and bounds concurrency", async () => {
    const contestList = Array.from({ length: 130 }, (_, index) =>
      makeContest(`cap${index}`, "codeforces", HOUR + index * 60_000),
    );
    let inFlight = 0;
    let maxInFlight = 0;
    const createFetch = mockFetch(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 2));
      inFlight -= 1;
      return jsonResponse({ id: "event-id" });
    });
    const createStore = createTestStore();
    const createResult = await syncConnection(makeConnection(), {
      fetch: createFetch.fn,
      store: createStore.store,
      now: NOW,
      getContests: async () => contestList,
      env: ENV,
    });
    expect(createResult.created).toBe(100);
    expect(createResult.failed).toBe(0);
    expect(createFetch.calls).toHaveLength(100);
    expect(maxInFlight).toBeLessThanOrEqual(4);
    expect(maxInFlight).toBeGreaterThan(1);

    const deleteRows: SyncedEventRow[] = Array.from(
      { length: 130 },
      (_, index) => ({
        contest_key: `old:${index}`,
        provider_event_id: `old-event-${index}`,
        fingerprint: "fp",
      }),
    );
    const deleteFetch = mockFetch(
      () => new Response(null, { status: 204 }),
    );
    const deleteStore = createTestStore({ [CONNECTION_ID]: deleteRows });
    const deleteResult = await syncConnection(makeConnection(), {
      fetch: deleteFetch.fn,
      store: deleteStore.store,
      now: NOW,
      getContests: async () => [],
      env: ENV,
    });
    expect(deleteResult.deleted).toBe(100);
    expect(deleteFetch.calls).toHaveLength(100);
  });

  it("times out slow provider requests with a friendly failure", async () => {
    const slow: FetchLike = (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      });
    const store = createTestStore();
    const result = await syncConnection(makeConnection(), {
      fetch: slow,
      store: store.store,
      now: NOW,
      getContests: async () => [
        makeContest("slow", "codeforces", 2 * HOUR),
      ],
      env: ENV,
      timeoutMs: 10,
    });
    expect(result.failed).toBe(1);
    expect(result.errors?.[0]).toMatch(/timed out/);
  });
});

describe("syncConnection with Microsoft Outlook", () => {
  it("creates primary-calendar events through /me/events", async () => {
    const store = createTestStore();
    const contest = makeContest("ms1", "leetcode", 2 * HOUR);
    const { fn, calls } = mockFetch(() =>
      jsonResponse({ id: "ms-event-1" }),
    );
    const connection = makeConnection({
      provider: "microsoft",
      label: "Microsoft Outlook",
      encrypted_credentials: encryptCalendarCredentials(
        {
          accessToken: "ms-access-token",
          refreshToken: "ms-refresh-token",
          expiresAt: new Date(NOW.getTime() + HOUR).toISOString(),
        },
        { secret: SECRET },
      ),
    });
    const result = await syncConnection(connection, {
      fetch: fn,
      store: store.store,
      now: NOW,
      getContests: async () => [contest],
      env: ENV,
    });
    expect(result).toEqual({ created: 1, updated: 0, deleted: 0, failed: 0 });
    expect(calls[0].url).toBe("https://graph.microsoft.com/v1.0/me/events");
    expect(calls[0].init.method).toBe("POST");
    expect(new Headers(calls[0].init.headers).get("Authorization")).toBe(
      "Bearer ms-access-token",
    );
    const body = JSON.parse(String(calls[0].init.body)) as Record<
      string,
      unknown
    >;
    expect(body.subject).toBe("LeetCode ms1 (LeetCode)");
    expect(body.start).toEqual({
      dateTime: formatMicrosoftGraphDateTime(contest.startTime),
      timeZone: "UTC",
    });
    expect(store.rows(connection.id)[0].provider_event_id).toBe("ms-event-1");
  });

  it("uses /me/calendars/{id}/events for non-primary calendars and refreshes tokens", async () => {
    const store = createTestStore();
    const contest = makeContest("ms2", "atcoder", 2 * HOUR);
    const connection = makeConnection({
      provider: "microsoft",
      calendar_id: "team calendar",
      encrypted_credentials: encryptCalendarCredentials(
        {
          accessToken: "old-ms",
          refreshToken: "ms-refresh-old",
          expiresAt: new Date(NOW.getTime() - HOUR).toISOString(),
        },
        { secret: SECRET },
      ),
    });
    const { fn, calls } = mockFetch((url) => {
      if (url === MICROSOFT_TOKEN_URL) {
        return jsonResponse({
          access_token: "new-ms",
          refresh_token: "ms-refresh-new",
          expires_in: 3600,
        });
      }
      return jsonResponse({ id: "ms-event-2" });
    });
    const result = await syncConnection(connection, {
      fetch: fn,
      store: store.store,
      now: NOW,
      getContests: async () => [contest],
      env: ENV,
    });
    expect(result.created).toBe(1);
    expect(calls[0].url).toBe(MICROSOFT_TOKEN_URL);
    expect(calls[1].url).toBe(
      "https://graph.microsoft.com/v1.0/me/calendars/team%20calendar/events",
    );
    expect(new Headers(calls[1].init.headers).get("Authorization")).toBe(
      "Bearer new-ms",
    );
    const saved = decryptCalendarCredentials(
      store.encrypted.get(connection.id) ?? "",
      { secret: SECRET },
    );
    expect(saved.refreshToken).toBe("ms-refresh-new");
    expect(saved.accessToken).toBe("new-ms");
  });

  it("updates and deletes Microsoft events, treating 404 deletes as success", async () => {
    const current = makeEvent("codeforces:ms-current", { title: "Updated MS" });
    const stale = makeEvent("codeforces:ms-stale");
    const store = createTestStore({
      [CONNECTION_ID]: [
        {
          contest_key: current.contestKey,
          provider_event_id: "ms-current-id",
          fingerprint: "old-fp",
        },
        {
          contest_key: stale.contestKey,
          provider_event_id: "ms-stale/id",
          fingerprint: stale.fingerprint,
        },
      ],
    });
    const contest = makeContest(
      "ms-current",
      "codeforces",
      DAY,
      DAY + 2 * HOUR,
      { name: "Codeforces ms-current" },
    );
    const { fn, calls } = mockFetch((_url, init) => {
      if (init.method === "PATCH") return new Response(null, { status: 200 });
      if (init.method === "DELETE") return new Response(null, { status: 404 });
      return jsonResponse({ id: "unexpected" });
    });
    const connection = makeConnection({
      provider: "microsoft",
      encrypted_credentials: encryptCalendarCredentials(
        {
          accessToken: "ms-token",
          expiresAt: new Date(NOW.getTime() + HOUR).toISOString(),
        },
        { secret: SECRET },
      ),
    });
    const result = await syncConnection(connection, {
      fetch: fn,
      store: store.store,
      now: NOW,
      getContests: async () => [contest],
      env: ENV,
    });
    expect(result).toMatchObject({
      created: 0,
      updated: 1,
      deleted: 1,
      failed: 0,
    });
    expect(
      calls.find((call) => call.init.method === "PATCH")?.url,
    ).toBe("https://graph.microsoft.com/v1.0/me/events/ms-current-id");
    expect(
      calls.find((call) => call.init.method === "DELETE")?.url,
    ).toBe("https://graph.microsoft.com/v1.0/me/events/ms-stale%2Fid");
  });

  it("returns a sanitized failure when Microsoft Graph errors", async () => {
    const store = createTestStore();
    const { fn } = mockFetch(() =>
      jsonResponse({ error: { message: "Bearer leaked" } }, 503),
    );
    const connection = makeConnection({
      provider: "microsoft",
      encrypted_credentials: encryptCalendarCredentials(
        {
          accessToken: "ms-token",
          expiresAt: new Date(NOW.getTime() + HOUR).toISOString(),
        },
        { secret: SECRET },
      ),
    });
    const result = await syncConnection(connection, {
      fetch: fn,
      store: store.store,
      now: NOW,
      getContests: async () => [makeContest("ms3", "codeforces", HOUR)],
      env: ENV,
    });
    expect(result.failed).toBe(1);
    expect(result.errors?.[0]).toContain("Microsoft Graph returned status 503");
    expect(result.errors?.[0]).not.toContain("leaked");
  });
});

describe("syncConnection with CalDAV", () => {
  const caldavConnection = (overrides: Partial<CalendarConnection> = {}) =>
    makeConnection({
      provider: "caldav",
      label: "Fastmail",
      account_email: null,
      calendar_id: "primary",
      calendar_url: "https://caldav.fastmail.com/dav/calendars/alice/",
      encrypted_credentials: encryptCalendarCredentials(
        { username: "alice@example.com", password: "app-password" },
        { secret: SECRET },
      ),
      ...overrides,
    });

  it("creates events with PUT, Basic auth, ICS body and stores the event URL", async () => {
    const store = createTestStore();
    const contest = makeContest("dav1", "codeforces", 2 * HOUR);
    const { fn, calls } = mockFetch(
      () => new Response(null, { status: 201 }),
    );
    const connection = caldavConnection();
    const result = await syncConnection(connection, {
      fetch: fn,
      store: store.store,
      now: NOW,
      getContests: async () => [contest],
      env: ENV,
    });
    expect(result).toEqual({ created: 1, updated: 0, deleted: 0, failed: 0 });
    const expectedUrl = resolveCalDavEventUrl(
      connection.calendar_url ?? "",
      "codeforces:dav1",
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(expectedUrl);
    expect(calls[0].init.method).toBe("PUT");
    expect(calls[0].init.redirect).toBe("error");
    const headers = new Headers(calls[0].init.headers);
    expect(headers.get("Authorization")).toBe(
      `Basic ${Buffer.from("alice@example.com:app-password").toString("base64")}`,
    );
    expect(headers.get("Content-Type")).toContain("text/calendar");
    expect(String(calls[0].init.body)).toContain("BEGIN:VCALENDAR");
    expect(String(calls[0].init.body)).toContain("BEGIN:VEVENT");
    expect(store.rows(connection.id)[0].provider_event_id).toBe(expectedUrl);
  });

  it("updates with PUT to the tracked URL and deletes stale tracked events", async () => {
    const connection = caldavConnection();
    const calendarUrl = connection.calendar_url ?? "";
    const currentUrl = resolveCalDavEventUrl(calendarUrl, "codeforces:current");
    const staleUrl = resolveCalDavEventUrl(calendarUrl, "codeforces:stale");
    const store = createTestStore({
      [CONNECTION_ID]: [
        {
          contest_key: "codeforces:current",
          provider_event_id: currentUrl,
          fingerprint: "old-fp",
        },
        {
          contest_key: "codeforces:stale",
          provider_event_id: staleUrl,
          fingerprint: "stale-fp",
        },
      ],
    });
    const contest = makeContest("current", "codeforces", DAY, DAY + 2 * HOUR, {
      name: "Codeforces current",
    });
    const { fn, calls } = mockFetch((_url, init) => {
      if (init.method === "PUT") return new Response(null, { status: 204 });
      if (init.method === "DELETE") return new Response(null, { status: 200 });
      return new Response(null, { status: 500 });
    });
    const result = await syncConnection(connection, {
      fetch: fn,
      store: store.store,
      now: NOW,
      getContests: async () => [contest],
      env: ENV,
    });
    expect(result).toMatchObject({
      created: 0,
      updated: 1,
      deleted: 1,
      failed: 0,
    });
    expect(calls.find((call) => call.init.method === "PUT")?.url).toBe(
      currentUrl,
    );
    expect(calls.find((call) => call.init.method === "DELETE")?.url).toBe(
      staleUrl,
    );
    expect(store.rows(connection.id)).toHaveLength(1);
  });

  it("rejects unsafe stored CalDAV URLs without making a request", async () => {
    const store = createTestStore();
    const connection = caldavConnection({
      calendar_url: "http://localhost:5232/dav/",
    });
    const { fn, calls } = mockFetch(
      () => new Response(null, { status: 200 }),
    );
    const result = await syncConnection(connection, {
      fetch: fn,
      store: store.store,
      now: NOW,
      getContests: async () => [
        makeContest("dav2", "codeforces", 2 * HOUR),
      ],
      env: ENV,
    });
    expect(result.failed).toBe(1);
    expect(result.errors?.[0]).toMatch(/HTTPS/);
    expect(calls).toHaveLength(0);
  });

  it("refuses to delete a tracked CalDAV event URL outside the calendar", async () => {
    const connection = caldavConnection();
    const store = createTestStore({
      [CONNECTION_ID]: [
        {
          contest_key: "old:evil",
          provider_event_id: "https://evil.example/steal.ics",
          fingerprint: "fp",
        },
      ],
    });
    const { fn, calls } = mockFetch(
      () => new Response(null, { status: 204 }),
    );
    const result = await syncConnection(connection, {
      fetch: fn,
      store: store.store,
      now: NOW,
      getContests: async () => [],
      env: ENV,
    });
    expect(result.failed).toBe(1);
    expect(result.errors?.[0]).toMatch(/Invalid|invalid/);
    expect(calls).toHaveLength(0);
    expect(store.rows(connection.id)).toHaveLength(1);
  });
});

describe("removeTrackedCalendarEvents and shared helpers", () => {
  it("removes tracked remote events with a bounded cap and reports failures", async () => {
    const connection = makeConnection();
    const rows: SyncedEventRow[] = [
      {
        contest_key: "codeforces:a",
        provider_event_id: "g-a",
        fingerprint: "fp",
      },
      {
        contest_key: "codeforces:b",
        provider_event_id: "g-b",
        fingerprint: "fp",
      },
    ];
    const { fn, calls } = mockFetch((url) => {
      if (url.endsWith("/g-a")) return new Response(null, { status: 204 });
      return new Response(null, { status: 500 });
    });
    const result = await removeTrackedCalendarEvents(connection, rows, {
      fetch: fn,
      now: NOW,
      env: ENV,
    });
    expect(result.deleted).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(calls).toHaveLength(2);

    const capped = await removeTrackedCalendarEvents(
      connection,
      Array.from({ length: 120 }, (_, index) => ({
        contest_key: `codeforces:${index}`,
        provider_event_id: `g-${index}`,
        fingerprint: "fp",
      })),
      {
        fetch: mockFetch(
          () => new Response(null, { status: 204 }),
        ).fn,
        now: NOW,
        env: ENV,
      },
    );
    expect(capped.deleted).toBe(100);
  });

  it("returns deleted 0 for empty rows and counts all failed on preflight errors", async () => {
    const emptyFetch = mockFetch(() => jsonResponse({}));
    const empty = await removeTrackedCalendarEvents(makeConnection(), [], {
      fetch: emptyFetch.fn,
      env: ENV,
    });
    expect(empty).toEqual({ deleted: 0, failed: 0 });
    expect(emptyFetch.calls).toHaveLength(0);

    const broken = await removeTrackedCalendarEvents(
      makeConnection({ encrypted_credentials: "bad" }),
      [
        {
          contest_key: "codeforces:a",
          provider_event_id: "g-a",
          fingerprint: "fp",
        },
        {
          contest_key: "codeforces:b",
          provider_event_id: "g-b",
          fingerprint: "fp",
        },
      ],
      { fetch: mockFetch(() => jsonResponse({})).fn, env: ENV, now: NOW },
    );
    expect(broken.deleted).toBe(0);
    expect(broken.failed).toBe(2);
  });

  it("fetches best-effort account profiles for Google and Microsoft", async () => {
    const google = mockFetch(() =>
      jsonResponse({ email: "alice@gmail.com" }),
    );
    expect(
      await fetchCalendarAccountProfile(
        "google",
        "google-token",
        { fetchImpl: google.fn },
      ),
    ).toEqual({ accountEmail: "alice@gmail.com", calendarId: "primary" });
    const googleHeaders = new Headers(google.calls[0].init.headers);
    expect(googleHeaders.get("Authorization")).toBe("Bearer google-token");
    expect(google.calls[0].url).toBe(
      "https://www.googleapis.com/oauth2/v3/userinfo",
    );

    const microsoft = mockFetch(() =>
      jsonResponse({
        mail: null,
        userPrincipalName: "bob@outlook.com",
      }),
    );
    expect(
      await fetchCalendarAccountProfile(
        "microsoft",
        "ms-token",
        { fetchImpl: microsoft.fn },
      ),
    ).toEqual({
      accountEmail: "bob@outlook.com",
      calendarId: "primary",
    });
    expect(microsoft.calls[0].url).toBe(
      "https://graph.microsoft.com/v1.0/me",
    );

    const failing = mockFetch(() => jsonResponse({ error: "nope" }, 401));
    expect(
      await fetchCalendarAccountProfile(
        "google",
        "google-token",
        { fetchImpl: failing.fn },
      ),
    ).toEqual({ accountEmail: null, calendarId: "primary" });

    const network = mockFetch(() => {
      throw new Error("offline");
    });
    expect(
      await fetchCalendarAccountProfile(
        "microsoft",
        "ms-token",
        { fetchImpl: network.fn },
      ),
    ).toEqual({ accountEmail: null, calendarId: "primary" });
  });

  it("validates labels, platform lists and sync windows", () => {
    expect(normalizeCalendarLabel("  My Calendar ")).toEqual({
      ok: true,
      value: "My Calendar",
    });
    expect(normalizeCalendarLabel("   ").ok).toBe(false);
    expect(normalizeCalendarLabel("x".repeat(81)).ok).toBe(false);

    expect(
      normalizeCalendarSyncPlatforms(["leetcode", "codeforces", "leetcode"]),
    ).toEqual({
      ok: true,
      value: ["codeforces", "leetcode"],
    });
    expect(normalizeCalendarSyncPlatforms(undefined)).toEqual({
      ok: true,
      value: [],
    });
    expect(normalizeCalendarSyncPlatforms("codeforces").ok).toBe(false);
    expect(normalizeCalendarSyncPlatforms(["codeforces", "unknown"]).ok).toBe(
      false,
    );

    expect(normalizeCalendarSyncDays(30)).toEqual({ ok: true, value: 30 });
    expect(normalizeCalendarSyncDays(undefined)).toEqual({
      ok: true,
      value: 30,
    });
    for (const bad of [0, 91, 2.5, "30", Number.NaN]) {
      expect(normalizeCalendarSyncDays(bad).ok, String(bad)).toBe(false);
    }
  });

  it("serializes connections without exposing secret material or full CalDAV URLs", () => {
    const caldav = serializeCalendarConnection(
      {
        id: CONNECTION_ID,
        provider: "caldav",
        label: "Fastmail",
        account_email: "alice@example.com",
        encrypted_credentials: "v1:iv:tag:cipher",
        calendar_id: "primary",
        calendar_url:
          "https://caldav.fastmail.com/dav/calendars/alice/private-token/",
        sync_platforms: ["leetcode", "invalid"],
        sync_days: 30,
        active: false,
        last_synced_at: "2026-03-01T00:00:00.000Z",
        last_error: "previous failure",
      },
      4,
    );
    expect(caldav).toEqual({
      id: CONNECTION_ID,
      provider: "caldav",
      label: "Fastmail",
      accountEmail: "alice@example.com",
      calendarId: null,
      calendarHost: "caldav.fastmail.com",
      syncPlatforms: ["leetcode"],
      syncDays: 30,
      active: false,
      lastSyncedAt: "2026-03-01T00:00:00.000Z",
      lastError: "previous failure",
      syncedCount: 4,
    });
    const serializedJson = JSON.stringify(caldav);
    expect(serializedJson).not.toContain("private-token");
    expect(serializedJson).not.toContain("v1:iv:tag:cipher");
    expect(caldav).not.toHaveProperty("encrypted_credentials");
    expect(caldav).not.toHaveProperty("password");

    const google = serializeCalendarConnection(makeConnection(), undefined);
    expect(google.calendarId).toBe("primary");
    expect(google.calendarHost).toBeNull();
    expect(google.syncPlatforms).toEqual([]);
    expect(google.syncedCount).toBe(0);
  });

  it("provides small predicate and concurrency helpers", async () => {
    expect(isCalendarProvider("google")).toBe(true);
    expect(isCalendarProvider("caldav")).toBe(true);
    expect(isCalendarProvider("icloud")).toBe(false);
    expect(isCalendarConnectionId(CONNECTION_ID)).toBe(true);
    expect(isCalendarConnectionId("not-a-uuid")).toBe(false);
    expect(
      isMissingCalendarSyncSchemaError({ code: "42P01" }),
    ).toBe(true);
    expect(
      isMissingCalendarSyncSchemaError(
        new Error('relation "calendar_connections" does not exist'),
      ),
    ).toBe(true);
    expect(isMissingCalendarSyncSchemaError(new Error("other"))).toBe(false);

    expect(
      buildGoogleCalendarEventsUrl("team/cal", "ev/id"),
    ).toBe(
      "https://www.googleapis.com/calendar/v3/calendars/team%2Fcal/events/ev%2Fid",
    );
    expect(
      buildMicrosoftCalendarEventsUrl("primary", "ev id"),
    ).toBe("https://graph.microsoft.com/v1.0/me/events/ev%20id");

    const concurrencyOrder: number[] = [];
    const results = await runWithConcurrency(
      [1, 2, 3, 4, 5, 6],
      2,
      async (item) => {
        concurrencyOrder.push(item);
        await new Promise((resolve) => setTimeout(resolve, 1));
        return item * 2;
      },
    );
    expect(results).toEqual([2, 4, 6, 8, 10, 12]);
    expect(concurrencyOrder).toHaveLength(6);
    expect(await runWithConcurrency([], 4, async () => 1)).toEqual([]);

    const timeoutFetch: FetchLike = async () =>
      new Response("ok", { status: 200 });
    const response = await fetchWithCalendarTimeout(
      timeoutFetch,
      "https://example.com/",
      { method: "GET" },
      1000,
    );
    expect(await response.text()).toBe("ok");
  });
});
