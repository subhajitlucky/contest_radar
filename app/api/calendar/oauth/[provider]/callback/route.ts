import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { appUrl } from "@/lib/alerts";
import { getSessionUser } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import {
  CALENDAR_SYNC_MAX_CONNECTIONS_PER_USER,
  buildCalendarRedirectUri,
  encryptCalendarCredentials,
  exchangeCalendarOAuthCode,
  fetchCalendarAccountProfile,
  getCalendarProviderConfig,
  isMissingCalendarSyncSchemaError,
  OAUTH_STATE_COOKIE,
  sanitizeCalendarError,
  verifyOAuthStateToken,
} from "@/lib/calendarSync";
import { secureEquals } from "@/lib/secureCompare";

export const dynamic = "force-dynamic";

function clearStateCookie(response: NextResponse) {
  response.cookies.set({
    name: OAUTH_STATE_COOKIE,
    value: "",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

function calendarRedirect(
  request: NextRequest,
  params: Record<string, string>,
  clearCookie = true,
) {
  void request;
  const query = new URLSearchParams(params).toString();
  const url = new URL(appUrl(query ? `/calendar?${query}` : "/calendar"));
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "no-store");
  if (clearCookie) clearStateCookie(response);
  return response;
}

function safeProviderErrorReason(error: string | null): string {
  return error === "access_denied" ? "access_denied" : "oauth_error";
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider: rawProvider } = await params;
  if (rawProvider !== "google" && rawProvider !== "microsoft") {
    return calendarRedirect(
      request,
      { sync: "error", provider: "unknown", reason: "invalid_provider" },
      false,
    );
  }
  const provider = rawProvider;

  const providerError = request.nextUrl.searchParams.get("error");
  if (providerError) {
    return calendarRedirect(request, {
      sync: "error",
      provider,
      reason: safeProviderErrorReason(providerError),
    });
  }

  if (!getCalendarProviderConfig()[provider]) {
    return calendarRedirect(request, {
      sync: "error",
      provider,
      reason: "unconfigured",
    });
  }

  if (!isDatabaseConfigured()) {
    return calendarRedirect(request, {
      sync: "error",
      provider,
      reason: "unavailable",
    });
  }

  const code = request.nextUrl.searchParams.get("code")?.trim() ?? "";
  const state = request.nextUrl.searchParams.get("state") ?? "";
  const cookieState = request.cookies.get(OAUTH_STATE_COOKIE)?.value ?? "";

  if (!code) {
    return calendarRedirect(request, {
      sync: "error",
      provider,
      reason: "missing_code",
    });
  }
  if (!state || !cookieState || !secureEquals(state, cookieState)) {
    return calendarRedirect(request, {
      sync: "error",
      provider,
      reason: "invalid_state",
    });
  }

  let verified: ReturnType<typeof verifyOAuthStateToken>;
  try {
    verified = verifyOAuthStateToken(state, { expectedProvider: provider });
  } catch (error) {
    console.error(
      "[calendar/oauth/callback] state verification failed:",
      sanitizeCalendarError(error),
    );
    return calendarRedirect(request, {
      sync: "error",
      provider,
      reason: "config",
    });
  }

  if (!verified.ok) {
    const reason =
      verified.reason === "expired" ? "state_expired" : "invalid_state";
    return calendarRedirect(request, {
      sync: "error",
      provider,
      reason,
    });
  }

  const user = await getSessionUser();
  if (!user || String(user.id) !== verified.payload.userId) {
    return calendarRedirect(request, {
      sync: "error",
      provider,
      reason: "session_mismatch",
    });
  }

  try {
    const redirectUri = buildCalendarRedirectUri(provider);
    const tokens = await exchangeCalendarOAuthCode(provider, {
      code,
      redirectUri,
      now: new Date(),
    });
    const profile = await fetchCalendarAccountProfile(
      provider,
      tokens.accessToken,
    );
    const encryptedCredentials = encryptCalendarCredentials({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
      tokenType: tokens.tokenType,
      scope: tokens.scope,
    });
    const id = randomUUID();
    const label =
      provider === "google" ? "Google Calendar" : "Microsoft Outlook";
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const userLock = await client.query<{ id: string }>(
        "SELECT id FROM users WHERE id = $1 FOR UPDATE",
        [user.id],
      );
      if ((userLock.rowCount ?? 0) === 0) {
        await client.query("ROLLBACK");
        return calendarRedirect(request, {
          sync: "error",
          provider,
          reason: "session_mismatch",
        });
      }
      const countResult = await client.query<{ count: number }>(
        "SELECT COUNT(*)::int AS count FROM calendar_connections WHERE user_id = $1",
        [user.id],
      );
      if ((countResult.rows[0]?.count ?? 0) >= CALENDAR_SYNC_MAX_CONNECTIONS_PER_USER) {
        await client.query("ROLLBACK");
        return calendarRedirect(request, {
          sync: "error",
          provider,
          reason: "limit",
        });
      }
      await client.query(
        `INSERT INTO calendar_connections
           (id, user_id, provider, label, account_email, encrypted_credentials,
            calendar_id, sync_platforms, sync_days, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, '{}'::TEXT[], 30, TRUE)`,
        [
          id,
          user.id,
          provider,
          label,
          profile.accountEmail,
          encryptedCredentials,
          profile.calendarId || "primary",
        ],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
    return calendarRedirect(request, {
      sync: "connected",
      provider,
    });
  } catch (error) {
    if (isMissingCalendarSyncSchemaError(error)) {
      console.error(
        "[calendar/oauth/callback] schema missing:",
        sanitizeCalendarError(error),
      );
      return calendarRedirect(request, {
        sync: "error",
        provider,
        reason: "unavailable",
      });
    }
    console.error(
      "[calendar/oauth/callback] failed:",
      sanitizeCalendarError(error),
    );
    return calendarRedirect(request, {
      sync: "error",
      provider,
      reason: "token_exchange_failed",
    });
  }
}
