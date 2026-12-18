import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/db";
import { getWeeklyBriefForUser } from "@/lib/agentBrief";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ok: false, error: "Accounts are not configured." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const brief = await getWeeklyBriefForUser(user.id);
    return NextResponse.json({ ok: true, brief }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/agent/brief] failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: "Could not build weekly brief." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
