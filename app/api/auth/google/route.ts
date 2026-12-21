import { NextResponse } from "next/server";
import { appUrl, siteUrl } from "@/lib/alerts";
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

export const dynamic = "force-dynamic";

export async function GET() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!googleAuthConfigured() || !clientId) {
    return NextResponse.redirect(appUrl("/login?error=google_unavailable"), 302);
  }

  const redirectUri = resolveGoogleRedirectUri(siteUrl());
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
