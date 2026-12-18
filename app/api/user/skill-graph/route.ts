import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/db";
import { getSkillGraphForUser } from "@/lib/skillGraph";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ok: false, error: "Accounts are not configured." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Sign in first." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const graph = await getSkillGraphForUser(user.id);
  return NextResponse.json({ ok: true, graph }, { headers: { "Cache-Control": "no-store" } });
}
