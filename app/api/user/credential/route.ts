import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { buildSkillCredential } from "@/lib/credentials";
import { isDatabaseConfigured } from "@/lib/db";
import { signJson, signingConfigured } from "@/lib/signing";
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
  if (!signingConfigured()) {
    return NextResponse.json({ ok: false, error: "Credential signing is not configured." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const graph = await getSkillGraphForUser(user.id);
  if (graph.linkedCount === 0) {
    return NextResponse.json({ ok: false, error: "Link at least one platform handle first." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const credential = buildSkillCredential(user.id, graph);
  const signed = signJson(credential);
  if (!signed) {
    return NextResponse.json({ ok: false, error: "Could not sign credential." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json(
    { ok: true, credential, ...signed },
    { headers: { "Cache-Control": "no-store" } }
  );
}
