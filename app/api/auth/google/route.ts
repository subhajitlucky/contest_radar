import { NextRequest, NextResponse } from "next/server";
import {
  GOOGLE_OAUTH_COOKIE,
  GOOGLE_OAUTH_COOKIE_MAX_AGE_SECONDS,
  buildGoogleAuthUrl,
  createOAuthState,
  createPkcePair,
  encodeOAuthCookie,
  googleAuthCookieOptions,
  googleAuthConfigured,
  resolveGoogleRedirectUri,
} from "@/lib/googleAuth";
import { requestOrigin } from "@/lib/requestOrigin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const origin = requestOrigin(request);
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!googleAuthConfigured() || !clientId) {
    return NextResponse.redirect(new URL("/login?error=google_unavailable", origin), 302);
  }

  const redirectUri = resolveGoogleRedirectUri(origin);
  const state = createOAuthState();
  const { verifier, challenge } = createPkcePair();

  const response = NextResponse.redirect(
    buildGoogleAuthUrl({
      clientId,
      redirectUri,
      state,
      codeChallenge: challenge,
    }),
    302,
  );
  response.cookies.set(
    GOOGLE_OAUTH_COOKIE,
    encodeOAuthCookie({ state, codeVerifier: verifier, redirectUri }),
    googleAuthCookieOptions(GOOGLE_OAUTH_COOKIE_MAX_AGE_SECONDS),
  );
  return response;
}
