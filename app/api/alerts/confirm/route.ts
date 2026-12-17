import { NextRequest, NextResponse } from "next/server";
import { renderActionForm } from "@/lib/actionForm";
import { appUrl } from "@/lib/alerts";
import { getPool, isDatabaseConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

function htmlResponse(body: string): NextResponse {
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function readToken(request: NextRequest): Promise<string> {
  const contentType = request.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { token?: unknown };
      return typeof body.token === "string" ? body.token : "";
    }

    const form = await request.formData();
    const token = form.get("token");
    return typeof token === "string" ? token : "";
  } catch {
    return "";
  }
}

export async function GET(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.redirect(appUrl("/alerts?error=db"));
  }

  const token = request.nextUrl.searchParams.get("token");
  if (!token) {
    return NextResponse.redirect(appUrl("/alerts?error=token"));
  }

  return htmlResponse(
    renderActionForm({
      title: "Confirm ContestRadar alerts",
      message: "Click the button below to confirm your ContestRadar alert preferences.",
      action: "/api/alerts/confirm",
      token,
      buttonLabel: "Confirm alerts",
    })
  );
}

export async function POST(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.redirect(appUrl("/alerts?error=db"), 303);
  }

  const token = await readToken(request);
  if (!token) {
    return NextResponse.redirect(appUrl("/alerts?error=token"), 303);
  }

  const result = await getPool().query(
    `UPDATE alert_subscriptions
     SET
       confirmed = TRUE,
       platforms = CASE
         WHEN pending_confirm_token = $1 THEN COALESCE(pending_platforms, platforms)
         ELSE platforms
       END,
       lead_minutes = CASE
         WHEN pending_confirm_token = $1 THEN COALESCE(pending_lead_minutes, lead_minutes)
         ELSE lead_minutes
       END,
       platform_lead_minutes = CASE
         WHEN pending_confirm_token = $1 THEN COALESCE(pending_platform_lead_minutes, platform_lead_minutes)
         ELSE platform_lead_minutes
       END,
       reminder_offsets_minutes = CASE
         WHEN pending_confirm_token = $1 THEN COALESCE(pending_reminder_offsets_minutes, reminder_offsets_minutes)
         ELSE reminder_offsets_minutes
       END,
       digest_enabled = CASE
         WHEN pending_confirm_token = $1 THEN COALESCE(pending_digest_enabled, digest_enabled)
         ELSE digest_enabled
       END,
       confirm_token = CASE
         WHEN confirm_token = $1 THEN NULL
         ELSE confirm_token
       END,
       pending_platforms = CASE
         WHEN pending_confirm_token = $1 THEN NULL
         ELSE pending_platforms
       END,
       pending_lead_minutes = CASE
         WHEN pending_confirm_token = $1 THEN NULL
         ELSE pending_lead_minutes
       END,
       pending_platform_lead_minutes = CASE
         WHEN pending_confirm_token = $1 THEN NULL
         ELSE pending_platform_lead_minutes
       END,
       pending_reminder_offsets_minutes = CASE
         WHEN pending_confirm_token = $1 THEN NULL
         ELSE pending_reminder_offsets_minutes
       END,
       pending_digest_enabled = CASE
         WHEN pending_confirm_token = $1 THEN NULL
         ELSE pending_digest_enabled
       END,
       pending_confirm_token = CASE
         WHEN pending_confirm_token = $1 THEN NULL
         ELSE pending_confirm_token
       END,
       pending_created_at = CASE
         WHEN pending_confirm_token = $1 THEN NULL
         ELSE pending_created_at
       END
     WHERE confirm_token = $1 OR pending_confirm_token = $1
     RETURNING id`,
    [token]
  );

  return NextResponse.redirect(
    appUrl(result.rowCount ? "/alerts?confirmed=1" : "/alerts?error=token"),
    303
  );
}
