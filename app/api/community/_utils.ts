import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  VOTER_COOKIE,
  resolveVoterIdentity,
} from "@/lib/community";
import {
  rateLimit,
  rateLimitResponse,
} from "@/lib/rateLimit";
import { hasValidBearerToken } from "@/lib/secureCompare";

export const COMMUNITY_NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

export function jsonNoStore(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: COMMUNITY_NO_STORE_HEADERS,
  });
}

export function withVoterCookie(
  response: NextResponse,
  cookieValue: string | null,
): NextResponse {
  if (cookieValue) {
    response.cookies.set(VOTER_COOKIE, cookieValue, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 365 * 24 * 60 * 60,
    });
  }
  return response;
}

export function jsonWithVoter(
  body: unknown,
  status: number,
  cookieValue: string | null,
): NextResponse {
  return withVoterCookie(jsonNoStore(body, status), cookieValue);
}

export function communityUnavailable(): NextResponse {
  return jsonNoStore(
    {
      ok: false,
      error: "Community board is temporarily unavailable. Try again soon.",
    },
    503,
  );
}

export function invalidOrigin(): NextResponse {
  return jsonNoStore({ ok: false, error: "Invalid request origin." }, 403);
}

export function contestNotFound(): NextResponse {
  return jsonNoStore({ ok: false, error: "Contest not found." }, 404);
}

export function logCommunityRouteError(scope: string, error: unknown): void {
  console.error(
    `[${scope}] failed:`,
    error instanceof Error ? error.message : error,
  );
}

export async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function resolveRequestVoter(
  request: NextRequest,
): Promise<{ voterKey: string; setCookieValue: string | null; isAnon: boolean }> {
  let userId: string | null = null;
  try {
    const user = await getSessionUser();
    userId = user?.id ?? null;
  } catch {
    userId = null;
  }

  const identity = resolveVoterIdentity({
    userId,
    cookieValue: request.cookies.get(VOTER_COOKIE)?.value ?? null,
    freshUuid: randomUUID(),
  });

  return {
    voterKey: identity.voterKey,
    setCookieValue: identity.setCookie ? identity.cookieValue : null,
    isAnon: identity.isAnon,
  };
}

export function moderationGuard(request: NextRequest): NextResponse | null {
  const token = process.env.COMMUNITY_MODERATION_TOKEN?.trim();
  if (!token) {
    return jsonNoStore(
      {
        ok: false,
        error: "Moderation is not configured on this deployment.",
      },
      503,
    );
  }

  if (!hasValidBearerToken(request.headers.get("authorization"), token)) {
    return jsonNoStore({ ok: false, error: "Unauthorized." }, 401);
  }

  return null;
}

export async function enforceCommunityRateLimit(
  scope: string,
  identifier: string,
  limit: number,
  windowSeconds: number,
): Promise<NextResponse | null> {
  try {
    const result = await rateLimit(scope, identifier, limit, windowSeconds);
    return result.ok ? null : rateLimitResponse(result);
  } catch (error) {
    // Rate-limit storage outages should not take down the public board.
    logCommunityRouteError(`community/rate-limit/${scope}`, error);
    return null;
  }
}
