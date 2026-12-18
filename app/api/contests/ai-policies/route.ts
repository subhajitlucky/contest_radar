import { NextRequest, NextResponse } from "next/server";
import { moderationGuard } from "@/app/api/community/_utils";
import {
  readAiPolicies,
  upsertAiPolicy,
  validateAiPolicyUpsert,
} from "@/lib/aiPolicy";
import { isDatabaseConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await readAiPolicies();
  return NextResponse.json({ success: true, data: rows, count: rows.length });
}

export async function POST(request: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ok: false, error: "Database is not configured." }, { status: 503 });
  }
  const guard = moderationGuard(request);
  if (guard) return guard;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400 });
  }
  const validation = validateAiPolicyUpsert(body);
  if (!validation.ok) return NextResponse.json({ ok: false, error: validation.error }, { status: 400 });
  const saved = await upsertAiPolicy(validation.value);
  if (!saved) return NextResponse.json({ ok: false, error: "Could not save AI policy." }, { status: 500 });
  return NextResponse.json({ ok: true, data: saved }, { status: 201 });
}
