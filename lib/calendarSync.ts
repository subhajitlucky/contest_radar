import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import {
  filterCalendarContests,
  isPlatformKey,
  normalizePlatforms,
  PLATFORM_KEYS,
} from "./calendarPlan";
import type { Contest, PlatformKey } from "./contestTypes";
import { contestKey } from "./favorites";
import { getPool } from "./db";
import { escapeICS, toICSDate } from "./ics";
import {
  isSafePushEndpoint,
  isSafePushEndpointAsync,
  type DnsLookupAll,
} from "./pushEndpoint";

export type CalendarEnv = Record<string, string | undefined>;

export const CALENDAR_PROVIDERS = ["google", "microsoft", "caldav"] as const;
export type CalendarProvider = (typeof CALENDAR_PROVIDERS)[number];

export function isCalendarProvider(value: unknown): value is CalendarProvider {
  return (
    typeof value === "string" &&
    (CALENDAR_PROVIDERS as readonly string[]).includes(value)
  );
}

export const CALENDAR_TOKEN_SECRET_MIN_LENGTH = 32;
export const CALENDAR_CREDENTIALS_VERSION = "v1";
export const OAUTH_STATE_COOKIE = "cr_cal_oauth_state";
export const OAUTH_STATE_TTL_SECONDS = 600;

export const CALENDAR_SYNC_MIN_DAYS = 1;
export const CALENDAR_SYNC_MAX_DAYS = 90;
export const DEFAULT_CALENDAR_SYNC_DAYS = 30;
export const CALENDAR_SYNC_CREATE_CAP = 100;
export const CALENDAR_SYNC_UPDATE_CAP = 200;
export const CALENDAR_SYNC_DELETE_CAP = 100;
export const CALENDAR_SYNC_CONCURRENCY = 4;
export const CALENDAR_SYNC_MAX_CONNECTIONS_PER_USER = 5;
export const CALENDAR_SYNC_CRON_MAX_CONNECTIONS = 25;
export const CALENDAR_SYNC_CRON_CONCURRENCY = 2;
export const CALENDAR_FETCH_TIMEOUT_MS = 10_000;
export const CALDAV_TEST_TIMEOUT_MS = 8_000;
export const CALDAV_URL_MAX_LENGTH = 2048;
export const CALENDAR_LABEL_MAX_LENGTH = 80;
export const CALENDAR_MAX_ERROR_LENGTH = 300;
export const CALENDAR_ACCOUNT_EMAIL_MAX_LENGTH = 254;

export const GOOGLE_OAUTH_AUTHORIZE_URL =
  "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";
export const GOOGLE_CALENDAR_API_BASE =
  "https://www.googleapis.com/calendar/v3";
export const GOOGLE_CALENDAR_OAUTH_SCOPE =
  "https://www.googleapis.com/auth/calendar.events";

export const MICROSOFT_OAUTH_AUTHORIZE_URL =
  "https://login.microsoftonline.com/common/oauth2/v2.0/authorize";
export const MICROSOFT_TOKEN_URL =
  "https://login.microsoftonline.com/common/oauth2/v2.0/token";
export const MICROSOFT_GRAPH_BASE = "https://graph.microsoft.com/v1.0";
export const MICROSOFT_CALENDAR_OAUTH_SCOPE =
  "offline_access Calendars.ReadWrite User.Read";

export class CalendarConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CalendarConfigError";
  }
}

export class CalendarCryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CalendarCryptoError";
  }
}

export class CalendarProviderError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "CalendarProviderError";
    this.status = status;
  }
}

function toMillis(value: Date | number | string): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  return Date.parse(value);
}

function timestampToIso(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function safeStringEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");
  if (leftBuffer.length !== rightBuffer.length) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
}

// ---------------------------------------------------------------------------
// Encryption and OAuth state
// ---------------------------------------------------------------------------

export interface CalendarCryptoOptions {
  secret?: string;
  env?: CalendarEnv;
}

export function isValidCalendarTokenSecret(
  secret: string | null | undefined,
): secret is string {
  return (
    typeof secret === "string" &&
    secret.length >= CALENDAR_TOKEN_SECRET_MIN_LENGTH &&
    secret.trim().length > 0
  );
}

export function requireCalendarTokenSecret(
  env: CalendarEnv = process.env,
): string {
  const secret = env.CALENDAR_TOKEN_SECRET;
  if (!isValidCalendarTokenSecret(secret)) {
    throw new CalendarConfigError(
      `Calendar sync is not configured: CALENDAR_TOKEN_SECRET must be set to at least ${CALENDAR_TOKEN_SECRET_MIN_LENGTH} characters.`,
    );
  }
  return secret;
}

function resolveCryptoSecret(options: CalendarCryptoOptions = {}): string {
  if (options.secret !== undefined) {
    if (!isValidCalendarTokenSecret(options.secret)) {
      throw new CalendarConfigError(
        `Calendar sync is not configured: CALENDAR_TOKEN_SECRET must be set to at least ${CALENDAR_TOKEN_SECRET_MIN_LENGTH} characters.`,
      );
    }
    return options.secret;
  }
  return requireCalendarTokenSecret(options.env ?? process.env);
}

function deriveSubkey(secret: string, purpose: string): Buffer {
  return createHash("sha256")
    .update(`contestradar:${purpose}:v1`)
    .update(secret, "utf8")
    .digest();
}

/**
 * Encrypts a UTF-8 string with AES-256-GCM. The returned value is versioned:
 * `v1:<iv base64>:<auth tag base64>:<ciphertext base64>`.
 */
export function encryptCalendarValue(
  plaintext: string,
  options: CalendarCryptoOptions = {},
): string {
  const secret = resolveCryptoSecret(options);
  const key = deriveSubkey(secret, "calendar-credentials");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    CALENDAR_CREDENTIALS_VERSION,
    iv.toString("base64"),
    tag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(":");
}

export function decryptCalendarValue(
  payload: string,
  options: CalendarCryptoOptions = {},
): string {
  if (typeof payload !== "string" || !payload) {
    throw new CalendarCryptoError("Invalid encrypted calendar credentials.");
  }

  const parts = payload.split(":");
  if (parts.length !== 4) {
    throw new CalendarCryptoError("Invalid encrypted calendar credentials.");
  }

  const [version, ivBase64, tagBase64, ciphertextBase64] = parts;
  if (version !== CALENDAR_CREDENTIALS_VERSION) {
    throw new CalendarCryptoError(
      "Unsupported encrypted calendar credentials version.",
    );
  }

  const secret = resolveCryptoSecret(options);

  try {
    const iv = Buffer.from(ivBase64, "base64");
    const tag = Buffer.from(tagBase64, "base64");
    const ciphertext = Buffer.from(ciphertextBase64, "base64");
    if (iv.length !== 12 || tag.length !== 16) {
      throw new Error("Invalid encrypted payload lengths");
    }

    const decipher = createDecipheriv(
      "aes-256-gcm",
      deriveSubkey(secret, "calendar-credentials"),
      iv,
    );
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new CalendarCryptoError("Could not decrypt calendar credentials.");
  }
}

export interface CalendarCredentials {
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: string;
  tokenType?: string;
  scope?: string;
  username?: string;
  password?: string;
}

const CREDENTIAL_STRING_FIELDS = [
  "accessToken",
  "refreshToken",
  "expiresAt",
  "tokenType",
  "scope",
  "username",
  "password",
] as const;

export function encryptCalendarCredentials(
  credentials: CalendarCredentials,
  options: CalendarCryptoOptions = {},
): string {
  return encryptCalendarValue(JSON.stringify(credentials), options);
}

