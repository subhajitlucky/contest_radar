import { NextRequest, NextResponse } from "next/server";
import { verifyJsonSignature } from "@/lib/signing";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, valid: false, error: "Invalid request body." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ ok: false, valid: false, error: "Provide credential, signature, and publicKey." }, { status: 400 });
  }
  const payload = body as Record<string, unknown>;
  if (
    typeof payload.credential !== "object" ||
    payload.credential === null ||
    typeof payload.signature !== "string" ||
    typeof payload.publicKey !== "string"
  ) {
    return NextResponse.json({ ok: false, valid: false, error: "Provide credential, signature, and publicKey." }, { status: 400 });
  }
  const valid = verifyJsonSignature(payload.credential, payload.signature, payload.publicKey);
  return NextResponse.json({ ok: true, valid });
}
