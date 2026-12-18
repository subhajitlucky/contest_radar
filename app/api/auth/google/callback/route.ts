import { NextRequest, NextResponse } from "next/server";
import { createSession } from "@/lib/auth";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import {
  GOOGLE_OAUTH_COOKIE,
  GOOGLE_TOKEN_ENDPOINT,
  GOOGLE_USERINFO_ENDPOINT,
  decodeOAuthCookie,
  googleAuthConfigured,
  googleAuthCookieOptions,
  parseGoogleUserInfo,
  statesMatch,
} from "@/lib/googleAuth";
import { requestOrigin } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

function clearOAuthCookie(response: NextResponse): void {
  response.cookies.set(GOOGLE_OAUTH_COOKIE, "", {
    ...googleAuthCookieOptions(0),
    maxAge: 0,
  });
}

function loginError(request: NextRequest, code: string): NextResponse {
  const response = NextResponse.redirect(
    new URL(`/login?error=${encodeURIComponent(code)}`, requestOrigin(request)),
    302,
  );
  clearOAuthCookie(response);
  return response;
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  return (error as { code?: unknown }).code === "23505";
}

async function findOrCreateGoogleUser(
  sub: string,
  email: string,
): Promise<{ id: string; email: string } | null> {
  const pool = getPool();
  const existingBySub = await pool.query<{ id: string; email: string }>(
    "SELECT id, email FROM users WHERE google_sub = $1 ORDER BY id LIMIT 1",
    [sub],
  );
  if (existingBySub.rows[0]) {
    await pool.query("UPDATE users SET last_login_at = NOW() WHERE id = $1", [
      existingBySub.rows[0].id,
    ]);
    return existingBySub.rows[0];
  }

  const existingByEmail = await pool.query<{
    id: string;
    email: string;
    google_sub: string | null;
  }>("SELECT id, email, google_sub FROM users WHERE email = $1", [email]);
  if (existingByEmail.rows[0]) {
    const user = existingByEmail.rows[0];
    if (!user.google_sub) {
      await pool.query(
        "UPDATE users SET google_sub = $2, last_login_at = NOW() WHERE id = $1",
        [user.id, sub],
      );
    } else {
      await pool.query("UPDATE users SET last_login_at = NOW() WHERE id = $1", [user.id]);
    }
    return { id: user.id, email: user.email };
  }

  try {
    const inserted = await pool.query<{ id: string; email: string }>(
      `INSERT INTO users (email, google_sub, last_login_at)
       VALUES ($1, $2, NOW())
       RETURNING id, email`,
      [email, sub],
    );
    return inserted.rows[0];
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const retry = await pool.query<{ id: string; email: string }>(
      `SELECT id, email FROM users
        WHERE google_sub = $1 OR email = $2
        ORDER BY (google_sub = $1) DESC
        LIMIT 1`,
      [sub, email],
    );
    if (!retry.rows[0]) return null;
    await pool.query(
      `UPDATE users
          SET google_sub = COALESCE(google_sub, $2), last_login_at = NOW()
        WHERE id = $1`,
      [retry.rows[0].id, sub],
    );
    return retry.rows[0];
  }
}

export async function GET(request: NextRequest) {
  if (!googleAuthConfigured()) return loginError(request, "google_unavailable");
  if (!isDatabaseConfigured()) return loginError(request, "google_failed");

  const params = request.nextUrl.searchParams;
  if (params.get("error")) return loginError(request, "google_cancelled");

  const code = params.get("code")?.trim() ?? "";
  const state = params.get("state");
  const context = decodeOAuthCookie(request.cookies.get(GOOGLE_OAUTH_COOKIE)?.value);
  if (!code || !context || !statesMatch(context.state, state)) {
    return loginError(request, "google_failed");
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return loginError(request, "google_unavailable");

  let info: { sub: string; email: string };
  try {
    const tokenResponse = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: context.redirectUri,
        grant_type: "authorization_code",
        code_verifier: context.codeVerifier,
      }).toString(),
      signal: AbortSignal.timeout(12_000),
    });
    if (!tokenResponse.ok) {
      console.error(`[auth/google] token exchange failed with HTTP ${tokenResponse.status}`);
      return loginError(request, "google_failed");
    }
    const tokenPayload = (await tokenResponse.json()) as { access_token?: unknown };
    if (typeof tokenPayload.access_token !== "string" || !tokenPayload.access_token) {
      return loginError(request, "google_failed");
    }

    const userInfoResponse = await fetch(GOOGLE_USERINFO_ENDPOINT, {
      headers: {
        Authorization: `Bearer ${tokenPayload.access_token}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!userInfoResponse.ok) {
      console.error(`[auth/google] userinfo failed with HTTP ${userInfoResponse.status}`);
      return loginError(request, "google_failed");
    }
    const parsed = parseGoogleUserInfo(await userInfoResponse.json());
    if (!parsed.ok) {
      return loginError(
        request,
        parsed.reason === "unverified" ? "google_email_unverified" : "google_failed",
      );
    }
    info = parsed.value;
  } catch (error) {
    console.error(
      "[auth/google] exchange failed:",
      error instanceof Error ? error.message : error,
    );
    return loginError(request, "google_failed");
  }

  try {
    const user = await findOrCreateGoogleUser(info.sub, info.email);
    if (!user) return loginError(request, "google_failed");
    await createSession(String(user.id));

    const response = NextResponse.redirect(
      new URL("/dashboard?login=google", requestOrigin(request)),
      302,
    );
    clearOAuthCookie(response);
    return response;
  } catch (error) {
    console.error(
      "[auth/google] account link failed:",
      error instanceof Error ? error.message : error,
    );
    return loginError(request, "google_failed");
  }
}
