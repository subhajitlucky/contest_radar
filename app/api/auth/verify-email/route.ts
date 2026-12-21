import { NextRequest, NextResponse } from "next/server";
import { appUrl } from "@/lib/alerts";
import {
  SIGNUP_BINDING_COOKIE,
  verifyPendingPasswordSignup,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  if (!token) {
    return NextResponse.redirect(appUrl("/login?error=token"));
  }

  const bindingSecret = request.cookies.get(SIGNUP_BINDING_COOKIE)?.value ?? null;
  try {
    const result = await verifyPendingPasswordSignup(token, bindingSecret);
    if (!result.ok) {
      const code = result.reason === "binding" ? "signup_browser" : "expired";
      return NextResponse.redirect(appUrl(`/login?error=${code}`));
    }
    return NextResponse.redirect(appUrl("/dashboard?login=verified"));
  } catch (error) {
    console.error(
      "[auth/verify-email] failed:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.redirect(appUrl("/login?error=failed"));
  }
}