export function decryptCalendarCredentials(
  payload: string,
  options: CalendarCryptoOptions = {},
): CalendarCredentials {
  const raw = decryptCalendarValue(payload, options);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new CalendarCryptoError("Stored calendar credentials are invalid.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new CalendarCryptoError("Stored calendar credentials are invalid.");
  }

  const candidate = parsed as Record<string, unknown>;
  const credentials: CalendarCredentials = {};
  for (const field of CREDENTIAL_STRING_FIELDS) {
    const value = candidate[field];
    if (value === undefined) continue;
    if (typeof value !== "string") {
      throw new CalendarCryptoError("Stored calendar credentials are invalid.");
    }
    credentials[field] = value;
  }
  return credentials;
}

export interface OAuthStatePayload {
  userId: string;
  provider: CalendarProvider;
  nonce: string;
  exp: number;
}

export interface OAuthStateInput {
  userId: string | number;
  provider: CalendarProvider;
  now?: Date | number;
  ttlSeconds?: number;
}

function signOAuthStatePayload(encoded: string, secret: string): string {
  return createHmac("sha256", deriveSubkey(secret, "calendar-oauth-state"))
    .update(encoded)
    .digest("base64url");
}

export function createOAuthStateToken(
  input: OAuthStateInput,
  options: CalendarCryptoOptions = {},
): string {
  const secret = resolveCryptoSecret(options);
  const nowMs = toMillis(input.now ?? Date.now());
  const ttlSeconds = input.ttlSeconds ?? OAUTH_STATE_TTL_SECONDS;
  if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
    throw new Error("Invalid OAuth state lifetime.");
  }
  const userId = String(input.userId ?? "").trim();
  if (!userId) throw new Error("OAuth state requires a user id.");

  const payload: OAuthStatePayload = {
    userId,
    provider: input.provider,
    nonce: randomBytes(16).toString("base64url"),
    exp: Math.floor(nowMs / 1000) + Math.floor(ttlSeconds),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  return `v1.${encoded}.${signOAuthStatePayload(encoded, secret)}`;
}

export type OAuthStateVerification =
  | { ok: true; payload: OAuthStatePayload }
  | {
      ok: false;
      reason:
        | "malformed"
        | "invalid"
        | "expired"
        | "provider_mismatch"
        | "user_mismatch";
    };

export function verifyOAuthStateToken(
  token: string,
  options: CalendarCryptoOptions & {
    expectedProvider?: CalendarProvider;
    expectedUserId?: string | number;
    now?: Date | number;
  } = {},
): OAuthStateVerification {
  if (typeof token !== "string" || !token) {
    return { ok: false, reason: "malformed" };
  }

  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1" || !parts[1] || !parts[2]) {
    return { ok: false, reason: "malformed" };
  }

  const secret = resolveCryptoSecret(options);
  const expectedSignature = signOAuthStatePayload(parts[1], secret);
  if (!safeStringEquals(parts[2], expectedSignature)) {
    return { ok: false, reason: "invalid" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, reason: "malformed" };
  }

  const candidate = parsed as Record<string, unknown>;
  if (
    typeof candidate.userId !== "string" ||
    !candidate.userId.trim() ||
    !isCalendarProvider(candidate.provider) ||
    typeof candidate.nonce !== "string" ||
    !candidate.nonce ||
    typeof candidate.exp !== "number" ||
    !Number.isFinite(candidate.exp)
  ) {
    return { ok: false, reason: "malformed" };
  }

  const payload: OAuthStatePayload = {
    userId: candidate.userId,
    provider: candidate.provider,
    nonce: candidate.nonce,
    exp: candidate.exp,
  };

  if (
    options.expectedProvider &&
    payload.provider !== options.expectedProvider
  ) {
    return { ok: false, reason: "provider_mismatch" };
  }
  if (
    options.expectedUserId !== undefined &&
    payload.userId !== String(options.expectedUserId)
  ) {
    return { ok: false, reason: "user_mismatch" };
  }

  const nowMs = toMillis(options.now ?? Date.now());
  if (payload.exp * 1000 <= nowMs) {
    return { ok: false, reason: "expired" };
  }

  return { ok: true, payload };
}

// ---------------------------------------------------------------------------
// Provider configuration and OAuth helpers
// ---------------------------------------------------------------------------

export interface CalendarProviderConfig {
  google: boolean;
  microsoft: boolean;
  caldav: boolean;
}

export function getCalendarProviderConfig(
  env: CalendarEnv = process.env,
): CalendarProviderConfig {
  const tokenSecretOk = isValidCalendarTokenSecret(env.CALENDAR_TOKEN_SECRET);
  const googleOk = Boolean(
    env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim(),
  );
  const microsoftOk = Boolean(
    env.MICROSOFT_CLIENT_ID?.trim() && env.MICROSOFT_CLIENT_SECRET?.trim(),
  );
  return {
    google: tokenSecretOk && googleOk,
    microsoft: tokenSecretOk && microsoftOk,
    caldav: tokenSecretOk,
  };
}

function getOAuthClientCredentials(
  provider: "google" | "microsoft",
  env: CalendarEnv,
): { clientId: string; clientSecret: string } {
  const clientId =
    provider === "google"
      ? env.GOOGLE_CLIENT_ID?.trim()
      : env.MICROSOFT_CLIENT_ID?.trim();
  const clientSecret =
    provider === "google"
      ? env.GOOGLE_CLIENT_SECRET?.trim()
      : env.MICROSOFT_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    throw new CalendarConfigError(
      `${provider === "google" ? "Google Calendar" : "Microsoft Outlook"} sync is not configured on this deployment.`,
    );
  }
  return { clientId, clientSecret };
}

export function resolveCalendarBaseUrl(
  requestUrl?: string | URL | null,
  env: CalendarEnv = process.env,
): string {
  const configured = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return configured.replace(/\/+$/, "");
      }
    } catch {
      // Fall through to the request origin.
    }
  }

  if (requestUrl) {
    try {
      return new URL(requestUrl.toString()).origin;
    } catch {
      // Fall through to the config error below.
    }
  }

  throw new CalendarConfigError(
    "Calendar sync cannot determine the site URL. Set NEXT_PUBLIC_SITE_URL or provide a request URL.",
  );
}

export function buildCalendarRedirectUri(
  provider: "google" | "microsoft",
  requestUrl?: string | URL | null,
  env: CalendarEnv = process.env,
): string {
  return `${resolveCalendarBaseUrl(requestUrl, env)}/api/calendar/oauth/${provider}/callback`;
}

export function buildCalendarAuthorizationUrl(
  provider: "google" | "microsoft",
  options: {
    state: string;
    redirectUri: string;
    env?: CalendarEnv;
  },
): string {
  const env = options.env ?? process.env;
  const { clientId } = getOAuthClientCredentials(provider, env);

  if (provider === "google") {
    const url = new URL(GOOGLE_OAUTH_AUTHORIZE_URL);
    url.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: options.redirectUri,
      response_type: "code",
      scope: GOOGLE_CALENDAR_OAUTH_SCOPE,
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state: options.state,
    }).toString();
    return url.toString();
  }

  const url = new URL(MICROSOFT_OAUTH_AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: options.redirectUri,
    response_mode: "query",
    scope: MICROSOFT_CALENDAR_OAUTH_SCOPE,
    state: options.state,
  }).toString();
  return url.toString();
}

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

function defaultFetch(input: string | URL | Request, init?: RequestInit) {
  return fetch(input, init);
}

function maybeFetch(fetchImpl?: FetchLike): FetchLike {
  return fetchImpl ?? defaultFetch;
}

