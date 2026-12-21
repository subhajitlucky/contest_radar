import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { buildAutopilotForUser, optionsFromRequest } from "@/lib/autopilotServer";
import { isDatabaseConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return json({ ok: false, error: "Accounts are not configured." }, 503);
  }
  const user = await getSessionUser();
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  try {
    const plan = await buildAutopilotForUser(user.id, optionsFromRequest(request));
    return json({ ok: true, plan });
  } catch (error) {
    console.error(
      "[calendar/autopilot] GET failed:",
      error instanceof Error ? error.message : error
    );
    return json({ ok: false, error: "Could not build the calendar autopilot plan." }, 500);
  }
}
