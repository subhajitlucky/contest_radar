import { NextRequest, NextResponse } from "next/server";
import { appUrl } from "@/lib/alerts";
import { getSessionUser } from "@/lib/auth";
import {
  buildCalendarAuthorizationUrl,
  buildCalendarRedirectUri,
  createOAuthStateToken,
  getCalendarProviderConfig,
  OAUTH_STATE_COOKIE,
  OAUTH_STATE_TTL_SECONDS,
  sanitizeCalendarError,
} from "@/lib/calendarSync";

export const dynamic = "force-dynamic";

function redirectNoStore(url: URL) {
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider } = await params;
  if (provider !== "google" && provider !== "microsoft") {
    return NextResponse.json(
      { ok: false, error: "Unsupported calendar provider." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const user = await getSessionUser();
  if (!user) {
    return redirectNoStore(new URL(appUrl("/login")));
  }

  const configured = getCalendarProviderConfig();
  if (!configured[provider]) {
    return redirectNoStore(
      new URL(appUrl(`/calendar?sync=unconfigured&provider=${provider}`)),
    );
  }

  try {
    const state = createOAuthStateToken({ userId: user.id, provider });
    const redirectUri = buildCalendarRedirectUri(provider);
    const authorizationUrl = buildCalendarAuthorizationUrl(provider, {
      state,
      redirectUri,
    });
    const response = redirectNoStore(new URL(authorizationUrl));
    response.cookies.set({
      name: OAUTH_STATE_COOKIE,
      value: state,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: OAUTH_STATE_TTL_SECONDS,
    });
    return response;
  } catch (error) {
    console.error(
      "[calendar/oauth/start] failed:",
      sanitizeCalendarError(error),
    );
    return redirectNoStore(
      new URL(
        appUrl(`/calendar?sync=error&provider=${provider}&reason=config`),
      ),
    );
  }
}