export async function fetchWithCalendarTimeout(
  fetchImpl: FetchLike,
  url: string | URL,
  init: RequestInit = {},
  timeoutMs: number = CALENDAR_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    Math.max(1, Math.floor(timeoutMs)),
  );
  try {
    return await fetchImpl(url, {
      ...init,
      redirect: "error",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

export interface CalendarOAuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: string;
  tokenType?: string;
  scope?: string;
}

function parseTokenResponse(
  body: unknown,
  nowMs: number,
  fallbackRefreshToken?: string,
): CalendarOAuthTokens {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new CalendarProviderError(
      "Calendar provider returned an invalid token response.",
    );
  }

  const data = body as Record<string, unknown>;
  const accessToken =
    typeof data.access_token === "string" ? data.access_token.trim() : "";
  if (!accessToken) {
    throw new CalendarProviderError(
      "Calendar provider did not return an access token.",
    );
  }

  const refreshToken =
    typeof data.refresh_token === "string" && data.refresh_token.trim()
      ? data.refresh_token.trim()
      : fallbackRefreshToken;

  const rawExpiresIn = data.expires_in;
  const expiresIn =
    typeof rawExpiresIn === "number"
      ? rawExpiresIn
      : typeof rawExpiresIn === "string"
        ? Number(rawExpiresIn)
        : Number.NaN;
  const expiresAt =
    Number.isFinite(expiresIn) && expiresIn > 0
      ? new Date(nowMs + expiresIn * 1000).toISOString()
      : undefined;

  const tokens: CalendarOAuthTokens = { accessToken };
  if (refreshToken) tokens.refreshToken = refreshToken;
  if (expiresAt) tokens.expiresAt = expiresAt;
  if (typeof data.token_type === "string" && data.token_type.trim()) {
    tokens.tokenType = data.token_type.trim();
  }
  if (typeof data.scope === "string" && data.scope.trim()) {
    tokens.scope = data.scope.trim();
  }
  return tokens;
}

async function requestOAuthToken(
  provider: "google" | "microsoft",
  body: URLSearchParams,
  options: {
    env?: CalendarEnv;
    fetchImpl?: FetchLike;
    timeoutMs?: number;
  },
  action: "authorization" | "token refresh",
): Promise<Response> {
  const url = provider === "google" ? GOOGLE_TOKEN_URL : MICROSOFT_TOKEN_URL;
  try {
    return await fetchWithCalendarTimeout(
      maybeFetch(options.fetchImpl),
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: body.toString(),
      },
      options.timeoutMs ?? CALENDAR_FETCH_TIMEOUT_MS,
    );
  } catch (error) {
    const aborted =
      error instanceof Error &&
      (error.name === "AbortError" || /abort/i.test(error.message));
    const providerName =
      provider === "google" ? "Google Calendar" : "Microsoft Outlook";
    throw new CalendarProviderError(
      aborted
        ? `${providerName} ${action} timed out. Try again.`
        : `${providerName} ${action} could not reach the provider.`,
    );
  }
}

export interface CalendarTokenExchangeOptions {
  code: string;
  redirectUri: string;
  env?: CalendarEnv;
  fetchImpl?: FetchLike;
  now?: Date | number;
  timeoutMs?: number;
}

export async function exchangeCalendarOAuthCode(
  provider: "google" | "microsoft",
  options: CalendarTokenExchangeOptions,
): Promise<CalendarOAuthTokens> {
  const env = options.env ?? process.env;
  const { clientId, clientSecret } = getOAuthClientCredentials(provider, env);
  const code = typeof options.code === "string" ? options.code.trim() : "";
  if (!code) {
    throw new CalendarProviderError("Authorization code is missing.");
  }
  if (!options.redirectUri) {
    throw new CalendarProviderError("OAuth redirect URI is missing.");
  }

  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: options.redirectUri,
    grant_type: "authorization_code",
  });
  if (provider === "microsoft") {
    params.set("scope", MICROSOFT_CALENDAR_OAUTH_SCOPE);
  }

  const response = await requestOAuthToken(
    provider,
    params,
    options,
    "authorization",
  );
  if (!response.ok) {
    const providerName =
      provider === "google" ? "Google Calendar" : "Microsoft Outlook";
    throw new CalendarProviderError(
      `${providerName} authorization failed (status ${response.status}).`,
      response.status,
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new CalendarProviderError(
      "Calendar provider returned an invalid token response.",
    );
  }
  const nowMs = toMillis(options.now ?? Date.now());
  return parseTokenResponse(data, Number.isFinite(nowMs) ? nowMs : Date.now());
}

export interface CalendarTokenRefreshOptions {
  refreshToken?: string;
  env?: CalendarEnv;
  fetchImpl?: FetchLike;
  now?: Date | number;
  timeoutMs?: number;
}

export async function refreshCalendarOAuthToken(
  provider: "google" | "microsoft",
  options: CalendarTokenRefreshOptions,
): Promise<CalendarOAuthTokens> {
  const env = options.env ?? process.env;
  const { clientId, clientSecret } = getOAuthClientCredentials(provider, env);
  const refreshToken =
    typeof options.refreshToken === "string"
      ? options.refreshToken.trim()
      : "";
  if (!refreshToken) {
    throw new CalendarProviderError(
      "No refresh token is available. Reconnect this calendar.",
    );
  }

  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  if (provider === "microsoft") {
    params.set("scope", MICROSOFT_CALENDAR_OAUTH_SCOPE);
  }

  const response = await requestOAuthToken(
    provider,
    params,
    options,
    "token refresh",
  );
  if (!response.ok) {
    const providerName =
      provider === "google" ? "Google Calendar" : "Microsoft Outlook";
    throw new CalendarProviderError(
      `${providerName} token refresh failed (status ${response.status}).`,
      response.status,
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new CalendarProviderError(
      "Calendar provider returned an invalid token response.",
    );
  }
  const nowMs = toMillis(options.now ?? Date.now());
  return parseTokenResponse(
    data,
    Number.isFinite(nowMs) ? nowMs : Date.now(),
    refreshToken,
  );
}

export function isAccessTokenExpired(
  credentials: Pick<CalendarCredentials, "expiresAt">,
  now: Date | number = Date.now(),
  skewMs = 60_000,
): boolean {
  if (!credentials.expiresAt) return false;
  const expiresAt = Date.parse(credentials.expiresAt);
  if (!Number.isFinite(expiresAt)) return true;
  const current = toMillis(now);
  return expiresAt <= current + Math.max(0, skewMs);
}

export function sanitizeCalendarError(
  error: unknown,
  maxLength = CALENDAR_MAX_ERROR_LENGTH,
): string {
  let raw = "Calendar sync failed";

  if (error instanceof Error && error.message) {
    raw = error.message;
  } else if (typeof error === "string" && error.trim()) {
    raw = error;
  } else if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string" &&
    (error as { message: string }).message.trim()
  ) {
    raw = (error as { message: string }).message;
  }

  const normalized = raw
    .replace(/\s+/g, " ")
    .replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\bBasic\s+\S+/gi, "Basic [redacted]")
    .replace(
      /([?&](?:access_token|refresh_token|id_token|token|code|client_secret|secret|password|key|state)=)[^&\s]+/gi,
      "$1[redacted]",
    )
    .replace(
      /\b(access_token|refresh_token|id_token|client_secret|secret|password|state)=([^&\s]+)/gi,
      "$1=[redacted]",
    )
    .replace(
      /("(?:access_token|refresh_token|id_token|token|client_secret|secret|password|authorization)"\s*:\s*")[^"]*"/gi,
      '$1[redacted]"',
    )
    .replace(/\/\/[^/\s:@]+:[^/\s@]+@/g, "//[redacted]@")
    .replace(/\b(?:ya29|gho|ghp|eyJ)[A-Za-z0-9._~+/=-]{8,}/g, "[redacted]")
    .trim();

  const limit = Math.max(1, Math.floor(maxLength));
  const fallback = "Calendar sync failed";
  if (normalized.length <= limit) return normalized || fallback;
  return `${normalized.slice(0, Math.max(0, limit - 1))}…`;
}

// ---------------------------------------------------------------------------
// Event builders and formatting
// ---------------------------------------------------------------------------

export interface SyncEvent {
  contestKey: string;
  title: string;
  description: string;
  location?: string;
  startIso: string;
  endIso: string;
  url: string;
  fingerprint: string;
}

export type SyncEventContent = Omit<SyncEvent, "fingerprint">;

