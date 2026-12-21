import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { buildAutopilotIcs } from "@/lib/autopilot";
import { buildAutopilotForUser, optionsFromRequest } from "@/lib/autopilotServer";
import { isDatabaseConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: "Accounts are not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Sign in first." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }
  try {
    const plan = await buildAutopilotForUser(user.id, optionsFromRequest(request));
    const ics = buildAutopilotIcs(plan, new Date());
    return new NextResponse(ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'attachment; filename="contestradar-autopilot.ics"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error(
      "[calendar/autopilot.ics] GET failed:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { ok: false, error: "Could not export the calendar autopilot plan." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
