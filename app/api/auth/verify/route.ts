import { NextRequest, NextResponse } from "next/server";
import { appUrl } from "@/lib/alerts";
import { verifyMagicLink } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");

  if (!token) {
    return NextResponse.redirect(appUrl("/login?error=token"));
  }

  try {
    const user = await verifyMagicLink(token);
    if (!user) {
      return NextResponse.redirect(appUrl("/login?error=expired"));
    }

    return NextResponse.redirect(appUrl("/dashboard?login=1"));
  } catch (error) {
    console.error("[auth/verify] failed:", error);
    return NextResponse.redirect(appUrl("/login?error=failed"));
  }
}