export function computeSyncEventFingerprint(event: SyncEventContent): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        event.contestKey,
        event.title,
        event.description,
        event.location ?? "",
        event.startIso,
        event.endIso,
        event.url,
      ]),
    )
    .digest("hex");
}

export function clampCalendarSyncDays(value: unknown): number {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(parsed)) return DEFAULT_CALENDAR_SYNC_DAYS;
  return Math.min(
    CALENDAR_SYNC_MAX_DAYS,
    Math.max(CALENDAR_SYNC_MIN_DAYS, Math.floor(parsed)),
  );
}

function buildSyncEventDescription(contest: Contest): string {
  const duration = Number.isFinite(contest.duration)
    ? Math.max(0, Math.round(contest.duration))
    : 0;
  const lines = [
    `${contest.platform}${contest.type ? ` · ${contest.type}` : ""}`,
    `Duration: ${duration} minutes`,
  ];
  const description = contest.description?.trim();
  if (description) lines.push(description);
  const url = typeof contest.url === "string" ? contest.url.trim() : "";
  if (url) lines.push(url);
  return lines.join("\n");
}

export interface DesiredCalendarEventsOptions {
  syncPlatforms?: readonly string[] | null;
  syncDays?: number | string | null;
  now?: Date | number;
}

/**
 * Builds the normalized events a connection should have in its remote
 * calendar. An empty `sync_platforms` list means all platforms. The window is
 * rolling from `now`: `end >= now` and `start <= now + syncDays`.
 */
export function buildDesiredCalendarEvents(
  contests: readonly Contest[],
  options: DesiredCalendarEventsOptions = {},
): SyncEvent[] {
  const now = options.now ?? Date.now();
  const days = clampCalendarSyncDays(
    options.syncDays ?? DEFAULT_CALENDAR_SYNC_DAYS,
  );
  const rawPlatforms = Array.isArray(options.syncPlatforms)
    ? options.syncPlatforms
    : [];
  const platforms =
    rawPlatforms.length === 0 ? null : normalizePlatforms(rawPlatforms);

  const filtered = filterCalendarContests(contests, {
    platforms,
    days,
    now,
  });

  const events: SyncEvent[] = [];
  for (const contest of filtered) {
    const startMs = Date.parse(contest.startTime);
    const endMs = Date.parse(contest.endTime);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) continue;

    const key = contestKey(contest);
    const url = typeof contest.url === "string" ? contest.url.trim() : "";
    const location = url || undefined;
    const content: SyncEventContent = {
      contestKey: key,
      title: `${contest.name} (${contest.platform})`,
      description: buildSyncEventDescription(contest),
      ...(location ? { location } : {}),
      startIso: new Date(startMs).toISOString(),
      endIso: new Date(endMs).toISOString(),
      url,
    };
    events.push({
      ...content,
      fingerprint: computeSyncEventFingerprint(content),
    });
  }

  return events;
}

export function formatUtcIcsDate(input: string): string {
  const ms = Date.parse(input);
  if (!Number.isFinite(ms)) {
    throw new Error("Invalid calendar event date.");
  }
  return toICSDate(new Date(ms).toISOString());
}

export function formatMicrosoftGraphDateTime(input: string): string {
  const ms = Date.parse(input);
  if (!Number.isFinite(ms)) {
    throw new Error("Invalid calendar event date.");
  }
  const iso = new Date(ms).toISOString();
  const base = iso.slice(0, 19);
  const millis = iso.slice(20, 23);
  return `${base}.${millis}0000`;
}

export function buildGoogleEventPayload(
  event: Pick<SyncEvent, "title" | "description" | "location" | "startIso" | "endIso">,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    summary: event.title,
    description: event.description,
    start: { dateTime: event.startIso, timeZone: "UTC" },
    end: { dateTime: event.endIso, timeZone: "UTC" },
  };
  if (event.location) payload.location = event.location;
  return payload;
}

export function buildMicrosoftEventPayload(
  event: Pick<SyncEvent, "title" | "description" | "location" | "startIso" | "endIso">,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    subject: event.title,
    body: { contentType: "text", content: event.description },
    start: {
      dateTime: formatMicrosoftGraphDateTime(event.startIso),
      timeZone: "UTC",
    },
    end: {
      dateTime: formatMicrosoftGraphDateTime(event.endIso),
      timeZone: "UTC",
    },
  };
  if (event.location) {
    payload.location = { displayName: event.location };
  }
  return payload;
}

export function buildCalDavEventUid(contestKeyValue: string): string {
  const hash = createHash("sha256")
    .update(contestKeyValue)
    .digest("hex")
    .slice(0, 32);
  return `contestradar-${hash}@contestradar`;
}

