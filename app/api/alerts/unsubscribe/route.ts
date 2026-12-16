import { NextRequest, NextResponse } from "next/server";
import { renderActionForm } from "@/lib/actionForm";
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
    return NextResponse.redirect(new URL("/alerts?error=db", request.url));
  }

  const token = request.nextUrl.searchParams.get("token");
  if (!token) {
    return NextResponse.redirect(new URL("/alerts?error=token", request.url));
  }

  return htmlResponse(
    renderActionForm({
      title: "Unsubscribe from ContestRadar alerts",
      message: "Click the button below to remove this email from ContestRadar alerts.",
      action: "/api/alerts/unsubscribe",
      token,
      buttonLabel: "Unsubscribe",
    })
  );
}

export async function POST(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.redirect(new URL("/alerts?error=db", request.url), 303);
  }

  const token = await readToken(request);
  if (!token) {
    return NextResponse.redirect(new URL("/alerts?error=token", request.url), 303);
  }

  await getPool().query(
    "DELETE FROM alert_subscriptions WHERE unsubscribe_token = $1",
    [token]
  );

  return NextResponse.redirect(new URL("/alerts?unsubscribed=1", request.url), 303);
}