export function buildCalendarEventIcs(
  event: Pick<
    SyncEvent,
    | "contestKey"
    | "title"
    | "description"
    | "location"
    | "startIso"
    | "endIso"
    | "url"
  >,
  options: { stamp?: string; uid?: string } = {},
): string {
  const stamp = options.stamp ?? new Date().toISOString();
  const safeUrl = event.url.replace(/[\r\n]/g, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ContestRadar//Two-Way Calendar Sync//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${options.uid ?? buildCalDavEventUid(event.contestKey)}`,
    `DTSTAMP:${formatUtcIcsDate(stamp)}`,
    `DTSTART:${formatUtcIcsDate(event.startIso)}`,
    `DTEND:${formatUtcIcsDate(event.endIso)}`,
    `SUMMARY:${escapeICS(event.title)}`,
    `DESCRIPTION:${escapeICS(event.description)}`,
    ...(event.location ? [`LOCATION:${escapeICS(event.location)}`] : []),
    `URL:${safeUrl}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

// ---------------------------------------------------------------------------
// Diff planning
// ---------------------------------------------------------------------------

export interface SyncedEventRow {
  contest_key: string;
  provider_event_id: string;
  fingerprint: string;
  last_synced_at?: Date | string | null;
}

export interface CalendarSyncUpdate {
  event: SyncEvent;
  providerEventId: string;
  previousFingerprint: string;
}

export interface CalendarSyncDelete {
  contestKey: string;
  providerEventId: string;
  previousFingerprint: string;
}

export interface CalendarSyncPlan {
  creates: SyncEvent[];
  updates: CalendarSyncUpdate[];
  deletes: CalendarSyncDelete[];
  unchanged: number;
}

export function planCalendarSync(
  desiredEvents: readonly SyncEvent[],
  syncedRows: readonly SyncedEventRow[],
): CalendarSyncPlan {
  const desiredByKey = new Map<string, SyncEvent>();
  for (const event of desiredEvents) {
    desiredByKey.set(event.contestKey, event);
  }

  const syncedByKey = new Map<string, SyncedEventRow>();
  for (const row of syncedRows) {
    syncedByKey.set(row.contest_key, row);
  }

  const creates: SyncEvent[] = [];
  const updates: CalendarSyncUpdate[] = [];
  const deletes: CalendarSyncDelete[] = [];
  let unchanged = 0;

  for (const [key, event] of desiredByKey) {
    const existing = syncedByKey.get(key);
    if (!existing || !existing.provider_event_id) {
      creates.push(event);
      continue;
    }
    if (existing.fingerprint !== event.fingerprint) {
      updates.push({
        event,
        providerEventId: existing.provider_event_id,
        previousFingerprint: existing.fingerprint,
      });
    } else {
      unchanged += 1;
    }
  }

  for (const [key, row] of syncedByKey) {
    if (desiredByKey.has(key)) continue;
    if (!row.provider_event_id) continue;
    deletes.push({
      contestKey: key,
      providerEventId: row.provider_event_id,
      previousFingerprint: row.fingerprint,
    });
  }

  deletes.sort((a, b) => a.contestKey.localeCompare(b.contestKey));

  return { creates, updates, deletes, unchanged };
}

// ---------------------------------------------------------------------------
// Validation, normalization and serialization
// ---------------------------------------------------------------------------

export type CalendarValidation<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export function isCalendarConnectionId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

export function normalizeCalendarLabel(
  value: unknown,
): CalendarValidation<string> {
  if (typeof value !== "string") {
    return { ok: false, error: "Connection label is required." };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: false, error: "Connection label is required." };
  }
  if (trimmed.length > CALENDAR_LABEL_MAX_LENGTH) {
    return {
      ok: false,
      error: `Connection label must be at most ${CALENDAR_LABEL_MAX_LENGTH} characters.`,
    };
  }
  return { ok: true, value: trimmed };
}

export function normalizeCalendarSyncPlatforms(
  value: unknown,
): CalendarValidation<PlatformKey[]> {
  if (value === undefined || value === null) {
    return { ok: true, value: [] };
  }
  if (!Array.isArray(value)) {
    return { ok: false, error: "Platforms must be an array." };
  }
  const selected = new Set<PlatformKey>();
  for (const item of value) {
    if (typeof item !== "string") {
      return { ok: false, error: "Unsupported platform in sync selection." };
    }
    const candidate = item.trim().toLowerCase();
    if (!isPlatformKey(candidate)) {
      return { ok: false, error: "Unsupported platform in sync selection." };
    }
    selected.add(candidate);
  }
  return {
    ok: true,
    value: PLATFORM_KEYS.filter((key) => selected.has(key)),
  };
}

export function normalizeCalendarSyncDays(
  value: unknown,
  defaultDays = DEFAULT_CALENDAR_SYNC_DAYS,
): CalendarValidation<number> {
  if (value === undefined || value === null) {
    return { ok: true, value: defaultDays };
  }
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < CALENDAR_SYNC_MIN_DAYS ||
    value > CALENDAR_SYNC_MAX_DAYS
  ) {
    return {
      ok: false,
      error: `Sync window must be a whole number of days between ${CALENDAR_SYNC_MIN_DAYS} and ${CALENDAR_SYNC_MAX_DAYS}.`,
    };
  }
  return { ok: true, value };
}

export interface CalendarConnection {
  id: string;
  user_id?: string | number;
  provider: CalendarProvider;
  label?: string;
  account_email?: string | null;
  encrypted_credentials: string;
  calendar_id?: string | null;
  calendar_url?: string | null;
  sync_platforms?: string[] | null;
  sync_days?: number | null;
  active?: boolean;
  last_synced_at?: Date | string | null;
  last_error?: string | null;
}

export interface SerializedCalendarConnection {
  id: string;
  provider: CalendarProvider;
  label: string;
  accountEmail: string | null;
  calendarId: string | null;
  calendarHost: string | null;
  syncPlatforms: PlatformKey[];
  syncDays: number;
  active: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  syncedCount: number;
}

export function serializeCalendarConnection(
  connection: Omit<CalendarConnection, "encrypted_credentials"> & {
    encrypted_credentials?: string;
    synced_count?: number;
  },
  syncedCount = connection.synced_count ?? 0,
): SerializedCalendarConnection {
  const provider = isCalendarProvider(connection.provider)
    ? connection.provider
    : "caldav";

  let calendarHost: string | null = null;
  if (provider === "caldav" && typeof connection.calendar_url === "string") {
    try {
      calendarHost = new URL(connection.calendar_url).hostname || null;
    } catch {
      calendarHost = null;
    }
  }

  const rawPlatforms = Array.isArray(connection.sync_platforms)
    ? connection.sync_platforms
    : [];
  const syncPlatforms = normalizePlatforms(rawPlatforms);

  const count = Number(syncedCount);
  return {
    id: String(connection.id),
    provider,
    label:
      typeof connection.label === "string" && connection.label.trim()
        ? connection.label.trim()
        : provider === "google"
          ? "Google Calendar"
          : provider === "microsoft"
            ? "Microsoft Outlook"
            : "CalDAV Calendar",
    accountEmail:
      typeof connection.account_email === "string" &&
      connection.account_email.trim()
        ? connection.account_email.trim()
        : null,
    calendarId:
      provider === "caldav"
        ? null
        : connection.calendar_id?.trim() || "primary",
    calendarHost,
    syncPlatforms,
    syncDays: clampCalendarSyncDays(connection.sync_days),
    active: connection.active !== false,
    lastSyncedAt: timestampToIso(connection.last_synced_at),
    lastError:
      typeof connection.last_error === "string" && connection.last_error.trim()
        ? connection.last_error
        : null,
    syncedCount: Number.isFinite(count) && count > 0 ? Math.floor(count) : 0,
  };
}

export function isMissingCalendarSyncSchemaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? (error as { code?: unknown }).code : undefined;
  if (code === "42P01" || code === "42703") return true;
  const message =
    "message" in error
      ? (error as { message?: unknown }).message
      : undefined;
  return (
    typeof message === "string" &&
    /relation .+ does not exist|column .+ does not exist/i.test(message)
  );
}

// ---------------------------------------------------------------------------
// CalDAV validation and connectivity
// ---------------------------------------------------------------------------

export function validateCalDavUrl(
  value: unknown,
): CalendarValidation<string> {
  if (typeof value !== "string") {
    return { ok: false, error: "Calendar URL is required." };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: false, error: "Calendar URL is required." };
  }
  if (trimmed.length > CALDAV_URL_MAX_LENGTH) {
    return {
      ok: false,
      error: `Calendar URL must be at most ${CALDAV_URL_MAX_LENGTH} characters.`,
    };
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, error: "Enter a valid HTTPS CalDAV calendar URL." };
  }

  if (url.protocol !== "https:") {
    return { ok: false, error: "Calendar URL must use HTTPS." };
  }
  if (url.username || url.password) {
    return { ok: false, error: "Calendar URL cannot include credentials." };
  }
  if (!isSafePushEndpoint(trimmed)) {
    return {
      ok: false,
      error:
        "Calendar URL must point to a public host; localhost, private networks, and reserved hosts are blocked.",
    };
  }

  return { ok: true, value: trimmed };
}

export async function validateCalDavUrlAsync(
  value: unknown,
  lookup?: DnsLookupAll,
): Promise<CalendarValidation<string>> {
  const syntax = validateCalDavUrl(value);
  if (!syntax.ok) return syntax;

  const safe = await isSafePushEndpointAsync(syntax.value, lookup);
  if (!safe) {
    return {
      ok: false,
      error: "Calendar URL host could not be resolved to a public address.",
    };
  }
  return syntax;
}

export function buildBasicAuthHeader(
  username: string,
  password: string,
): string {
  return `Basic ${Buffer.from(`${username}:${password}`, "utf8").toString(
    "base64",
  )}`;
}

export interface CalDavConnectionTestOptions {
  calendarUrl: string;
  username: string;
  password: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}

export interface CalDavConnectionTestResult {
  ok: boolean;
  error?: string;
}

export async function testCalDavConnection(
  options: CalDavConnectionTestOptions,
): Promise<CalDavConnectionTestResult> {
  let response: Response;
  try {
    response = await fetchWithCalendarTimeout(
      maybeFetch(options.fetchImpl),
      options.calendarUrl,
      {
        method: "PROPFIND",
        headers: {
          Authorization: buildBasicAuthHeader(
            options.username,
            options.password,
          ),
          Depth: "0",
          "Content-Type": "application/xml; charset=utf-8",
          Accept: "application/xml, text/xml, */*",
        },
        body: '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>',
      },
      options.timeoutMs ?? CALDAV_TEST_TIMEOUT_MS,
    );
  } catch (error) {
    const aborted =
      error instanceof Error &&
      (error.name === "AbortError" || /abort/i.test(error.message));
    return {
      ok: false,
      error: aborted
        ? "The CalDAV server took too long to respond. Check the URL and try again."
        : "Could not reach the CalDAV server. Check the URL and try again.",
    };
  }

  if (response.status === 207 || response.status === 200) {
    return { ok: true };
  }
  if (response.status === 401) {
    return {
      ok: false,
      error:
        "The CalDAV server rejected those credentials. Use an app password if your provider requires one.",
    };
  }
  if (response.status === 403) {
    return {
      ok: false,
      error: "The CalDAV server refused access to this calendar.",
    };
  }
  if (response.status === 404) {
    return {
      ok: false,
      error: "No CalDAV calendar was found at that URL.",
    };
  }
  return {
    ok: false,
    error: `The CalDAV server responded with status ${response.status}. Check the calendar URL.`,
  };
}

export function resolveCalDavEventUrl(
  calendarUrl: string,
  contestKeyValue: string,
): string {
  const parsed = new URL(calendarUrl);
  if (!parsed.pathname.endsWith("/")) {
    parsed.pathname = `${parsed.pathname}/`;
  }
  parsed.search = "";
  parsed.hash = "";
  const hash = createHash("sha256")
    .update(contestKeyValue)
    .digest("hex")
    .slice(0, 32);
  return new URL(`contestradar-${hash}.ics`, parsed.toString()).toString();
}

export function isCalDavEventUrlForCalendar(
  eventUrl: string,
  calendarUrl: string,
): boolean {
  try {
    const event = new URL(eventUrl);
    const calendar = new URL(calendarUrl);
    if (event.protocol !== "https:" || calendar.protocol !== "https:") {
      return false;
    }
    if (event.username || event.password) return false;
    if (event.origin !== calendar.origin) return false;
    const basePath = calendar.pathname.endsWith("/")
      ? calendar.pathname
      : `${calendar.pathname}/`;
    return event.pathname.startsWith(basePath);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Remote provider operations and sync executor
// ---------------------------------------------------------------------------

export function buildGoogleCalendarEventsUrl(
  calendarId: string | null | undefined,
  eventId?: string,
): string {
  const encodedCalendar = encodeURIComponent(
    calendarId?.trim() || "primary",
  );
  const base = `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodedCalendar}/events`;
  return eventId ? `${base}/${encodeURIComponent(eventId)}` : base;
}

export function buildMicrosoftCalendarEventsUrl(
  calendarId: string | null | undefined,
  eventId?: string,
): string {
  const id = calendarId?.trim() ?? "";
  const base =
    !id || id.toLowerCase() === "primary"
      ? `${MICROSOFT_GRAPH_BASE}/me/events`
      : `${MICROSOFT_GRAPH_BASE}/me/calendars/${encodeURIComponent(id)}/events`;
  return eventId ? `${base}/${encodeURIComponent(eventId)}` : base;
}

export interface SyncedEventUpsert {
  connectionId: string;
  contestKey: string;
  providerEventId: string;
  fingerprint: string;
  syncedAt: Date;
}

export interface CalendarSyncStore {
  loadSyncedEvents(connectionId: string): Promise<SyncedEventRow[]>;
  upsertSyncedEvent(input: SyncedEventUpsert): Promise<void>;
  deleteSyncedEvent(connectionId: string, contestKey: string): Promise<void>;
  saveEncryptedCredentials(
    connectionId: string,
    encryptedCredentials: string,
  ): Promise<void>;
  markConnectionSynced(
    connectionId: string,
    syncedAt: Date,
    lastError: string | null,
  ): Promise<void>;
  markConnectionError(connectionId: string, lastError: string): Promise<void>;
}

export function createPgCalendarSyncStore(): CalendarSyncStore {
  const pool = getPool();
  return {
    async loadSyncedEvents(connectionId) {
      const result = await pool.query<SyncedEventRow>(
        `SELECT contest_key, provider_event_id, fingerprint, last_synced_at
           FROM calendar_synced_events
          WHERE connection_id = $1
          ORDER BY contest_key`,
        [connectionId],
      );
      return result.rows;
    },
    async upsertSyncedEvent(input) {
      await pool.query(
        `INSERT INTO calendar_synced_events
           (connection_id, contest_key, provider_event_id, fingerprint, last_synced_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (connection_id, contest_key) DO UPDATE SET
           provider_event_id = EXCLUDED.provider_event_id,
           fingerprint = EXCLUDED.fingerprint,
           last_synced_at = EXCLUDED.last_synced_at`,
        [
          input.connectionId,
          input.contestKey,
          input.providerEventId,
          input.fingerprint,
          input.syncedAt,
        ],
      );
    },
    async deleteSyncedEvent(connectionId, contestKey) {
      await pool.query(
        `DELETE FROM calendar_synced_events
          WHERE connection_id = $1 AND contest_key = $2`,
        [connectionId, contestKey],
      );
    },
    async saveEncryptedCredentials(connectionId, encryptedCredentials) {
      await pool.query(
        `UPDATE calendar_connections
            SET encrypted_credentials = $2, updated_at = NOW()
          WHERE id = $1`,
        [connectionId, encryptedCredentials],
      );
    },
    async markConnectionSynced(connectionId, syncedAt, lastError) {
      await pool.query(
        `UPDATE calendar_connections
            SET last_synced_at = $2, last_error = $3, updated_at = NOW()
          WHERE id = $1`,
        [connectionId, syncedAt, lastError],
      );
    },
    async markConnectionError(connectionId, lastError) {
      await pool.query(
        `UPDATE calendar_connections
            SET last_error = $2, updated_at = NOW()
          WHERE id = $1`,
        [connectionId, lastError],
      );
    },
  };
}

export interface CalendarSyncDeps {
  fetch?: FetchLike;
  now?: Date | number;
  getContests?: () => Promise<readonly Contest[]>;
  store?: CalendarSyncStore;
  env?: CalendarEnv;
  timeoutMs?: number;
}

export interface CalendarSyncResult {
  created: number;
  updated: number;
  deleted: number;
  failed: number;
  errors?: string[];
}

export async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(
    items.length,
    Math.max(1, Math.floor(Number.isFinite(limit) ? limit : 1)),
  );
  if (workerCount === 0) return results;

  async function runWorker() {
    for (;;) {
      const current = nextIndex;
      nextIndex += 1;
      if (current >= items.length) return;
      results[current] = await worker(items[current], current);
    }
  }

  await Promise.all(
    Array.from({ length: workerCount }, () => runWorker()),
  );
  return results;
}

async function defaultGetContests(): Promise<Contest[]> {
  const mod = await import("./contestSchedule");
  return mod.getUpcomingContests();
}

interface RemoteOperationContext {
  fetchImpl: FetchLike;
  timeoutMs: number;
  now: Date;
}

type PlannedOperation =
  | { kind: "create"; event: SyncEvent }
  | { kind: "update"; event: SyncEvent; providerEventId: string }
  | { kind: "delete"; contestKey: string; providerEventId: string };

async function providerRequest(
  ctx: RemoteOperationContext,
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await fetchWithCalendarTimeout(
      ctx.fetchImpl,
      url,
      init,
      ctx.timeoutMs,
    );
  } catch (error) {
    const aborted =
      error instanceof Error &&
      (error.name === "AbortError" || /abort/i.test(error.message));
    throw new CalendarProviderError(
      aborted
        ? "Calendar provider request timed out."
        : "Could not reach the calendar provider.",
    );
  }
}

async function consumeResponse(response: Response): Promise<void> {
  try {
    await response.text();
  } catch {
    // Body consumption is best effort.
  }
}

async function extractProviderEventId(
  response: Response,
  providerName: string,
): Promise<string> {
  try {
    const data: unknown = await response.json();
    if (
      data &&
      typeof data === "object" &&
      typeof (data as { id?: unknown }).id === "string" &&
      (data as { id: string }).id.trim()
    ) {
      return (data as { id: string }).id.trim();
    }
  } catch {
    // Fall through to the provider error below.
  }
  throw new CalendarProviderError(
    `${providerName} did not return an event id.`,
  );
}

interface ResolvedRemoteCredentials {
  credentials: CalendarCredentials;
  refreshedEncrypted: string | null;
}

async function resolveRemoteCredentials(params: {
  provider: CalendarProvider;
  credentials: CalendarCredentials;
  fetchImpl: FetchLike;
  env: CalendarEnv;
  now: Date;
  timeoutMs: number;
}): Promise<ResolvedRemoteCredentials> {
  const { provider, credentials, fetchImpl, env, now, timeoutMs } = params;

  if (provider === "caldav") {
    if (!credentials.username || !credentials.password) {
      throw new CalendarProviderError(
        "CalDAV credentials are missing. Reconnect this calendar.",
      );
    }
    return { credentials, refreshedEncrypted: null };
  }

  const expired = isAccessTokenExpired(credentials, now);
  if (credentials.accessToken && !expired) {
    return { credentials, refreshedEncrypted: null };
  }

  if (!credentials.refreshToken) {
    throw new CalendarProviderError(
      "Calendar access expired and no refresh token is available. Reconnect this calendar.",
    );
  }

  const refreshed = await refreshCalendarOAuthToken(provider, {
    refreshToken: credentials.refreshToken,
    env,
    fetchImpl,
    now: now.getTime(),
    timeoutMs,
  });

  const next: CalendarCredentials = {
    ...credentials,
    accessToken: refreshed.accessToken,
    refreshToken: refreshed.refreshToken ?? credentials.refreshToken,
    tokenType: refreshed.tokenType ?? credentials.tokenType,
    scope: refreshed.scope ?? credentials.scope,
  };
  if (refreshed.expiresAt !== undefined) {
    next.expiresAt = refreshed.expiresAt;
  } else {
    delete next.expiresAt;
  }

  return {
    credentials: next,
    refreshedEncrypted: encryptCalendarCredentials(next, { env }),
  };
}

function authHeaders(
  provider: CalendarProvider,
  credentials: CalendarCredentials,
): Record<string, string> {
  if (provider === "caldav") {
    return {
      Authorization: buildBasicAuthHeader(
        credentials.username ?? "",
        credentials.password ?? "",
      ),
    };
  }
  return { Authorization: `Bearer ${credentials.accessToken ?? ""}` };
}

async function runRemoteOperation(
  connection: CalendarConnection,
  credentials: CalendarCredentials,
  op: PlannedOperation,
  ctx: RemoteOperationContext,
): Promise<string> {
  const provider = connection.provider;
  const auth = authHeaders(provider, credentials);

  if (provider === "google") {
    const calendarId = connection.calendar_id?.trim() || "primary";
    if (op.kind === "create") {
      const response = await providerRequest(
        ctx,
        buildGoogleCalendarEventsUrl(calendarId),
        {
          method: "POST",
          headers: {
            ...auth,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(buildGoogleEventPayload(op.event)),
        },
      );
      if (!response.ok) {
        throw new CalendarProviderError(
          `Google Calendar API returned status ${response.status}.`,
          response.status,
        );
      }
      return extractProviderEventId(response, "Google Calendar");
    }

    if (op.kind === "update") {
      const response = await providerRequest(
        ctx,
        buildGoogleCalendarEventsUrl(calendarId, op.providerEventId),
        {
          method: "PATCH",
          headers: {
            ...auth,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(buildGoogleEventPayload(op.event)),
        },
      );
      if (!response.ok) {
        throw new CalendarProviderError(
          `Google Calendar API returned status ${response.status}.`,
          response.status,
        );
      }
      await consumeResponse(response);
      return op.providerEventId;
    }

    const response = await providerRequest(
      ctx,
      buildGoogleCalendarEventsUrl(calendarId, op.providerEventId),
      { method: "DELETE", headers: auth },
    );
    if (response.ok || response.status === 404 || response.status === 410) {
      await consumeResponse(response);
      return op.providerEventId;
    }
    throw new CalendarProviderError(
      `Google Calendar API returned status ${response.status}.`,
      response.status,
    );
  }

  if (provider === "microsoft") {
    const calendarId = connection.calendar_id?.trim() || "primary";
    if (op.kind === "create") {
      const response = await providerRequest(
        ctx,
        buildMicrosoftCalendarEventsUrl(calendarId),
        {
          method: "POST",
          headers: {
            ...auth,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(buildMicrosoftEventPayload(op.event)),
        },
      );
      if (!response.ok) {
        throw new CalendarProviderError(
          `Microsoft Graph returned status ${response.status}.`,
          response.status,
        );
      }
      return extractProviderEventId(response, "Microsoft Graph");
    }

    if (op.kind === "update") {
      const response = await providerRequest(
        ctx,
        buildMicrosoftCalendarEventsUrl(calendarId, op.providerEventId),
        {
          method: "PATCH",
          headers: {
            ...auth,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(buildMicrosoftEventPayload(op.event)),
        },
      );
      if (!response.ok) {
        throw new CalendarProviderError(
          `Microsoft Graph returned status ${response.status}.`,
          response.status,
        );
      }
      await consumeResponse(response);
      return op.providerEventId;
    }

    const response = await providerRequest(
      ctx,
      buildMicrosoftCalendarEventsUrl(calendarId, op.providerEventId),
      { method: "DELETE", headers: auth },
    );
    if (response.ok || response.status === 404 || response.status === 410) {
      await consumeResponse(response);
      return op.providerEventId;
    }
    throw new CalendarProviderError(
      `Microsoft Graph returned status ${response.status}.`,
      response.status,
    );
  }

  // CalDAV
  const urlValidation = validateCalDavUrl(connection.calendar_url);
  if (!urlValidation.ok) {
    throw new CalendarProviderError(urlValidation.error);
  }
  const calendarUrl = urlValidation.value;

  if (op.kind === "create" || op.kind === "update") {
    let eventUrl: string;
    if (op.kind === "create") {
      eventUrl = resolveCalDavEventUrl(calendarUrl, op.event.contestKey);
    } else {
      if (!isCalDavEventUrlForCalendar(op.providerEventId, calendarUrl)) {
        throw new CalendarProviderError("Stored CalDAV event URL is invalid.");
      }
      eventUrl = op.providerEventId;
    }

    const response = await providerRequest(ctx, eventUrl, {
      method: "PUT",
      headers: {
        ...auth,
        "Content-Type": "text/calendar; charset=utf-8",
        Accept: "text/calendar, */*",
      },
      body: buildCalendarEventIcs(op.event, {
        stamp: ctx.now.toISOString(),
      }),
    });
    if (!response.ok) {
      throw new CalendarProviderError(
        `CalDAV server returned status ${response.status}.`,
        response.status,
      );
    }
    await consumeResponse(response);
    return eventUrl;
  }

  if (!isCalDavEventUrlForCalendar(op.providerEventId, calendarUrl)) {
    throw new CalendarProviderError("Stored CalDAV event URL is invalid.");
  }
  const response = await providerRequest(ctx, op.providerEventId, {
    method: "DELETE",
    headers: auth,
  });
  if (response.ok || response.status === 404 || response.status === 410) {
    await consumeResponse(response);
    return op.providerEventId;
  }
  throw new CalendarProviderError(
    `CalDAV server returned status ${response.status}.`,
    response.status,
  );
}

export async function syncConnection(
  connection: CalendarConnection,
  deps: CalendarSyncDeps = {},
): Promise<CalendarSyncResult> {
  const env = deps.env ?? process.env;
  const rawNow = deps.now !== undefined ? toMillis(deps.now) : Date.now();
  const now = new Date(Number.isFinite(rawNow) ? rawNow : Date.now());
  const fetchImpl = maybeFetch(deps.fetch);
  const timeoutMs = deps.timeoutMs ?? CALENDAR_FETCH_TIMEOUT_MS;
  const errors: string[] = [];
  let created = 0;
  let updated = 0;
  let deleted = 0;
  let failed = 0;
  let store: CalendarSyncStore | null = deps.store ?? null;
  const getStore = (): CalendarSyncStore => {
    if (!store) store = createPgCalendarSyncStore();
    return store;
  };

  try {
    if (!isCalendarProvider(connection.provider)) {
      throw new CalendarProviderError("Unsupported calendar provider.");
    }

    const credentials = decryptCalendarCredentials(
      connection.encrypted_credentials,
      { env },
    );
    const resolved = await resolveRemoteCredentials({
      provider: connection.provider,
      credentials,
      fetchImpl,
      env,
      now,
      timeoutMs,
    });

    const activeStore = getStore();
    if (resolved.refreshedEncrypted) {
      await activeStore.saveEncryptedCredentials(
        connection.id,
        resolved.refreshedEncrypted,
      );
    }

    const getContests = deps.getContests ?? defaultGetContests;
    const contests = await getContests();
    const desiredEvents = buildDesiredCalendarEvents(contests, {
      syncPlatforms: connection.sync_platforms ?? [],
      syncDays: connection.sync_days ?? DEFAULT_CALENDAR_SYNC_DAYS,
      now,
    });
    const syncedRows = await activeStore.loadSyncedEvents(connection.id);
    const plan = planCalendarSync(desiredEvents, syncedRows);

    const operations: PlannedOperation[] = [
      ...plan.creates
        .slice(0, CALENDAR_SYNC_CREATE_CAP)
        .map((event): PlannedOperation => ({ kind: "create", event })),
      ...plan.updates
        .slice(0, CALENDAR_SYNC_UPDATE_CAP)
        .map(
          (update): PlannedOperation => ({
            kind: "update",
            event: update.event,
            providerEventId: update.providerEventId,
          }),
        ),
      ...plan.deletes
        .slice(0, CALENDAR_SYNC_DELETE_CAP)
        .map(
          (deletion): PlannedOperation => ({
            kind: "delete",
            contestKey: deletion.contestKey,
            providerEventId: deletion.providerEventId,
          }),
        ),
    ];

    const ctx: RemoteOperationContext = { fetchImpl, timeoutMs, now };
    await runWithConcurrency(
      operations,
      CALENDAR_SYNC_CONCURRENCY,
      async (op) => {
        try {
          const providerEventId = await runRemoteOperation(
            connection,
            resolved.credentials,
            op,
            ctx,
          );
          if (op.kind === "create") {
            await activeStore.upsertSyncedEvent({
              connectionId: connection.id,
              contestKey: op.event.contestKey,
              providerEventId,
              fingerprint: op.event.fingerprint,
              syncedAt: now,
            });
            created += 1;
          } else if (op.kind === "update") {
            await activeStore.upsertSyncedEvent({
              connectionId: connection.id,
              contestKey: op.event.contestKey,
              providerEventId,
              fingerprint: op.event.fingerprint,
              syncedAt: now,
            });
            updated += 1;
          } else {
            await activeStore.deleteSyncedEvent(
              connection.id,
              op.contestKey,
            );
            deleted += 1;
          }
        } catch (error) {
          failed += 1;
          const label =
            op.kind === "delete" ? op.contestKey : op.event.contestKey;
          const message = `${op.kind} ${label} failed: ${sanitizeCalendarError(error)}`;
          if (errors.length < 20) errors.push(message);
        }
      },
    );

    const lastError =
      failed > 0
        ? sanitizeCalendarError(errors[0] ?? "One or more calendar operations failed.")
        : null;
    try {
      await activeStore.markConnectionSynced(connection.id, now, lastError);
    } catch (error) {
      failed += 1;
      const message = sanitizeCalendarError(error);
      if (errors.length < 20) errors.push(message);
    }
  } catch (error) {
    failed += 1;
    const message = sanitizeCalendarError(error);
    if (errors.length < 20) errors.push(message);
    try {
      await getStore().markConnectionError(connection.id, message);
    } catch {
      // Best effort; the connection row may not be reachable.
    }
  }

  const result: CalendarSyncResult = { created, updated, deleted, failed };
  if (errors.length > 0) result.errors = errors.slice(0, 20);
  return result;
}

export interface TrackedDeletionResult {
  deleted: number;
  failed: number;
  errors?: string[];
}

export async function removeTrackedCalendarEvents(
  connection: CalendarConnection,
  rows: readonly SyncedEventRow[],
  deps: CalendarSyncDeps = {},
): Promise<TrackedDeletionResult> {
  const targets = rows.slice(0, CALENDAR_SYNC_DELETE_CAP);
  if (targets.length === 0) return { deleted: 0, failed: 0 };

  const env = deps.env ?? process.env;
  const rawNow = deps.now !== undefined ? toMillis(deps.now) : Date.now();
  const now = new Date(Number.isFinite(rawNow) ? rawNow : Date.now());
  const fetchImpl = maybeFetch(deps.fetch);
  const timeoutMs = deps.timeoutMs ?? CALENDAR_FETCH_TIMEOUT_MS;
  const errors: string[] = [];
  let deleted = 0;
  let failed = 0;

  try {
    if (!isCalendarProvider(connection.provider)) {
      throw new CalendarProviderError("Unsupported calendar provider.");
    }
    const credentials = decryptCalendarCredentials(
      connection.encrypted_credentials,
      { env },
    );
    const resolved = await resolveRemoteCredentials({
      provider: connection.provider,
      credentials,
      fetchImpl,
      env,
      now,
      timeoutMs,
    });
    const ctx: RemoteOperationContext = { fetchImpl, timeoutMs, now };
    await runWithConcurrency(
      targets,
      CALENDAR_SYNC_CONCURRENCY,
      async (row) => {
        try {
          await runRemoteOperation(
            connection,
            resolved.credentials,
            {
              kind: "delete",
              contestKey: row.contest_key,
              providerEventId: row.provider_event_id,
            },
            ctx,
          );
          deleted += 1;
        } catch (error) {
          failed += 1;
          if (errors.length < 20) errors.push(sanitizeCalendarError(error));
        }
      },
    );
  } catch (error) {
    failed += targets.length;
    if (errors.length < 20) errors.push(sanitizeCalendarError(error));
  }

  const result: TrackedDeletionResult = { deleted, failed };
  if (errors.length > 0) result.errors = errors.slice(0, 20);
  return result;
}

// ---------------------------------------------------------------------------
// Best-effort account profile lookup
// ---------------------------------------------------------------------------

function cleanAccountEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > CALENDAR_ACCOUNT_EMAIL_MAX_LENGTH) return null;
  if (/[\r\n]/.test(trimmed)) return null;
  return trimmed;
}

export async function fetchCalendarAccountProfile(
  provider: "google" | "microsoft",
  accessToken: string,
  options: { fetchImpl?: FetchLike; timeoutMs?: number } = {},
): Promise<{ accountEmail: string | null; calendarId: string }> {
  const fallback = { accountEmail: null, calendarId: "primary" };
  if (!accessToken) return fallback;

  try {
    const fetchImpl = maybeFetch(options.fetchImpl);
    const timeoutMs = options.timeoutMs ?? CALDAV_TEST_TIMEOUT_MS;
    if (provider === "google") {
      const response = await fetchWithCalendarTimeout(
        fetchImpl,
        GOOGLE_USERINFO_URL,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: "application/json",
          },
        },
        timeoutMs,
      );
      if (!response.ok) return fallback;
      const data: unknown = await response.json();
      const email =
        data && typeof data === "object"
          ? cleanAccountEmail((data as { email?: unknown }).email)
          : null;
      return { accountEmail: email, calendarId: "primary" };
    }

    const response = await fetchWithCalendarTimeout(
      fetchImpl,
      `${MICROSOFT_GRAPH_BASE}/me`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
      },
      timeoutMs,
    );
    if (!response.ok) return fallback;
    const data: unknown = await response.json();
    let email: string | null = null;
    if (data && typeof data === "object") {
      const candidate = data as { mail?: unknown; userPrincipalName?: unknown };
      email =
        cleanAccountEmail(candidate.mail) ??
        cleanAccountEmail(candidate.userPrincipalName);
    }
    return { accountEmail: email, calendarId: "primary" };
  } catch {
    return fallback;
  }
}
